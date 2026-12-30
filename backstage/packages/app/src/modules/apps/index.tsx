import {
  createFrontendModule,
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import AppsIcon from '@material-ui/icons/Apps';
import { toApp } from './apps';

const rootRouteRef = createRouteRef();

const appsPage = PageBlueprint.make({
  params: {
    path: '/apps',
    routeRef: rootRouteRef,
    title: 'Apps',
    icon: <AppsIcon fontSize="inherit" />,
    loader: () => import('./AppsPage').then(m => <m.AppsPage />),
  },
});

export const appsPlugin = createFrontendPlugin({
  pluginId: 'apps',
  extensions: [appsPage],
  routes: { root: rootRouteRef },
});

const appCard = EntityCardBlueprint.make({
  name: 'app',
  params: {
    type: 'content',
    filter: entity => !!toApp(entity),
    loader: () => import('./AppCard').then(m => <m.AppCard />),
  },
});

export const appCardModule = createFrontendModule({
  pluginId: 'catalog',
  extensions: [appCard],
});
