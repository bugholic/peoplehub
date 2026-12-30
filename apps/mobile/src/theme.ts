import { MD3DarkTheme, MD3LightTheme, configureFonts, useTheme, type MD3Theme } from 'react-native-paper';

/**
 * The web app's tokens (peoplehub/src/app/globals.css) as sRGB hex. The web's translucent "glass" fills are
 * flattened over its phone canvas (dashboard/mobile-home.tsx: #f8f9fc / #0b0c11), because a blur per card is
 * too slow in Android lists. Status colours are Tailwind's emerald / amber / rose / sky / violet, as in the web Badge.
 */
export const palette = {
  light: {
    canvas: '#f8f9fc',
    surface: '#fcfdfe', // --card
    surface2: '#edf5fa', // --muted
    line: '#dfe9f0', // --border
    ink: '#0f111a', // --foreground
    ink2: '#454858',
    ink3: '#656878', // --muted-foreground
    brand: '#007fc8', // --primary
    brandHover: '#008cd6', // --ring
    brandSoft: '#dcf3fe', // --accent
    brandInk: '#3b30b6', // --accent-foreground
    onBrand: '#ffffff',
    night: '#131428', // --night
    night2: '#1e2030',
    marigold: '#f9b73f', // --marigold
    good: '#047857',
    goodSoft: '#ecfdf5',
    goodLine: '#c1e6da',
    warn: '#b45309',
    warnSoft: '#fffbeb',
    warnLine: '#f3dcc0',
    bad: '#be123c',
    badSoft: '#fff1f2',
    badLine: '#f8c9d4',
    info: '#0369a1',
    infoSoft: '#f0f9ff',
    infoLine: '#c0e0f0',
    violet: '#6d28d9',
    violetSoft: '#f5f3ff',
    violetLine: '#dccbfa',
  },
  dark: {
    canvas: '#0b0c11',
    surface: '#222e3d',
    surface2: '#314050',
    line: '#414b58',
    ink: '#f2f3f7',
    ink2: '#d3dae3',
    ink3: '#b8c6d4',
    brand: '#008cdf',
    brandHover: '#26a1ec',
    brandSoft: '#374b61',
    brandInk: '#d1e7ff',
    onBrand: '#ffffff',
    night: '#001024',
    night2: '#13213a',
    marigold: '#f9b73f',
    good: '#6ee7b7',
    goodSoft: '#23413f',
    goodLine: '#275c5a',
    warn: '#fcd34d',
    warnSoft: '#383c3a',
    warnLine: '#575337',
    bad: '#fda4af',
    badSoft: '#373444',
    badLine: '#583d50',
    info: '#7dd3fc',
    infoSoft: '#243d50',
    infoLine: '#29506c',
    violet: '#c4b5fd',
    violetSoft: '#2f3a50',
    violetLine: '#465176',
  },
} as const;

export type AppColors = { [K in keyof (typeof palette)['light']]: string };

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  xxxl: 36,
} as const;

/** The web's phone layout squares everything off at 4px; only pills and avatars are round. */
export const radius = {
  sm: 4,
  md: 4,
  lg: 4,
  xl: 4,
  pill: 999,
} as const;

const fonts = configureFonts({
  config: {
    displayLarge: { fontFamily: 'GoogleSans_700Bold' },
    displayMedium: { fontFamily: 'GoogleSans_700Bold' },
    displaySmall: { fontFamily: 'GoogleSans_600SemiBold' },
    headlineLarge: { fontFamily: 'GoogleSans_700Bold' },
    headlineMedium: { fontFamily: 'GoogleSans_600SemiBold' },
    headlineSmall: { fontFamily: 'GoogleSans_600SemiBold' },
    titleLarge: { fontFamily: 'GoogleSans_600SemiBold' },
    titleMedium: { fontFamily: 'GoogleSans_600SemiBold' },
    titleSmall: { fontFamily: 'GoogleSans_600SemiBold' },
    labelLarge: { fontFamily: 'GoogleSans_600SemiBold' },
    labelMedium: { fontFamily: 'GoogleSans_500Medium' },
    labelSmall: { fontFamily: 'GoogleSans_500Medium' },
    bodyLarge: { fontFamily: 'GoogleSans_400Regular' },
    bodyMedium: { fontFamily: 'GoogleSans_400Regular' },
    bodySmall: { fontFamily: 'GoogleSans_400Regular' },
  },
});

function buildTheme(dark: boolean): MD3Theme {
  const base = dark ? MD3DarkTheme : MD3LightTheme;
  const c = dark ? palette.dark : palette.light;

  return {
    ...base,
    roundness: 1,
    fonts,
    colors: {
      ...base.colors,
      primary: c.brand,
      onPrimary: c.onBrand,
      primaryContainer: c.brandSoft,
      onPrimaryContainer: c.brandInk,
      secondary: c.brand,
      onSecondary: c.onBrand,
      secondaryContainer: c.brandSoft,
      onSecondaryContainer: c.brandInk,
      tertiary: c.good,
      onTertiary: dark ? '#0b0c11' : '#ffffff',
      tertiaryContainer: c.goodSoft,
      onTertiaryContainer: c.good,
      error: dark ? '#ff6467' : '#e7000b',
      errorContainer: c.badSoft,
      onErrorContainer: c.bad,
      background: c.canvas,
      onBackground: c.ink,
      surface: c.surface,
      onSurface: c.ink,
      surfaceVariant: c.surface2,
      onSurfaceVariant: c.ink2,
      surfaceDisabled: dark ? 'rgba(242,243,247,0.12)' : 'rgba(15,17,26,0.12)',
      onSurfaceDisabled: dark ? 'rgba(242,243,247,0.38)' : 'rgba(15,17,26,0.38)',
      outline: c.line,
      outlineVariant: c.line,
      inverseSurface: c.night,
      inverseOnSurface: c.canvas,
      inversePrimary: c.brandHover,
      elevation: {
        ...base.colors.elevation,
        level0: 'transparent',
        level1: c.surface,
        level2: c.surface2,
        level3: c.surface2,
        level4: c.surface2,
        level5: c.surface2,
      },
    },
  };
}

export const lightTheme = buildTheme(false);
export const darkTheme = buildTheme(true);

export function useAppColors(): AppColors {
  const theme = useTheme();
  return theme.dark ? palette.dark : palette.light;
}
