'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Camera, Store } from '@/components/icons';
import { WidgetTitle } from '@/components/home/widget-title';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  computeStoreBasketSummary,
  findCheapestEntry,
  formatPriceCents,
  normalizeGroceryItemKey,
} from '@/lib/tools/grocery-compare';
import type {
  GroceryPriceEntryRow,
  HomeWidgetSize,
  ListItemRow,
} from '@/lib/types/domain';

export interface GroceryHomeWidgetProps {
  size: HomeWidgetSize;
  groceryItems: ListItemRow[];
  priceEntries: GroceryPriceEntryRow[];
  serverLoaded?: boolean;
}

export function GroceryHomeWidget({
  size,
  groceryItems,
  priceEntries: initialPriceEntries,
  serverLoaded = true,
}: GroceryHomeWidgetProps) {
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const [priceEntries, setPriceEntries] =
    useState<GroceryPriceEntryRow[]>(initialPriceEntries);

  useEffect(() => {
    if (serverLoaded) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('grocery_price_entries')
          .select('*')
          .order('checked_at', { ascending: false })
          .limit(80);
        if (!cancelled && !error && Array.isArray(data)) {
          setPriceEntries(data as GroceryPriceEntryRow[]);
        }
      } catch {
        // Ignore transient offline error.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serverLoaded]);

  const unchecked = useMemo(
    () => groceryItems.filter((item) => !item.is_checked),
    [groceryItems]
  );

  const entriesByKey = useMemo(() => {
    const map = new Map<string, GroceryPriceEntryRow[]>();
    for (const entry of priceEntries) {
      const list = map.get(entry.item_key) ?? [];
      list.push(entry);
      map.set(entry.item_key, list);
    }
    return map;
  }, [priceEntries]);

  const summary = useMemo(
    () => computeStoreBasketSummary(groceryItems, entriesByKey),
    [groceryItems, entriesByKey]
  );

  const cheapestBasket = summary.stores[0] ?? null;

  const topDeals = useMemo(() => {
    const deals: Array<{
      item: ListItemRow;
      storeName: string;
      priceCents: number;
      savingsCents: number;
    }> = [];
    for (const item of unchecked) {
      const key = normalizeGroceryItemKey(item.title);
      const entries = entriesByKey.get(key) ?? [];
      if (entries.length === 0) continue;
      const cheapest = findCheapestEntry(entries);
      if (!cheapest) continue;
      const maxPrice = entries.reduce(
        (m, entry) => (entry.price_cents > m ? entry.price_cents : m),
        cheapest.price_cents
      );
      deals.push({
        item,
        storeName: cheapest.store_name,
        priceCents: cheapest.price_cents,
        savingsCents: Math.max(0, maxPrice - cheapest.price_cents),
      });
    }
    return deals
      .sort((a, b) => b.savingsCents - a.savingsCents)
      .slice(0, size === 'lg' ? 5 : size === 'tall' ? 4 : 3);
  }, [unchecked, entriesByKey, size]);

  if (size === 'xs') {
    return (
      <Link
        href="/tools/grocery-compare"
        className="vine-box-sm flex h-full min-h-[92px] min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface p-2.5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sage-soft text-sage-ink">
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <WidgetTitle as="span" className="text-xs font-bold text-ink">
              Prices
            </WidgetTitle>
          </div>
          <span className="shrink-0 rounded-full bg-surface-muted px-1.5 py-0.5 text-[10px] font-bold text-ink">
            {unchecked.length}
          </span>
        </div>
        <p className="truncate text-[11px] font-medium text-ink-muted">
          {summary.potentialSavingsCents > 0
            ? `Save ${formatPriceCents(summary.potentialSavingsCents)}`
            : `${priceEntries.length} logged`}
        </p>
      </Link>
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
            href="/tools/grocery-compare"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage-ink hover:opacity-90"
            aria-label="Open Grocery Compare"
          >
            <Store className="h-4 w-4" aria-hidden="true" />
          </Link>
          <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink">
            {unchecked.length} items
          </span>
        </div>

        <Link href="/tools/grocery-compare" className="min-w-0 hover:opacity-80">
          <WidgetTitle as="p" className="text-sm font-bold text-ink">
            Grocery Compare
          </WidgetTitle>
          <p className="mt-0.5 truncate text-[11px] text-ink-muted">
            {cheapestBasket
              ? `${cheapestBasket.storeName} · ${formatPriceCents(cheapestBasket.totalCents)}`
              : summary.potentialSavingsCents > 0
                ? `Save ${formatPriceCents(summary.potentialSavingsCents)}`
                : `${priceEntries.length} prices logged`}
          </p>
        </Link>

        <Link
          href="/tools/grocery-compare?scan=1"
          className="inline-flex h-7 items-center justify-center gap-1 rounded-full bg-sage-soft px-2 text-[11px] font-semibold text-sage-ink transition hover:opacity-90"
        >
          <Camera className="h-3 w-3" aria-hidden="true" />
          Scan
        </Link>
      </article>
    );
  }

  if (size === 'tall') {
    return (
      <article className="vine-box-sm flex h-full min-h-[260px] min-w-0 flex-col gap-2 rounded-3xl bg-surface p-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage-ink">
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <WidgetTitle as="h3" className="text-sm font-bold text-ink">
              Prices
            </WidgetTitle>
          </div>
          <Link
            href="/tools/grocery-compare?scan=1"
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-semibold text-sage-ink hover:opacity-90"
          >
            <Camera className="h-2.5 w-2.5" aria-hidden="true" />
            Scan
          </Link>
        </div>

        {cheapestBasket && (
          <div className="rounded-xl bg-canvas px-2 py-1.5 text-[11px]">
            <p className="text-[9px] font-bold uppercase tracking-wide text-sage-ink">
              Top basket
            </p>
            <p className="truncate font-semibold text-ink">
              {cheapestBasket.storeName} ·{' '}
              {formatPriceCents(cheapestBasket.totalCents)}
            </p>
          </div>
        )}

        {topDeals.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-2 py-4 text-center text-[11px] text-ink-muted">
            No prices logged
          </div>
        ) : (
          <ul className="flex flex-1 flex-col divide-y divide-border-subtle/60">
            {topDeals.map((deal) => (
              <li key={deal.item.id} className="min-w-0 py-1.5">
                <div className="flex items-center justify-between gap-1.5 text-xs">
                  <span className="min-w-0 truncate font-semibold text-ink">
                    {deal.item.title}
                  </span>
                  <span className="shrink-0 font-bold text-sage-ink">
                    {formatPriceCents(deal.priceCents)}
                  </span>
                </div>
                <p className="truncate text-[10px] text-ink-muted">
                  {deal.storeName}
                </p>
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
        isBento ? 'gap-2 p-3' : 'gap-3 p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            className={`flex shrink-0 items-center justify-center bg-sage-soft text-sage-ink ${
              isBento ? 'h-8 w-8 rounded-xl' : 'h-9 w-9 rounded-2xl'
            }`}
          >
            <Store className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <WidgetTitle
              as="h3"
              className={`font-bold text-ink ${
                isBento ? 'text-sm' : 'text-base'
              }`}
            >
              Grocery Compare
            </WidgetTitle>
            {!isBento && (
              <p className="text-[11px] font-medium text-ink-muted">
                {unchecked.length} to buy · {summary.itemsWithPrices} price-tracked
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Link
            href="/tools/grocery-compare?scan=1"
            className="inline-flex h-7 items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-[11px] font-semibold text-ink transition hover:bg-sage-soft hover:text-sage-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            <Camera className="h-3 w-3" aria-hidden="true" />
            Scan
          </Link>
          <Link
            href="/tools/grocery-compare"
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sage-soft px-2.5 py-1 text-xs font-semibold text-sage-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            Compare
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {summary.stores.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {summary.stores.slice(0, 3).map((store) => (
            <div
              key={store.storeName}
              className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-2.5 py-1 text-[11px]"
            >
              <span className="font-semibold text-ink">{store.storeName}</span>
              <span className="font-bold text-sage-ink">
                {formatPriceCents(store.totalCents)}
              </span>
              <span className="text-[10px] text-ink-muted">
                ({store.matchedCount})
              </span>
            </div>
          ))}
        </div>
      )}

      {topDeals.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-3 py-3 text-center text-xs text-ink-muted">
          No store prices logged yet — scan a receipt or check Trader Joe&apos;s, Instacart &amp; Uber Eats.
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {topDeals.map((deal) => (
            <li
              key={deal.item.id}
              className={`flex items-center justify-between gap-2 rounded-2xl bg-canvas/75 text-xs ${
                isBento ? 'px-2.5 py-1.5' : 'px-3 py-2'
              }`}
            >
              <span className="min-w-0 truncate font-semibold text-ink">
                {deal.item.title}
              </span>
              <span className="shrink-0 font-bold text-sage-ink">
                {formatPriceCents(deal.priceCents)}{' '}
                <span className="font-medium text-ink-muted">
                  at {deal.storeName}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
