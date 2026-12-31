import { Content, Link } from '@backstage/core-components';
import Button from '@material-ui/core/Button';
import IconButton from '@material-ui/core/IconButton';
import Tooltip from '@material-ui/core/Tooltip';
import Typography from '@material-ui/core/Typography';
import AddIcon from '@material-ui/icons/Add';
import DeleteIcon from '@material-ui/icons/DeleteOutline';
import EditIcon from '@material-ui/icons/Edit';
import { useState } from 'react';
import { NameRow, toNameRows, zonesBehind } from './dns';
import { matches } from './infra';
import {
  Card,
  CardGrid,
  Column,
  DataTable,
  EntityName,
  Filter,
  formatDate,
  Level,
  LoadState,
  Section,
  State,
} from './parts';
import { DeleteDialog, RecordDialog } from './RecordDialog';
import { Device, Dns, DnsRecord, NameCheck } from './types';
import { useDns, useInfraChecks } from './useInfra';

const PROBLEMS = 'Problems';

function stateOf({ check, result, waitingFor }: NameRow): {
  level: Level;
  text: string;
} {
  if (waitingFor.length) {
    return { level: 'warning', text: `Waiting for ${waitingFor.join(', ')}` };
  }
  if (!check) return { level: 'unknown', text: 'Not checked' };
  if (!result) return { level: 'unknown', text: 'Checking…' };
  return { level: result.level, text: result.problem ?? 'Answers' };
}

const APP_COLUMNS: Column<NameCheck>[] = [
  {
    title: 'Name',
    whole: true,
    render: ({ name, level, problem }) => (
      <State level={level} label={problem ?? 'Answers'}>
        <Link to={`https://${name}`}>{name}</Link>
      </State>
    ),
  },
  { title: 'App', render: ({ description }) => description },
  { title: 'State', render: ({ problem }) => problem ?? 'Answers' },
  {
    title: 'Certificate until',
    whole: true,
    render: ({ certificateExpires }) => formatDate(certificateExpires),
  },
];

const ServerCard = ({ server, dns }: { server: Device; dns?: Dns }) => {
  const behind = zonesBehind(dns, server.name);
  let level: Level = 'ok';
  let text = 'Has all changes';
  if (!server.up) {
    level = 'error';
    text = 'Does not answer';
  } else if (!dns) {
    level = 'unknown';
    text = 'Checking…';
  } else if (behind.length) {
    level = 'warning';
    text = `Does not have the last change of ${behind.join(', ')} yet`;
  }
  return (
    <Card broken={!server.up}>
      <Typography component="h3">
        <State level={level} label={text}>
          <EntityName entity={server.entity}>{server.name}</EntityName>
        </State>
      </Typography>
      <Typography variant="body2" color="textSecondary">
        {server.address}: {server.description}
      </Typography>
      <Typography variant="body2">{text}</Typography>
    </Card>
  );
};

/** The names of the lab: edit them, and see whether something answers. */
export const DnsPage = () => {
  const checks = useInfraChecks();
  const dns = useDns(checks.refresh);
  const [text, setText] = useState('');
  const [only, setOnly] = useState<string>();
  const [appText, setAppText] = useState('');
  const [editing, setEditing] = useState<DnsRecord | 'new'>();
  const [deleting, setDeleting] = useState<DnsRecord>();

  const rows = toNameRows(dns.value, checks.value);
  const countIn = (zone: string) => rows.filter(r => r.zone === zone).length;
  // The one with the most names first: it is the default for a new one.
  const zones = (dns.value?.zones.map(z => z.name) ?? []).sort(
    (a, b) => countIn(b) - countIn(a),
  );
  const apps = checks.value?.names.filter(n => n.namespace) ?? [];
  const isProblem = (row: NameRow) =>
    ['warning', 'error'].includes(stateOf(row).level);

  const columns: Column<NameRow>[] = [
    {
      title: 'Name',
      whole: true,
      render: row => {
        const { level, text: label } = stateOf(row);
        return (
          <State level={level} label={label}>
            {row.check ? (
              <Link to={`https://${row.fullName}`}>{row.fullName}</Link>
            ) : (
              row.fullName
            )}
          </State>
        );
      },
    },
    { title: 'Leads to', whole: true, render: ({ value }) => value },
    { title: 'What it is', render: ({ description }) => description || '–' },
    { title: 'State', whole: true, render: row => stateOf(row).text },
    {
      title: 'Edit',
      whole: true,
      align: 'right',
      render: row => (
        <>
          <Tooltip title="Edit">
            <IconButton
              size="small"
              aria-label={`Edit ${row.fullName}`}
              onClick={() => setEditing(row)}
            >
              <EditIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Delete">
            <IconButton
              size="small"
              aria-label={`Delete ${row.fullName}`}
              onClick={() => setDeleting(row)}
            >
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </>
      ),
    },
  ];

  return (
    <Content>
      <LoadState
        loaded={!!dns.value}
        errors={[dns.error, checks.error, checks.value?.error]}
      />
      {dns.value && (
        <Section
          title="Names"
          hint="The DNS servers fetch changes from here."
          action={
            zones.length > 0 && (
              <Button
                color="primary"
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => setEditing('new')}
              >
                Add name
              </Button>
            )
          }
        >
          <Filter
            label="Name, address or purpose"
            text={text}
            onText={setText}
            options={[...zones, PROBLEMS]}
            selected={only}
            onSelect={setOnly}
          />
          <DataTable
            label="Names"
            columns={columns}
            rowKey={row => row.id}
            empty={rows.length ? 'No name matches.' : 'No names yet.'}
            rows={rows.filter(
              row =>
                (!only ||
                  (only === PROBLEMS ? isProblem(row) : row.zone === only)) &&
                matches(text, row.fullName, row.value, row.description),
            )}
          />
        </Section>
      )}
      {checks.value && (
        <>
          <Section title="DNS servers">
            <CardGrid>
              {checks.value.devices
                .filter(d => d.kind === 'dns')
                .map(server => (
                  <ServerCard
                    key={server.name}
                    server={server}
                    dns={dns.value}
                  />
                ))}
            </CardGrid>
          </Section>
          <Section
            title="Names of the apps"
            hint="From the HTTPRoute of each app. They need no entry of their own: the zone has a * for all of them."
          >
            <Filter label="Name or app" text={appText} onText={setAppText} />
            <DataTable
              label="Names of the apps"
              columns={APP_COLUMNS}
              rowKey={n => n.name}
              empty="No name matches."
              rows={apps.filter(n => matches(appText, n.name, n.description))}
            />
          </Section>
        </>
      )}
      {editing && (
        <RecordDialog
          record={editing === 'new' ? undefined : editing}
          zones={zones}
          onSave={dns.save}
          onClose={() => setEditing(undefined)}
        />
      )}
      {deleting && (
        <DeleteDialog
          record={deleting}
          onDelete={dns.remove}
          onClose={() => setDeleting(undefined)}
        />
      )}
    </Content>
  );
};
