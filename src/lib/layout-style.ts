import type { LayoutStyle } from '@/lib/types/domain';

export const LAYOUT_STYLE_STORAGE_KEY = 'mabs-layout-style';

export const DEFAULT_LAYOUT_STYLE: LayoutStyle = 'bento';

export interface LayoutStyleDefinition {
  style: LayoutStyle;
  label: string;
  description: string;
}

export const ALL_LAYOUT_STYLES: readonly LayoutStyleDefinition[] = [
  {
    style: 'bento',
    label: 'Bento & Edge-to-Edge',
    description:
      'Compact iOS-style widget grid, slim edges, hairline lists & side-scrolling rails',
  },
  {
    style: 'classic',
    label: 'Classic Boxed',
    description: 'Original framed cards and spacious layout',
  },
];

const LAYOUT_STYLE_SET = new Set<string>(
  ALL_LAYOUT_STYLES.map((entry) => entry.style)
);

export function parseLayoutStyle(value: unknown): LayoutStyle | null {
  if (typeof value === 'string' && LAYOUT_STYLE_SET.has(value)) {
    return value as LayoutStyle;
  }
  return null;
}

export function resolveLayoutStyle(saved: unknown): LayoutStyle {
  return parseLayoutStyle(saved) ?? DEFAULT_LAYOUT_STYLE;
}

export function getLayoutStyleLabel(style: LayoutStyle): string {
  return (
    ALL_LAYOUT_STYLES.find((entry) => entry.style === style)?.label ??
    'Bento & Edge-to-Edge'
  );
}
