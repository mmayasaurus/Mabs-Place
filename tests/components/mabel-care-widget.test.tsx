import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MABS_DB_NAME, closeMabsDb } from '@/lib/offline/db';
import { getPendingMutations, readCache } from '@/lib/offline/sync-engine';
import { MabelCareWidget } from '@/components/home/mabel-care-widget';

async function resetDatabase(): Promise<void> {
  await closeMabsDb();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(MABS_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  await resetDatabase();
});

afterEach(async () => {
  cleanup();
  await resetDatabase();
  vi.restoreAllMocks();
});

test('tapping Fed logs an offline-safe check-in immediately and shows timestamp + who logged it', async () => {
  render(
    <MabelCareWidget
      initialLogs={[]}
      currentUserId="user-maya"
      currentUserName="Maya"
      profilesById={{ 'user-maya': 'Maya', 'user-sheridan': 'Sheridan' }}
    />
  );

  const fedButton = screen.getByRole('button', { name: /^fed$/i });
  fireEvent.click(fedButton);

  await waitFor(() => {
    const matches = screen.getAllByText(/maya/i);
    expect(matches.length).toBeGreaterThan(0);
    // Shows a human-readable clock timestamp (e.g., "2:05 PM")
    expect(screen.getAllByText(/\d{1,2}:\d{2}/).length).toBeGreaterThan(0);
  });

  await waitFor(async () => {
    const pending = await getPendingMutations();
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      entity: 'mabel_care_logs',
      op: 'upsert',
      payload: expect.objectContaining({
        id: pending[0].recordId,
        care_type: 'fed',
        logged_by: 'user-maya',
        logged_at: expect.any(String),
        created_at: expect.any(String),
        updated_at: expect.any(String),
      }),
    });

    const cached = await readCache<{ id: string; care_type: string; logged_by: string }>(
      'mabel_care_logs'
    );
    expect(cached).toHaveLength(1);
    expect(cached[0]).toMatchObject({
      id: pending[0].recordId,
      care_type: 'fed',
      logged_by: 'user-maya',
    });
  });
});
