/** The parts of a Kubernetes Pod that the health card reads. */
export type Pod = {
  metadata: { name: string; namespace: string; creationTimestamp: string };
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

export function findPodProblems(pods: Pod[], now: number): PodProblem[] {
  return pods
    .filter(({ metadata, status }) => {
      if (status?.phase === 'Succeeded') return false;
      if (status?.phase === 'Failed') return true;
      const containers = status?.containerStatuses ?? [];
      const ready = containers.length > 0 && containers.every(c => c.ready);
      return (
        !ready && now - Date.parse(metadata.creationTimestamp) > START_GRACE_MS
      );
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
