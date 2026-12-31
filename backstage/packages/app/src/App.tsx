import { createApp } from '@backstage/frontend-defaults';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import argocdPlugin, {
  argocdTranslationsModule,
} from '@backstage-community/plugin-argocd';
import { appCardModule, appsPlugin } from './modules/apps';
import { navModule } from './modules/nav';
import { infraPlugin } from './modules/infra';
import { homeModule } from './modules/home';
import { signInModule } from './modules/signIn';
import { themeModule } from './modules/theme';

export default createApp({
  features: [
    catalogPlugin,
    argocdPlugin,
    argocdTranslationsModule,
    appsPlugin,
    appCardModule,
    infraPlugin,
    navModule,
    homeModule,
    signInModule,
    themeModule,
  ],
});
