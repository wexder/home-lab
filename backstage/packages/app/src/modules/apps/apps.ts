import {
  Entity,
  parseEntityRef,
  RELATION_DEPENDS_ON,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { logos } from '../../icons';
import {
  AppState,
  findAppState,
  findOwnPods,
  Pod,
  WORKLOAD_ANNOTATION,
} from '../home/health';

/** Heading an app is listed under; set on the workload in home-lab. */
export const GROUP_ANNOTATION = 'home-lab/group';
/** The link of an entity that opens the app itself. */
export const APP_LINK_TYPE = 'app';

/**
 * Apps whose charts would restart the app for the annotations of
 * docs/apps.md. By entity name (<workload>-<namespace>).
 */
const DESCRIBED_HERE: Record<
  string,
  { title: string; description: string; group: string; url: string }
> = {
  'n8n-n8n': {
    title: 'n8n',
    description: 'Workflow automation',
    group: 'Tools',
    url: 'https://n8n.k8s.local-k8s.tech',
  },
  'netbox-netbox': {
    title: 'NetBox',
    description: 'Network and hardware inventory',
    group: 'Tools',
    url: 'https://netbox.k8s.local-k8s.tech',
  },
  'libgendex-libgendex-libgendex': {
    title: 'LibGen',
    description: 'Find and download books',
    group: 'Media',
    url: 'https://libgen.k8s.local-k8s.tech',
  },
  'garage-storage-0-garage-operator': {
    title: 'Garage',
    description: 'S3 object storage',
    group: 'Tools',
    url: 'https://garage.k8s.local-k8s.tech',
  },
};

export type App = {
  entity: Entity;
  title: string;
  description?: string;
  group: string;
  url: string;
  logo?: string;
};

/** The app behind an entity, if it is something a person opens. */
export function toApp(entity: Entity): App | undefined {
  const { name, title, description, links, annotations } = entity.metadata;
  const link = links?.find(l => l.type === APP_LINK_TYPE);
  const app = link
    ? {
        title: title ?? name,
        description,
        group: annotations?.[GROUP_ANNOTATION] ?? 'Other',
        url: link.url,
      }
    : DESCRIBED_HERE[name];
  return app && { ...app, entity, logo: logos[app.title.toLowerCase()] };
}

/** Apps by group and title; the group "Other" comes last. */
export function findApps(entities: Entity[]): App[] {
  return entities
    .map(toApp)
    .filter((app): app is App => !!app)
    .sort(
      (a, b) =>
        Number(a.group === 'Other') - Number(b.group === 'Other') ||
        a.group.localeCompare(b.group) ||
        a.title.localeCompare(b.title),
    );
}

export function groupApps<T extends App>(apps: T[]) {
  const groups = new Map<string, T[]>();
  for (const app of apps) {
    groups.set(app.group, [...(groups.get(app.group) ?? []), app]);
  }
  return [...groups].map(([name, members]) => ({ name, apps: members }));
}

function workloadUri(entity: Entity) {
  return entity.metadata.annotations?.[WORKLOAD_ANNOTATION];
}

function namespaceOf(entity: Entity) {
  return workloadUri(entity)?.match(/\/namespaces\/([^/]+)\//)?.[1];
}

/**
 * Helpers of an app (its cache, its worker): the other workloads in its
 * namespace. Not known when several apps share the namespace.
 */
export function findParts(app: App, entities: Entity[]): Entity[] {
  const namespace = namespaceOf(app.entity);
  if (!namespace) return [];
  const others = entities.filter(
    e =>
      namespaceOf(e) === namespace &&
      stringifyEntityRef(e) !== stringifyEntityRef(app.entity),
  );
  return others.some(toApp) ? [] : others;
}

/** Databases and storage that an entity depends on (catalog/platform.yaml). */
export function findNeeds(entity: Entity): string[] {
  return (entity.relations ?? [])
    .filter(
      r =>
        r.type === RELATION_DEPENDS_ON &&
        parseEntityRef(r.targetRef).kind.toLocaleLowerCase('en-US') ===
          'resource',
    )
    .map(r => r.targetRef);
}

/** Tag of an image; undefined when it only has a digest or no tag. */
export function imageTag(image: string | undefined): string | undefined {
  return image?.split('@')[0].match(/:([^/:]+)$/)?.[1];
}

export type Runtime = {
  state: AppState;
  version?: string;
  node?: string;
  restarts: number;
};

/** What runs for an entity right now; pods are undefined if unreadable. */
export function findRuntime(
  entity: Entity,
  pods: Pod[] | undefined,
  now: number,
): Runtime {
  if (!pods) return { state: 'unknown', restarts: 0 };
  const uri = workloadUri(entity);
  const own = findOwnPods(uri, pods);
  // During an update there is an old and a new pod: show the newest.
  const [pod] = [...own].sort((a, b) =>
    b.metadata.creationTimestamp.localeCompare(a.metadata.creationTimestamp),
  );
  return {
    state: findAppState(uri, pods, now),
    version: imageTag(pod?.spec?.containers?.[0]?.image),
    node: pod?.spec?.nodeName,
    restarts: (pod?.status?.containerStatuses ?? []).reduce(
      (sum, c) => sum + c.restartCount,
      0,
    ),
  };
}
