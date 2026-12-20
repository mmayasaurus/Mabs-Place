import { COLOR_SCHEME_STORAGE_KEY } from '@/lib/color-schemes';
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

export function getNoFlashThemeScript(): string {
  return `(function(){try{var k='${THEME_STORAGE_KEY}';var s=window.localStorage.getItem(k);var m=s==='light'||s==='dark'?s:'system';var d=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;var r=m==='system'?(d?'dark':'light'):m;var el=document.documentElement;el.classList.toggle('dark',r==='dark');el.style.colorScheme=r;var cs=window.localStorage.getItem('${COLOR_SCHEME_STORAGE_KEY}');if(cs==='wisteria'||cs==='moss'||cs==='iron'||cs==='starlight'||cs==='yarn'){el.dataset.colorScheme=cs;}}catch(e){}})();`;
}
