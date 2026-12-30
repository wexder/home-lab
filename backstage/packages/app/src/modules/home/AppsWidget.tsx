import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { Progress, ResponseErrorPanel } from '@backstage/core-components';
import { useApi } from '@backstage/core-plugin-api';
import { catalogApiRef, EntityRefLink } from '@backstage/plugin-catalog-react';
import Tooltip from '@material-ui/core/Tooltip';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import useAsync from 'react-use/esm/useAsync';
import { logos } from '../../icons';
import { AppState, findAppState, WORKLOAD_ANNOTATION } from './health';
import { useClusterState } from './useClusterState';

/** Heading an app is listed under; set on the workload in home-lab. */
export const GROUP_ANNOTATION = 'home-lab/group';
/** The link of an entity that opens the app itself. */
export const APP_LINK_TYPE = 'app';

export type AppGroup = {
  name: string;
  apps: { entity: Entity; title: string; url: string }[];
};

/** Entities with an app link, grouped by annotation; "Other" comes last. */
export function groupApps(entities: Entity[]): AppGroup[] {
  const groups = new Map<string, AppGroup['apps']>();
  for (const entity of entities) {
    const link = entity.metadata.links?.find(l => l.type === APP_LINK_TYPE);
    if (link) {
      const name = entity.metadata.annotations?.[GROUP_ANNOTATION] ?? 'Other';
      const title = entity.metadata.title ?? entity.metadata.name;
      groups.set(name, [
        ...(groups.get(name) ?? []),
        { entity, title, url: link.url },
      ]);
    }
  }
  return [...groups]
    .map(([name, apps]) => ({
      name,
      apps: apps.sort((a, b) => a.title.localeCompare(b.title)),
    }))
    .sort(
      (a, b) =>
        Number(a.name === 'Other') - Number(b.name === 'Other') ||
        a.name.localeCompare(b.name),
    );
}

const useStyles = makeStyles(theme => ({
  group: { marginBottom: theme.spacing(3) },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
    gap: theme.spacing(1.5),
    marginTop: theme.spacing(0.5),
  },
  tile: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1.5),
    padding: theme.spacing(1.5),
    borderRadius: 12,
    border: `1px solid ${theme.palette.divider}`,
    backgroundColor: theme.palette.background.default,
    transition: 'border-color 120ms, transform 120ms',
    '&:hover, &:focus-within': {
      borderColor: theme.palette.primary.main,
      transform: 'translateY(-2px)',
    },
  },
  logo: {
    flex: 'none',
    boxSizing: 'border-box',
    width: 46,
    height: 46,
    borderRadius: 10,
  },
  // Some logos have black parts, some white: a light plate suits them all.
  image: { padding: 6, objectFit: 'contain', backgroundColor: '#f1f5f9' },
  letter: {
    display: 'grid',
    placeItems: 'center',
    fontWeight: 700,
    color: theme.palette.primary.contrastText,
    backgroundColor: theme.palette.primary.main,
  },
  text: { minWidth: 0, flex: 1 },
  // The whole tile opens the app; "Details" stays above it.
  open: {
    fontWeight: 600,
    color: theme.palette.text.primary,
    textDecoration: 'none',
    '&::after': { content: '""', position: 'absolute', inset: 0 },
  },
  details: { position: 'relative', fontSize: '0.75rem' },
  dot: {
    position: 'relative',
    alignSelf: 'flex-start',
    flex: 'none',
    width: 10,
    height: 10,
    borderRadius: '50%',
  },
  up: { backgroundColor: theme.palette.status.ok },
  starting: { backgroundColor: theme.palette.status.warning },
  down: { backgroundColor: theme.palette.status.error },
  unknown: { backgroundColor: theme.palette.text.disabled },
}));

const STATE_TEXT: Record<AppState, string> = {
  up: 'Running',
  starting: 'Starting',
  down: 'Not running',
  unknown: 'State unknown',
};

/**
 * Launcher built from the catalog: every app that has a link of type "app".
 * Nothing is listed here by hand, see docs/apps.md.
 */
export const AppsWidget = () => {
  const classes = useStyles();
  const catalogApi = useApi(catalogApiRef);
  const pods = useClusterState()?.pods;
  const { value, loading, error } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: { kind: 'Component' },
      fields: ['kind', 'metadata'],
    });
    return groupApps(items);
  }, [catalogApi]);

  if (loading) return <Progress />;
  if (error) return <ResponseErrorPanel error={error} />;
  if (!value?.length) {
    return <Typography>No app in the catalog has an app link yet.</Typography>;
  }

  return (
    <>
      {value.map(group => (
        <section key={group.name} className={classes.group}>
          <Typography variant="overline" component="h3" color="textSecondary">
            {group.name}
          </Typography>
          <div className={classes.grid}>
            {group.apps.map(({ entity, title, url }) => {
              const logo = logos[title.toLowerCase()];
              const state =
                pods?.status === 'fulfilled'
                  ? findAppState(
                      entity.metadata.annotations?.[WORKLOAD_ANNOTATION],
                      pods.value,
                      Date.now(),
                    )
                  : 'unknown';
              return (
                <div key={stringifyEntityRef(entity)} className={classes.tile}>
                  {logo ? (
                    <img
                      src={logo}
                      alt=""
                      className={`${classes.logo} ${classes.image}`}
                    />
                  ) : (
                    <span
                      aria-hidden
                      className={`${classes.logo} ${classes.letter}`}
                    >
                      {title.charAt(0).toUpperCase()}
                    </span>
                  )}
                  <div className={classes.text}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={classes.open}
                    >
                      {title}
                    </a>
                    <Typography variant="body2" color="textSecondary" noWrap>
                      {entity.metadata.description}
                    </Typography>
                    <span className={classes.details}>
                      <EntityRefLink entityRef={entity}>Details</EntityRefLink>
                    </span>
                  </div>
                  <Tooltip title={STATE_TEXT[state]}>
                    <span
                      role="img"
                      aria-label={STATE_TEXT[state]}
                      className={`${classes.dot} ${classes[state]}`}
                    />
                  </Tooltip>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
};
