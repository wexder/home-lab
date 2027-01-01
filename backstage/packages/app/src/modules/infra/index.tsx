import {
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import DatabasesIcon from '@material-ui/icons/TableChart';
import DnsIcon from '@material-ui/icons/Language';
import MachinesIcon from '@material-ui/icons/Dns';
import MonitoringIcon from '@material-ui/icons/Timeline';
import NetworkIcon from '@material-ui/icons/DeviceHub';
import StorageIcon from '@material-ui/icons/Storage';

// Without a route a page is not in the sidebar.
const routes = {
  machines: createRouteRef(),
  network: createRouteRef(),
  dns: createRouteRef(),
  storage: createRouteRef(),
  databases: createRouteRef(),
  monitoring: createRouteRef(),
};

const machinesPage = PageBlueprint.make({
  name: 'machines',
  params: {
    path: '/machines',
    routeRef: routes.machines,
    title: 'Machines',
    icon: <MachinesIcon fontSize="inherit" />,
    loader: () => import('./MachinesPage').then(m => <m.MachinesPage />),
  },
});

const networkPage = PageBlueprint.make({
  name: 'network',
  params: {
    path: '/network',
    routeRef: routes.network,
    title: 'Network',
    icon: <NetworkIcon fontSize="inherit" />,
    loader: () => import('./NetworkPage').then(m => <m.NetworkPage />),
  },
});

const dnsPage = PageBlueprint.make({
  name: 'dns',
  params: {
    path: '/dns',
    routeRef: routes.dns,
    title: 'DNS',
    icon: <DnsIcon fontSize="inherit" />,
    loader: () => import('./DnsPage').then(m => <m.DnsPage />),
  },
});

const storagePage = PageBlueprint.make({
  name: 'storage',
  params: {
    path: '/storage',
    routeRef: routes.storage,
    title: 'Storage',
    icon: <StorageIcon fontSize="inherit" />,
    loader: () => import('./StoragePage').then(m => <m.StoragePage />),
  },
});

const databasesPage = PageBlueprint.make({
  name: 'databases',
  params: {
    path: '/databases',
    routeRef: routes.databases,
    title: 'Databases',
    icon: <DatabasesIcon fontSize="inherit" />,
    loader: () => import('./DatabasesPage').then(m => <m.DatabasesPage />),
  },
});

const monitoringPage = PageBlueprint.make({
  name: 'monitoring',
  params: {
    path: '/monitoring',
    routeRef: routes.monitoring,
    title: 'Monitoring',
    icon: <MonitoringIcon fontSize="inherit" />,
    loader: () => import('./MonitoringPage').then(m => <m.MonitoringPage />),
  },
});

/** What the apps run on; data from the backend plugin of the same name. */
export const infraPlugin = createFrontendPlugin({
  pluginId: 'infra',
  extensions: [
    machinesPage,
    networkPage,
    dnsPage,
    storagePage,
    databasesPage,
    monitoringPage,
  ],
  routes,
});
