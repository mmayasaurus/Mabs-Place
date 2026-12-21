import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ToastProvider, useToast } from '@/components/ui/toast-provider';
import { Pin, Star } from '@/components/icons';
import { syncMetaThemeColor } from '@/lib/theme';
import { getColorSchemeById } from '@/lib/color-schemes';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    auth: { signInWithOAuth: vi.fn() },
  }),
}));

import LoginPage from '@/app/login/page';

function ToastTrigger() {
  const { showToast } = useToast();
  return (
    <button
      type="button"
      onClick={() =>
        showToast({
          message: 'Logged Fed for Mabel',
          tone: 'success',
          action: {
            label: 'Undo',
            onClick: () => {
              const marker = document.createElement('span');
              marker.setAttribute('data-testid', 'undo-fired');
              document.body.appendChild(marker);
            },
          },
        })
      }
    >
      Trigger toast
    </button>
  );
}

describe('Wave B UX & a11y primitives', () => {
  it('ConfirmDialog renders alertdialog, cancels on Escape, and confirms on click', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmDialog
        open
        title="Delete event?"
        description="This removes it permanently."
        confirmLabel="Delete"
        tone="danger"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    expect(screen.getByRole('alertdialog')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('ToastProvider renders toast notifications and executes Undo action', () => {
    render(
      <ToastProvider>
        <ToastTrigger />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger toast' }));
    expect(screen.getByText('Logged Fed for Mabel')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(document.querySelector('[data-testid="undo-fired"]')).toBeTruthy();
    expect(screen.queryByText('Logged Fed for Mabel')).toBeNull();
  });

  it('Star and Pin support unfilled outline variants while keeping filled defaults', () => {
    const { container } = render(
      <div>
        <Star data-testid="star-filled" />
        <Star data-testid="star-outline" filled={false} />
        <Pin data-testid="pin-filled" />
        <Pin data-testid="pin-outline" filled={false} />
      </div>
    );

    const starFilledPath = container.querySelector('[data-testid="star-filled"] path');
    const starOutlinePath = container.querySelector('[data-testid="star-outline"] path');
    expect(starFilledPath?.getAttribute('fill')).not.toBe('none');
    expect(starOutlinePath?.getAttribute('fill')).toBe('none');

    const pinFilledPaths = container.querySelectorAll('[data-testid="pin-filled"] path');
    const pinOutlinePaths = container.querySelectorAll('[data-testid="pin-outline"] path');
    expect(pinFilledPaths[1]?.getAttribute('fill')).not.toBe('none');
    expect(pinOutlinePaths[1]?.getAttribute('fill')).toBe('none');
  });

  it('syncMetaThemeColor updates meta[name="theme-color"] for light and dark schemes', () => {
    document.head.querySelectorAll('meta[name="theme-color"]').forEach((el) => el.remove());

    syncMetaThemeColor('moss', 'light');
    const meta = document.head.querySelector('meta[name="theme-color"]');
    expect(meta?.getAttribute('content')).toBe(
      getColorSchemeById('moss').preview.light.canvas
    );

    syncMetaThemeColor('starlight', 'dark');
    expect(meta?.getAttribute('content')).toBe(
      getColorSchemeById('starlight').preview.dark.canvas
    );
  });

  it('LoginPage links to /privacy and /terms', () => {
    render(<LoginPage />);
    const privacyLink = screen.getByRole('link', { name: 'Privacy Policy' });
    const termsLink = screen.getByRole('link', { name: 'Terms of Service' });
    expect(privacyLink.getAttribute('href')).toBe('/privacy');
    expect(termsLink.getAttribute('href')).toBe('/terms');
  });
});
