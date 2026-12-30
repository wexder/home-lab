import {
  Entity,
  getCompoundEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import {
  Content,
  LinkButton,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';
import {
  catalogApiRef,
  EntityRefLink,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import Button from '@material-ui/core/Button';
import Chip from '@material-ui/core/Chip';
import InputAdornment from '@material-ui/core/InputAdornment';
import TextField from '@material-ui/core/TextField';
import Typography from '@material-ui/core/Typography';
import { makeStyles } from '@material-ui/core/styles';
import SearchIcon from '@material-ui/icons/Search';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { useClusterState } from '../home/useClusterState';
import { AppLogo, StateDot, STATE_TEXT } from './AppParts';
import {
  App,
  findApps,
  findNeeds,
  findParts,
  findRuntime,
  groupApps,
  Runtime,
} from './apps';

const useStyles = makeStyles(theme => ({
  toolbar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing(1),
    marginBottom: theme.spacing(3),
  },
  search: { flex: '1 1 260px', maxWidth: 420, marginRight: theme.spacing(1) },
  chip: { margin: 0 },
  section: { marginBottom: theme.spacing(4) },
  heading: { marginBottom: theme.spacing(1.5) },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
    gap: theme.spacing(2),
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(1.5),
    padding: theme.spacing(2),
    borderRadius: 12,
    border: `1px solid ${theme.palette.divider}`,
    backgroundColor: theme.palette.background.paper,
  },
  broken: { borderColor: theme.palette.status.error },
  head: { display: 'flex', alignItems: 'center', gap: theme.spacing(1.5) },
  title: { flex: 1, minWidth: 0 },
  name: { fontSize: '1.05rem', fontWeight: 600 },
  facts: {
    display: 'grid',
    gridTemplateColumns: 'max-content 1fr',
    gap: theme.spacing(0.5, 2),
    margin: 0,
    fontSize: '0.875rem',
    '& dt': { color: theme.palette.text.secondary },
    '& dd': { margin: 0, minWidth: 0, overflowWrap: 'anywhere' },
  },
  list: { display: 'flex', flexWrap: 'wrap', gap: theme.spacing(0.25, 1.5) },
  part: { display: 'inline-flex', alignItems: 'center', gap: 6 },
  actions: { display: 'flex', gap: theme.spacing(1), marginTop: 'auto' },
}));

type Row = App & {
  runtime: Runtime;
  needs: string[];
  parts: { entity: Entity; runtime: Runtime }[];
};

function isBroken({ runtime, parts }: Row) {
  return [runtime, ...parts.map(p => p.runtime)].some(r => r.state === 'down');
}

const AppCard = ({
  row,
  titles,
}: {
  row: Row;
  titles: Map<string, string>;
}) => {
  const classes = useStyles();
  const entityRoute = useRouteRef(entityRouteRef);
  const { entity, title, description, url, runtime, needs, parts } = row;
  return (
    <article
      className={`${classes.card} ${isBroken(row) ? classes.broken : ''}`}
    >
      <div className={classes.head}>
        <AppLogo app={row} />
        <div className={classes.title}>
          <Typography component="h3" className={classes.name}>
            {title}
          </Typography>
          <Typography variant="body2" color="textSecondary">
            {description}
          </Typography>
        </div>
      </div>
      <dl className={classes.facts}>
        <dt>Status</dt>
        <dd>
          <span className={classes.part}>
            <StateDot state={runtime.state} />
            {STATE_TEXT[runtime.state]}
            {runtime.restarts > 0 && `, ${runtime.restarts} restarts`}
          </span>
        </dd>
        {runtime.version && (
          <>
            <dt>Version</dt>
            <dd>{runtime.version}</dd>
          </>
        )}
        {needs.length > 0 && (
          <>
            <dt>Needs</dt>
            <dd className={classes.list}>
              {needs.map(ref => (
                <EntityRefLink key={ref} entityRef={ref} hideIcon>
                  {titles.get(ref)}
                </EntityRefLink>
              ))}
            </dd>
          </>
        )}
        {parts.length > 0 && (
          <>
            <dt>Parts</dt>
            <dd className={classes.list}>
              {parts.map(part => (
                <span
                  key={stringifyEntityRef(part.entity)}
                  className={classes.part}
                >
                  <StateDot state={part.runtime.state} />
                  <EntityRefLink entityRef={part.entity} hideIcon>
                    {part.entity.metadata.title}
                  </EntityRefLink>
                </span>
              ))}
            </dd>
          </>
        )}
      </dl>
      <div className={classes.actions}>
        <Button
          size="small"
          variant="contained"
          color="primary"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${title}`}
        >
          Open
        </Button>
        <LinkButton
          size="small"
          variant="outlined"
          to={entityRoute(getCompoundEntityRef(entity))}
          aria-label={`Details of ${title}`}
        >
          Details
        </LinkButton>
      </div>
    </article>
  );
};

/** The apps people use, with everything that belongs to them. */
export const AppsPage = () => {
  const classes = useStyles();
  const catalogApi = useApi(catalogApiRef);
  const cluster = useClusterState();
  const [text, setText] = useState('');
  const [group, setGroup] = useState<string>();
  const [onlyBroken, setOnlyBroken] = useState(false);

  const { value, loading, error } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: [
        { kind: 'Component' },
        { kind: 'Resource', 'spec.type': ['database', 'storage'] },
      ],
      fields: ['kind', 'metadata', 'relations'],
    });
    return {
      components: items.filter(e => e.kind === 'Component'),
      titles: new Map(
        items.map(e => [
          stringifyEntityRef(e),
          e.metadata.title ?? e.metadata.name,
        ]),
      ),
    };
  }, [catalogApi]);

  if (loading) return <Progress />;
  if (error) return <ResponseErrorPanel error={error} />;
  if (!value) return null;

  const pods =
    cluster?.pods.status === 'fulfilled' ? cluster.pods.value : undefined;
  const now = Date.now();
  const rows: Row[] = findApps(value.components).map(app => ({
    ...app,
    runtime: findRuntime(app.entity, pods, now),
    needs: findNeeds(app.entity).filter(ref => value.titles.has(ref)),
    parts: findParts(app, value.components).map(entity => ({
      entity,
      runtime: findRuntime(entity, pods, now),
    })),
  }));
  const groups = [...new Set(rows.map(row => row.group))];
  const broken = rows.filter(isBroken).length;
  const query = text.trim().toLocaleLowerCase('en-US');
  const shown = rows.filter(
    row =>
      (!group || row.group === group) &&
      (!onlyBroken || isBroken(row)) &&
      [row.title, row.description, ...row.needs.map(n => value.titles.get(n))]
        .join(' ')
        .toLocaleLowerCase('en-US')
        .includes(query),
  );

  return (
    <Content>
      <div className={classes.toolbar}>
        <TextField
          className={classes.search}
          variant="outlined"
          size="small"
          placeholder="Name, or what it needs (e.g. PostgreSQL)"
          value={text}
          onChange={event => setText(event.target.value)}
          inputProps={{ 'aria-label': 'Filter apps' }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon />
              </InputAdornment>
            ),
          }}
        />
        {groups.map(name => (
          <Chip
            key={name}
            className={classes.chip}
            label={name}
            clickable
            aria-pressed={group === name}
            color={group === name ? 'primary' : 'default'}
            onClick={() => setGroup(group === name ? undefined : name)}
          />
        ))}
        {(broken > 0 || onlyBroken) && (
          <Chip
            className={classes.chip}
            label={`Not running (${broken})`}
            clickable
            aria-pressed={onlyBroken}
            color={onlyBroken ? 'primary' : 'default'}
            onClick={() => setOnlyBroken(!onlyBroken)}
          />
        )}
      </div>
      {cluster?.pods.status === 'rejected' && (
        <Typography color="error" paragraph>
          Cannot read the state of the apps: {String(cluster.pods.reason)}
        </Typography>
      )}
      {!shown.length && <Typography>No app matches.</Typography>}
      {groupApps(shown).map(({ name, apps }) => (
        <section key={name} className={classes.section}>
          <Typography variant="h6" component="h2" className={classes.heading}>
            {name}
          </Typography>
          <div className={classes.grid}>
            {apps.map(row => (
              <AppCard
                key={stringifyEntityRef(row.entity)}
                row={row}
                titles={value.titles}
              />
            ))}
          </div>
        </section>
      ))}
    </Content>
  );
};
