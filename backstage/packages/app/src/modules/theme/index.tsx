import { createFrontendModule } from '@backstage/frontend-plugin-api';
import {
  IconBundleBlueprint,
  ThemeBlueprint,
} from '@backstage/plugin-app-react';
import { UnifiedThemeProvider } from '@backstage/theme';
import DarkIcon from '@material-ui/icons/Brightness2';
import LightIcon from '@material-ui/icons/WbSunny';
import { logos } from '../../icons';
import { darkTheme, lightTheme } from './themes';
import './theme.css';

// Same names as the built-in themes, so these replace them.
const dark = ThemeBlueprint.make({
  name: 'dark',
  params: {
    theme: {
      id: 'dark',
      title: 'Dark',
      variant: 'dark',
      icon: <DarkIcon />,
      Provider: ({ children }) => (
        <UnifiedThemeProvider theme={darkTheme} themeName="home-lab-dark">
          {children}
        </UnifiedThemeProvider>
      ),
    },
  },
});

const light = ThemeBlueprint.make({
  name: 'light',
  params: {
    theme: {
      id: 'light',
      title: 'Light',
      variant: 'light',
      icon: <LightIcon />,
      Provider: ({ children }) => (
        <UnifiedThemeProvider theme={lightTheme} themeName="home-lab-light">
          {children}
        </UnifiedThemeProvider>
      ),
    },
  },
});

/** Logos for the toolkit in app-config.yaml, as "logo-<name>". */
const logoIcons = IconBundleBlueprint.make({
  name: 'logos',
  params: {
    icons: Object.fromEntries(
      Object.entries(logos).map(([name, src]) => [
        `logo-${name}`,
        <img key={name} src={src} alt="" width={30} height={30} />,
      ]),
    ),
  },
});

export const themeModule = createFrontendModule({
  pluginId: 'app',
  extensions: [dark, light, logoIcons],
});
