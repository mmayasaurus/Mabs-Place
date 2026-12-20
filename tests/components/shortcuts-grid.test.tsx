import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { ShortcutsGrid } from '@/components/shortcuts/shortcuts-grid';
import {
  DEFAULT_SHORTCUTS,
  type ShortcutRow,
} from '@/lib/shortcuts/defaults';

afterEach(() => {
  cleanup();
});

function buildInitialShortcuts(): ShortcutRow[] {
  const now = '2026-12-19T00:00:00.000Z';
  return DEFAULT_SHORTCUTS.map((shortcut, index) => ({
    ...shortcut,
    id: `shortcut-${index + 1}`,
    created_by: null,
    created_at: now,
    updated_at: now,
  }));
}

test('renders customizable shortcut grid and opens Add/Edit Shortcut controls', () => {
  render(
    <ShortcutsGrid
      initialShortcuts={buildInitialShortcuts()}
      partnerName="Sheridan"
      partnerHandles={{ cashapp: '$SheridanTag', paypal: 'SheridanPay' }}
      currentUserId="user-maya"
    />
  );

  // All 8 default launch tiles render with pre-addressed partner links
  const cashAppLink = screen.getByRole('link', { name: /cash app/i });
  const paypalLink = screen.getByRole('link', { name: /paypal/i });
  expect(cashAppLink).toHaveAttribute('href', 'https://cash.app/$SheridanTag');
  expect(paypalLink).toHaveAttribute(
    'href',
    'https://www.paypal.com/paypalme/SheridanPay'
  );
  expect(screen.getByRole('link', { name: /instacart/i })).toHaveAttribute(
    'href',
    'https://www.instacart.com/'
  );
  expect(
    screen.getByRole('link', { name: /^uber get rides$/i })
  ).toHaveAttribute('href', 'uber://');
  expect(
    screen.getByRole('link', { name: /^lyft get rides$/i })
  ).toHaveAttribute('href', 'lyft://');
  expect(
    screen.getByRole('link', { name: /^uber eats get food delivered$/i })
  ).toHaveAttribute('href', 'ubereats://');
  expect(
    screen.getByRole('link', { name: /^doordash get food delivered$/i })
  ).toHaveAttribute('href', 'doordash://');
  expect(
    screen.getByRole('link', {
      name: /^apple find my find your things & each other$/i,
    })
  ).toHaveAttribute('href', 'findmy://');

  // Open Add Shortcut modal and verify dangerous URL scheme is rejected
  fireEvent.click(screen.getByRole('button', { name: /add shortcut/i }));
  const modal = screen.getByRole('dialog');
  expect(modal).toHaveTextContent(/add shortcut/i);

  fireEvent.change(screen.getByLabelText(/label/i), {
    target: { value: 'Unsafe Link' },
  });
  fireEvent.change(screen.getByLabelText(/url or app link/i), {
    target: { value: 'javascript:alert(1)' },
  });
  fireEvent.click(screen.getByRole('button', { name: /save shortcut/i }));

  expect(screen.getByRole('alert')).toHaveTextContent(
    /https, http, or a supported app link/i
  );

  // Close Add modal, enter Customize mode, and open Edit Shortcut modal
  fireEvent.click(screen.getByRole('button', { name: /close shortcut dialog/i }));
  fireEvent.click(screen.getByRole('button', { name: /customize/i }));

  expect(
    screen.getByRole('button', { name: /move cash app down/i })
  ).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /edit cash app/i }));
  const editModal = screen.getByRole('dialog');
  expect(editModal).toHaveTextContent(/edit shortcut/i);
  expect(screen.getByLabelText(/label/i)).toHaveValue('Cash App');
});
