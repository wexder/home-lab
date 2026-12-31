import {
  Device,
  InfraChecks,
  Kubernetes,
  OpenStack,
  Section,
  Server,
} from './types';

export type VmRow = Server & {
  project: string;
  /** The Kubernetes node that runs in this VM. */
  node?: Kubernetes['nodes'][number];
};

/** VMs of all projects; the nodes of the cluster carry the names of theirs. */
export function toVmRows(
  openstack: OpenStack | undefined,
  kubernetes: Kubernetes | undefined,
  clusterProject = 'k8s',
): VmRow[] {
  return (openstack?.projects ?? [])
    .flatMap(({ name: project, servers }) =>
      servers.map(server => ({
        ...server,
        project,
        node:
          project === clusterProject
            ? kubernetes?.nodes.find(node => node.name === server.name)
            : undefined,
      })),
    )
    .sort(
      (a, b) =>
        a.project.localeCompare(b.project) || a.name.localeCompare(b.name),
    );
}

/** What the VMs on a host are allowed to use together. */
export function sumSizes(vms: VmRow[]) {
  return {
    vcpus: vms.reduce((sum, vm) => sum + (vm.vcpus ?? 0), 0),
    ram: vms.reduce((sum, vm) => sum + (vm.ram ?? 0), 0),
  };
}

export type Entrance = {
  address: string;
  target: string;
  project: string;
  ports?: number[];
  up: boolean;
  status: string;
};

/** Floating IPs, with the load balancer or VM that each one leads to. */
export function toEntrances(
  openstack: OpenStack | undefined,
  kubernetes: Kubernetes | undefined,
): Entrance[] {
  return (openstack?.networks ?? []).flatMap(
    ({ project, floatingIps, loadBalancers }) =>
      floatingIps.map(({ address, target, status }) => {
        const lb = loadBalancers.find(l => l.floatingIp === address);
        const service =
          lb && kubernetes?.loadBalancers.find(s => s.address === address);
        const vm = openstack?.projects
          .find(p => p.name === project)
          ?.servers.find(s => s.addresses.some(a => a.address === address));
        const state = lb?.status ?? status;
        return {
          address,
          project,
          target: service
            ? `${service.namespace}/${service.name}`
            : lb?.name ?? vm?.name ?? target ?? 'nothing',
          ports: service?.ports,
          status: state,
          up: ['ACTIVE', 'ONLINE', 'NO_MONITOR'].includes(state),
        };
      }),
  );
}

export type InfraProblem = {
  name: string;
  problem: string;
  level: 'warning' | 'error';
};

/** What belongs on the home page: devices and names that people rely on. */
export function findInfraProblems(checks: InfraChecks): InfraProblem[] {
  const down = checks.devices
    .filter((device: Device) => !device.up)
    .map(({ name }) => ({
      name,
      problem: 'does not answer',
      level: 'error' as const,
    }));
  const names = checks.names.flatMap(({ name, watch, level, problem }) =>
    watch && level !== 'ok'
      ? [{ name, problem: problem ?? 'unknown problem', level }]
      : [],
  );
  return [...down, ...names];
}

export type OwnerDatabases = {
  owner: string;
  cluster?: string;
  names: string[];
  ready: boolean;
};

/** Apps with many databases, as Backstage, are one row. */
export function groupByOwner(
  databases: Kubernetes['databases'],
): OwnerDatabases[] {
  const owners = new Map<string, OwnerDatabases>();
  for (const { name, owner, cluster, ready } of databases) {
    const key = `${cluster}/${owner}`;
    const row = owners.get(key) ?? { owner, cluster, names: [], ready: true };
    row.names.push(name);
    row.ready = row.ready && ready;
    owners.set(key, row);
  }
  return [...owners.values()].sort((a, b) => a.owner.localeCompare(b.owner));
}

export function sumBy<T>(
  items: T[],
  key: (item: T) => string,
  size: (item: T) => number,
): { key: string; count: number; size: number }[] {
  const totals = new Map<string, { count: number; size: number }>();
  for (const item of items) {
    const total = totals.get(key(item)) ?? { count: 0, size: 0 };
    totals.set(key(item), {
      count: total.count + 1,
      size: total.size + size(item),
    });
  }
  return [...totals]
    .map(([name, total]) => ({ key: name, ...total }))
    .sort((a, b) => b.size - a.size);
}

/** Case-insensitive search in any of the texts. */
export function matches(query: string, ...texts: (string | undefined)[]) {
  const words = query.trim().toLocaleLowerCase('en-US');
  return texts.some(t => t?.toLocaleLowerCase('en-US').includes(words));
}

export function errorsOf(...sections: (Section<unknown> | undefined)[]) {
  return sections.flatMap(s => (s?.error ? [s.error] : []));
}
