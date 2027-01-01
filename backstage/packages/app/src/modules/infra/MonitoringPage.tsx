import { Content, Link } from '@backstage/core-components';
import Typography from '@material-ui/core/Typography';
import {
  degrees,
  describeAvailability,
  judgeHost,
  percent,
} from './monitoring';
import {
  Card,
  CardGrid,
  Column,
  DataTable,
  LoadState,
  Section,
  State,
} from './parts';
import { Sparkline } from './Sparkline';
import { Alert, HostUsage, Monitoring } from './types';
import { useMonitoring } from './useInfra';

type Service = NonNullable<Monitoring['data']>['services'][number];

const ALERT_COLUMNS: Column<Alert>[] = [
  {
    title: 'Where',
    whole: true,
    render: ({ on, severity }) => (
      <State
        level={severity === 'critical' ? 'error' : 'warning'}
        label={severity}
      >
        {on}
      </State>
    ),
  },
  { title: 'What', render: ({ name, summary }) => summary ?? name },
  {
    title: 'Since',
    whole: true,
    render: ({ since }) =>
      new Date(since).toLocaleString('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
  },
];

const SERVICE_COLUMNS: Column<Service>[] = [
  {
    title: 'Service',
    whole: true,
    render: ({ name, up }) => (
      <State level={up ? 'ok' : 'error'} label={up ? 'Answers' : 'Fails'}>
        {name}
      </State>
    ),
  },
  { title: 'State', render: ({ up }) => (up ? 'Answers' : 'Fails') },
  {
    title: 'Answered in the last 24 hours',
    align: 'right',
    whole: true,
    render: ({ available }) => describeAvailability(available),
  },
];

/** What Grafana knows, in short; the dashboards have the rest. */
export const MonitoringPage = () => {
  const { value, error } = useMonitoring();
  const data = value?.data;
  const details = data?.dashboards.find(d => d.uid === 'lab-nodes')?.url;

  const hostColumns: Column<HostUsage>[] = [
    {
      title: 'Host',
      whole: true,
      render: host => {
        const { level, text } = judgeHost(host);
        return (
          <State level={level} label={text}>
            {details ? (
              <Link to={`${details}?var-node=${encodeURIComponent(host.name)}`}>
                {host.name}
              </Link>
            ) : (
              host.name
            )}
          </State>
        );
      },
    },
    {
      title: 'CPU, 24 hours',
      whole: true,
      render: ({ name, cpu }) => (
        <Sparkline label={`CPU of ${name}`} points={cpu} />
      ),
    },
    {
      title: 'Memory, 24 hours',
      whole: true,
      render: ({ name, memory }) => (
        <Sparkline label={`Memory of ${name}`} points={memory} />
      ),
    },
    {
      title: 'Root disk',
      whole: true,
      align: 'right',
      render: ({ disk }) => percent(disk),
    },
    {
      title: 'Hottest sensor',
      whole: true,
      align: 'right',
      render: ({ temperature }) => degrees(temperature),
    },
  ];

  return (
    <Content>
      <LoadState loaded={!!value} errors={[error, value?.error]} />
      {value?.configured === false && (
        <Typography>
          Backstage has no token for Grafana yet: run grafana-token.sh in the
          home-lab repository.
        </Typography>
      )}
      {data && (
        <>
          <Section title="Alerts">
            {data.alerts.length ? (
              <DataTable
                label="Alerts"
                columns={ALERT_COLUMNS}
                rowKey={a => `${a.name}/${a.on}/${a.since}`}
                rows={data.alerts}
              />
            ) : (
              <State level="ok">No alerts</State>
            )}
          </Section>
          <Section title="Hosts" hint="A name opens its details in Grafana.">
            <DataTable
              label="Hosts"
              columns={hostColumns}
              rowKey={h => h.name}
              rows={data.hosts}
            />
          </Section>
          <Section
            title="Dashboards"
            hint="They open in Grafana, which has its own login."
          >
            <CardGrid>
              {data.dashboards.map(({ uid, title, url }) => (
                <Card key={uid}>
                  <Link to={url}>{title}</Link>
                </Card>
              ))}
            </CardGrid>
          </Section>
          <Section
            title="Services"
            hint="The services of OpenStack and monitoring, asked by Prometheus."
          >
            <DataTable
              label="Services"
              columns={SERVICE_COLUMNS}
              rowKey={s => s.name}
              rows={[...data.services].sort(
                (a, b) => Number(a.up) - Number(b.up),
              )}
            />
          </Section>
        </>
      )}
    </Content>
  );
};
