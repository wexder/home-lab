import { Content } from '@backstage/core-components';
import Button from '@material-ui/core/Button';
import AddIcon from '@material-ui/icons/Add';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { errorsOf, groupByOwner, matches, OwnerDatabases } from './infra';
import {
  Column,
  DataTable,
  EntityName,
  Filter,
  LoadState,
  Section,
  State,
} from './parts';
import { Kubernetes } from './types';
import { useInfraState } from './useInfra';

type Server = Kubernetes['databaseServers'][number];

function entityOf({ engine, name, namespace }: Server) {
  return engine === 'PostgreSQL'
    ? 'resource:default/postgres'
    : `component:default/${name}-${namespace}`;
}

const SERVER_COLUMNS: Column<Server>[] = [
  {
    title: 'Name',
    whole: true,
    render: server => {
      const { name, ready, instances } = server;
      const missing = ready < instances;
      return (
        <State
          level={missing ? 'error' : 'ok'}
          label={missing ? 'Not all instances run' : 'Runs'}
        >
          <EntityName entity={entityOf(server)}>{name}</EntityName>
        </State>
      );
    },
  },
  { title: 'Kind', render: ({ engine }) => engine },
  { title: 'Version', render: ({ version }) => version ?? '–' },
  { title: 'Namespace', render: ({ namespace }) => namespace },
  {
    title: 'Instances',
    render: ({ ready, instances }) => `${ready} of ${instances}`,
  },
];

const DATABASE_COLUMNS: Column<OwnerDatabases>[] = [
  {
    title: 'Owner',
    whole: true,
    render: ({ owner, ready }) => (
      <State
        level={ready ? 'ok' : 'error'}
        label={ready ? 'Ready' : 'Not ready'}
      >
        {owner}
      </State>
    ),
  },
  { title: 'Databases', render: ({ names }) => names.join(', ') },
  { title: 'Server', whole: true, render: ({ cluster }) => cluster ?? '–' },
];

/** Database servers of the cluster, and who has a database on them. */
export const DatabasesPage = () => {
  const { value, error } = useInfraState();
  const [text, setText] = useState('');
  const data = value?.kubernetes.data;

  return (
    <Content>
      <LoadState
        loaded={!!value}
        errors={[error, ...errorsOf(value?.kubernetes)]}
      />
      {data && (
        <>
          <Section
            title="PostgreSQL databases"
            hint={`${data.databases.length} databases, by the login that owns them.`}
            action={
              <Button
                color="primary"
                variant="contained"
                startIcon={<AddIcon />}
                component={RouterLink}
                to="/create/templates/default/new-database"
              >
                New database
              </Button>
            }
          >
            <Filter label="Database or owner" text={text} onText={setText} />
            <DataTable
              label="PostgreSQL databases"
              columns={DATABASE_COLUMNS}
              rowKey={d => `${d.cluster}/${d.owner}`}
              empty="No database matches."
              rows={groupByOwner(data.databases).filter(d =>
                matches(text, d.owner, ...d.names),
              )}
            />
          </Section>
          <Section title="Servers" hint="Databases and caches in the cluster.">
            <DataTable
              label="Servers"
              columns={SERVER_COLUMNS}
              rowKey={s => `${s.namespace}/${s.name}`}
              rows={data.databaseServers}
            />
          </Section>
        </>
      )}
    </Content>
  );
};
