'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Copy, KeyRound, Pin } from '@/components/icons';
import { WidgetTitle } from '@/components/home/widget-title';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  useHomeRealtimeTable,
  type HomeRealtimePayload,
} from '@/components/home/home-realtime-context';
import type {
  HomeWidgetSize,
  VaultCategory,
  VaultItemRow,
} from '@/lib/types/domain';

const CATEGORY_FILTERS: ReadonlyArray<{
  id: 'all' | VaultCategory;
  label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'home', label: 'Home' },
  { id: 'mabel', label: 'Mabel' },
  { id: 'contacts', label: 'Contacts' },
  { id: 'misc', label: 'Misc' },
];

function sortVaultItems(items: VaultItemRow[]): VaultItemRow[] {
  return [...items].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  });
}

export interface VaultHomeWidgetProps {
  size: HomeWidgetSize;
  initialItems: VaultItemRow[];
  serverLoaded?: boolean;
}

export function VaultHomeWidget({
  size,
  initialItems,
  serverLoaded = true,
}: VaultHomeWidgetProps) {
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const [items, setItems] = useState<VaultItemRow[]>(() =>
    sortVaultItems(initialItems)
  );
  const [categoryFilter, setCategoryFilter] = useState<'all' | VaultCategory>(
    'all'
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (serverLoaded) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('vault_items')
          .select('*')
          .order('is_pinned', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(20);
        if (!cancelled && !error && Array.isArray(data)) {
          setItems(sortVaultItems(data as VaultItemRow[]));
        }
      } catch {
        // Ignore transient offline error.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serverLoaded]);

  const handleRealtimeVault = (payload: HomeRealtimePayload) => {
    if (payload.eventType === 'INSERT') {
      const row = payload.new as VaultItemRow;
      setItems((prev) =>
        prev.some((item) => item.id === row.id)
          ? prev
          : sortVaultItems([row, ...prev])
      );
    } else if (payload.eventType === 'UPDATE') {
      const row = payload.new as VaultItemRow;
      setItems((prev) =>
        sortVaultItems(prev.map((item) => (item.id === row.id ? row : item)))
      );
    } else if (payload.eventType === 'DELETE') {
      const id = (payload.old as { id?: string }).id;
      if (id) setItems((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const isMultiplexed = useHomeRealtimeTable('vault_items', handleRealtimeVault);

  useEffect(() => {
    if (isMultiplexed) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-home-vault-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'vault_items' },
        (payload) => handleRealtimeVault(payload as HomeRealtimePayload)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isMultiplexed]);

  const visibleItems = useMemo(() => {
    const sorted = sortVaultItems(items);
    const filtered =
      size === 'lg' && categoryFilter !== 'all'
        ? sorted.filter((item) => item.category === categoryFilter)
        : sorted;
    const limit =
      size === 'xs'
        ? 1
        : size === 'sm' || size === 'md'
          ? 3
          : size === 'tall'
            ? 4
            : 6;
    return filtered.slice(0, limit);
  }, [items, categoryFilter, size]);

  async function handleCopy(item: VaultItemRow) {
    try {
      await navigator.clipboard.writeText(item.value);
      setCopiedId(item.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === item.id ? null : current));
      }, 1500);
    } catch {
      // Clipboard may be unavailable in non-HTTPS/restricted contexts.
    }
  }

  if (size === 'xs') {
    const topItem = visibleItems[0];
    return (
      <article className="vine-box-sm flex h-full min-h-[92px] min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface p-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <Link
            href="/tools/vault"
            className="flex min-w-0 flex-1 items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sage-soft text-sage-ink">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <WidgetTitle as="h3" className="text-xs font-bold text-ink">
              Vault
            </WidgetTitle>
          </Link>
          {topItem && (
            <button
              type="button"
              onClick={() => void handleCopy(topItem)}
              aria-label={`Copy ${topItem.label}`}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sage-soft text-sage-ink transition hover:opacity-90"
            >
              {copiedId === topItem.id ? (
                <Check className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {topItem ? (
          <Link href="/tools/vault" className="min-w-0">
            <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
              {topItem.label}
            </p>
            <p className="truncate text-xs font-bold text-ink">
              {topItem.value}
            </p>
          </Link>
        ) : (
          <Link
            href="/tools/vault"
            className="truncate text-[11px] font-medium text-ink-muted"
          >
            Add items
          </Link>
        )}
      </article>
    );
  }

  if (size === 'sm') {
    return (
      <article
        className={`vine-box-sm flex h-full min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface shadow-xs ${
          isBento ? 'min-h-[138px] p-2.5' : 'min-h-[172px] p-3.5'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <Link
            href="/tools/vault"
            className="flex min-w-0 flex-1 items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <span
              className={`flex shrink-0 items-center justify-center bg-sage-soft text-sage-ink ${
                isBento ? 'h-7 w-7 rounded-xl' : 'h-8 w-8 rounded-xl'
              }`}
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            </span>
            <WidgetTitle as="h3" className="text-sm font-bold text-ink">
              Vault
            </WidgetTitle>
          </Link>
          <Link
            href="/tools/vault"
            className="shrink-0 text-[11px] font-semibold text-sage-ink hover:underline"
          >
            Open
          </Link>
        </div>

        {visibleItems.length > 0 ? (
          <ul className="flex flex-1 flex-col justify-center divide-y divide-border-subtle/60">
            {visibleItems.map((item) => (
              <li
                key={item.id}
                className="flex min-w-0 items-center justify-between gap-1.5 py-1"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 truncate text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                    {item.is_pinned && (
                      <Pin className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{item.label}</span>
                  </p>
                  <p className="truncate text-[11px] font-bold text-ink">
                    {item.value}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(item)}
                  aria-label={`Copy ${item.label}`}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sage-soft text-sage-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                >
                  {copiedId === item.id ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Link
            href="/tools/vault"
            className="mt-2 rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2.5 py-3 text-center text-[11px] font-medium text-ink-muted transition hover:bg-surface-muted"
          >
            Add Wi-Fi, vet &amp; key notes
          </Link>
        )}
      </article>
    );
  }

  if (size === 'tall') {
    return (
      <article className="vine-box-sm flex h-full min-h-[260px] min-w-0 flex-col gap-2 rounded-3xl bg-surface p-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage-ink">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <WidgetTitle as="h3" className="text-sm font-bold text-ink">
              Vault
            </WidgetTitle>
          </div>
          <Link
            href="/tools/vault"
            className="shrink-0 text-[11px] font-semibold text-sage-ink hover:underline"
          >
            Open
          </Link>
        </div>

        {visibleItems.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2 py-4 text-center text-[11px] text-ink-muted">
            No items saved
          </div>
        ) : (
          <ul className="flex flex-1 flex-col divide-y divide-border-subtle/60">
            {visibleItems.map((item) => (
              <li
                key={item.id}
                className="flex min-w-0 items-center justify-between gap-1.5 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 truncate text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                    {item.is_pinned && (
                      <Pin className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{item.label}</span>
                  </p>
                  <p className="truncate text-xs font-bold text-ink">
                    {item.value}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(item)}
                  aria-label={`Copy ${item.label}`}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sage-soft text-sage-ink transition hover:opacity-90"
                >
                  {copiedId === item.id ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>
    );
  }

  return (
    <article
      className={`vine-box flex h-full min-w-0 flex-col rounded-3xl bg-surface shadow-xs ${
        isBento ? 'p-3' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-sage-soft text-sage-ink">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <WidgetTitle as="h3" className="text-base font-bold text-ink">
              House Vault
            </WidgetTitle>
            <p className="truncate text-[11px] font-medium text-ink-muted">
              {items.length} saved {items.length === 1 ? 'item' : 'items'}
            </p>
          </div>
        </div>

        <Link
          href="/tools/vault"
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-sage-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          Open
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {size === 'lg' && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {CATEGORY_FILTERS.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                categoryFilter === cat.id
                  ? 'bg-sage-ink text-white dark:bg-sage dark:text-canvas'
                  : 'bg-canvas text-ink-muted hover:bg-sage-soft hover:text-sage-ink'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      )}

      {visibleItems.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-border-subtle bg-canvas/60 px-3 py-5 text-center text-xs text-ink-muted">
          {items.length === 0
            ? 'No vault items saved yet — add Wi-Fi, Mabel’s vet, or contacts in House Vault.'
            : 'No items in this category yet.'}
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {visibleItems.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-2.5 rounded-2xl border border-border-subtle bg-canvas/80 px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 truncate text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  {item.is_pinned && (
                    <Pin className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{item.label}</span>
                </p>
                <p className="truncate text-sm font-bold text-ink">
                  {item.value}
                </p>
                {size === 'lg' && item.notes && (
                  <p className="mt-0.5 line-clamp-1 text-xs text-ink-muted">
                    {item.notes}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleCopy(item)}
                aria-label={`Copy ${item.label}`}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-surface px-2.5 text-xs font-semibold text-sage-ink shadow-2xs transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                {copiedId === item.id ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
