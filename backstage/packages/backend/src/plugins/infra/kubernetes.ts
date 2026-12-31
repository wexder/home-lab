import { readFile } from 'node:fs/promises';
import { request } from 'node:https';

const SERVICE_ACCOUNT = '/var/run/secrets/kubernetes.io/serviceaccount';
const TIMEOUT_MS = 15_000;

/** GET on the Kubernetes API. */
export type Get = (path: string) => Promise<any>;

/** The cluster Backstage runs in, with its own ServiceAccount. */
export const getInCluster: Get = async path => {
  const host = process.env.KUBERNETES_SERVICE_HOST;
  if (!host) throw new Error('Backstage does not run in a cluster');
  const [ca, token] = await Promise.all([
    readFile(`${SERVICE_ACCOUNT}/ca.crt`),
    // Read every time: Kubernetes replaces it about every hour.
    readFile(`${SERVICE_ACCOUNT}/token`, 'utf8'),
  ]);
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host,
        port: process.env.KUBERNETES_SERVICE_PORT ?? 443,
        path,
        ca,
        headers: { Authorization: `Bearer ${token.trim()}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
      response => {
        const chunks: Buffer[] = [];
        response.on('data', chunk => chunks.push(chunk));
        response.on('error', reject);
        response.on('end', () => {
          if (response.statusCode !== 200) {
            reject(new Error(`Kubernetes ${path}: ${response.statusCode}`));
            return;
          }
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
};

function isTrue(object: any, type: string): boolean {
  return !!object.status?.conditions?.some(
    (c: any) => c.type === type && c.status === 'True',
  );
}

/** Kubernetes quantity (Ki, Mi, Gi, Ti or plain bytes) in GiB. */
export function toGiB(quantity: string | undefined): number | undefined {
  const [, number, unit] =
    quantity?.match(/^(\d+(?:\.\d+)?)(Ki|Mi|Gi|Ti)?$/) ?? [];
  if (!number) return undefined;
  const power = { Ki: -2, Mi: -1, Gi: 0, Ti: 1 }[unit] ?? -3;
  return Number(number) * 1024 ** power;
}

export async function listRoutes(get: Get) {
  const { items } = await get('/apis/gateway.networking.k8s.io/v1/httproutes');
  return items.flatMap((route: any) =>
    (route.spec.hostnames ?? []).map((name: string) => ({
      name,
      namespace: route.metadata.namespace as string,
      service: route.spec.rules?.[0]?.backendRefs?.[0]?.name as
        | string
        | undefined,
    })),
  ) as { name: string; namespace: string; service?: string }[];
}

const DATABASE_IMAGE =
  /(?:^|\/)(percona-server|mysql|mariadb|valkey|redis|mongo)(?::([\w.-]+))?(?:@|$)/;
const ENGINES: Record<string, string> = {
  'percona-server': 'MySQL (Percona)',
  mysql: 'MySQL',
  mariadb: 'MariaDB',
  valkey: 'Valkey',
  redis: 'Redis',
  mongo: 'MongoDB',
};

/** Workloads that run a database server or a cache, by their image. */
export function findDatabaseServers(workloads: any[]) {
  return workloads.flatMap(({ metadata, spec, status }) => {
    const [, image, version] =
      spec.template.spec.containers
        .map((c: any) => c.image.match(DATABASE_IMAGE))
        .find(Boolean) ?? [];
    if (!image || !spec.replicas) return [];
    return {
      name: metadata.name as string,
      namespace: metadata.namespace as string,
      engine: ENGINES[image],
      version: version as string | undefined,
      instances: spec.replicas as number,
      ready: (status?.readyReplicas ?? 0) as number,
    };
  });
}

/** Networking, storage and databases of the cluster, without anything secret. */
export async function readCluster(get: Get) {
  const [
    routes,
    gateways,
    services,
    nodes,
    claims,
    databases,
    postgres,
    statefulSets,
    deployments,
    certificates,
  ] = await Promise.all([
    listRoutes(get),
    get('/apis/gateway.networking.k8s.io/v1/gateways'),
    get('/api/v1/services'),
    get('/api/v1/nodes'),
    get('/api/v1/persistentvolumeclaims'),
    get('/apis/postgresql.cnpg.io/v1/databases'),
    get('/apis/postgresql.cnpg.io/v1/clusters'),
    get('/apis/apps/v1/statefulsets'),
    get('/apis/apps/v1/deployments'),
    get('/apis/cert-manager.io/v1/certificates'),
  ]);
  return {
    routes,
    gateways: gateways.items.map((g: any) => ({
      name: g.metadata.name,
      namespace: g.metadata.namespace,
      address: g.status?.addresses?.[0]?.value,
      ready: isTrue(g, 'Programmed'),
    })),
    loadBalancers: services.items
      .filter((s: any) => s.spec.type === 'LoadBalancer')
      .map((s: any) => ({
        name: s.metadata.name,
        namespace: s.metadata.namespace,
        address: s.status?.loadBalancer?.ingress?.[0]?.ip,
        ports: s.spec.ports.map((p: any) => p.port),
      })),
    nodes: nodes.items.map((n: any) => ({
      name: n.metadata.name,
      ready: isTrue(n, 'Ready'),
      controlPlane:
        'node-role.kubernetes.io/control-plane' in (n.metadata.labels ?? {}),
      version: n.status.nodeInfo.kubeletVersion,
      os: n.status.nodeInfo.osImage,
    })),
    volumes: claims.items.map((c: any) => ({
      name: c.metadata.name,
      namespace: c.metadata.namespace,
      size: toGiB(c.status?.capacity?.storage),
      storageClass: c.spec.storageClassName,
      bound: c.status?.phase === 'Bound',
    })),
    databases: databases.items.map((d: any) => ({
      name: d.spec.name,
      owner: d.spec.owner,
      cluster: d.spec.cluster?.name,
      ready: d.status?.applied === true,
    })),
    databaseServers: [
      ...postgres.items.map((c: any) => ({
        name: c.metadata.name as string,
        namespace: c.metadata.namespace as string,
        engine: 'PostgreSQL',
        version: c.status?.image?.match(/:([\w.-]+)/)?.[1] as
          | string
          | undefined,
        instances: c.spec.instances as number,
        ready: (c.status?.readyInstances ?? 0) as number,
      })),
      ...findDatabaseServers([...statefulSets.items, ...deployments.items]),
    ],
    certificates: certificates.items.map((c: any) => ({
      name: c.metadata.name,
      namespace: c.metadata.namespace,
      names: c.spec.dnsNames ?? [],
      ready: isTrue(c, 'Ready'),
      expires: c.status?.notAfter,
    })),
  };
}
