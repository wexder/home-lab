import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { HomePageWidgetBlueprint } from '@backstage/plugin-home-react/alpha';

const overviewWidget = HomePageWidgetBlueprint.make({
  name: 'overview',
  params: {
    name: 'HomeLabOverview',
    description: 'Greeting, the state of the lab in numbers and search',
    components: () =>
      import('./OverviewWidget').then(m => ({
        Content: m.OverviewWidget,
        Renderer: m.PlainRenderer,
      })),
  },
});

const appsWidget = HomePageWidgetBlueprint.make({
  name: 'apps',
  params: {
    name: 'HomeLabApps',
    title: 'Apps',
    description: 'Apps in the catalog that have a link to open them',
    components: () =>
      import('./AppsWidget').then(m => ({ Content: m.AppsWidget })),
  },
});

const healthWidget = HomePageWidgetBlueprint.make({
  name: 'health',
  params: {
    name: 'HomeLabHealth',
    title: 'Needs attention',
    description: 'Unhealthy Argo CD apps and pods that are not ready',
    components: () =>
      import('./HealthWidget').then(m => ({ Content: m.HealthWidget })),
  },
});

export const homeModule = createFrontendModule({
  pluginId: 'home',
  extensions: [overviewWidget, healthWidget, appsWidget],
});
