import { Content, Link } from '@backstage/core-components';
import Typography from '@material-ui/core/Typography';
import { useState } from 'react';
import { addressesOf, stateOf, zonesBehind, zonesNotListed } from './dns';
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
import { Device, Dns, DnsName, NameCheck } from './types';
import { useDns, useInfraChecks } from './useInfra';

const PROBLEMS = 'Problems';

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
  let text = 'Answers';
  if (!server.up) {
    level = 'error';
    text = 'Does not answer';
  } else if (!dns) {
    level = 'unknown';
    text = 'Checking…';
  } else if (behind.length) {
    level = 'warning';
    text = `Has an older version of ${behind.join(', ')} than another server`;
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

/** The names of the lab, and whether something answers. Read-only: NixOS has them. */
export const DnsPage = () => {
  const checks = useInfraChecks();
  const dns = useDns();
  const [text, setText] = useState('');
  const [only, setOnly] = useState<string>();
  const [appText, setAppText] = useState('');

  const names = dns.value?.names ?? [];
  const notListed = zonesNotListed(dns.value);
  const state = (name: DnsName) =>
    stateOf(
      name,
      checks.value?.names.find(n => n.name === name.name && !n.namespace),
    );
  const apps = checks.value?.names.filter(n => n.namespace) ?? [];
  const isProblem = (name: DnsName) =>
    ['warning', 'error'].includes(state(name).level);

  const columns: Column<DnsName>[] = [
    {
      title: 'Name',
      whole: true,
      render: row => {
        const { level, text: label } = state(row);
        return (
          <State level={level} label={label}>
            {row.check ? (
              <Link to={`https://${row.name}`}>{row.name}</Link>
            ) : (
              row.name
            )}
          </State>
        );
      },
    },
    {
      title: 'Leads to',
      whole: true,
      render: row => addressesOf(row).join(', ') || '–',
    },
    { title: 'What it is', render: ({ description }) => description || '–' },
    { title: 'State', whole: true, render: row => state(row).text },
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
          hint={
            notListed.length
              ? `${notListed.join(
                  ', ',
                )} changed since this list of names was written: new names may be missing.`
              : 'What the DNS servers answer now. The names are set in their NixOS configuration.'
          }
        >
          <Filter
            label="Name, address or purpose"
            text={text}
            onText={setText}
            options={[...dns.value.zones.map(z => z.name), PROBLEMS]}
            selected={only}
            onSelect={setOnly}
          />
          <DataTable
            label="Names"
            columns={columns}
            rowKey={row => row.name}
            empty={names.length ? 'No name matches.' : 'No names yet.'}
            rows={names.filter(
              row =>
                (!only ||
                  (only === PROBLEMS ? isProblem(row) : row.zone === only)) &&
                matches(text, row.name, row.description, ...addressesOf(row)),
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
    </Content>
  );
};
