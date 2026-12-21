'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight, Store } from '@/components/icons';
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
}

export function GroceryHomeWidget({
  size,
  groceryItems,
  priceEntries,
}: GroceryHomeWidgetProps) {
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
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sage-soft text-sage-ink">
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="truncate text-xs font-bold text-ink">Prices</span>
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
      <Link
        href="/tools/grocery-compare"
        className="vine-box-sm flex h-full min-h-[172px] min-w-0 flex-col justify-between rounded-3xl bg-surface p-3.5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage-ink">
            <Store className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink">
            {unchecked.length} items
          </span>
        </div>

        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-ink">Grocery Compare</p>
          <p className="mt-0.5 truncate text-[11px] text-ink-muted">
            {summary.potentialSavingsCents > 0
              ? `Save ${formatPriceCents(summary.potentialSavingsCents)}`
              : `${priceEntries.length} prices logged`}
          </p>
        </div>
      </Link>
    );
  }

  if (size === 'tall') {
    return (
      <article className="vine-box-sm flex h-full min-h-[260px] min-w-0 flex-col gap-2 rounded-3xl bg-surface p-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage-ink">
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <h3 className="truncate text-sm font-bold text-ink">Prices</h3>
          </div>
          <Link
            href="/tools/grocery-compare"
            className="shrink-0 text-[11px] font-semibold text-sage-ink hover:underline"
          >
            Open
          </Link>
        </div>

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
    <article className="vine-box flex h-full min-w-0 flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-sage-soft text-sage-ink">
            <Store className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-ink">
              Grocery Compare
            </h3>
            <p className="text-[11px] font-medium text-ink-muted">
              {unchecked.length} to buy · {summary.itemsWithPrices} price-tracked
            </p>
          </div>
        </div>
        <Link
          href="/tools/grocery-compare"
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sage-soft px-2.5 py-1 text-xs font-semibold text-sage-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          Compare
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {topDeals.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border-subtle bg-canvas/70 px-3 py-4 text-center text-xs text-ink-muted">
          No store prices logged yet — open Grocery Compare to check Instacart &amp; Uber Eats.
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {topDeals.map((deal) => (
            <li
              key={deal.item.id}
              className="flex items-center justify-between gap-2 rounded-2xl bg-canvas/75 px-3 py-2 text-xs"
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
