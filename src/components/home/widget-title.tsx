'use client';

import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from 'react';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface WidgetTitleProps {
  as?: 'h2' | 'h3' | 'p' | 'span';
  id?: string;
  className?: string;
  minFontSizePx?: number;
  children: ReactNode;
}

export const WidgetTitle = memo(function WidgetTitle({
  as = 'h3',
  id,
  className = '',
  minFontSizePx = 8,
  children,
}: WidgetTitleProps) {
  const ref = useRef<HTMLElement | null>(null);
  const lastWidthRef = useRef<number>(-1);
  const lastSigRef = useRef<string>('');

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    let cancelled = false;

    const fit = (force: boolean) => {
      if (cancelled || !ref.current) return;
      const node = ref.current;
      const sig = `${node.textContent ?? ''}|${className}|${minFontSizePx}`;
      const currentWidth = node.clientWidth;

      if (
        !force &&
        currentWidth === lastWidthRef.current &&
        sig === lastSigRef.current
      ) {
        return;
      }

      if (currentWidth <= 0) return;

      lastWidthRef.current = currentWidth;
      lastSigRef.current = sig;

      // Fast path: if text already fits with no custom font size applied, skip style writes.
      if (!node.style.fontSize && node.scrollWidth <= currentWidth + 0.5) {
        return;
      }

      node.style.fontSize = '';
      node.style.whiteSpace = 'nowrap';
      node.style.lineHeight = '';
      node.style.overflowWrap = '';

      const available = node.clientWidth;
      if (available <= 0 || node.scrollWidth <= available + 0.5) {
        return;
      }

      const naturalPx = parseFloat(window.getComputedStyle(node).fontSize) || 14;
      const minPx = Math.min(minFontSizePx, naturalPx);

      // Binary search in 4 steps at 0.5px precision instead of up to 16 layout thrashing steps.
      let low = minPx;
      let high = naturalPx;
      let best = minPx;

      const estimate = Math.max(
        minPx,
        Math.min(
          naturalPx,
          Math.floor(((naturalPx * available) / node.scrollWidth) * 2) / 2
        )
      );
      node.style.fontSize = `${estimate}px`;
      if (node.scrollWidth <= available + 0.5) {
        best = estimate;
        low = estimate;
      } else {
        high = estimate;
      }

      for (let i = 0; i < 4 && high - low > 0.5; i += 1) {
        const mid = Math.round(((low + high) / 2) * 2) / 2;
        if (mid === low || mid === high) break;
        node.style.fontSize = `${mid}px`;
        if (node.scrollWidth <= available + 0.5) {
          best = mid;
          low = mid;
        } else {
          high = mid;
        }
      }

      node.style.fontSize = `${best}px`;

      if (node.scrollWidth > node.clientWidth + 0.5) {
        node.style.whiteSpace = 'normal';
        node.style.lineHeight = '1.15';
        node.style.overflowWrap = 'break-word';
      }
    };

    fit(true);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        fit(false);
      });
      observer.observe(el);
    }

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready
        .then(() => {
          if (!cancelled) fit(true);
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [children, className, minFontSizePx]);

  const Tag = as;

  return (
    <Tag
      ref={ref as never}
      id={id}
      className={`block min-w-0 w-full whitespace-nowrap overflow-hidden ${className}`}
    >
      {children}
    </Tag>
  );
});
