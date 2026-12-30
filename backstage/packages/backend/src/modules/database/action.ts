import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { dirname } from 'node:path';
import { resolveSafeChildPath } from '@backstage/backend-plugin-api';
import { createTemplateAction } from '@backstage/plugin-scaffolder-node';
import { stringify } from 'yaml';
import { addResources, addRole } from './edit';
import { sealedSecret } from './seal';

const HOST = 'main-psql-rw.postgres.svc.cluster.local';
const NAME = /^[a-z][a-z0-9]{0,30}$/;
const APP = /^[a-z]([-a-z0-9]{0,30}[a-z0-9])?$/;

/**
 * Adds a database with its own login to the shared PostgreSQL cluster. The
 * password is generated here and only leaves as SealedSecrets: one for the
 * database, one for the app. It is never logged or returned.
 */
export const createDatabaseAction = (getCertificate: () => Promise<string>) =>
  createTemplateAction({
    id: 'homelab:postgres:database',
    description: 'Manifests for a new database on main-psql, for one app',
    supportsDryRun: true,
    schema: {
      input: {
        name: z => z.string().regex(NAME).describe('Database and login name'),
        app: z => z.string().regex(APP).describe('App directory in kustomize/'),
        repoPath: z =>
          z.string().describe('Copy of office-kubernetes/kustomize'),
        targetPath: z => z.string().describe('Where the changed files go'),
      },
    },
    async handler(ctx) {
      const { name, app, repoPath, targetPath } = ctx.input;
      if (app === 'postgres') throw new Error('choose the app, not postgres');
      const repo = resolveSafeChildPath(ctx.workspacePath, repoPath);
      const target = resolveSafeChildPath(ctx.workspacePath, targetPath);
      const read = (path: string) =>
        fs.readFile(resolveSafeChildPath(repo, path), 'utf8');
      const write = async (path: string, content: string) => {
        const file = resolveSafeChildPath(target, path);
        await fs.mkdir(dirname(file), { recursive: true });
        await fs.writeFile(file, content);
        ctx.logger.info(`Wrote ${path}`);
      };
      const manifest = (...docs: object[]) =>
        docs.map(d => stringify(d, { lineWidth: 0 })).join('---\n');

      const userSecret = `${name}-postgres-user`;
      const appSecret = `${name}-database`;
      const cluster = await read('postgres/main.yaml');
      const databases = await read('postgres/databases/kustomization.yaml');
      const appFiles = await read(`${app}/kustomization.yaml`);
      const namespace = appFiles.match(/^namespace:\s*(\S+)\s*$/m)?.[1] ?? app;

      const certificate = await getCertificate();
      const password = randomBytes(24).toString('hex');

      await write(
        `postgres/databases/${name}.yaml`,
        manifest({
          apiVersion: 'postgresql.cnpg.io/v1',
          kind: 'Database',
          metadata: { name: `psql-${name}` },
          spec: { name, owner: name, cluster: { name: 'main-psql' } },
        }),
      );
      await write(
        `postgres/databases/${name}-secret.yaml`,
        manifest(
          sealedSecret(
            certificate,
            'postgres',
            userSecret,
            { username: name, password },
            'kubernetes.io/basic-auth',
          ),
        ),
      );
      await write(
        'postgres/databases/kustomization.yaml',
        addResources(databases, [`${name}.yaml`, `${name}-secret.yaml`]),
      );
      await write('postgres/main.yaml', addRole(cluster, name, userSecret));
      await write(
        `${app}/${name}-database-secret.yaml`,
        manifest(
          sealedSecret(certificate, namespace, appSecret, {
            DB_HOST: HOST,
            DB_PORT: '5432',
            DB_NAME: name,
            DB_USER: name,
            DB_PASSWORD: password,
            DATABASE_URL: `postgresql://${name}:${password}@${HOST}:5432/${name}`,
          }),
        ),
      );
      await write(
        `${app}/kustomization.yaml`,
        addResources(appFiles, [`${name}-database-secret.yaml`]),
      );
    },
  });
