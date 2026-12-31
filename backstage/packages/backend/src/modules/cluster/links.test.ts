import { entityEnvelopeSchemaValidator } from '@backstage/catalog-model';
import { findLinks } from './links';

const workload = (name: string, spec: object, template: object = {}) => ({
  metadata: { name, namespace: name === 'hidden' ? 'csi' : 'apps' },
  spec: {
    template: { metadata: { labels: { app: name } }, spec: template },
    ...spec,
  },
});
const claim = (name: string, storageClassName: string) => ({
  metadata: { name, namespace: 'apps' },
  spec: { storageClassName },
});
const mounts = (claimName: string) => ({
  volumes: [{ persistentVolumeClaim: { claimName } }, { emptyDir: {} }],
});

const CLUSTER: Record<string, object[]> = {
  deployments: [
    workload('books', {}, { volumes: [{ nfs: { path: '/books' } }] }),
    workload('hidden', {}, mounts('data')),
    workload('photos', {}, mounts('photos')),
  ],
  statefulsets: [
    workload('db', { volumeClaimTemplates: [{ metadata: { name: 'data' } }] }),
  ],
  daemonsets: [],
  cronjobs: [
    {
      metadata: { name: 'cleanup', namespace: 'apps' },
      spec: {
        jobTemplate: { spec: { template: { spec: mounts('data') } } },
      },
    },
  ],
  persistentvolumeclaims: [
    claim('data', 'freenas-iscsi-csi'),
    claim('data-db-0', 'freenas-iscsi-csi'),
    claim('photos', 'nfs'),
  ],
  services: [
    {
      metadata: { name: 'web', namespace: 'apps' },
      spec: { selector: { app: 'books' } },
    },
    { metadata: { name: 'external', namespace: 'apps' }, spec: {} },
  ],
  httproutes: [
    {
      metadata: { namespace: 'apps' },
      spec: {
        rules: [{ backendRefs: [{ name: 'web' }, { name: 'external' }] }],
      },
    },
  ],
};

it('finds what uses the storage and the gateway', async () => {
  const get = async (path: string) => ({
    items: CLUSTER[path.split('/').pop()!],
  });
  const entities = await findLinks(get, ['csi']);
  const validate = entityEnvelopeSchemaValidator();
  entities.forEach(e => validate(e));
  expect(
    Object.fromEntries(
      entities.map(e => [e.metadata.name, e.spec?.dependencyOf]),
    ),
  ).toEqual({
    'cluster-volumes': [
      'component:default/cleanup-apps',
      'component:default/db-apps',
    ],
    'media-shares': [
      'component:default/books-apps',
      'component:default/photos-apps',
    ],
    'web-gateway': ['component:default/books-apps'],
  });
});
