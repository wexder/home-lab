import { isDeepStrictEqual } from 'node:util';
import { parse, parseAllDocuments } from 'yaml';

/**
 * These files are written by hand, so new entries are inserted as text (a
 * YAML round trip would reformat them) and the result is parsed to check that
 * exactly the intended entry was added.
 */
function insertAfterList(text: string, key: RegExp, lines: string[]) {
  const rows = text.split('\n');
  const start = rows.findIndex(row => key.test(row));
  if (start < 0) throw new Error(`no line matches ${key}`);
  const indent = rows[start].search(/\S/);
  let last = start;
  for (let i = start + 1; i < rows.length; i++) {
    if (rows[i].trim() && !rows[i].trim().startsWith('#')) {
      const depth = rows[i].search(/\S/);
      const inList =
        depth > indent || (depth === indent && rows[i].trim().startsWith('- '));
      if (!inList) break;
      last = i;
    }
  }
  rows.splice(last + 1, 0, ...lines);
  return rows.join('\n');
}

export function addResources(kustomization: string, files: string[]): string {
  const before = parse(kustomization);
  const item = kustomization.match(
    /^resources:\s*\n(?:\s*#.*\n|\s*\n)*(\s*)- /m,
  );
  if (!item) throw new Error('kustomization.yaml has no list of resources');
  for (const file of files) {
    if (before.resources.includes(file)) {
      throw new Error(`${file} is already in kustomization.yaml`);
    }
  }
  const result = insertAfterList(
    kustomization,
    /^resources:/,
    files.map(file => `${item[1]}- ${file}`),
  );
  const expected = { ...before, resources: [...before.resources, ...files] };
  if (!isDeepStrictEqual(parse(result), expected)) {
    throw new Error('could not add the files to kustomization.yaml');
  }
  return result;
}

/** Adds a login role to spec.managed.roles of the CloudNativePG Cluster. */
export function addRole(manifest: string, role: string, secret: string) {
  const read = (text: string) => parseAllDocuments(text).map(d => d.toJS());
  const expected = read(manifest);
  const cluster = expected.find(d => d?.kind === 'Cluster');
  const roles = cluster?.spec?.managed?.roles;
  if (!Array.isArray(roles))
    throw new Error('the Cluster has no managed roles');
  if (roles.some(r => r.name === role)) {
    throw new Error(`the role ${role} already exists`);
  }
  roles.push({
    name: role,
    ensure: 'present',
    createdb: false,
    login: true,
    passwordSecret: { name: secret },
  });
  const result = insertAfterList(manifest, /^ {4}roles:/, [
    `    - name: ${role}`,
    '      ensure: present',
    '      createdb: false',
    '      login: true',
    '      passwordSecret:',
    `        name: ${secret}`,
  ]);
  if (!isDeepStrictEqual(read(result), expected)) {
    throw new Error('could not add the role to the Cluster');
  }
  return result;
}

/** Adds a component to dependencyOf of a Resource in catalog/platform.yaml. */
export function addDependent(catalog: string, resource: string, ref: string) {
  const read = (text: string) => parseAllDocuments(text).map(d => d.toJS());
  const expected = read(catalog);
  const dependents = expected.find(d => d?.metadata?.name === resource)?.spec
    ?.dependencyOf;
  if (!Array.isArray(dependents)) {
    throw new Error(`${resource} has no dependencyOf in the catalog`);
  }
  // An app can have more than one database.
  if (dependents.includes(ref)) return catalog;
  dependents.push(ref);
  const result = catalog
    .split(/^---$/m)
    .map(text =>
      parse(text)?.metadata?.name === resource
        ? insertAfterList(text, /^ {2}dependencyOf:/, [`    - ${ref}`])
        : text,
    )
    .join('---');
  if (!isDeepStrictEqual(read(result), expected)) {
    throw new Error(`could not add ${ref} to the catalog`);
  }
  return result;
}

/** The only Deployment, StatefulSet or DaemonSet in these manifests. */
export function findWorkload(manifests: string[]): string | undefined {
  const names = manifests
    .flatMap(text => parseAllDocuments(text).map(d => d.toJS()))
    .filter(d => ['Deployment', 'StatefulSet', 'DaemonSet'].includes(d?.kind))
    .map(d => d.metadata.name as string);
  return names.length === 1 ? names[0] : undefined;
}
