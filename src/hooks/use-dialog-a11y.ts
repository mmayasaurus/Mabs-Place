'use client';

import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

let activeScrollLockCount = 0;
let previousBodyOverflow: string | null = null;
const activeDialogStack: symbol[] = [];

function lockBodyScroll(): void {
  if (typeof document === 'undefined') return;
  if (activeScrollLockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  activeScrollLockCount += 1;
}

function unlockBodyScroll(): void {
  if (typeof document === 'undefined') return;
  activeScrollLockCount = Math.max(0, activeScrollLockCount - 1);
  if (activeScrollLockCount === 0) {
    document.body.style.overflow = previousBodyOverflow ?? '';
    previousBodyOverflow = null;
  }
}

function isProbablyVisibleFocusable(el: HTMLElement): boolean {
  if (el.getAttribute('aria-hidden') === 'true') return false;
  if (el.tabIndex < 0) return false;
  if (el.hidden) return false;
  if (typeof el.getClientRects === 'function' && el.getClientRects().length === 0) {
    // JSDOM returns empty rects for all elements; only treat as hidden if style explicitly hides it.
    if (typeof window !== 'undefined') {
      const style = el.style;
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }
    }
  }
  return true;
}

function findFirstFocusable(container: HTMLElement): HTMLElement | null {
  const candidates = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  for (let i = 0; i < candidates.length; i += 1) {
    const el = candidates[i];
    if (isProbablyVisibleFocusable(el)) return el;
  }
  return null;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  );
  return candidates.filter(isProbablyVisibleFocusable);
}

export interface UseDialogA11yOptions {
  open: boolean;
  onClose: () => void;
  containerRef: RefObject<HTMLElement | null>;
}

/**
 * Adds Escape-to-close (topmost dialog only), Tab focus trapping, focus
 * restoration, and ref-counted body scroll locking for accessible dialogs,
 * sheets, and lightboxes.
 */
export function useDialogA11y({
  open,
  onClose,
  containerRef,
}: UseDialogA11yOptions): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;

    const dialogToken = Symbol('dialog');
    activeDialogStack.push(dialogToken);

    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    lockBodyScroll();

    const container = containerRef.current;
    if (container && !container.contains(document.activeElement)) {
      const target = findFirstFocusable(container) ?? container;
      if (target === container && !container.hasAttribute('tabindex')) {
        container.setAttribute('tabindex', '-1');
      }
      target.focus({ preventScroll: true });
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (activeDialogStack[activeDialogStack.length - 1] !== dialogToken) {
        return;
      }

      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') return;
      const activeContainer = containerRef.current;
      if (!activeContainer) return;

      const focusables = getFocusableElements(activeContainer);
      if (focusables.length === 0) {
        event.preventDefault();
        activeContainer.focus({ preventScroll: true });
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement;

      if (event.shiftKey) {
        if (current === first || !activeContainer.contains(current)) {
          event.preventDefault();
          last.focus();
        }
      } else if (current === last || !activeContainer.contains(current)) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      const stackIdx = activeDialogStack.lastIndexOf(dialogToken);
      if (stackIdx !== -1) {
        activeDialogStack.splice(stackIdx, 1);
      }
      unlockBodyScroll();
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [open, containerRef]);
}
