import Tooltip from '@material-ui/core/Tooltip';
import { makeStyles } from '@material-ui/core/styles';
import { AppState } from '../home/health';
import { App } from './apps';

const useStyles = makeStyles(theme => ({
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
  dot: {
    // Above the link that covers a tile, for the tooltip.
    position: 'relative',
    display: 'inline-block',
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

export const STATE_TEXT: Record<AppState, string> = {
  up: 'Running',
  starting: 'Starting',
  down: 'Not running',
  unknown: 'State unknown',
};

export const AppLogo = ({ app }: { app: App }) => {
  const classes = useStyles();
  return app.logo ? (
    <img src={app.logo} alt="" className={`${classes.logo} ${classes.image}`} />
  ) : (
    <span aria-hidden className={`${classes.logo} ${classes.letter}`}>
      {app.title.charAt(0).toUpperCase()}
    </span>
  );
};

export const StateDot = ({ state }: { state: AppState }) => {
  const classes = useStyles();
  return (
    <Tooltip title={STATE_TEXT[state]}>
      <span
        role="img"
        aria-label={STATE_TEXT[state]}
        className={`${classes.dot} ${classes[state]}`}
      />
    </Tooltip>
  );
};
