import {
  constants,
  createDecipheriv,
  generateKeyPairSync,
  KeyObject,
  privateDecrypt,
} from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parse, parseAllDocuments } from 'yaml';
import { createDatabaseAction } from './action';
import { addDependent, addResources, addRole, findWorkload } from './edit';

const CLUSTER = `apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata:
  name: main-psql
spec:
  managed:
    # logins
    roles:
    - name: n8n
      ensure: present
      passwordSecret:
        name: n8n-postgres-user
    services:
      additional: []
---
kind: Pooler
`;
const KUSTOMIZATION = `namespace: shop
resources:
  - a.yaml

  # comment
  - b.yaml

images: []
`;

function open(key: KeyObject, label: string, value: string) {
  const data = Buffer.from(value, 'base64');
  const end = 2 + data.readUInt16BE(0);
  const sessionKey = privateDecrypt(
    {
      key,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
      oaepLabel: Buffer.from(label),
    },
    data.subarray(2, end),
  );
  const decipher = createDecipheriv(
    'aes-256-gcm',
    sessionKey,
    Buffer.alloc(12),
  );
  decipher.setAuthTag(data.subarray(-16));
  return decipher.update(data.subarray(end, -16)) + decipher.final('utf8');
}

describe('edit', () => {
  it('adds files and keeps the rest of the text', () => {
    expect(addResources(KUSTOMIZATION, ['c.yaml'])).toBe(
      KUSTOMIZATION.replace('  - b.yaml\n', '  - b.yaml\n  - c.yaml\n'),
    );
    expect(() => addResources(KUSTOMIZATION, ['a.yaml'])).toThrow('already');
  });

  it('adds an app to the right resource of the catalog', () => {
    const entity = (name: string) =>
      `# ${name}\nmetadata:\n  name: ${name}\nspec:\n  dependencyOf:\n    - component:default/a\n`;
    const catalog = ['mysql', 'postgres', 'ceph'].map(entity).join('---\n');
    const ref = 'component:default/shop-shop';
    expect(addDependent(catalog, 'postgres', ref)).toBe(
      [
        entity('mysql'),
        `${entity('postgres')}    - ${ref}\n`,
        entity('ceph'),
      ].join('---\n'),
    );
    expect(addDependent(catalog, 'postgres', 'component:default/a')).toBe(
      catalog,
    );
    expect(() => addDependent(catalog, 'nope', ref)).toThrow('dependencyOf');
  });

  it('finds the workload only when there is one', () => {
    const app =
      'kind: Service\n---\nkind: Deployment\nmetadata: {name: shop}\n';
    expect(findWorkload(['kind: Namespace', app])).toBe('shop');
    expect(findWorkload([app, app])).toBeUndefined();
  });

  it('adds a role before the next key', () => {
    const result = addRole(CLUSTER, 'shop', 'shop-postgres-user');
    const [cluster] = parseAllDocuments(result).map(d => d.toJS());
    expect(cluster.spec.managed.roles.map((r: any) => r.name)).toEqual([
      'n8n',
      'shop',
    ]);
    expect(result).toContain('# logins');
    expect(() => addRole(CLUSTER, 'n8n', 'x')).toThrow('already exists');
  });
});

describe('homelab:postgres:database', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const certificate = publicKey.export({ type: 'spki', format: 'pem' });
  let workspacePath: string;
  const logged: string[] = [];

  beforeEach(async () => {
    workspacePath = await fs.mkdtemp(join(tmpdir(), 'database-'));
    for (const [path, text] of [
      ['postgres/main.yaml', CLUSTER],
      ['postgres/databases/kustomization.yaml', KUSTOMIZATION],
      ['web/kustomization.yaml', KUSTOMIZATION],
    ]) {
      const file = join(workspacePath, 'repo', path);
      await fs.mkdir(dirname(file), { recursive: true });
      await fs.writeFile(file, text);
    }
  });
  afterEach(() => fs.rm(workspacePath, { recursive: true }));

  const run = (input: object) =>
    createDatabaseAction(async () => String(certificate)).handler({
      input: { repoPath: 'repo', targetPath: 'out', ...input },
      workspacePath,
      logger: { info: (line: string) => logged.push(line) },
    } as any);
  const output = async (path: string) =>
    parse(await fs.readFile(join(workspacePath, 'out', path), 'utf8'));

  it('seals the same password for the database and the app', async () => {
    await run({ name: 'shop', app: 'web' });
    const user = await output('postgres/databases/shop-secret.yaml');
    const app = await output('web/shop-database-secret.yaml');
    const password = open(
      privateKey,
      'postgres/shop-postgres-user',
      user.spec.encryptedData.password,
    );
    expect(password).toMatch(/^[0-9a-f]{48}$/);
    // The namespace comes from the app's kustomization.
    expect(app.metadata.namespace).toBe('shop');
    expect(
      open(
        privateKey,
        'shop/shop-database',
        app.spec.encryptedData.DATABASE_URL,
      ),
    ).toBe(
      `postgresql://shop:${password}@main-psql-rw.postgres.svc.cluster.local:5432/shop`,
    );
    expect(logged.join()).not.toContain(password);
    expect((await output('web/kustomization.yaml')).resources).toContain(
      'shop-database-secret.yaml',
    );
  });

  it('refuses an existing database', async () => {
    await expect(run({ name: 'n8n', app: 'web' })).rejects.toThrow(
      'already exists',
    );
  });
});
