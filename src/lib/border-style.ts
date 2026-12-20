import type { PersonKey } from '@/lib/household/partner-contact';
import type { BoxBorderStyle } from '@/lib/types/domain';

export function getDefaultBorderStyle(personKey: PersonKey): BoxBorderStyle {
  return personKey === 'sheridan' ? 'nails' : 'vines';
}

export function parseBorderStyle(value: unknown): BoxBorderStyle | null {
  if (value === 'vines' || value === 'nails') {
    return value;
  }
  return null;
}

export function resolveBorderStyle(
  saved: unknown,
  personKey: PersonKey
): BoxBorderStyle {
  return parseBorderStyle(saved) ?? getDefaultBorderStyle(personKey);
}
