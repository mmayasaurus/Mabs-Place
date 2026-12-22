import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { useRef, useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';
import { WeatherHomeWidget } from '@/components/home/tool-widgets/weather-home-widget';
import { ChatHomeWidget } from '@/components/home/chat-home-widget';
import { setCachedWeatherForecast } from '@/lib/tools/weather-client-cache';

const mockInsert = vi.fn();

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServiceClient: vi.fn(),
  getCachedHouseholdContactContext: vi.fn(),
  getCachedHouseholdProfiles: vi.fn(),
  requireHouseholdUser: vi.fn(),
}));

vi.mock('@/lib/home/client-utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/home/client-utils')>();
  return {
    ...actual,
    tryCreateBrowserSupabaseClient: () => ({
      from: (table: string) => ({
        insert: (row: unknown) => {
          mockInsert(table, row);
          return {
            select: () => ({
              single: async () => ({
                data: {
                  ...(row as Record<string, unknown>),
                  created_at: '2026-12-21T12:00:00.000Z',
                  updated_at: '2026-12-21T12:00:00.000Z',
                  media_key: null,
                  media_mime: null,
                  media_size: null,
                  gif_url: null,
                  gif_preview_url: null,
                  read_at: null,
                },
                error: null,
              }),
            }),
          };
        },
      }),
      channel: () => ({
        on: function () {
          return this;
        },
        subscribe: () => ({}),
      }),
      removeChannel: async () => undefined,
    }),
  };
});

function StackedDialogsHarness() {
  const [outerOpen, setOuterOpen] = useState(true);
  const [innerOpen, setInnerOpen] = useState(true);
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  useDialogA11y({
    open: outerOpen,
    onClose: () => setOuterOpen(false),
    containerRef: outerRef,
  });
  useDialogA11y({
    open: innerOpen,
    onClose: () => setInnerOpen(false),
    containerRef: innerRef,
  });

  return (
    <div>
      {outerOpen && (
        <div ref={outerRef} role="dialog" aria-label="Outer dialog">
          <button type="button">Outer button</button>
        </div>
      )}
      {innerOpen && (
        <div ref={innerRef} role="dialog" aria-label="Inner dialog">
          <button type="button">Inner button</button>
        </div>
      )}
    </div>
  );
}

function collectRouteFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...collectRouteFiles(full));
    } else if (entry === 'route.ts') {
      results.push(full);
    }
  }
  return results;
}

describe('performance and audit fixes', () => {
  beforeEach(() => {
    mockInsert.mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({}),
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('stacked useDialogA11y Escape closes only the topmost dialog first', () => {
    render(<StackedDialogsHarness />);
    expect(screen.getByRole('dialog', { name: 'Outer dialog' })).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Inner dialog' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Inner dialog' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Outer dialog' })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Outer dialog' })).not.toBeInTheDocument();
  });

  test('notification prefs preserve morning digest settings in both helper and settings page', async () => {
    const { normalizeNotificationPrefs } = await import('@/lib/push/send-push');
    const parsed = normalizeNotificationPrefs({
      chat: false,
      morning_digest: true,
      morning_digest_hour: 9,
      morning_digest_timezone: 'America/New_York',
    });
    expect(parsed.chat).toBe(false);
    expect(parsed.nudge).toBe(true);
    expect(parsed.morning_digest).toBe(true);
    expect(parsed.morning_digest_hour).toBe(9);
    expect(parsed.morning_digest_timezone).toBe('America/New_York');

    const settingsPageSrc = readFileSync(
      join(process.cwd(), 'src/app/(app)/settings/page.tsx'),
      'utf8'
    );
    expect(settingsPageSrc).toContain('prefs.morning_digest =');
    expect(settingsPageSrc).toContain('prefs.morning_digest_hour =');
    expect(settingsPageSrc).toContain('prefs.morning_digest_timezone =');
  });

  test('WeatherHomeWidget tall view renders temperatures without double degree symbols', () => {
    setCachedWeatherForecast(42.36, -71.06, {
      current: {
        tempF: 68,
        feelsLikeF: 67,
        weatherCode: 0,
        isDay: true,
        windMph: 5,
        humidity: 45,
        uvIndex: 4,
      },
      hourly: [
        {
          time: '2026-12-21T12:00',
          tempF: 68,
          precipChance: 0,
          weatherCode: 0,
          isDay: true,
        },
      ],
      daily: [
        {
          date: '2026-12-21',
          weatherCode: 0,
          tempMaxF: 72,
          tempMinF: 51,
          precipChance: 0,
        },
        {
          date: '2026-12-22',
          weatherCode: 2,
          tempMaxF: 64,
          tempMinF: 48,
          precipChance: 10,
        },
      ],
    });

    const { container } = render(
      <WeatherHomeWidget
        size="tall"
        initialLocations={[
          {
            id: 'loc-1',
            name: 'Sample Town',
            admin1: 'MA',
            country: 'US',
            latitude: 42.36,
            longitude: -71.06,
            timezone: 'America/New_York',
            is_starred: true,
            sort_order: 0,
            created_by: null,
            created_at: '2026-12-21T00:00:00.000Z',
            updated_at: '2026-12-21T00:00:00.000Z',
          },
        ]}
      />
    );

    expect(container.textContent).toContain('68°');
    expect(container.textContent).toContain('72°');
    expect(container.textContent).toContain('51°');
    expect(container.textContent).not.toContain('°°');
  });

  test('ChatHomeWidget heading home nudge sends canonical nudge_key home', async () => {
    render(
      <ChatHomeWidget
        size="md"
        currentUserId="user-maya"
        profilesById={{ 'user-maya': 'Maya', 'user-sheridan': 'Sheridan' }}
        initialMessages={[]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Heading home/i }));

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledWith(
        'chat_messages',
        expect.objectContaining({
          kind: 'nudge',
          nudge_key: 'home',
          body: 'Heading home!',
        })
      );
    });
  });

  test('every API route enforces household or calendar authentication', () => {
    const routeFiles = collectRouteFiles(join(process.cwd(), 'src/app/api'));
    expect(routeFiles.length).toBeGreaterThanOrEqual(23);
    for (const file of routeFiles) {
      const source = readFileSync(file, 'utf8');
      const hasAuthGuard =
        source.includes('requireHouseholdUser') ||
        source.includes('authenticateCalendarRequest');
      expect(hasAuthGuard, `Missing auth guard in ${file}`).toBe(true);
    }
  });
});
