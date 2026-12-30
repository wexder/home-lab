import { Entity } from '@backstage/catalog-model';
import { findApps, findParts, findRuntime, groupApps, imageTag } from './apps';

const app = (name: string, group?: string, type = 'app'): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name,
    annotations: group ? { 'home-lab/group': group } : {},
    links: [{ url: `https://${name}.example`, type }],
  },
});

describe('groupApps', () => {
  it('groups and sorts, with "Other" last', () => {
    const groups = groupApps(
      findApps([
        app('zed'),
        app('sonarr', 'Media'),
        app('jellyfin', 'Media'),
        app('n8n', 'Tools'),
      ]),
    );
    expect(groups.map(g => [g.name, g.apps.map(a => a.title)])).toEqual([
      ['Media', ['jellyfin', 'sonarr']],
      ['Tools', ['n8n']],
      ['Other', ['zed']],
    ]);
  });

  it('skips entities without an app link', () => {
    const noLinks = app('db');
    delete noLinks.metadata.links;
    expect(findApps([noLinks, app('repo', 'Tools', 'source')])).toEqual([]);
  });
});

const workload = (entity: Entity, namespace: string): Entity => ({
  ...entity,
  metadata: {
    ...entity.metadata,
    annotations: {
      ...entity.metadata.annotations,
      'terasky.backstage.io/custom-workload-uri': `/apis/apps/v1/namespaces/${namespace}/deployments/${entity.metadata.name}`,
    },
  },
});

describe('findParts', () => {
  const helper = (name: string, namespace: string) =>
    workload(app(name, undefined, 'docs'), namespace);
  const parts = (entities: Entity[]) =>
    findParts(findApps(entities)[0], entities).map(e => e.metadata.name);

  it('lists the other workloads of the namespace', () => {
    expect(
      parts([
        workload(app('immich'), 'immich'),
        helper('immich-valkey', 'immich'),
        helper('mysql', 'mysql'),
      ]),
    ).toEqual(['immich-valkey']);
  });

  it('does not guess when apps share a namespace', () => {
    expect(
      parts([
        workload(app('radarr'), 'media'),
        workload(app('sonarr'), 'media'),
        helper('solverr', 'media'),
      ]),
    ).toEqual([]);
  });
});

describe('findRuntime', () => {
  const pod = (hash: string, image: string, created: string) => ({
    metadata: {
      name: `glance-${hash}-x`,
      namespace: 'glance',
      creationTimestamp: created,
      ownerReferences: [{ kind: 'ReplicaSet', name: `glance-${hash}` }],
    },
    spec: { nodeName: 'k8s-worker-1', containers: [{ image }] },
    status: {
      phase: 'Running',
      containerStatuses: [{ ready: true, restartCount: 2 }],
    },
  });

  it('describes the newest pod', () => {
    const pods = [
      pod('aaa', 'glanceapp/glance:v0.7', '2026-12-01T00:00:00Z'),
      pod('bbb', 'glanceapp/glance:v0.8', '2026-12-30T00:00:00Z'),
    ];
    const glance = workload(app('glance'), 'glance');
    expect(findRuntime(glance, pods, Date.now())).toEqual({
      state: 'up',
      version: 'v0.8',
      node: 'k8s-worker-1',
      restarts: 2,
    });
    expect(findRuntime(glance, undefined, Date.now()).state).toBe('unknown');
  });

  it('reads the tag of an image', () => {
    expect(imageTag('registry:5000/a/b:1.2@sha256:abc')).toBe('1.2');
    expect(imageTag('registry:5000/a/b')).toBeUndefined();
  });
});
