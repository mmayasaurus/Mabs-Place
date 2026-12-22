import type { PersonKey } from '@/lib/household/partner-contact';
import type { BoxBorderStyle } from '@/lib/types/domain';

export const BORDER_STYLE_STORAGE_KEY = 'mabs-border-style';

export interface BorderStyleDefinition {
  style: BoxBorderStyle;
  label: string;
  description: string;
}

export const ALL_BORDER_STYLES: readonly BorderStyleDefinition[] = [
  {
    style: 'vines',
    label: 'Twisted Vines',
    description: 'Braided woodland vines, mossy leaves & blossoms',
  },
  {
    style: 'nails',
    label: 'Forged Nails',
    description: 'Twisted metalworked iron nails & rosehead caps',
  },
  {
    style: 'ferns',
    label: 'Moss & Ferns',
    description: 'Lush fern fronds, mossy pads & wild blueberries',
  },
  {
    style: 'constellations',
    label: 'Celestial Stars',
    description: 'Golden threads, twinkling stars & crescent moons',
  },
  {
    style: 'yarn',
    label: 'Braided Yarn',
    description: 'Hand-spun lilac & chambray yarn with button corners',
  },
  {
    style: 'clean',
    label: 'Clean Hairline',
    description: 'Crisp 1px edge — zero frame width for maximum screen space',
  },
  {
    style: 'waves',
    label: 'Ocean Waves',
    description: 'Layered sea-glass wave bands with rounded corners',
  },
  {
    style: 'stitches',
    label: 'Hand-Stitched',
    description: 'Running thread border inspired by sewn binding',
  },
  {
    style: 'double',
    label: 'Double Frame',
    description: 'Two parallel hairline rules for a sharp editorial look',
  },
  {
    style: 'glow',
    label: 'Soft Aura',
    description: 'Subtle tinted accent ring with minimal width',
  },
];

const BORDER_STYLE_SET = new Set<string>(
  ALL_BORDER_STYLES.map((entry) => entry.style)
);

export function getDefaultBorderStyle(personKey: PersonKey): BoxBorderStyle {
  return personKey === 'sheridan' ? 'nails' : 'vines';
}

export function parseBorderStyle(value: unknown): BoxBorderStyle | null {
  if (typeof value === 'string' && BORDER_STYLE_SET.has(value)) {
    return value as BoxBorderStyle;
  }
  return null;
}

export function resolveBorderStyle(
  saved: unknown,
  personKey: PersonKey
): BoxBorderStyle {
  return parseBorderStyle(saved) ?? getDefaultBorderStyle(personKey);
}

export function getBorderStyleLabel(style: BoxBorderStyle): string {
  return (
    ALL_BORDER_STYLES.find((entry) => entry.style === style)?.label ??
    'Twisted Vines'
  );
}
