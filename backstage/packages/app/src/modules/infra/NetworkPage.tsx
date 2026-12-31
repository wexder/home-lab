import { Content } from '@backstage/core-components';
import { Entrance, errorsOf, toEntrances } from './infra';
import {
  Column,
  DataTable,
  EntityName,
  formatDate,
  LoadState,
  Section,
  shorten,
  State,
} from './parts';
import { InfraState, Kubernetes, OpenStack } from './types';
import { useInfraState } from './useInfra';

type Vlan = InfraState['vlans'][number];
type VmNetwork = OpenStack['networks'][number]['networks'][number] & {
  project: string;
};
type Certificate = Kubernetes['certificates'][number];

const VLAN_COLUMNS: Column<Vlan>[] = [
  { title: 'Name', whole: true, render: vlan => vlan.name },
  { title: 'VLAN', render: vlan => vlan.id ?? 'untagged' },
  { title: 'Range', whole: true, render: vlan => vlan.cidr },
  { title: 'Gateway', whole: true, render: vlan => vlan.gateway ?? 'none' },
  { title: 'Used for', render: vlan => vlan.purpose },
];

const VM_NETWORK_COLUMNS: Column<VmNetwork>[] = [
  {
    title: 'Name',
    whole: true,
    render: ({ name }) => (
      <EntityName entity={`resource:default/network-${name}`}>
        {name}
      </EntityName>
    ),
  },
  { title: 'Project', render: ({ project }) => project },
  {
    title: 'Range',
    whole: true,
    render: ({ subnets }) => subnets.map(s => s.cidr).join(', '),
  },
  {
    title: 'Way out',
    render: ({ router }) => {
      if (!router) return 'none';
      return router.nat
        ? `Router ${router.name}, hidden behind its address (NAT)`
        : `Router ${router.name}, VMs keep their own address`;
    },
  },
  {
    title: 'DNS servers',
    render: ({ subnets }) => subnets.flatMap(s => s.dns).join(', ') || '–',
  },
];

const ENTRANCE_COLUMNS: Column<Entrance>[] = [
  {
    title: 'Address',
    whole: true,
    render: ({ address, up, status }) => (
      <State level={up ? 'ok' : 'error'} label={status}>
        {address}
      </State>
    ),
  },
  { title: 'Leads to', render: ({ target }) => target },
  { title: 'Ports', render: ({ ports }) => ports?.join(', ') ?? 'all' },
  { title: 'Project', render: ({ project }) => project },
];

const CERTIFICATE_COLUMNS: Column<Certificate>[] = [
  {
    title: 'Valid for',
    render: ({ names, ready, name }) => (
      <State
        level={ready ? 'ok' : 'error'}
        label={ready ? 'Ready' : 'Not ready'}
      >
        <span title={names.join(', ')}>{shorten(names) ?? name}</span>
      </State>
    ),
  },
  { title: 'Until', whole: true, render: ({ expires }) => formatDate(expires) },
  { title: 'Secret', whole: true, render: c => `${c.namespace}/${c.name}` },
];

/** VLANs, networks of the VMs, floating IPs and certificates. */
export const NetworkPage = () => {
  const state = useInfraState();
  const { openstack, kubernetes, vlans = [] } = state.value ?? {};

  const entrances = toEntrances(openstack?.data, kubernetes?.data);
  const vmNetworks = (openstack?.data?.networks ?? []).flatMap(
    ({ project, networks }) =>
      networks.filter(n => !n.external).map(n => ({ ...n, project })),
  );

  return (
    <Content>
      <LoadState
        loaded={!!state.value}
        errors={[state.error, ...errorsOf(openstack, kubernetes)]}
      />
      {vlans.length > 0 && (
        <Section
          title="Physical networks"
          hint="On the UniFi gateway and the Ruckus switch."
        >
          <DataTable
            label="Physical networks"
            columns={VLAN_COLUMNS}
            rows={vlans}
            rowKey={vlan => vlan.name}
          />
        </Section>
      )}
      {openstack?.data && (
        <>
          <Section
            title="Networks for VMs"
            hint="Virtual networks inside OpenStack, one or more per project."
          >
            <DataTable
              label="Networks for VMs"
              columns={VM_NETWORK_COLUMNS}
              rows={vmNetworks}
              rowKey={network => network.id}
            />
          </Section>
          <Section
            title="Floating IPs"
            hint="Addresses on the external network that lead into a VM network."
          >
            <DataTable
              label="Floating IPs"
              columns={ENTRANCE_COLUMNS}
              rows={entrances}
              rowKey={entrance => entrance.address}
            />
          </Section>
        </>
      )}
      {kubernetes?.data && (
        <Section
          title="Certificates"
          hint="Renewed by cert-manager in the cluster."
        >
          <DataTable
            label="Certificates"
            columns={CERTIFICATE_COLUMNS}
            rows={kubernetes.data.certificates}
            rowKey={c => `${c.namespace}/${c.name}`}
          />
        </Section>
      )}
    </Content>
  );
};
