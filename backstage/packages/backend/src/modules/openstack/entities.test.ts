import { createHash } from 'node:crypto';
import { entityEnvelopeSchemaValidator } from '@backstage/catalog-model';
import { Project } from './client';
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
const mapping = {
  hosts: ['node01', 'node02'],
  volumeTypes: { nvme: 'resource:default/truenas' },
  usedBy: { k8s: 'component:default/home-lab' },
};

it('finds the host behind a hostId', () => {
  expect(findHost('p1', hostId('p1', 'node02'), mapping.hosts)).toBe('node02');
  expect(findHost('p2', hostId('p1', 'node02'), mapping.hosts)).toBeUndefined();
});

it('links VMs to their host, volumes and user', () => {
  const entities = toEntities([project], mapping);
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
