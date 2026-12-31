import { Content, Link } from '@backstage/core-components';
import Typography from '@material-ui/core/Typography';
import { useState } from 'react';
import { matches } from './infra';
import {
  Card,
  CardGrid,
  Column,
  DataTable,
  EntityName,
  Filter,
  formatDate,
  LoadState,
  Section,
  State,
} from './parts';
import { NameCheck } from './types';
import { useInfraChecks } from './useInfra';

const APPS = 'Apps';
const HOME = 'Home';
const PROBLEMS = 'Problems';

const COLUMNS: Column<NameCheck>[] = [
  {
    title: 'Name',
    whole: true,
    render: ({ name, level, problem }) => (
      <State level={level} label={problem ?? 'Answers'}>
        <Link to={`https://${name}`}>{name}</Link>
      </State>
    ),
  },
  { title: 'Leads to', render: ({ description }) => description },
  {
    title: 'Address',
    whole: true,
    render: ({ addresses }) => addresses.join(', ') || 'none',
  },
  {
    title: 'State',
    render: ({ problem, status }) =>
      problem ?? (status ? `Answers (${status})` : 'Answers'),
  },
  {
    title: 'Certificate until',
    whole: true,
    render: ({ certificateExpires }) => formatDate(certificateExpires),
  },
];

/** Every name of the lab: where it leads and whether something answers. */
export const DnsPage = () => {
  const { value, error } = useInfraChecks();
  const [text, setText] = useState('');
  const [only, setOnly] = useState<string>();
  const names = value?.names ?? [];
  const problems = names.filter(n => n.level !== 'ok').length;

  const inGroup = ({ namespace, level }: NameCheck) => {
    switch (only) {
      case APPS:
        return !!namespace;
      case HOME:
        return !namespace;
      case PROBLEMS:
        return level !== 'ok';
      default:
        return true;
    }
  };

  return (
    <Content>
      <LoadState loaded={!!value} errors={[error, value?.error]} />
      {value && (
        <>
          <Section title="DNS servers">
            <CardGrid>
              {value.devices
                .filter(d => d.kind === 'dns')
                .map(server => (
                  <Card key={server.name} broken={!server.up}>
                    <Typography component="h3">
                      <State
                        level={server.up ? 'ok' : 'error'}
                        label={server.up ? 'Answers' : 'Does not answer'}
                      >
                        <EntityName entity={server.entity}>
                          {server.name}
                        </EntityName>
                      </State>
                    </Typography>
                    <Typography variant="body2" color="textSecondary">
                      {server.description}
                    </Typography>
                    <Typography variant="body2" color="textSecondary">
                      {server.address}
                    </Typography>
                  </Card>
                ))}
              <Card>
                <Typography component="h3">
                  <EntityName entity="resource:default/cluster-dns">
                    Cluster DNS
                  </EntityName>
                </Typography>
                <Typography variant="body2" color="textSecondary">
                  Names of Services inside Kubernetes (*.svc.cluster.local). It
                  asks the home DNS for everything else.
                </Typography>
              </Card>
            </CardGrid>
          </Section>
          <Section
            title="Names"
            hint={`${names.length - problems} of ${
              names.length
            } answer without a problem. Asked from inside the cluster, every minute while someone looks.`}
          >
            <Filter
              label="Name, app or address"
              text={text}
              onText={setText}
              options={[APPS, HOME, PROBLEMS]}
              selected={only}
              onSelect={setOnly}
            />
            <DataTable
              label="Names"
              columns={COLUMNS}
              rowKey={n => n.name}
              empty="No name matches."
              rows={names.filter(
                n =>
                  inGroup(n) &&
                  matches(text, n.name, n.description, ...n.addresses),
              )}
            />
          </Section>
        </>
      )}
    </Content>
  );
};
