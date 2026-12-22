import {
  ALL_BACKGROUND_STYLES,
  BACKGROUND_STYLE_STORAGE_KEY,
} from '@/lib/background-style';
import {
  ALL_BORDER_STYLES,
  BORDER_STYLE_STORAGE_KEY,
} from '@/lib/border-style';
import {
  COLOR_SCHEMES,
  COLOR_SCHEME_STORAGE_KEY,
  getColorSchemeById,
  parseColorScheme,
} from '@/lib/color-schemes';
import { LAYOUT_STYLE_STORAGE_KEY } from '@/lib/layout-style';
import type { ThemeMode } from '@/lib/types/domain';

export const THEME_STORAGE_KEY = 'mabs-theme';

export function resolveTheme(
  mode: ThemeMode,
  systemPrefersDark: boolean,
): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') {
    return mode;
  }
  return systemPrefersDark ? 'dark' : 'light';
}

export function syncMetaThemeColor(
  colorScheme: string | undefined,
  resolvedTheme: 'light' | 'dark',
): void {
  if (typeof document === 'undefined' || !document.head) return;
  const schemeId = parseColorScheme(colorScheme) ?? 'wisteria';
  const color = getColorSchemeById(schemeId).preview[resolvedTheme].canvas;
  let meta = document.head.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', color);
}

export function getNoFlashThemeScript(): string {
  const schemeIds = JSON.stringify(COLOR_SCHEMES.map((s) => s.id));
  const borderIds = JSON.stringify(ALL_BORDER_STYLES.map((b) => b.style));
  const bgIds = JSON.stringify(ALL_BACKGROUND_STYLES.map((b) => b.style));
  return `(function(){try{var k='${THEME_STORAGE_KEY}';var s=window.localStorage.getItem(k);var m=s==='light'||s==='dark'?s:'system';var d=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;var r=m==='system'?(d?'dark':'light'):m;var el=document.documentElement;el.classList.toggle('dark',r==='dark');el.style.colorScheme=r;var cs=window.localStorage.getItem('${COLOR_SCHEME_STORAGE_KEY}');if(cs&&${schemeIds}.indexOf(cs)!==-1){el.dataset.colorScheme=cs;}var bs=window.localStorage.getItem('${BORDER_STYLE_STORAGE_KEY}');if(bs&&${borderIds}.indexOf(bs)!==-1){el.dataset.borderTheme=bs;}var ls=window.localStorage.getItem('${LAYOUT_STYLE_STORAGE_KEY}');el.dataset.layoutStyle=ls==='classic'?'classic':'bento';var bg=window.localStorage.getItem('${BACKGROUND_STYLE_STORAGE_KEY}');if(bg&&${bgIds}.indexOf(bg)!==-1){el.dataset.backgroundStyle=bg;}}catch(e){}})();`;
}
