import {
  findArgoProblems,
  findPodProblems,
  Pod,
  findAppState,
  countPods,
} from './health';

const now = Date.parse('2026-12-30T12:00:00Z');
const pod = (name: string, status: Pod['status'], ageMin = 60): Pod => ({
  metadata: {
    name,
    namespace: 'ns',
    creationTimestamp: new Date(now - ageMin * 60000).toISOString(),
  },
  status,
});
const container = (ready: boolean, reason?: string, restartCount = 0) => ({
  ready,
  restartCount,
  state: reason ? { waiting: { reason } } : {},
});

describe('findPodProblems', () => {
  it('ignores ready, finished and just started pods', () => {
    expect(
      findPodProblems(
        [
          pod('ok', { phase: 'Running', containerStatuses: [container(true)] }),
          pod('job', {
            phase: 'Succeeded',
            containerStatuses: [container(false)],
          }),
          pod(
            'new',
            { phase: 'Pending', containerStatuses: [container(false)] },
            1,
          ),
        ],
        now,
      ),
    ).toEqual([]);
  });

  it('reports crash loops, unready, unschedulable and evicted pods', () => {
    const problems = findPodProblems(
      [
        pod('a-crash', {
          phase: 'Running',
          containerStatuses: [
            container(true),
            container(false, 'CrashLoopBackOff', 40),
          ],
        }),
        pod('b-unready', {
          phase: 'Running',
          containerStatuses: [container(false)],
        }),
        pod('c-pending', { phase: 'Pending' }),
        pod('d-evicted', { phase: 'Failed', reason: 'Evicted' }, 1),
      ],
      now,
    );
    expect(problems.map(p => [p.name, p.reason, p.restarts])).toEqual([
      ['a-crash', 'CrashLoopBackOff', 40],
      ['b-unready', 'NotReady', 0],
      ['c-pending', 'Pending', 0],
      ['d-evicted', 'Evicted', 0],
    ]);
  });
});

it('findArgoProblems separates unhealthy from out of sync', () => {
  const app = (name: string, health: string, sync: string) => ({
    metadata: { name },
    status: { health: { status: health }, sync: { status: sync } },
  });
  expect(
    findArgoProblems([
      app('ok', 'Healthy', 'Synced'),
      app('drift', 'Healthy', 'OutOfSync'),
      app('bad', 'Degraded', 'Synced'),
    ]),
  ).toEqual({
    unhealthy: [{ name: 'bad', status: 'Degraded' }],
    outOfSync: ['drift'],
  });
});

describe('findAppState', () => {
  const ownedPod = (kind: string, owner: string, ready: boolean, age = 60) => ({
    metadata: {
      name: `${owner}-x`,
      namespace: 'media',
      creationTimestamp: new Date(now - age * 60_000).toISOString(),
      ownerReferences: [{ kind, name: owner }],
    },
    status: {
      phase: 'Running',
      containerStatuses: [{ ready, restartCount: 0 }],
    },
  });
  const uri = '/apis/apps/v1/namespaces/media/deployments/radarr';

  it('reads the state from the pods of that workload only', () => {
    const other = ownedPod('ReplicaSet', 'radarr-exporter-5d4f', true);
    const state = (...pods: ReturnType<typeof ownedPod>[]) =>
      findAppState(uri, [other, ...pods], now);
    expect(state(ownedPod('ReplicaSet', 'radarr-5867c4cb54', true))).toBe('up');
    expect(state(ownedPod('ReplicaSet', 'radarr-5867c4cb54', false))).toBe(
      'down',
    );
    expect(state(ownedPod('ReplicaSet', 'radarr-5867c4cb54', false, 1))).toBe(
      'starting',
    );
    expect(state()).toBe('down');
  });

  it('knows StatefulSets, and says so when there is no workload', () => {
    const sts = ownedPod('StatefulSet', 'jellyfin', true);
    expect(
      findAppState(
        '/apis/apps/v1/namespaces/media/statefulsets/jellyfin',
        [sts],
        now,
      ),
    ).toBe('up');
    expect(findAppState(undefined, [sts], now)).toBe('unknown');
  });

  it('does not count finished jobs', () => {
    const done = ownedPod('Job', 'backup', false);
    done.status.phase = 'Succeeded';
    expect(
      countPods([done, ownedPod('StatefulSet', 'jellyfin', true)]),
    ).toEqual({
      ready: 1,
      total: 1,
    });
  });
});
