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
  const metas = Array.from(
    document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
  );
  if (metas.length === 0) {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    meta.setAttribute('data-mabs-theme-color', 'true');
    meta.setAttribute('content', color);
    document.head.appendChild(meta);
    return;
  }
  for (const meta of metas) {
    meta.removeAttribute('media');
    meta.setAttribute('content', color);
  }
}

export function getNoFlashThemeScript(): string {
  const schemeIds = JSON.stringify(COLOR_SCHEMES.map((s) => s.id));
  const schemeCanvasMap = JSON.stringify(
    Object.fromEntries(
      COLOR_SCHEMES.map((s) => [
        s.id,
        { light: s.preview.light.canvas, dark: s.preview.dark.canvas },
      ]),
    ),
  );
  const borderIds = JSON.stringify(ALL_BORDER_STYLES.map((b) => b.style));
  const bgIds = JSON.stringify(ALL_BACKGROUND_STYLES.map((b) => b.style));
  return `(function(){try{var k='${THEME_STORAGE_KEY}';var s=window.localStorage.getItem(k);var m=s==='light'||s==='dark'?s:'system';var d=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;var r=m==='system'?(d?'dark':'light'):m;var el=document.documentElement;el.classList.toggle('dark',r==='dark');el.style.colorScheme=r;var cs=window.localStorage.getItem('${COLOR_SCHEME_STORAGE_KEY}');var activeCs=(cs&&${schemeIds}.indexOf(cs)!==-1)?cs:'wisteria';if(cs&&${schemeIds}.indexOf(cs)!==-1){el.dataset.colorScheme=cs;}var bs=window.localStorage.getItem('${BORDER_STYLE_STORAGE_KEY}');if(bs&&${borderIds}.indexOf(bs)!==-1){el.dataset.borderTheme=bs;}var ls=window.localStorage.getItem('${LAYOUT_STYLE_STORAGE_KEY}');el.dataset.layoutStyle=ls==='classic'?'classic':'bento';var bg=window.localStorage.getItem('${BACKGROUND_STYLE_STORAGE_KEY}');if(bg&&${bgIds}.indexOf(bg)!==-1){el.dataset.backgroundStyle=bg;}var cm=${schemeCanvasMap};var col=(cm[activeCs]&&cm[activeCs][r])||'#F3F1FA';var metas=document.head?document.head.querySelectorAll('meta[name="theme-color"]'):[];if(metas.length>0){for(var i=0;i<metas.length;i++){metas[i].removeAttribute('media');metas[i].setAttribute('content',col);}}else if(document.head){var mt=document.createElement('meta');mt.setAttribute('name','theme-color');mt.setAttribute('data-mabs-theme-color','true');mt.setAttribute('content',col);document.head.appendChild(mt);}}catch(e){}})();`;
}
