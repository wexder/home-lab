import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { Link, Progress, ResponseErrorPanel } from '@backstage/core-components';
import { useApi } from '@backstage/core-plugin-api';
import { catalogApiRef, EntityRefLink } from '@backstage/plugin-catalog-react';
import Box from '@material-ui/core/Box';
import Typography from '@material-ui/core/Typography';
import useAsync from 'react-use/esm/useAsync';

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

/**
 * Launcher built from the catalog: every app that has a link of type "app".
 * Nothing is listed here by hand, see docs/apps.md.
 */
export const AppsWidget = () => {
  const catalogApi = useApi(catalogApiRef);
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
        <Box key={group.name} mb={3}>
          <Typography variant="overline" component="h3">
            {group.name}
          </Typography>
          <Box
            display="grid"
            gridTemplateColumns="repeat(auto-fill, minmax(210px, 1fr))"
            gridGap={12}
          >
            {group.apps.map(({ entity, title, url }) => (
              <Box
                key={stringifyEntityRef(entity)}
                p={1.5}
                border={1}
                borderColor="divider"
                borderRadius={4}
              >
                <Typography variant="subtitle1">
                  <Link to={url}>{title}</Link>
                </Typography>
                <Typography variant="body2" color="textSecondary">
                  {entity.metadata.description}
                </Typography>
                <Typography variant="caption">
                  <EntityRefLink entityRef={entity}>Details</EntityRefLink>
                </Typography>
              </Box>
            ))}
          </Box>
        </Box>
      ))}
    </>
  );
};
