'use client';

import {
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

export function WidgetTitle({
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

      node.style.fontSize = '';
      node.style.whiteSpace = 'nowrap';
      node.style.lineHeight = '';
      node.style.overflowWrap = '';

      const available = node.clientWidth;
      if (available <= 0) return;

      lastWidthRef.current = available;
      lastSigRef.current = sig;

      if (node.scrollWidth <= available + 0.5) {
        return;
      }

      const naturalPx = parseFloat(window.getComputedStyle(node).fontSize) || 14;
      const minPx = Math.min(minFontSizePx, naturalPx);

      let nextPx = Math.max(
        minPx,
        Math.floor(((naturalPx * available) / node.scrollWidth) * 2) / 2
      );
      node.style.fontSize = `${nextPx}px`;

      let steps = 0;
      while (
        node.scrollWidth > node.clientWidth + 0.5 &&
        nextPx > minPx &&
        steps < 16
      ) {
        nextPx = Math.max(minPx, Math.round((nextPx - 0.5) * 2) / 2);
        node.style.fontSize = `${nextPx}px`;
        steps += 1;
      }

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
      if (el.parentElement) {
        observer.observe(el.parentElement);
      }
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
}
