import { Content, Link } from '@backstage/core-components';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import ArrowIcon from '@material-ui/icons/ArrowForward';
import { Fragment, ReactNode } from 'react';
import { Entrance, errorsOf, toEntrances } from './infra';
import {
  Card,
  Column,
  DataTable,
  EntityName,
  formatDate,
  Level,
  LoadState,
  Section,
  shorten,
  State,
} from './parts';
import { InfraState, Kubernetes, OpenStack } from './types';
import { useInfraChecks, useInfraState } from './useInfra';

const useStyles = makeStyles(theme => ({
  path: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'stretch',
    gap: theme.spacing(1),
    margin: 0,
    padding: 0,
    listStyle: 'none',
    '& > li': { display: 'flex', alignItems: 'center' },
    '& article': { minWidth: 130, height: '100%', boxSizing: 'border-box' },
  },
  name: { fontWeight: 600 },
}));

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

const Step = ({
  name,
  detail,
  level,
}: {
  name: string;
  detail: ReactNode;
  level: Level;
}) => (
  <Card broken={level === 'error'}>
    <Typography className={useStyles().name}>
      <State level={level}>{name}</State>
    </Typography>
    <Typography variant="body2" color="textSecondary">
      {detail}
    </Typography>
  </Card>
);

function toLevel(up: boolean | undefined): Level {
  if (up === undefined) return 'unknown';
  return up ? 'ok' : 'error';
}

/** From the switch to the gateway: how things reach each other. */
export const NetworkPage = () => {
  const classes = useStyles();
  const state = useInfraState();
  const checks = useInfraChecks();
  const { openstack, kubernetes, vlans = [] } = state.value ?? {};

  const entrances = toEntrances(openstack?.data, kubernetes?.data);
  const gateway = kubernetes?.data?.gateways[0];
  const front = entrances.find(e => e.address === gateway?.address);
  const dns = checks.value?.devices.find(d => d.kind === 'dns');
  const router = checks.value?.devices.find(d => d.kind === 'network');
  const apps = checks.value?.names.filter(n => n.namespace);
  const answering = apps?.filter(n => n.level !== 'error').length;

  const steps = [
    {
      name: dns?.name ?? 'Home DNS',
      detail: 'Turns the name into an address',
      level: toLevel(dns?.up),
    },
    {
      name: router?.name ?? 'Router',
      detail: 'Routes to the external network',
      level: toLevel(router?.up),
    },
    {
      name: 'Load balancer',
      detail: front?.address ?? 'OpenStack',
      level: toLevel(front?.up),
    },
    {
      name: 'Gateway',
      detail: 'HTTPS, picks the app by its name',
      level: toLevel(gateway?.ready),
    },
    {
      name: 'App',
      detail: (
        <Link to="/dns">
          {apps ? `${answering} of ${apps.length} answer` : 'All names'}
        </Link>
      ),
      level: toLevel(apps && answering === apps.length),
    },
  ];
  const vmNetworks = (openstack?.data?.networks ?? []).flatMap(
    ({ project, networks }) =>
      networks.filter(n => !n.external).map(n => ({ ...n, project })),
  );

  return (
    <Content>
      <LoadState
        loaded={!!state.value && !!checks.value}
        errors={[state.error, checks.error, ...errorsOf(openstack, kubernetes)]}
      />
      {state.value && (
        <Section
          title="From a browser to an app"
          hint="Every step has to work for https://<app>.k8s.local-k8s.tech."
        >
          <ol className={classes.path}>
            {steps.map((step, i) => (
              <Fragment key={step.name}>
                {i > 0 && (
                  <li aria-hidden>
                    <ArrowIcon color="disabled" />
                  </li>
                )}
                <li>
                  <Step {...step} />
                </li>
              </Fragment>
            ))}
          </ol>
        </Section>
      )}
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
