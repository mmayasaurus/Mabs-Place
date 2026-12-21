import { BORDER_STYLE_STORAGE_KEY } from '@/lib/border-style';
import {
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
  return `(function(){try{var k='${THEME_STORAGE_KEY}';var s=window.localStorage.getItem(k);var m=s==='light'||s==='dark'?s:'system';var d=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;var r=m==='system'?(d?'dark':'light'):m;var el=document.documentElement;el.classList.toggle('dark',r==='dark');el.style.colorScheme=r;var cs=window.localStorage.getItem('${COLOR_SCHEME_STORAGE_KEY}');if(cs==='wisteria'||cs==='moss'||cs==='iron'||cs==='starlight'||cs==='yarn'){el.dataset.colorScheme=cs;}var bs=window.localStorage.getItem('${BORDER_STYLE_STORAGE_KEY}');if(bs==='vines'||bs==='nails'||bs==='ferns'||bs==='constellations'||bs==='yarn'||bs==='clean'){el.dataset.borderTheme=bs;}var ls=window.localStorage.getItem('${LAYOUT_STYLE_STORAGE_KEY}');el.dataset.layoutStyle=ls==='classic'?'classic':'bento';}catch(e){}})();`;
}
