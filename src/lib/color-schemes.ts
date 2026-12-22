import type { PersonKey } from '@/lib/household/partner-contact';
import type { BoxBorderStyle, ColorSchemeId } from '@/lib/types/domain';

export const COLOR_SCHEME_STORAGE_KEY = 'mabs-color-scheme';

export interface ColorSchemePreviewTokens {
  canvas: string;
  surface: string;
  accent: string;
  accentSoft: string;
  secondary: string;
  moss: string;
  ink: string;
}

export interface ColorSchemeDefinition {
  id: ColorSchemeId;
  name: string;
  tagline: string;
  defaultBorder: BoxBorderStyle;
  preview: {
    light: ColorSchemePreviewTokens;
    dark: ColorSchemePreviewTokens;
  };
}

export const COLOR_SCHEMES: readonly ColorSchemeDefinition[] = [
  {
    id: 'wisteria',
    name: 'Wisteria & Mist',
    tagline: 'Soft lavender-blue days & midnight iris nights',
    defaultBorder: 'vines',
    preview: {
      light: {
        canvas: '#F3F1FA',
        surface: '#FFFFFF',
        accent: '#6374B8',
        accentSoft: '#E1E5F7',
        secondary: '#C88AD8',
        moss: '#52876C',
        ink: '#2D293B',
      },
      dark: {
        canvas: '#161522',
        surface: '#211F33',
        accent: '#8FA4E8',
        accentSoft: '#2E3152',
        secondary: '#C792EA',
        moss: '#68A883',
        ink: '#F1EFFA',
      },
    },
  },
  {
    id: 'moss',
    name: 'Mossy Hollow',
    tagline: 'Misty woodland greens & cool stream blues',
    defaultBorder: 'ferns',
    preview: {
      light: {
        canvas: '#EEF4F3',
        surface: '#FBFEFD',
        accent: '#437860',
        accentSoft: '#D5E9E0',
        secondary: '#6D93B8',
        moss: '#5A8E62',
        ink: '#22312C',
      },
      dark: {
        canvas: '#131B19',
        surface: '#1C2724',
        accent: '#72B495',
        accentSoft: '#253D34',
        secondary: '#88B3D9',
        moss: '#6CA876',
        ink: '#EAF3F0',
      },
    },
  },
  {
    id: 'iron',
    name: 'Forged Dusk',
    tagline: 'Cool slate blue, brushed steel & twilight violet',
    defaultBorder: 'nails',
    preview: {
      light: {
        canvas: '#EFF3F8',
        surface: '#FFFFFF',
        accent: '#4B6B94',
        accentSoft: '#DCE6F2',
        secondary: '#8D7BC7',
        moss: '#4F8474',
        ink: '#242B35',
      },
      dark: {
        canvas: '#141820',
        surface: '#1E2430',
        accent: '#82A8D8',
        accentSoft: '#28364A',
        secondary: '#AE9BE6',
        moss: '#69A996',
        ink: '#EDF2F8',
      },
    },
  },
  {
    id: 'starlight',
    name: 'Starlight Indigo',
    tagline: 'Cloud-soft periwinkle skies & nebula indigo',
    defaultBorder: 'constellations',
    preview: {
      light: {
        canvas: '#EFF3FC',
        surface: '#FFFFFF',
        accent: '#4D66B8',
        accentSoft: '#DCE3F9',
        secondary: '#9F7AEA',
        moss: '#4F8B91',
        ink: '#22283F',
      },
      dark: {
        canvas: '#121629',
        surface: '#1B213B',
        accent: '#89A4F5',
        accentSoft: '#27325C',
        secondary: '#C1A0F8',
        moss: '#6DB3B8',
        ink: '#EEF1FD',
      },
    },
  },
  {
    id: 'yarn',
    name: 'Yarn & Berry',
    tagline: 'Heather lilac, chambray blue & velvet plum',
    defaultBorder: 'yarn',
    preview: {
      light: {
        canvas: '#F5EFF8',
        surface: '#FFFFFF',
        accent: '#7D5BA6',
        accentSoft: '#E8DCF5',
        secondary: '#5E8FC2',
        moss: '#568B73',
        ink: '#31253B',
      },
      dark: {
        canvas: '#1B1522',
        surface: '#271E31',
        accent: '#BA97E6',
        accentSoft: '#3A2C4D',
        secondary: '#88B5E6',
        moss: '#72AF92',
        ink: '#F4EEF9',
      },
    },
  },
  {
    id: 'tidepool',
    name: 'Tidepool',
    tagline: 'Sea-glass teal, deep harbor blue & slate nights',
    defaultBorder: 'waves',
    preview: {
      light: {
        canvas: '#EDF5F6',
        surface: '#FFFFFF',
        accent: '#2B7F8C',
        accentSoft: '#D6ECEF',
        secondary: '#5D7CC4',
        moss: '#3E8672',
        ink: '#1E3036',
      },
      dark: {
        canvas: '#111C21',
        surface: '#192930',
        accent: '#6CC4D1',
        accentSoft: '#1E3B45',
        secondary: '#8BA8F0',
        moss: '#62B39B',
        ink: '#E9F5F7',
      },
    },
  },
  {
    id: 'amethyst',
    name: 'Midnight Amethyst',
    tagline: 'Cool violet, silver quartz & smoky dusk',
    defaultBorder: 'double',
    preview: {
      light: {
        canvas: '#F2EFF9',
        surface: '#FFFFFF',
        accent: '#6D52B3',
        accentSoft: '#E3DCF5',
        secondary: '#5386B8',
        moss: '#4E8272',
        ink: '#29223B',
      },
      dark: {
        canvas: '#14111F',
        surface: '#1E1A2E',
        accent: '#B096F5',
        accentSoft: '#30284D',
        secondary: '#7DB2E8',
        moss: '#6EB09C',
        ink: '#F1EEFA',
      },
    },
  },
  {
    id: 'evergreen',
    name: 'Evergreen Pine',
    tagline: 'Crisp spruce, alpine mist & dark forest slate',
    defaultBorder: 'stitches',
    preview: {
      light: {
        canvas: '#EDF3F0',
        surface: '#FCFEFD',
        accent: '#2E6A52',
        accentSoft: '#D2E7DD',
        secondary: '#557EA6',
        moss: '#3B7D5D',
        ink: '#1D2E27',
      },
      dark: {
        canvas: '#101A16',
        surface: '#182620',
        accent: '#69B898',
        accentSoft: '#20382F',
        secondary: '#82B0DC',
        moss: '#66B88E',
        ink: '#E7F2ED',
      },
    },
  },
  {
    id: 'graphite',
    name: 'Graphite Mono',
    tagline: 'Minimal charcoal, cool pewter & crisp blue accents',
    defaultBorder: 'clean',
    preview: {
      light: {
        canvas: '#F1F3F6',
        surface: '#FFFFFF',
        accent: '#3F4B5E',
        accentSoft: '#E1E6EE',
        secondary: '#5B76A8',
        moss: '#4B7D6E',
        ink: '#1E232B',
      },
      dark: {
        canvas: '#121418',
        surface: '#1B1F26',
        accent: '#9BA8BD',
        accentSoft: '#2A303B',
        secondary: '#8BA8DE',
        moss: '#70AD9B',
        ink: '#ECEFF4',
      },
    },
  },
];

const COLOR_SCHEME_ID_SET = new Set<string>(
  COLOR_SCHEMES.map((scheme) => scheme.id)
);

export function getDefaultColorScheme(personKey: PersonKey): ColorSchemeId {
  return personKey === 'sheridan' ? 'iron' : 'wisteria';
}

export function parseColorScheme(value: unknown): ColorSchemeId | null {
  if (typeof value === 'string' && COLOR_SCHEME_ID_SET.has(value)) {
    return value as ColorSchemeId;
  }
  return null;
}

export function resolveColorScheme(
  saved: unknown,
  personKey: PersonKey
): ColorSchemeId {
  return parseColorScheme(saved) ?? getDefaultColorScheme(personKey);
}

export function getColorSchemeById(id: ColorSchemeId): ColorSchemeDefinition {
  return (
    COLOR_SCHEMES.find((scheme) => scheme.id === id) ?? COLOR_SCHEMES[0]
  );
}
