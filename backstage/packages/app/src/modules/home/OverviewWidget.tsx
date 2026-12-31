import { Link } from '@backstage/core-components';
import { identityApiRef, useApi } from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { HomePageSearchBar } from '@backstage/plugin-search';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import { ComponentType } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { useInfraChecks } from '../infra/useInfra';
import { countPods, findArgoProblems } from './health';
import { useClusterState } from './useClusterState';

const useStyles = makeStyles(theme => ({
  root: {
    height: '100%',
    boxSizing: 'border-box',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing(2),
    padding: theme.spacing(2, 3),
    borderRadius: 12,
    color: '#ffffff',
    background: 'linear-gradient(110deg, #0f766e 0%, #1e3a8a 100%)',
    overflow: 'auto',
  },
  search: {
    flexBasis: '100%',
    // White in both themes, the banner behind it is always dark.
    '& .MuiInputBase-root': {
      color: '#0f1b2d',
      backgroundColor: 'rgba(255, 255, 255, 0.94)',
      fontSize: '1.1rem',
      '& svg, & button': { color: '#55647c' },
    },
    '& fieldset': { border: 'none' },
  },
  stats: { display: 'flex', flexWrap: 'wrap', gap: theme.spacing(1.5) },
  stat: {
    minWidth: 104,
    padding: theme.spacing(1, 2),
    borderRadius: 10,
    color: 'inherit',
    backgroundColor: 'rgba(5, 12, 28, 0.35)',
    '&:hover': { backgroundColor: 'rgba(5, 12, 28, 0.55)' },
  },
  number: { fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.3 },
  total: { fontSize: '1rem', fontWeight: 400, opacity: 0.8 },
}));

export function greeting(hour: number) {
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** No card around the banner. */
export const PlainRenderer = ({ Content }: { Content: ComponentType }) => (
  <Content />
);

type Count = { good: number; total: number } | undefined;

export const OverviewWidget = () => {
  const classes = useStyles();
  const identityApi = useApi(identityApiRef);
  const catalogApi = useApi(catalogApiRef);
  const cluster = useClusterState();
  const { value: checks } = useInfraChecks();

  const { value: name } = useAsync(async () => {
    const { userEntityRef } = await identityApi.getBackstageIdentity();
    const user = userEntityRef.split('/').pop();
    if (user === 'guest') return undefined;
    return (await identityApi.getProfileInfo()).displayName ?? user;
  }, [identityApi]);

  const { value: vms } = useAsync(async (): Promise<Count> => {
    const { items } = await catalogApi.getEntities({
      filter: { kind: 'Resource', 'spec.type': 'virtual-machine' },
      fields: ['metadata.tags'],
    });
    return {
      good: items.filter(vm => vm.metadata.tags?.includes('active')).length,
      total: items.length,
    };
  }, [catalogApi]);

  let apps: Count;
  if (cluster?.argo.status === 'fulfilled') {
    const total = cluster.argo.value.length;
    const bad = findArgoProblems(cluster.argo.value).unhealthy.length;
    apps = { good: total - bad, total };
  }
  let pods: Count;
  if (cluster?.pods.status === 'fulfilled') {
    const { ready, total } = countPods(cluster.pods.value);
    pods = { good: ready, total };
  }

  let hosts: Count;
  if (checks?.devices.length) {
    const all = checks.devices.filter(d => d.kind === 'host');
    hosts = { good: all.filter(d => d.up).length, total: all.length };
  }
  let names: Count;
  if (checks) {
    // Names of machines that are gone are not counted.
    const all = checks.names.filter(n => n.watch);
    names = {
      good: all.filter(n => n.level === 'ok').length,
      total: all.length,
    };
  }

  const stats: { label: string; count: Count; to: string }[] = [
    {
      label: 'Apps healthy',
      count: apps,
      to: 'https://argocd.k8s.local-k8s.tech/applications',
    },
    {
      label: 'Pods ready',
      count: pods,
      to: '/catalog?filters[kind]=component',
    },
    {
      label: 'VMs running',
      count: vms,
      to: '/machines',
    },
    { label: 'Hosts up', count: hosts, to: '/machines' },
    { label: 'Names answer', count: names, to: '/dns' },
  ];

  return (
    <div className={classes.root}>
      <div>
        <Typography variant="h3" component="h1" color="inherit">
          {greeting(new Date().getHours())}
          {name && `, ${name}`}
        </Typography>
        <Typography color="inherit">
          {new Date().toLocaleDateString('en-GB', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </Typography>
      </div>
      <div className={classes.stats}>
        {stats.map(({ label, count, to }) => (
          <Link key={label} to={to} underline="none" className={classes.stat}>
            <div className={classes.number}>
              {count ? count.good : '–'}
              {count && <span className={classes.total}> / {count.total}</span>}
            </div>
            <Typography variant="body2" color="inherit">
              {label}
            </Typography>
          </Link>
        ))}
      </div>
      <div className={classes.search}>
        <HomePageSearchBar placeholder="Search apps, VMs and docs" />
      </div>
    </div>
  );
};
