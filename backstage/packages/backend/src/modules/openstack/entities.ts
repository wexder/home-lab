import { createHash } from 'node:crypto';
import { Entity } from '@backstage/catalog-model';
import { Project, ProjectNetworks } from './client';

/**
 * Entity name of every VM, by server ID. Server names are not unique in
 * OpenStack: the second one gets its ID instead.
 */
export function nameServers(projects: Pick<Project, 'name' | 'servers'>[]) {
  const names = new Map<string, string>();
  const taken = new Set<string>();
  for (const project of projects) {
    for (const server of project.servers) {
      let name = toName('vm', project.name, server.name);
      if (taken.has(name)) name = toName('vm', server.id);
      taken.add(name);
      names.set(server.id, name);
    }
  }
  return names;
}

export type Mapping = {
  /** Hypervisors; their entities are resource:default/host-<name>. */
  hosts: string[];
  /** Volume type -> entity that stores those volumes. */
  volumeTypes: Record<string, string>;
  /** Project -> entity that runs on its VMs. */
  usedBy: Record<string, string>;
  /** Kubernetes Service (namespace/name) -> entity behind its load balancer. */
  loadBalancers: Record<string, string>;
};

const PROVIDER = 'openstack';
const OWNER = 'group:default/home-lab';

/** Entity names: at most 63 characters of [a-z0-9-]. */
function toName(...parts: string[]) {
  return parts
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 63)
    .replace(/^-+|-+$/g, '');
}

/**
 * Nova hides the host from normal users but gives them hostId, which is
 * sha224(project id + host name). That is enough to find it in a known list.
 */
export function findHost(projectId: string, hostId: string, hosts: string[]) {
  return hosts.find(
    host =>
      createHash('sha224').update(`${projectId}${host}`).digest('hex') ===
      hostId,
  );
}

export function toEntities(
  projects: Project[],
  networks: ProjectNetworks[],
  mapping: Mapping,
): Entity[] {
  const entities: Entity[] = [];
  const serverNames = nameServers(projects);
  const add = (
    kind: string,
    name: string,
    metadata: object,
    spec: Entity['spec'],
  ) => {
    entities.push({
      apiVersion: 'backstage.io/v1alpha1',
      kind,
      metadata: {
        name,
        ...metadata,
        annotations: {
          'backstage.io/managed-by-location': `${PROVIDER}:${name}`,
          'backstage.io/managed-by-origin-location': `${PROVIDER}:${name}`,
        },
      },
      spec: { owner: OWNER, ...spec },
    });
  };

  const networkName = (name: string) => toName('network', name);
  const knownNetworks = new Set<string>();
  for (const { project, networks: own, loadBalancers } of networks) {
    const system = toName(PROVIDER, project);
    for (const network of own) {
      // The external network shows up in every project.
      if (knownNetworks.has(network.name)) continue;
      knownNetworks.add(network.name);
      const via = network.router
        ? `, ${network.router.nat ? 'NAT' : 'routed'} through ${
            network.router.name
          }`
        : '';
      add(
        'Resource',
        networkName(network.name),
        {
          title: `Network ${network.name}`,
          description: `${network.subnets.map(s => s.cidr).join(', ')}${via}`,
          tags: ['openstack'],
        },
        {
          type: 'network',
          ...(!network.external && { system }),
          ...(network.router && {
            dependsOn: own
              .filter(n => n.external)
              .map(n => `resource:default/${networkName(n.name)}`),
          }),
        },
      );
    }
    for (const lb of loadBalancers) {
      // kube_service_<cluster>_<namespace>_<service>
      const title = lb.name.replace(/^kube_service_[^_]+_([^_]+)_/, '$1/');
      const target = mapping.loadBalancers[title];
      add(
        'Resource',
        toName('lb', lb.id),
        {
          title,
          description: `Load balancer ${lb.floatingIp ?? lb.address}, ${
            lb.status
          }`,
          tags: ['openstack'],
        },
        {
          type: 'load-balancer',
          system,
          dependsOn: [`resource:default/${networkName('external')}`],
          ...(target && { dependencyOf: [target] }),
        },
      );
    }
  }

  for (const project of projects) {
    const system = toName(PROVIDER, project.name);
    add(
      'System',
      system,
      {
        title: `OpenStack: ${project.name}`,
        description: `VMs and volumes of the OpenStack project ${project.name}`,
      },
      {},
    );

    const known = new Set(project.volumes.map(v => v.id));
    const volumeName = (id: string) => toName('volume', id);
    // Boot disks have no name of their own.
    const diskOf = (id: string) => {
      const vm = project.servers.find(server =>
        server['os-extended-volumes:volumes_attached']?.some(v => v.id === id),
      );
      return vm && `Disk of ${vm.name}`;
    };
    for (const volume of project.volumes) {
      const store = mapping.volumeTypes[volume.volume_type];
      add(
        'Resource',
        volumeName(volume.id),
        {
          title: volume.name || diskOf(volume.id) || volume.id,
          description: `${volume.size} GB, ${volume.volume_type}, ${volume.status}`,
          tags: ['openstack'],
        },
        { type: 'volume', system, ...(store && { dependsOn: [store] }) },
      );
    }

    const usedBy = mapping.usedBy[project.name];
    for (const server of project.servers) {
      const host = findHost(project.id, server.hostId, mapping.hosts);
      const { vcpus, ram } = server.flavor;
      const size = vcpus && ram ? `${vcpus} vCPU, ${ram / 1024} GB RAM, ` : '';
      const volumes = (server['os-extended-volumes:volumes_attached'] ?? [])
        .filter(v => known.has(v.id))
        .map(v => `resource:default/${volumeName(v.id)}`);
      add(
        'Resource',
        serverNames.get(server.id)!,
        {
          title: server.name,
          description: `${size}${host ? `on ${host}` : 'host unknown'}, ${
            server.status
          }`,
          tags: ['openstack', toName(server.status)],
        },
        {
          type: 'virtual-machine',
          system,
          dependsOn: [
            ...(host ? [`resource:default/${toName('host', host)}`] : []),
            ...volumes,
            ...Object.keys(server.addresses ?? {})
              .filter(network => knownNetworks.has(network))
              .map(network => `resource:default/${networkName(network)}`),
          ],
          ...(usedBy && { dependencyOf: [usedBy] }),
        },
      );
    }
  }
  return entities;
}
