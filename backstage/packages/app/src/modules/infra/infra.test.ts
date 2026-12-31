import {
  findInfraProblems,
  matches,
  sumBy,
  sumSizes,
  toEntrances,
  toVmRows,
} from './infra';
import { Kubernetes, NameCheck, OpenStack } from './types';

const server = (name: string, address: string) => ({
  id: name,
  entity: `resource:default/vm-${name}`,
  name,
  status: 'ACTIVE',
  vcpus: 4,
  ram: 8,
  host: 'node01',
  addresses: [{ network: 'n', address, floating: true }],
});
const openstack: OpenStack = {
  projects: [
    { name: 'sandbox', volumes: [], servers: [server('worker', '192.0.2.7')] },
    { name: 'k8s', volumes: [], servers: [server('worker', '192.0.2.8')] },
  ],
  networks: [
    {
      project: 'k8s',
      networks: [],
      loadBalancers: [
        {
          id: 'lb',
          name: 'long-name',
          address: '198.51.100.1',
          floatingIp: '192.0.2.1',
          status: 'OFFLINE',
        },
      ],
      floatingIps: [
        { address: '192.0.2.1', target: '198.51.100.1', status: 'ACTIVE' },
      ],
    },
    {
      project: 'sandbox',
      networks: [],
      loadBalancers: [],
      floatingIps: [
        { address: '192.0.2.7', target: '198.51.100.7', status: 'ACTIVE' },
        { address: '192.0.2.9', target: null, status: 'DOWN' },
      ],
    },
  ],
};
const kubernetes = {
  nodes: [{ name: 'worker', ready: true }],
  loadBalancers: [
    { namespace: 'web', name: 'gateway', address: '192.0.2.1', ports: [443] },
  ],
} as Kubernetes;

it('finds the Kubernetes node only in the project of the cluster', () => {
  const rows = toVmRows(openstack, kubernetes);
  expect(rows.map(r => [r.project, r.node?.name])).toEqual([
    ['k8s', 'worker'],
    ['sandbox', undefined],
  ]);
  expect(sumSizes(rows)).toEqual({ vcpus: 8, ram: 16 });
  expect(toVmRows(undefined, undefined)).toEqual([]);
});

it('finds what is behind a floating IP', () => {
  expect(
    toEntrances(openstack, kubernetes).map(e => [e.target, e.ports, e.up]),
  ).toEqual([
    ['web/gateway', [443], false],
    ['worker', undefined, true],
    ['nothing', undefined, false],
  ]);
});

it('reports devices and watched names only', () => {
  const name = (n: Partial<NameCheck>): NameCheck => ({
    name: 'x',
    description: '',
    watch: true,
    addresses: [],
    level: 'ok',
    ...n,
  });
  expect(
    findInfraProblems({
      at: '',
      devices: [
        {
          name: 'nas',
          kind: 'storage',
          description: '',
          address: '',
          up: false,
        },
      ],
      names: [
        name({}),
        name({ name: 'old', watch: false, level: 'error', problem: 'gone' }),
        name({ name: 'home', level: 'warning', problem: 'answers with 400' }),
      ],
    }),
  ).toEqual([
    { name: 'nas', problem: 'does not answer', level: 'error' },
    { name: 'home', problem: 'answers with 400', level: 'warning' },
  ]);
});

it('adds up sizes and searches in several texts', () => {
  expect(
    sumBy(
      [
        { type: 'a', size: 1 },
        { type: 'b', size: 5 },
        { type: 'a', size: 2 },
      ],
      v => v.type,
      v => v.size,
    ),
  ).toEqual([
    { key: 'b', count: 1, size: 5 },
    { key: 'a', count: 2, size: 3 },
  ]);
  expect(matches(' NODE01 ', undefined, 'node01')).toBe(true);
  expect(matches('x', 'node01')).toBe(false);
  expect(matches('', 'anything')).toBe(true);
});
