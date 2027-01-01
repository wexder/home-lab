import { Content } from '@backstage/core-components';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import { useState } from 'react';
import { errorsOf, matches, sumSizes, toVmRows, VmRow } from './infra';
import { describeLoad } from './monitoring';
import {
  Card,
  CardGrid,
  Column,
  DataTable,
  EntityName,
  Filter,
  LoadState,
  Section,
  State,
} from './parts';
import { Device } from './types';
import { useInfraChecks, useInfraState, useMonitoring } from './useInfra';

const useStyles = makeStyles(theme => ({
  name: { fontSize: '1.05rem', fontWeight: 600 },
  vms: {
    listStyle: 'none',
    margin: theme.spacing(1, 0, 0),
    padding: 0,
    fontSize: '0.875rem',
  },
}));

function vmLevel({ status, node }: VmRow) {
  if (status === 'ACTIVE') return node && !node.ready ? 'error' : 'ok';
  return status === 'ERROR' ? 'error' : 'warning';
}

const VmName = ({ vm }: { vm: VmRow }) => (
  <State level={vmLevel(vm)} label={vm.status}>
    <EntityName entity={vm.entity}>{vm.name}</EntityName>
  </State>
);

const VM_COLUMNS: Column<VmRow>[] = [
  { title: 'Name', whole: true, render: vm => <VmName vm={vm} /> },
  { title: 'Project', render: vm => vm.project },
  { title: 'Host', whole: true, render: vm => vm.host ?? 'unknown' },
  { title: 'vCPU', align: 'right', render: vm => vm.vcpus ?? '–' },
  {
    title: 'RAM',
    whole: true,
    align: 'right',
    render: vm => (vm.ram ? `${vm.ram} GB` : '–'),
  },
  {
    title: 'Addresses',
    render: vm => vm.addresses.map(a => a.address).join(', '),
  },
  {
    title: 'Runs',
    render: ({ node }) =>
      node
        ? `Kubernetes ${node.controlPlane ? 'control plane' : 'worker'} ${
            node.version
          }${node.ready ? '' : ', not ready'}`
        : '–',
  },
];

const DEVICE_COLUMNS: Column<Device>[] = [
  {
    title: 'Name',
    whole: true,
    render: device => (
      <State
        level={device.up ? 'ok' : 'error'}
        label={device.up ? 'Answers' : 'Does not answer'}
      >
        <EntityName entity={device.entity}>{device.name}</EntityName>
      </State>
    ),
  },
  { title: 'What it is', render: device => device.description },
  { title: 'Address', whole: true, render: device => device.address },
];

/** The servers, the VMs on them, and the other devices. */
export const MachinesPage = () => {
  const classes = useStyles();
  const state = useInfraState();
  const checks = useInfraChecks();
  const usage = useMonitoring().value?.data?.hosts;
  const [text, setText] = useState('');
  const [project, setProject] = useState<string>();

  const { openstack, kubernetes } = state.value ?? {};
  const vms = toVmRows(openstack?.data, kubernetes?.data);
  const projects = [...new Set(vms.map(vm => vm.project))];
  const devices = checks.value?.devices ?? [];
  const hosts = devices.filter(d => d.kind === 'host');

  return (
    <Content>
      <LoadState
        loaded={!!state.value && !!checks.value}
        errors={[state.error, checks.error, ...errorsOf(openstack, kubernetes)]}
      />
      {hosts.length > 0 && (
        <Section
          title="Hosts"
          hint="The servers of the OpenStack cloud. vCPU and RAM are what their VMs may use."
        >
          <CardGrid>
            {hosts.map(host => {
              const own = vms.filter(vm => vm.host === host.name);
              const { vcpus, ram } = sumSizes(own);
              const load = usage?.find(h => h.name === host.name);
              return (
                <Card key={host.name} broken={!host.up}>
                  <Typography component="h3" className={classes.name}>
                    <State
                      level={host.up ? 'ok' : 'error'}
                      label={host.up ? 'Answers' : 'Does not answer'}
                    >
                      <EntityName entity={host.entity}>{host.name}</EntityName>
                    </State>
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    {host.description}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    {host.address}
                  </Typography>
                  {load && (
                    <Typography variant="body2">
                      {describeLoad(load)}
                    </Typography>
                  )}
                  {own.length > 0 && (
                    <ul className={classes.vms}>
                      {own.map(vm => (
                        <li key={vm.id}>
                          <VmName vm={vm} />
                        </li>
                      ))}
                    </ul>
                  )}
                  {openstack?.data && (
                    <Typography variant="caption" color="textSecondary">
                      {own.length
                        ? `${vcpus} vCPU, ${ram} GB RAM in VMs`
                        : 'No VMs'}
                    </Typography>
                  )}
                </Card>
              );
            })}
          </CardGrid>
        </Section>
      )}
      {openstack?.data && (
        <Section title="Virtual machines">
          <Filter
            label="Name, host or address"
            text={text}
            onText={setText}
            options={projects}
            selected={project}
            onSelect={setProject}
          />
          <DataTable
            label="Virtual machines"
            columns={VM_COLUMNS}
            rowKey={vm => vm.id}
            empty="No VM matches."
            rows={vms.filter(
              vm =>
                (!project || vm.project === project) &&
                matches(
                  text,
                  vm.name,
                  vm.host,
                  ...vm.addresses.map(a => a.address),
                ),
            )}
          />
        </Section>
      )}
      {devices.length > 0 && (
        <Section
          title="Everything else with an address"
          hint="Checked with a connection to its main port."
        >
          <DataTable
            label="Devices"
            columns={DEVICE_COLUMNS}
            rowKey={device => device.name}
            rows={devices.filter(d => d.kind !== 'host')}
          />
        </Section>
      )}
    </Content>
  );
};
