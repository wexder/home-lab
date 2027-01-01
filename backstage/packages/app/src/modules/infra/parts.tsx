import { Progress } from '@backstage/core-components';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import Chip from '@material-ui/core/Chip';
import InputAdornment from '@material-ui/core/InputAdornment';
import Paper from '@material-ui/core/Paper';
import Table from '@material-ui/core/Table';
import TableBody from '@material-ui/core/TableBody';
import TableCell from '@material-ui/core/TableCell';
import TableContainer from '@material-ui/core/TableContainer';
import TableHead from '@material-ui/core/TableHead';
import TableRow from '@material-ui/core/TableRow';
import TextField from '@material-ui/core/TextField';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import SearchIcon from '@material-ui/icons/Search';
import { ReactNode } from 'react';

const useStyles = makeStyles(theme => ({
  section: { marginBottom: theme.spacing(4) },
  titleBar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing(1),
  },
  heading: { marginBottom: theme.spacing(0.5) },
  hint: { marginBottom: theme.spacing(1.5) },
  table: {
    borderRadius: 12,
    border: `1px solid ${theme.palette.divider}`,
    '& tbody tr:last-child td': { borderBottom: 'none' },
    '& th': { whiteSpace: 'nowrap' },
    // Rather scroll than break an address or a name in the middle.
    '& td': {
      wordBreak: 'normal',
      overflowWrap: 'normal',
      // The value under the pointer is above its small chart.
      overflow: 'visible',
    },
  },
  whole: { whiteSpace: 'nowrap' },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
    gap: theme.spacing(2),
  },
  card: {
    padding: theme.spacing(2),
    borderRadius: 12,
    border: `1px solid ${theme.palette.divider}`,
    backgroundColor: theme.palette.background.paper,
  },
  broken: { borderColor: theme.palette.status.error },
  state: { display: 'inline-flex', alignItems: 'center', gap: 8 },
  dot: { flex: 'none', width: 10, height: 10, borderRadius: '50%' },
  ok: { backgroundColor: theme.palette.status.ok },
  warning: { backgroundColor: theme.palette.status.warning },
  error: { backgroundColor: theme.palette.status.error },
  unknown: { backgroundColor: theme.palette.text.disabled },
  toolbar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(1),
    marginBottom: theme.spacing(1.5),
  },
  search: { flex: '0 1 340px' },
  chip: { margin: 0 },
}));

export type Level = 'ok' | 'warning' | 'error' | 'unknown';

const LEVEL_TEXT: Record<Level, string> = {
  ok: 'OK',
  warning: 'Warning',
  error: 'Problem',
  unknown: 'Unknown',
};

/** A colored dot and what it is about. */
export const State = ({
  level,
  label,
  children,
}: {
  level: Level;
  /** For screen readers and as a tooltip. */
  label?: string;
  children?: ReactNode;
}) => {
  const classes = useStyles();
  const text = label ?? LEVEL_TEXT[level];
  return (
    <span className={classes.state}>
      <span
        role="img"
        aria-label={text}
        title={text}
        className={`${classes.dot} ${classes[level]}`}
      />
      <span>{children}</span>
    </span>
  );
};

/** Link to the catalog, or just the text without an entity. */
export const EntityName = ({
  entity,
  children,
}: {
  entity?: string;
  children: ReactNode;
}) =>
  entity ? (
    <EntityRefLink entityRef={entity} hideIcon>
      {children}
    </EntityRefLink>
  ) : (
    <>{children}</>
  );

export const Section = ({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: ReactNode;
  /** Button next to the title. */
  action?: ReactNode;
  children: ReactNode;
}) => {
  const classes = useStyles();
  return (
    <section className={classes.section}>
      <div className={classes.titleBar}>
        <Typography variant="h6" component="h2" className={classes.heading}>
          {title}
        </Typography>
        {action}
      </div>
      {hint && (
        <Typography
          variant="body2"
          color="textSecondary"
          className={classes.hint}
        >
          {hint}
        </Typography>
      )}
      {children}
    </section>
  );
};

export const CardGrid = ({ children }: { children: ReactNode }) => (
  <div className={useStyles().grid}>{children}</div>
);

export const Card = ({
  broken,
  children,
}: {
  broken?: boolean;
  children: ReactNode;
}) => {
  const classes = useStyles();
  return (
    <article className={`${classes.card} ${broken ? classes.broken : ''}`}>
      {children}
    </article>
  );
};

export type Column<T> = {
  title: string;
  render: (row: T) => ReactNode;
  align?: 'right';
  /** Keep on one line: names, addresses, dates. */
  whole?: boolean;
};

export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  empty = 'Nothing here.',
}: {
  label: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: string;
}) {
  const classes = useStyles();
  return (
    <TableContainer component={Paper} elevation={0} className={classes.table}>
      <Table size="small" aria-label={label}>
        <TableHead>
          <TableRow>
            {columns.map(({ title, align }) => (
              <TableCell key={title} align={align}>
                {title}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(row => (
            <TableRow key={rowKey(row)}>
              {columns.map(({ title, align, whole, render }) => (
                <TableCell
                  key={title}
                  align={align}
                  className={whole ? classes.whole : undefined}
                >
                  {render(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {!rows.length && (
            <TableRow>
              <TableCell colSpan={columns.length}>{empty}</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** Text search with optional buttons to narrow the list. */
export const Filter = ({
  label,
  text,
  onText,
  options = [],
  selected,
  onSelect,
}: {
  label: string;
  text: string;
  onText: (text: string) => void;
  options?: string[];
  selected?: string;
  onSelect?: (option: string | undefined) => void;
}) => {
  const classes = useStyles();
  return (
    <div className={classes.toolbar}>
      <TextField
        className={classes.search}
        variant="outlined"
        size="small"
        placeholder={label}
        value={text}
        onChange={event => onText(event.target.value)}
        inputProps={{ 'aria-label': label }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon />
            </InputAdornment>
          ),
        }}
      />
      {options.map(option => (
        <Chip
          key={option}
          className={classes.chip}
          label={option}
          clickable
          aria-pressed={selected === option}
          color={selected === option ? 'primary' : 'default'}
          onClick={() => onSelect?.(selected === option ? undefined : option)}
        />
      ))}
    </div>
  );
};

/** Progress until the first answer, then only what could not be read. */
export const LoadState = ({
  loaded,
  errors,
}: {
  loaded: boolean;
  errors: (string | Error | undefined)[];
}) => {
  const texts = errors.flatMap(e => (e ? [String(e)] : []));
  return (
    <>
      {!loaded && !texts.length && <Progress />}
      {texts.map(text => (
        <Typography key={text} color="error" paragraph role="alert">
          {text}
        </Typography>
      ))}
    </>
  );
};

export function formatDate(date: string | undefined) {
  return date
    ? new Date(date).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '–';
}

/** Sizes in GiB, as they were ordered. */
export function formatSize(size: number | undefined) {
  if (size === undefined) return '–';
  if (size >= 1024) return `${Number((size / 1024).toFixed(1))} TB`;
  return `${Number(size.toFixed(1))} GB`;
}

/** The first of many names, and how many more there are. */
export function shorten(names: string[]) {
  const [first, ...rest] = names;
  return rest.length ? `${first} and ${rest.length} more` : first;
}
