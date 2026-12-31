import { createHash } from 'node:crypto';
import { entityEnvelopeSchemaValidator } from '@backstage/catalog-model';
import { Project, ProjectNetworks } from './client';
import { findHost, toEntities } from './entities';

const hostId = (project: string, host: string) =>
  createHash('sha224')
    .update(project + host)
    .digest('hex');
const server = (id: string, name: string, host: string) => ({
  id,
  name,
  status: 'ACTIVE',
  hostId: hostId('p1', host),
  flavor: { vcpus: 4, ram: 8192 },
  'os-extended-volumes:volumes_attached': [{ id: 'v1' }, { id: 'gone' }],
});
const project: Project = {
  id: 'p1',
  name: 'k8s',
  servers: [server('s1', 'Worker_1', 'node02'), server('s2', 'worker-1', 'x')],
  volumes: [
    { id: 'v1', name: '', status: 'in-use', size: 10, volume_type: 'nvme' },
  ],
};
const external = {
  id: 'n0',
  name: 'external',
  external: true,
  subnets: [{ cidr: '192.0.2.0/24', gateway: '192.0.2.1', dns: [] }],
};
const networks: ProjectNetworks[] = ['k8s', 'sandbox'].map(name => ({
  project: name,
  networks: [
    external,
    {
      id: name,
      name,
      external: false,
      subnets: [{ cidr: '198.51.100.0/24', gateway: null, dns: [] }],
      router: { name, nat: name === 'sandbox' },
    },
  ],
  loadBalancers:
    name === 'k8s'
      ? [
          {
            id: 'lb1',
            name: 'kube_service_home-lab_postgres_postgres-lb',
            address: '198.51.100.9',
            floatingIp: '192.0.2.9',
            status: 'ONLINE',
          },
        ]
      : [],
  floatingIps: [],
}));
const mapping = {
  hosts: ['node01', 'node02'],
  volumeTypes: { nvme: 'resource:default/truenas' },
  usedBy: { k8s: 'component:default/home-lab' },
  loadBalancers: { 'postgres/postgres-lb': 'resource:default/postgres' },
};

it('finds the host behind a hostId', () => {
  expect(findHost('p1', hostId('p1', 'node02'), mapping.hosts)).toBe('node02');
  expect(findHost('p2', hostId('p1', 'node02'), mapping.hosts)).toBeUndefined();
});

it('links VMs to their host, volumes and user', () => {
  const entities = toEntities([project], [], mapping);
  const validate = entityEnvelopeSchemaValidator();
  entities.forEach(e => validate(e));
  expect(entities.map(e => e.metadata.name)).toEqual([
    'openstack-k8s',
    'volume-v1',
    'vm-k8s-worker-1',
    'vm-s2',
  ]);
  expect(entities[1].metadata.title).toBe('Disk of Worker_1');
  expect(entities[1].spec?.dependsOn).toEqual(['resource:default/truenas']);
  expect(entities[2].metadata.description).toBe(
    '4 vCPU, 8 GB RAM, on node02, ACTIVE',
  );
  expect(entities[2].spec).toMatchObject({
    dependsOn: ['resource:default/host-node02', 'resource:default/volume-v1'],
    dependencyOf: ['component:default/home-lab'],
  });
  expect(entities[3].metadata.description).toContain('host unknown');
});

it('describes networks once and links VMs to them', () => {
  const vm = {
    ...server('s1', 'worker', 'node01'),
    addresses: { k8s: [{ addr: '198.51.100.5' }] },
  };
  const entities = toEntities(
    [{ ...project, servers: [vm] }],
    networks,
    mapping,
  );
  const validate = entityEnvelopeSchemaValidator();
  entities.forEach(e => validate(e));
  const names = entities.map(e => e.metadata.name);
  expect(names.filter(n => n.startsWith('network-'))).toEqual([
    'network-external',
    'network-k8s',
    'network-sandbox',
  ]);
  const find = (name: string) => entities.find(e => e.metadata.name === name);
  expect(find('network-k8s')?.metadata.description).toBe(
    '198.51.100.0/24, routed through k8s',
  );
  expect(find('network-k8s')?.spec?.dependsOn).toEqual([
    'resource:default/network-external',
  ]);
  expect(find('lb-lb1')?.metadata.title).toBe('postgres/postgres-lb');
  expect(find('lb-lb1')?.spec?.dependencyOf).toEqual([
    'resource:default/postgres',
  ]);
  expect(find('vm-k8s-worker')?.spec?.dependsOn).toContain(
    'resource:default/network-k8s',
  );
});
