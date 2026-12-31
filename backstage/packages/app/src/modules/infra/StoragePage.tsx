import { Content } from '@backstage/core-components';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import { useState } from 'react';
import { errorsOf, matches, sumBy } from './infra';
import {
  Card,
  CardGrid,
  Column,
  DataTable,
  EntityName,
  Filter,
  formatSize,
  LoadState,
  Section,
  State,
} from './parts';
import { Kubernetes } from './types';
import { useInfraState } from './useInfra';

const useStyles = makeStyles({
  size: { fontSize: '1.5rem', fontWeight: 700 },
});

/** What is behind a storage class or volume type; others show their name. */
const PLACES: Record<string, { title: string; entity: string }> = {
  'freenas-iscsi-csi': {
    title: 'Apps on TrueNAS (iSCSI)',
    entity: 'resource:default/cluster-volumes',
  },
  nfs: {
    title: 'Media on TrueNAS (NFS)',
    entity: 'resource:default/media-shares',
  },
  ceph: { title: 'VMs on Ceph', entity: 'resource:default/ceph' },
  'truenas-nvme': {
    title: 'VMs on TrueNAS (NVMe)',
    entity: 'resource:default/truenas',
  },
  'truenas-iscsi': {
    title: 'VMs on TrueNAS (iSCSI)',
    entity: 'resource:default/truenas',
  },
};

type Volume = {
  id: string;
  name: string;
  entity?: string;
  user: string;
  place: string;
  size?: number;
  ok: boolean;
  status: string;
};
type Database = Kubernetes['databases'][number];

const VOLUME_COLUMNS: Column<Volume>[] = [
  {
    title: 'Name',
    whole: true,
    render: ({ name, entity, ok, status }) => (
      <State level={ok ? 'ok' : 'warning'} label={status}>
        <EntityName entity={entity}>{name}</EntityName>
      </State>
    ),
  },
  { title: 'Used by', render: ({ user }) => user },
  { title: 'Stored in', render: ({ place }) => place },
  {
    title: 'Size',
    whole: true,
    align: 'right',
    render: ({ size }) => formatSize(size),
  },
];

const DATABASE_COLUMNS: Column<Database>[] = [
  {
    title: 'Name',
    whole: true,
    render: ({ name, ready }) => (
      <State
        level={ready ? 'ok' : 'error'}
        label={ready ? 'Ready' : 'Not ready'}
      >
        {name}
      </State>
    ),
  },
  { title: 'Owner', render: ({ owner }) => owner },
  { title: 'Server', render: ({ cluster }) => cluster ?? '–' },
];

/** Volumes of the apps and VMs, and the databases. */
export const StoragePage = () => {
  const classes = useStyles();
  const { value, error } = useInfraState();
  const [text, setText] = useState('');
  const [place, setPlace] = useState<string>();
  const [databaseText, setDatabaseText] = useState('');
  const { openstack, kubernetes } = value ?? {};

  const volumes: Volume[] = [
    ...(kubernetes?.data?.volumes ?? []).map(v => ({
      id: `${v.namespace}/${v.name}`,
      name: v.name,
      user: v.namespace,
      place: v.storageClass ?? 'unknown',
      size: v.size,
      ok: v.bound,
      status: v.bound ? 'In use' : 'Waiting for storage',
    })),
    ...(openstack?.data?.projects ?? []).flatMap(project =>
      project.volumes.map(v => ({
        id: v.id,
        entity: `resource:default/volume-${v.id}`,
        name: v.name || (v.server ? `Disk of ${v.server}` : v.id),
        user: `${project.name}/${v.server ?? 'no VM'}`,
        place: v.type,
        size: v.size,
        ok: ['in-use', 'available'].includes(v.status),
        status: v.status,
      })),
    ),
  ];
  const totals = sumBy(
    volumes,
    v => v.place,
    v => v.size ?? 0,
  );

  return (
    <Content>
      <LoadState
        loaded={!!value}
        errors={[error, ...errorsOf(openstack, kubernetes)]}
      />
      {volumes.length > 0 && (
        <>
          <Section
            title="Where the data is"
            hint="Sizes are what was ordered, not what is filled."
          >
            <CardGrid>
              {totals.map(({ key, count, size }) => (
                <Card key={key}>
                  <Typography component="h3">
                    <EntityName entity={PLACES[key]?.entity}>
                      {PLACES[key]?.title ?? key}
                    </EntityName>
                  </Typography>
                  <Typography className={classes.size}>
                    {formatSize(size)}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    {count} {count === 1 ? 'volume' : 'volumes'}
                  </Typography>
                </Card>
              ))}
            </CardGrid>
          </Section>
          <Section title="Volumes">
            <Filter
              label="Name or user"
              text={text}
              onText={setText}
              options={totals.map(t => t.key)}
              selected={place}
              onSelect={setPlace}
            />
            <DataTable
              label="Volumes"
              columns={VOLUME_COLUMNS}
              rowKey={v => v.id}
              empty="No volume matches."
              rows={volumes.filter(
                v =>
                  (!place || v.place === place) &&
                  matches(text, v.name, v.user),
              )}
            />
          </Section>
        </>
      )}
      {kubernetes?.data && (
        <Section
          title="PostgreSQL databases"
          hint={`${kubernetes.data.databases.length} databases, all on one shared server.`}
        >
          <Filter
            label="Database or owner"
            text={databaseText}
            onText={setDatabaseText}
          />
          <DataTable
            label="PostgreSQL databases"
            columns={DATABASE_COLUMNS}
            rowKey={d => `${d.cluster}/${d.name}`}
            empty="No database matches."
            rows={kubernetes.data.databases.filter(d =>
              matches(databaseText, d.name, d.owner),
            )}
          />
        </Section>
      )}
    </Content>
  );
};
