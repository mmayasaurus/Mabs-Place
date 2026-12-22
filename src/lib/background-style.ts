import type { BackgroundStyle } from '@/lib/types/domain';

export const BACKGROUND_STYLE_STORAGE_KEY = 'mabs-background-style';

export const DEFAULT_BACKGROUND_STYLE: BackgroundStyle = 'solid';

export interface BackgroundStyleDefinition {
  style: BackgroundStyle;
  label: string;
  description: string;
}

export const ALL_BACKGROUND_STYLES: readonly BackgroundStyleDefinition[] = [
  {
    style: 'solid',
    label: 'Solid Canvas',
    description: 'Clean tinted backdrop with zero texture',
  },
  {
    style: 'dots',
    label: 'Dot Grid',
    description: 'Subtle dot-matrix pattern across the page',
  },
  {
    style: 'grid',
    label: 'Graph Paper',
    description: 'Fine architectural lines matching your palette',
  },
  {
    style: 'mesh',
    label: 'Soft Gradient',
    description: 'Gentle ambient color wash from the corners',
  },
  {
    style: 'linen',
    label: 'Woven Linen',
    description: 'Light crosshatch paper texture',
  },
  {
    style: 'stripes',
    label: 'Diagonal Lines',
    description: 'Crisp low-contrast angled pinstripes',
  },
  {
    style: 'stars',
    label: 'Night Specks',
    description: 'Sparse subtle points for depth in light or dark mode',
  },
];

const BACKGROUND_STYLE_SET = new Set<string>(
  ALL_BACKGROUND_STYLES.map((entry) => entry.style)
);

export function parseBackgroundStyle(value: unknown): BackgroundStyle | null {
  if (typeof value === 'string' && BACKGROUND_STYLE_SET.has(value)) {
    return value as BackgroundStyle;
  }
  return null;
}

export function resolveBackgroundStyle(saved: unknown): BackgroundStyle {
  return parseBackgroundStyle(saved) ?? DEFAULT_BACKGROUND_STYLE;
}

export function getBackgroundStyleLabel(style: BackgroundStyle): string {
  return (
    ALL_BACKGROUND_STYLES.find((entry) => entry.style === style)?.label ??
    'Solid Canvas'
  );
}
