import { stringifyEntityRef } from '@backstage/catalog-model';
import { Progress, ResponseErrorPanel } from '@backstage/core-components';
import { useApi } from '@backstage/core-plugin-api';
import { catalogApiRef, EntityRefLink } from '@backstage/plugin-catalog-react';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import useAsync from 'react-use/esm/useAsync';
import { AppLogo, StateDot } from '../apps/AppParts';
import { findApps, findRuntime, groupApps } from '../apps/apps';
import { useClusterState } from './useClusterState';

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
  text: { minWidth: 0, flex: 1 },
  // The whole tile opens the app; "Details" stays above it.
  open: {
    fontWeight: 600,
    color: theme.palette.text.primary,
    textDecoration: 'none',
    '&::after': { content: '""', position: 'absolute', inset: 0 },
  },
  details: { position: 'relative', fontSize: '0.75rem' },
  dot: { alignSelf: 'flex-start', lineHeight: 0 },
}));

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
    return groupApps(findApps(items));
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
            {group.apps.map(app => {
              const { entity, title, description, url } = app;
              const { state } = findRuntime(
                entity,
                pods?.status === 'fulfilled' ? pods.value : undefined,
                Date.now(),
              );
              return (
                <div key={stringifyEntityRef(entity)} className={classes.tile}>
                  <AppLogo app={app} />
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
                      {description}
                    </Typography>
                    <span className={classes.details}>
                      <EntityRefLink entityRef={entity}>Details</EntityRefLink>
                    </span>
                  </div>
                  <span className={classes.dot}>
                    <StateDot state={state} />
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
};
