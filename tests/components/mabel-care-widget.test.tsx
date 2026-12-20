import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MABS_DB_NAME, closeMabsDb } from '@/lib/offline/db';
import {
  enqueueMutation,
  getPendingMutations,
  readCache,
  writeCache,
} from '@/lib/offline/sync-engine';
import { MabelCareWidget } from '@/components/home/mabel-care-widget';

const mockEnqueueState = vi.hoisted(() => ({
  shouldFailOnce: false,
}));

vi.mock('@/lib/offline/sync-engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/offline/sync-engine')>();
  return {
    ...actual,
    enqueueMutation: vi.fn(async (...args: Parameters<typeof actual.enqueueMutation>) => {
      if (mockEnqueueState.shouldFailOnce) {
        mockEnqueueState.shouldFailOnce = false;
        throw new Error('QuotaExceededError');
      }
      return actual.enqueueMutation(...args);
    }),
  };
});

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
  mockEnqueueState.shouldFailOnce = false;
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

test('authoritative server fetch does not resurrect remotely deleted care log while preserving pending offline upsert', async () => {
  const deletedLog = {
    id: 'log-deleted',
    care_type: 'note' as const,
    note: 'Old deleted vet note',
    logged_by: 'user-maya',
    logged_at: '2026-12-18T10:00:00.000Z',
    created_at: '2026-12-18T10:00:00.000Z',
    updated_at: '2026-12-18T10:00:00.000Z',
  };
  const pendingLog = {
    id: 'log-pending',
    care_type: 'note' as const,
    note: 'Offline queued brush note',
    logged_by: 'user-sheridan',
    logged_at: '2026-12-19T12:00:00.000Z',
    created_at: '2026-12-19T12:00:00.000Z',
    updated_at: '2026-12-19T12:00:00.000Z',
  };

  await writeCache('mabel_care_logs', [deletedLog, pendingLog]);
  await enqueueMutation({
    id: 'mut-pending-log',
    entity: 'mabel_care_logs',
    op: 'upsert',
    recordId: pendingLog.id,
    payload: pendingLog,
    clientUpdatedAt: pendingLog.updated_at,
  });

  render(
    <MabelCareWidget
      initialLogs={[]}
      serverLoaded
      currentUserId="user-maya"
      currentUserName="Maya"
      profilesById={{ 'user-maya': 'Maya', 'user-sheridan': 'Sheridan' }}
    />
  );

  await waitFor(() => {
    expect(screen.getByText('Offline queued brush note')).toBeInTheDocument();
  });
  expect(screen.queryByText('Old deleted vet note')).not.toBeInTheDocument();

  const cached = await readCache<{ id: string }>('mabel_care_logs');
  expect(cached.map((entry) => entry.id)).toEqual(['log-pending']);
});

test('enqueueMutation failure rolls back optimistic check-in and shows alert', async () => {
  mockEnqueueState.shouldFailOnce = true;

  render(
    <MabelCareWidget
      initialLogs={[]}
      serverLoaded
      currentUserId="user-maya"
      currentUserName="Maya"
      profilesById={{ 'user-maya': 'Maya' }}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: /^fed$/i }));

  await waitFor(() => {
    expect(screen.getByRole('alert')).toHaveTextContent(/couldn't save/i);
  });

  expect(screen.queryByText(/maya/i)).not.toBeInTheDocument();
  const cached = await readCache('mabel_care_logs');
  expect(cached).toHaveLength(0);
});

test('shows Fed and Litter quick-log buttons and hides Meds', () => {
  render(
    <MabelCareWidget
      initialLogs={[]}
      serverLoaded
      currentUserId="user-maya"
      currentUserName="Maya"
      profilesById={{ 'user-maya': 'Maya' }}
    />
  );

  expect(screen.getByRole('button', { name: /^fed$/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^litter$/i })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /meds/i })).not.toBeInTheDocument();
});
