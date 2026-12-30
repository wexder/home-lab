import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { HomePageWidgetBlueprint } from '@backstage/plugin-home-react/alpha';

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

export const homeModule = createFrontendModule({
  pluginId: 'home',
  extensions: [appsWidget],
});
