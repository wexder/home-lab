import { InfoCard } from '@backstage/core-components';
import { useEntity } from '@backstage/plugin-catalog-react';
import Button from '@material-ui/core/Button';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import { useClusterState } from '../home/useClusterState';
import { AppLogo, StateDot, STATE_TEXT } from './AppParts';
import { findRuntime, toApp } from './apps';

const useStyles = makeStyles(theme => ({
  root: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(2),
  },
  text: { flex: 1, minWidth: 200 },
  state: { display: 'flex', alignItems: 'center', gap: theme.spacing(1) },
}));

/** Summary on top of the page of an app. */
export const AppCard = () => {
  const classes = useStyles();
  const { entity } = useEntity();
  const pods = useClusterState()?.pods;
  const app = toApp(entity);
  if (!app) return null;
  const { state, version, node, restarts } = findRuntime(
    entity,
    pods?.status === 'fulfilled' ? pods.value : undefined,
    Date.now(),
  );
  const facts = [
    STATE_TEXT[state],
    version && `version ${version}`,
    node && `on ${node}`,
    restarts > 0 && `${restarts} restarts`,
  ].filter(Boolean);

  return (
    <InfoCard>
      <div className={classes.root}>
        <AppLogo app={app} />
        <div className={classes.text}>
          <Typography>{app.description}</Typography>
          <Typography
            variant="body2"
            color="textSecondary"
            component="div"
            className={classes.state}
          >
            <StateDot state={state} />
            {facts.join(', ')}
          </Typography>
        </div>
        <Button
          variant="contained"
          color="primary"
          href={app.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open {app.title}
        </Button>
      </div>
    </InfoCard>
  );
};
