import {
  createUnifiedTheme,
  genPageTheme,
  palettes,
  shapes,
} from '@backstage/theme';

type Colors = {
  background: string;
  paper: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
};

/** The same as --bui-font-regular in theme.css. */
const FONT =
  "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif";

const NAVIGATION = {
  background: '#0a101c',
  indicator: '#2dd4bf',
  color: '#a9b6cb',
  selectedColor: '#ffffff',
  navItem: { hoverBackground: '#17223a' },
  submenu: { background: '#111a2c' },
};

const header = genPageTheme({
  colors: ['#0f766e', '#1e3a8a'],
  shape: shapes.wave,
});

function makeTheme(mode: 'light' | 'dark', c: Colors) {
  return createUnifiedTheme({
    fontFamily: FONT,
    palette: {
      ...palettes[mode],
      primary: { main: c.accent, contrastText: c.accentText },
      secondary: { main: c.accent, contrastText: c.accentText },
      background: { default: c.background, paper: c.paper },
      text: { primary: c.text, secondary: c.muted },
      divider: c.border,
      link: c.accent,
      linkHover: c.accent,
      navigation: NAVIGATION,
    },
    defaultPageTheme: 'home',
    // The same header everywhere, in place of a color per kind of page.
    pageTheme: Object.fromEntries(
      [
        'home',
        'documentation',
        'tool',
        'service',
        'website',
        'library',
        'other',
        'app',
        'apis',
      ].map(page => [page, header]),
    ),
    components: {
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: 'none' },
          rounded: { borderRadius: 12 },
          elevation1: {
            boxShadow: 'none',
            border: `1px solid ${c.border}`,
          },
        },
      },
      MuiCardHeader: {
        styleOverrides: {
          root: { padding: '14px 18px' },
          title: { fontSize: '1.1rem' },
        },
      },
      MuiButton: {
        styleOverrides: { root: { borderRadius: 8, textTransform: 'none' } },
      },
      MuiChip: { styleOverrides: { root: { borderRadius: 8 } } },
      MuiTableRow: {
        styleOverrides: {
          root: { '&:nth-of-type(odd)': { backgroundColor: 'transparent' } },
        },
      },
    },
  });
}

export const darkTheme = makeTheme('dark', {
  background: '#0b1220',
  paper: '#141d2f',
  border: '#26334f',
  text: '#e6edf7',
  muted: '#9aa8bf',
  accent: '#2dd4bf',
  accentText: '#04221e',
});

export const lightTheme = makeTheme('light', {
  background: '#f3f6fb',
  paper: '#ffffff',
  border: '#dbe3ee',
  text: '#0f1b2d',
  muted: '#55647c',
  accent: '#0f766e',
  accentText: '#ffffff',
});
