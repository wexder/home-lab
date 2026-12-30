/** The parts of a Kubernetes Pod that the health card reads. */
export type Pod = {
  metadata: {
    name: string;
    namespace: string;
    creationTimestamp: string;
    ownerReferences?: { kind: string; name: string }[];
  };
  spec?: { nodeName?: string; containers?: { image?: string }[] };
  status?: {
    phase?: string;
    reason?: string;
    containerStatuses?: {
      ready: boolean;
      restartCount: number;
      state?: { waiting?: { reason?: string } };
    }[];
  };
};

/** The parts of an Argo CD Application that the health card reads. */
export type ArgoApp = {
  metadata: { name: string };
  status?: { health?: { status?: string }; sync?: { status?: string } };
};

export type PodProblem = {
  namespace: string;
  name: string;
  reason: string;
  restarts: number;
};

/** A pod that is still starting is not a problem yet. */
const START_GRACE_MS = 3 * 60 * 1000;

function isReady({ status }: Pod) {
  const containers = status?.containerStatuses ?? [];
  return containers.length > 0 && containers.every(c => c.ready);
}

function isStarting({ metadata }: Pod, now: number) {
  return now - Date.parse(metadata.creationTimestamp) <= START_GRACE_MS;
}

/** Pods that should be running now, without finished jobs. */
export function countPods(pods: Pod[]) {
  const running = pods.filter(p => p.status?.phase !== 'Succeeded');
  return { ready: running.filter(isReady).length, total: running.length };
}

export type AppState = 'up' | 'starting' | 'down' | 'unknown';

/** Set by the Kubernetes ingestor: /apis/.../<kind>/<name> of the workload. */
export const WORKLOAD_ANNOTATION = 'terasky.backstage.io/custom-workload-uri';

/** Pods of a workload, given the value of WORKLOAD_ANNOTATION. */
export function findOwnPods(workloadUri: string | undefined, pods: Pod[]) {
  const [, namespace, name] =
    workloadUri?.match(/\/namespaces\/([^/]+)\/[^/]+\/([^/]+)$/) ?? [];
  if (!name) return [];
  return pods.filter(
    ({ metadata }) =>
      metadata.namespace === namespace &&
      metadata.ownerReferences?.some(owner =>
        // A Deployment owns its pods through a ReplicaSet <name>-<hash>.
        owner.kind === 'ReplicaSet'
          ? owner.name.replace(/-[^-]+$/, '') === name
          : owner.name === name,
      ),
  );
}

/** State of the app with this workload, from the pods it owns. */
export function findAppState(
  workloadUri: string | undefined,
  pods: Pod[],
  now: number,
): AppState {
  // CronJobs have no pods between two runs.
  if (!workloadUri || workloadUri.includes('/cronjobs/')) return 'unknown';
  const own = findOwnPods(workloadUri, pods);
  if (own.some(isReady)) return 'up';
  if (own.some(pod => isStarting(pod, now))) return 'starting';
  return 'down';
}

export function findPodProblems(pods: Pod[], now: number): PodProblem[] {
  return pods
    .filter(pod => {
      if (pod.status?.phase === 'Succeeded') return false;
      if (pod.status?.phase === 'Failed') return true;
      return !isReady(pod) && !isStarting(pod, now);
    })
    .map(({ metadata, status }) => {
      const containers = status?.containerStatuses ?? [];
      const waiting = containers.find(c => c.state?.waiting?.reason);
      return {
        namespace: metadata.namespace,
        name: metadata.name,
        reason:
          waiting?.state?.waiting?.reason ??
          status?.reason ??
          (status?.phase === 'Running' ? 'NotReady' : status?.phase) ??
          'Unknown',
        restarts: containers.reduce((sum, c) => sum + c.restartCount, 0),
      };
    })
    .sort(
      (a, b) =>
        a.namespace.localeCompare(b.namespace) || a.name.localeCompare(b.name),
    );
}

/** Apps that are not running well, and apps that only differ from git. */
export function findArgoProblems(apps: ArgoApp[]) {
  const unhealthy: { name: string; status: string }[] = [];
  const outOfSync: string[] = [];
  for (const { metadata, status } of apps) {
    const health = status?.health?.status ?? 'Unknown';
    if (health !== 'Healthy' && health !== 'Suspended') {
      unhealthy.push({ name: metadata.name, status: health });
    }
    if (status?.sync?.status !== 'Synced') outOfSync.push(metadata.name);
  }
  return { unhealthy, outOfSync };
}
