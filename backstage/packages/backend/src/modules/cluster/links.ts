import { Entity } from '@backstage/catalog-model';
import type { Get } from '../../plugins/infra/kubernetes';

const OWNER = 'group:default/home-lab';
const ISCSI_CLASS = 'freenas-iscsi-csi';
const NFS_CLASS = 'nfs';

/** Pod template of a workload; a CronJob has it one level deeper. */
function template({ spec }: any) {
  return (spec.jobTemplate?.spec ?? spec).template;
}

/** Kinds of storage a workload mounts, by storage class ("nfs" for shares). */
function storageOf(workload: any, classes: Map<string, string>): string[] {
  const { name, namespace } = workload.metadata;
  const claims = [
    ...(template(workload).spec.volumes ?? []).map(
      (v: any) => v.persistentVolumeClaim?.claimName,
    ),
    // A StatefulSet makes one claim per pod; the first one is enough.
    ...(workload.spec.volumeClaimTemplates ?? []).map(
      (c: any) => `${c.metadata.name}-${name}-0`,
    ),
  ];
  const shares = (template(workload).spec.volumes ?? []).some(
    (v: any) => v.nfs,
  );
  return [
    ...claims.map(claim => classes.get(`${namespace}/${claim}`) ?? ''),
    ...(shares ? [NFS_CLASS] : []),
  ];
}

/** Whether a Service in this namespace sends traffic to the workload. */
function serves(service: any, workload: any): boolean {
  const selector = Object.entries(service?.spec.selector ?? {});
  const labels = template(workload).metadata?.labels ?? {};
  return (
    selector.length > 0 &&
    service.metadata.namespace === workload.metadata.namespace &&
    selector.every(([key, value]) => labels[key] === value)
  );
}

/**
 * What the workloads share, with everything that uses it. Found by looking at
 * the cluster, so a new app needs no entry anywhere. Component names are the
 * ones of the Kubernetes ingestor: <workload>-<namespace>.
 */
export async function findLinks(
  get: Get,
  excludedNamespaces: string[],
): Promise<Entity[]> {
  const kinds = [
    '/apis/apps/v1/deployments',
    '/apis/apps/v1/statefulsets',
    '/apis/apps/v1/daemonsets',
    '/apis/batch/v1/cronjobs',
  ];
  const [claims, services, routes, ...lists] = await Promise.all(
    [
      '/api/v1/persistentvolumeclaims',
      '/api/v1/services',
      '/apis/gateway.networking.k8s.io/v1/httproutes',
      ...kinds,
    ].map(get),
  );
  const workloads = lists
    .flatMap(list => list.items)
    .filter(w => !excludedNamespaces.includes(w.metadata.namespace));
  const classes = new Map<string, string>(
    claims.items.map((c: any) => [
      `${c.metadata.namespace}/${c.metadata.name}`,
      c.spec.storageClassName,
    ]),
  );
  const routed = routes.items.flatMap((route: any) =>
    (route.spec.rules ?? [])
      .flatMap((rule: any) => rule.backendRefs ?? [])
      .map((ref: any) =>
        services.items.find(
          (s: any) =>
            s.metadata.name === ref.name &&
            s.metadata.namespace ===
              (ref.namespace ?? route.metadata.namespace),
        ),
      ),
  );
  const using = (test: (workload: any) => boolean) =>
    workloads
      .filter(test)
      .map(w => `component:default/${w.metadata.name}-${w.metadata.namespace}`)
      .sort();

  const resource = (
    name: string,
    title: string,
    description: string,
    spec: Entity['spec'],
  ): Entity => ({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: {
      name,
      title,
      description,
      annotations: {
        'backstage.io/managed-by-location': `cluster:${name}`,
        'backstage.io/managed-by-origin-location': `cluster:${name}`,
      },
    },
    spec: { owner: OWNER, ...spec },
  });

  return [
    resource(
      'cluster-volumes',
      'TrueNAS iSCSI volumes',
      `Volumes of the storage class ${ISCSI_CLASS}. After an outage of more than two minutes they turn read-only until the pod is restarted`,
      {
        type: 'storage',
        dependsOn: ['resource:default/truenas'],
        dependencyOf: using(w => storageOf(w, classes).includes(ISCSI_CLASS)),
      },
    ),
    resource(
      'media-shares',
      'TrueNAS media shares',
      'NFS shares with media and photos',
      {
        type: 'storage',
        dependsOn: ['resource:default/truenas'],
        dependencyOf: using(w => storageOf(w, classes).includes(NFS_CLASS)),
      },
    ),
    resource(
      'web-gateway',
      'Web gateway',
      'Cilium gateway in front of every app at *.k8s.local-k8s.tech',
      {
        type: 'gateway',
        dependsOn: ['component:default/home-lab'],
        dependencyOf: using(w => routed.some((s: any) => serves(s, w))),
      },
    ),
  ];
}
