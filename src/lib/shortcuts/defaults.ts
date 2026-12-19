export interface ShortcutRow {
  id: string;
  slug: string | null;
  label: string;
  url_template: string;
  icon: string;
  color: string;
  category: string;
  sort_order: number;
  is_default: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DefaultShortcut {
  slug: string;
  label: string;
  url_template: string;
  icon: string;
  color: string;
  category: string;
  sort_order: number;
  is_default: true;
}

export interface PartnerPaymentHandles {
  cashapp?: string | null;
  paypal?: string | null;
}

export const CASH_APP_FALLBACK_URL = 'https://cash.app';
export const PAYPAL_FALLBACK_URL = 'https://www.paypal.com';

export const SHORTCUT_CATEGORIES = [
  { value: 'payments', label: 'Payments' },
  { value: 'groceries', label: 'Groceries' },
  { value: 'transit', label: 'Transit' },
  { value: 'food', label: 'Food' },
  { value: 'location', label: 'Location' },
  { value: 'general', label: 'General' },
] as const;

export const SHORTCUT_COLOR_SWATCHES = [
  '#5F8575',
  '#F2A7B5',
  '#A8B44A',
  '#00D632',
  '#0070BA',
  '#43B02A',
  '#3A3540',
  '#FF00BF',
  '#06C167',
  '#FF3008',
] as const;

const ALLOWED_SHORTCUT_PROTOCOLS = new Set([
  'https:',
  'http:',
  'findmy:',
  'uber:',
  'lyft:',
  'tel:',
  'facetime:',
  'facetime-audio:',
  'cashme:',
  'doordash:',
  'ubereats:',
]);

export const DEFAULT_SHORTCUTS: readonly DefaultShortcut[] = [
  {
    slug: 'cash-app',
    label: 'Cash App',
    url_template: 'https://cash.app/${cashapp}',
    icon: 'dollar-sign',
    color: '#00D632',
    category: 'payments',
    sort_order: 1,
    is_default: true,
  },
  {
    slug: 'paypal',
    label: 'PayPal',
    url_template: 'https://www.paypal.com/paypalme/{paypal}',
    icon: 'wallet',
    color: '#0070BA',
    category: 'payments',
    sort_order: 2,
    is_default: true,
  },
  {
    slug: 'instacart',
    label: 'Instacart',
    url_template: 'https://www.instacart.com/',
    icon: 'shopping-cart',
    color: '#43B02A',
    category: 'groceries',
    sort_order: 3,
    is_default: true,
  },
  {
    slug: 'uber',
    label: 'Uber',
    url_template: 'uber://',
    icon: 'car',
    color: '#3A3540',
    category: 'transit',
    sort_order: 4,
    is_default: true,
  },
  {
    slug: 'lyft',
    label: 'Lyft',
    url_template: 'lyft://',
    icon: 'car-front',
    color: '#FF00BF',
    category: 'transit',
    sort_order: 5,
    is_default: true,
  },
  {
    slug: 'uber-eats',
    label: 'Uber Eats',
    url_template: 'ubereats://',
    icon: 'utensils',
    color: '#06C167',
    category: 'food',
    sort_order: 6,
    is_default: true,
  },
  {
    slug: 'doordash',
    label: 'DoorDash',
    url_template: 'doordash://',
    icon: 'bike',
    color: '#FF3008',
    category: 'food',
    sort_order: 7,
    is_default: true,
  },
  {
    slug: 'apple-find-my',
    label: 'Apple Find My',
    url_template: 'findmy://',
    icon: 'map-pin',
    color: '#5F8575',
    category: 'location',
    sort_order: 8,
    is_default: true,
  },
];

export function isSafeShortcutUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (/[\s\u0000-\u001f\u007f]/.test(trimmed)) return false;

  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
  if (!schemeMatch) return false;

  const protocol = `${schemeMatch[1].toLowerCase()}:`;
  if (!ALLOWED_SHORTCUT_PROTOCOLS.has(protocol)) return false;

  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_SHORTCUT_PROTOCOLS.has(parsed.protocol)) return false;
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.hostname.length > 0;
    }
    return true;
  } catch {
    return false;
  }
}

export function isHttpShortcutUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

function sanitizeCashAppHandle(raw?: string | null): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;

  const urlPrefixMatch = /^(?:https?:\/\/)?(?:www\.)?cash\.app\/(.*)$/i.exec(
    value
  );
  if (urlPrefixMatch) {
    value = urlPrefixMatch[1].split(/[?#]/)[0] ?? '';
  }

  value = value.replace(/\s+/g, '').replace(/^\/+|\/+$/g, '').replace(/^\$+/, '');
  if (!value) return null;
  return encodeURIComponent(value);
}

function sanitizePayPalHandle(raw?: string | null): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;

  const urlPrefixMatch =
    /^(?:https?:\/\/)?(?:www\.)?(?:paypal\.me|paypal\.com\/paypalme)\/(.*)$/i.exec(
      value
    );
  if (urlPrefixMatch) {
    value = urlPrefixMatch[1].split(/[?#]/)[0] ?? '';
  }

  value = value.replace(/\s+/g, '').replace(/^\/+|\/+$/g, '').replace(/^@+/, '');
  if (!value) return null;
  return encodeURIComponent(value);
}

export function resolveShortcutUrl(
  template: string,
  partnerHandles: PartnerPaymentHandles = {}
): string {
  const trimmed = template.trim();
  if (!isSafeShortcutUrl(trimmed)) return '#';

  let resolved = trimmed;

  if (resolved.includes('${cashapp}') || resolved.includes('{cashapp}')) {
    const encoded = sanitizeCashAppHandle(partnerHandles.cashapp);
    if (!encoded) {
      if (/^https?:\/\/(?:www\.)?cash\.app(?:\/|$)/i.test(resolved)) {
        return CASH_APP_FALLBACK_URL;
      }
      resolved = resolved.replaceAll('${cashapp}', '').replaceAll('{cashapp}', '');
    } else {
      resolved = resolved
        .replaceAll('${cashapp}', `$${encoded}`)
        .replaceAll('{cashapp}', encoded);
    }
  }

  if (resolved.includes('{paypal}')) {
    const encoded = sanitizePayPalHandle(partnerHandles.paypal);
    if (!encoded) {
      if (
        /^https?:\/\/(?:www\.)?(?:paypal\.com|paypal\.me)(?:\/|$)/i.test(resolved)
      ) {
        return PAYPAL_FALLBACK_URL;
      }
      resolved = resolved.replaceAll('{paypal}', '');
    } else {
      resolved = resolved.replaceAll('{paypal}', encoded);
    }
  }

  return isSafeShortcutUrl(resolved) ? resolved : '#';
}

export function getContrastIconColor(color: string): string {
  const match = /^#([0-9a-fA-F]{6})$/.exec(color.trim());
  if (!match) return '#FFFFFF';
  const hex = match[1];
  const channels = [0, 2, 4].map((offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance =
    0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance > 0.2 ? '#1C1920' : '#FFFFFF';
}
