'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import Link from 'next/link';
import {
  Check,
  ExternalLink,
  Image,
  Loader2,
  Plus,
  Search,
  ShoppingBasket,
  Sparkles,
  Store,
  Trash2,
  X,
} from '@/components/icons';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { ToolBackHeader } from '@/components/tools/tool-back-header';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { MAX_AI_IMAGES, prepareAiImageData } from '@/lib/ai/client-image';
import type { AiImageInput } from '@/lib/ai/claude';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  normalizeGroceryMetadata,
  type GroceryProductResult,
} from '@/lib/lists/schemas';
import {
  GROCERY_PRICE_PLATFORMS,
  LOCAL_SUPERMARKETS,
  buildInstacartSearchUrl,
  buildStoreSearchUrl,
  buildTraderJoesSearchUrl,
  buildUberEatsSearchUrl,
  computeStoreBasketSummary,
  findCheapestEntry,
  formatPlatformLabel,
  formatPriceCents,
  getLatestEntriesByStore,
  normalizeGroceryItemKey,
  parsePriceToCents,
} from '@/lib/tools/grocery-compare';
import type {
  GroceryPriceEntryRow,
  GroceryPricePlatform,
  ListItemRow,
  ListRow,
} from '@/lib/types/domain';

export interface GroceryCompareToolProps {
  currentUserId: string;
  groceryList: ListRow | null;
  initialItems: ListItemRow[];
  initialPrices: GroceryPriceEntryRow[];
  initialScannerOpen?: boolean;
}

export function GroceryCompareTool({
  currentUserId,
  groceryList,
  initialItems,
  initialPrices,
  initialScannerOpen = false,
}: GroceryCompareToolProps) {
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const [items, setItems] = useState<ListItemRow[]>(initialItems);
  const [prices, setPrices] = useState<GroceryPriceEntryRow[]>(initialPrices);
  const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>([
    'trader-joes',
    'market-basket',
    'stop-and-shop',
    'wegmans',
  ]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<GroceryProductResult[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingDeletePrice, setPendingDeletePrice] =
    useState<GroceryPriceEntryRow | null>(null);

  // Inline Log Price form state
  const [loggingItemId, setLoggingItemId] = useState<string | null>(null);
  const [priceStoreName, setPriceStoreName] = useState('Market Basket');
  const [pricePlatform, setPricePlatform] =
    useState<GroceryPricePlatform>('instacart');
  const [priceValue, setPriceValue] = useState('');
  const [priceUnitNote, setPriceUnitNote] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);

  // Receipt / Cart AI scanner state
  const [scannerOpen, setScannerOpen] = useState(initialScannerOpen);
  const [receiptText, setReceiptText] = useState('');
  const [receiptPhotos, setReceiptPhotos] = useState<
    Array<{ id: string; name: string; input: AiImageInput }>
  >([]);
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [parsedReceipt, setParsedReceipt] = useState<{
    storeName: string;
    platform: GroceryPricePlatform;
    items: Array<{
      itemLabel: string;
      brand: string | null;
      packageSize: string | null;
      priceCents: number;
      unitNote: string | null;
      selected: boolean;
    }>;
  } | null>(null);
  const [checkOffMatching, setCheckOffMatching] = useState(true);
  const [loggingReceipt, setLoggingReceipt] = useState(false);
  const receiptFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-grocery-compare-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'grocery_price_entries' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) setPrices((prev) => prev.filter((p) => p.id !== id));
          } else {
            const row = payload.new as GroceryPriceEntryRow;
            if (!row?.id) return;
            setPrices((prev) =>
              prev.some((p) => p.id === row.id)
                ? prev.map((p) => (p.id === row.id ? row : p))
                : [row, ...prev]
            );
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'list_items' },
        (payload) => {
          if (!groceryList) return;
          if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) setItems((prev) => prev.filter((i) => i.id !== id));
          } else {
            const row = payload.new as ListItemRow;
            if (!row?.id || row.list_id !== groceryList.id) return;
            setItems((prev) =>
              prev.some((i) => i.id === row.id)
                ? prev.map((i) => (i.id === row.id ? row : i))
                : [...prev, row]
            );
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [groceryList]);

  const uncheckedItems = useMemo(
    () => items.filter((item) => !item.is_checked),
    [items]
  );

  const entriesByItemKey = useMemo(() => {
    const map = new Map<string, GroceryPriceEntryRow[]>();
    for (const entry of prices) {
      const existing = map.get(entry.item_key) ?? [];
      existing.push(entry);
      map.set(entry.item_key, existing);
    }
    return map;
  }, [prices]);

  const basketSummary = useMemo(
    () => computeStoreBasketSummary(items, entriesByItemKey),
    [items, entriesByItemKey]
  );

  const activeSupermarkets = useMemo(
    () =>
      LOCAL_SUPERMARKETS.filter((store) =>
        selectedStoreIds.includes(store.id)
      ),
    [selectedStoreIds]
  );

  function toggleStoreFilter(storeId: string) {
    setSelectedStoreIds((prev) =>
      prev.includes(storeId)
        ? prev.filter((id) => id !== storeId)
        : [...prev, storeId]
    );
  }

  async function handleProductSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) {
      setNotice('Enter at least 2 characters to search food products.');
      return;
    }
    setSearching(true);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/grocery/search?q=${encodeURIComponent(q)}`);
      const body = (await res.json().catch(() => null)) as {
        results?: GroceryProductResult[];
        error?: string;
      } | null;
      if (!res.ok) {
        setErrorMsg(body?.error ?? 'Food lookup failed right now.');
        setSearchResults([]);
        return;
      }
      const found = body?.results ?? [];
      setSearchResults(found);
      if (found.length === 0) {
        setNotice('No exact Open Food Facts products found — try a simpler keyword.');
      }
    } catch {
      setErrorMsg('Unable to reach food lookup right now.');
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }

  async function handleAddProductToGroceries(product: GroceryProductResult) {
    if (!groceryList) {
      setErrorMsg('Create a Groceries list first on the Lists tab.');
      return;
    }
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMsg('Reconnect to add tagged food items.');
      return;
    }
    setErrorMsg(null);
    const title = product.brand
      ? `${product.brand} ${product.name}`
      : product.name;
    const maxSort = items.reduce(
      (max, item) => (item.sort_order > max ? item.sort_order : max),
      0
    );
    const { data, error } = await supabase
      .from('list_items')
      .insert({
        list_id: groceryList.id,
        title,
        is_checked: false,
        metadata: normalizeGroceryMetadata({
          brand: product.brand,
          barcode: product.code,
          packageSize: product.packageSize,
          aisle: product.aisle,
          imageUrl: product.imageUrl,
          productTags: product.tags,
        }),
        sort_order: maxSort + 1,
        created_by: currentUserId || null,
        updated_by: currentUserId || null,
      })
      .select('*')
      .single();

    if (error || !data) {
      setErrorMsg("Couldn't add that product to Groceries right now.");
      return;
    }

    const inserted = data as ListItemRow;
    setItems((prev) =>
      prev.some((i) => i.id === inserted.id) ? prev : [...prev, inserted]
    );
    setSearchResults([]);
    setSearchQuery('');
    setNotice(`Added "${inserted.title}" with product tags to Groceries!`);
  }

  async function handleSavePriceEntry(item: ListItemRow) {
    const cents = parsePriceToCents(priceValue);
    if (cents === null) {
      setErrorMsg('Enter a valid price (for example, 4.99).');
      return;
    }
    const storeName = priceStoreName.trim();
    if (!storeName) {
      setErrorMsg('Enter or choose a store name.');
      return;
    }
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMsg('Reconnect to save store prices.');
      return;
    }
    const meta = normalizeGroceryMetadata(item.metadata);
    const itemKey = normalizeGroceryItemKey(item.title);

    setSavingPrice(true);
    setErrorMsg(null);
    const { data, error } = await supabase
      .from('grocery_price_entries')
      .insert({
        item_key: itemKey,
        item_label: item.title,
        brand: meta.brand,
        package_size: meta.packageSize,
        store_name: storeName,
        platform: pricePlatform,
        price_cents: cents,
        unit_note: priceUnitNote.trim() || null,
        checked_by: currentUserId || null,
        checked_at: new Date().toISOString(),
      })
      .select('*')
      .single();
    setSavingPrice(false);

    if (error || !data) {
      setErrorMsg("Couldn't save that price right now.");
      return;
    }
    const created = data as GroceryPriceEntryRow;
    setPrices((prev) =>
      prev.some((p) => p.id === created.id) ? prev : [created, ...prev]
    );
    setPriceValue('');
    setPriceUnitNote('');
    setLoggingItemId(null);
    setNotice(`Logged ${formatPriceCents(cents)} at ${storeName}.`);
  }

  async function handleDeletePrice(id: string) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase
      .from('grocery_price_entries')
      .delete()
      .eq('id', id);
    if (error) {
      setErrorMsg("Couldn't remove that price entry.");
      return;
    }
    setPrices((prev) => prev.filter((p) => p.id !== id));
  }

  async function handleReceiptPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    setErrorMsg(null);
    const remaining = MAX_AI_IMAGES - receiptPhotos.length;
    try {
      const prepared = await Promise.all(
        files.slice(0, Math.max(0, remaining)).map(async (file) => ({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name || 'receipt',
          input: await prepareAiImageData(file),
        }))
      );
      setReceiptPhotos((prev) => [...prev, ...prepared].slice(0, MAX_AI_IMAGES));
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Could not read receipt photo.');
    }
  }

  async function handleScanReceipt() {
    if (!receiptText.trim() && receiptPhotos.length === 0) {
      setErrorMsg('Paste receipt/cart text or attach a receipt photo first.');
      return;
    }
    setScanningReceipt(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await fetch('/api/ai/grocery/parse-receipt', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: receiptText.trim() || undefined,
          images: receiptPhotos.map((p) => p.input),
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        storeName?: string;
        platform?: GroceryPricePlatform;
        items?: Array<{
          itemLabel: string;
          brand: string | null;
          packageSize: string | null;
          priceCents: number;
          unitNote: string | null;
        }>;
        error?: string;
      } | null;

      if (!res.ok || !Array.isArray(body?.items)) {
        setErrorMsg(body?.error || 'Could not parse receipt right now.');
        return;
      }
      setParsedReceipt({
        storeName: body.storeName || "Trader Joe's",
        platform: body.platform || 'in_store',
        items: body.items.map((item) => ({ ...item, selected: true })),
      });
    } catch {
      setErrorMsg('Network error scanning receipt.');
    } finally {
      setScanningReceipt(false);
    }
  }

  async function handleLogParsedReceipt() {
    if (!parsedReceipt) return;
    const selected = parsedReceipt.items.filter((item) => item.selected);
    if (selected.length === 0) return;

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMsg('Reconnect to log receipt prices.');
      return;
    }

    setLoggingReceipt(true);
    setErrorMsg(null);
    try {
      const rows = selected.map((item) => ({
        item_key: normalizeGroceryItemKey(item.itemLabel),
        item_label: item.itemLabel,
        brand: item.brand,
        package_size: item.packageSize,
        store_name: parsedReceipt.storeName,
        platform: parsedReceipt.platform,
        price_cents: item.priceCents,
        unit_note: item.unitNote,
        product_url: null,
        checked_by: currentUserId || null,
      }));

      const { data, error } = await supabase
        .from('grocery_price_entries')
        .insert(rows)
        .select('*');

      if (error || !Array.isArray(data)) {
        setErrorMsg("Couldn't log receipt prices right now.");
        return;
      }

      setPrices((prev) => [...(data as GroceryPriceEntryRow[]), ...prev]);

      let checkedOffCount = 0;
      if (checkOffMatching && groceryList) {
        const selectedKeys = new Set(rows.map((r) => r.item_key));
        const matchingIds = uncheckedItems
          .filter((item) => selectedKeys.has(normalizeGroceryItemKey(item.title)))
          .map((item) => item.id);
        if (matchingIds.length > 0) {
          const upd = await supabase
            .from('list_items')
            .update({ is_checked: true, checked_at: new Date().toISOString() })
            .in('id', matchingIds);
          if (!upd.error) {
            const matchedSet = new Set(matchingIds);
            setItems((prev) =>
              prev.map((item) =>
                matchedSet.has(item.id) ? { ...item, is_checked: true } : item
              )
            );
            checkedOffCount = matchingIds.length;
          }
        }
      }

      setNotice(
        `Logged ${data.length} price${data.length === 1 ? '' : 's'} at ${parsedReceipt.storeName}${
          checkedOffCount > 0 ? ` and checked off ${checkedOffCount} on Groceries` : ''
        }.`
      );
      setParsedReceipt(null);
      setReceiptText('');
      setReceiptPhotos([]);
      setScannerOpen(false);
    } finally {
      setLoggingReceipt(false);
    }
  }

  return (
    <div className={`flex min-w-0 flex-col ${isBento ? 'gap-3' : 'gap-4'}`}>
      <ToolBackHeader
        title="Grocery Compare"
        subtitle="Look up real food products, tag brands & compare local store prices"
        icon={<Store className="h-6 w-6" aria-hidden="true" />}
        action={
          groceryList ? (
            <Link
              href={`/lists/${groceryList.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-sage-soft px-3.5 text-xs font-semibold text-sage-ink hover:opacity-90"
            >
              <ShoppingBasket className="h-3.5 w-3.5" aria-hidden="true" />
              Groceries
            </Link>
          ) : undefined
        }
      />

      <p className="rounded-2xl border border-border-subtle bg-surface/80 px-4 py-2.5 text-xs leading-relaxed text-ink-muted">
        Instacart and Uber Eats don&apos;t share open live-price APIs, so each item gives you 1-tap store search links plus a shared household price book to track your cheapest local spots.
      </p>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2.5 text-xs font-medium text-ink"
        >
          {errorMsg}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-2xl border border-sage/35 bg-sage-soft/60 px-4 py-2.5 text-xs font-medium text-ink"
        >
          {notice}
        </div>
      )}

      {/* Receipt / Cart Scanner */}
      <section className="vine-box-sm flex flex-col gap-2.5 rounded-3xl bg-surface p-3.5 shadow-xs sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-sage-ink" aria-hidden="true" />
            <h2 className="text-sm font-bold text-ink">
              Scan receipt or paste cart
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen((prev) => !prev)}
            className="rounded-full border border-border-subtle bg-canvas px-3 py-1 text-xs font-semibold text-ink hover:bg-surface-muted"
          >
            {scannerOpen ? 'Hide' : 'Open'}
          </button>
        </div>

        {scannerOpen && (
          <div className="flex flex-col gap-2.5 pt-1">
            <textarea
              rows={2}
              value={receiptText}
              onChange={(e) => setReceiptText(e.target.value)}
              aria-label="Paste receipt or cart text"
              placeholder="Paste order confirmation or receipt text…"
              className="w-full rounded-2xl border border-border-subtle bg-canvas px-3 py-2 text-xs text-ink"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={receiptFileRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handleReceiptPhotos(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={receiptPhotos.length >= MAX_AI_IMAGES}
                  onClick={() => receiptFileRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-[11px] font-semibold text-ink hover:bg-surface-muted disabled:opacity-45"
                >
                  <Image className="h-3.5 w-3.5" aria-hidden="true" />
                  Receipt photo
                </button>
                {receiptPhotos.map((p) => (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-semibold text-sage-ink"
                  >
                    <span className="max-w-[100px] truncate">{p.name}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${p.name}`}
                      onClick={() =>
                        setReceiptPhotos((prev) => prev.filter((r) => r.id !== p.id))
                      }
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
              <button
                type="button"
                disabled={scanningReceipt}
                onClick={() => void handleScanReceipt()}
                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-sage dark:text-canvas"
              >
                {scanningReceipt ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {scanningReceipt ? 'Extracting…' : 'Extract prices'}
              </button>
            </div>

            {parsedReceipt && (
              <div className="flex flex-col gap-2 rounded-2xl border border-sage/35 bg-canvas p-3">
                <p className="text-xs font-bold text-ink">
                  {parsedReceipt.storeName} · {parsedReceipt.items.length} items
                </p>
                <ul className="max-h-52 divide-y divide-border-subtle/60 overflow-y-auto text-xs">
                  {parsedReceipt.items.map((item, idx) => (
                    <li
                      key={`${item.itemLabel}-${idx}`}
                      className="flex items-center justify-between gap-2 py-1.5"
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={() =>
                            setParsedReceipt((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    items: prev.items.map((row, i) =>
                                      i === idx
                                        ? { ...row, selected: !row.selected }
                                        : row
                                    ),
                                  }
                                : null
                            )
                          }
                          className="h-4 w-4 shrink-0 rounded accent-sage"
                        />
                        <span className="truncate font-medium text-ink">
                          {item.itemLabel}
                        </span>
                      </label>
                      <span className="shrink-0 font-bold text-sage-ink">
                        {formatPriceCents(item.priceCents)}
                      </span>
                    </li>
                  ))}
                </ul>
                {groceryList && (
                  <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-ink-muted">
                    <input
                      type="checkbox"
                      checked={checkOffMatching}
                      onChange={(e) => setCheckOffMatching(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-sage"
                    />
                    Also check off matching items on Groceries
                  </label>
                )}
                <button
                  type="button"
                  disabled={
                    loggingReceipt ||
                    parsedReceipt.items.every((item) => !item.selected)
                  }
                  onClick={() => void handleLogParsedReceipt()}
                  className="inline-flex h-9 w-fit items-center gap-1.5 rounded-full bg-sage-ink px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-sage dark:text-canvas"
                >
                  {loggingReceipt ? 'Saving…' : 'Log selected prices'}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Open Food Facts Product Search */}
      <section className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5">
        <h2 className="text-sm font-bold text-ink">
          Look up &amp; tag a food product
        </h2>
        <form onSubmit={(e) => void handleProductSearch(e)} className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search food product"
              placeholder="Search brand or product (e.g. Chobani Greek yogurt)…"
              className="w-full rounded-full border border-border-subtle bg-canvas py-2 pr-3 pl-9 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="shrink-0 rounded-full bg-sage-ink px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 dark:bg-sage dark:text-canvas"
          >
            {searching ? 'Searching…' : 'Lookup'}
          </button>
        </form>

        {searchResults.length > 0 && (
          <ul className="flex flex-col gap-2">
            {searchResults.map((product) => (
              <li
                key={product.code}
                className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border-subtle bg-canvas p-2.5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="h-11 w-11 shrink-0 rounded-xl border border-border-subtle bg-white object-contain"
                    />
                  ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-ink-muted">
                      <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-ink">
                      {product.brand ? `${product.brand} · ` : ''}
                      {product.name}
                    </p>
                    <p className="truncate text-[11px] text-ink-muted">
                      {[product.packageSize, product.aisle]
                        .filter(Boolean)
                        .join(' · ') || 'Food product'}
                    </p>
                    {product.tags.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {product.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-semibold text-sage-ink"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <a
                    href={buildInstacartSearchUrl(
                      product.brand ? `${product.brand} ${product.name}` : product.name
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                  >
                    Instacart
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                  <a
                    href={buildTraderJoesSearchUrl(
                      product.brand ? `${product.brand} ${product.name}` : product.name
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                  >
                    Trader Joe&apos;s
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleAddProductToGroceries(product)}
                    className="inline-flex items-center gap-1 rounded-full bg-sage-ink px-3 py-1 text-[11px] font-semibold text-white hover:opacity-90 dark:bg-sage dark:text-canvas"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    Add tagged
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Favorite Supermarkets Filter */}
      <section className="flex flex-col gap-1.5">
        <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
          Quick store links
        </p>
        <div
          className={
            isBento
              ? 'mabs-rail -mx-2.5 gap-1.5 px-2.5 pb-0.5 md:mx-0 md:px-0'
              : 'flex flex-wrap gap-1.5'
          }
        >
          {LOCAL_SUPERMARKETS.map((store) => {
            const active = selectedStoreIds.includes(store.id);
            return (
              <button
                key={store.id}
                type="button"
                aria-pressed={active}
                onClick={() => toggleStoreFilter(store.id)}
                className={`inline-flex shrink-0 snap-start items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  active
                    ? 'border-sage bg-sage-soft text-sage-ink'
                    : 'border-border-subtle bg-surface text-ink-muted hover:text-ink'
                }`}
              >
                {active && <Check className="h-3 w-3" aria-hidden="true" />}
                {store.shortLabel}
              </button>
            );
          })}
        </div>
      </section>

      {/* Basket Summary */}
      {basketSummary.itemsWithPrices > 0 && (
        <section className="vine-box-sm flex flex-col gap-2.5 rounded-3xl bg-surface p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink">Basket comparison</h2>
            {basketSummary.potentialSavingsCents > 0 && (
              <span className="rounded-full bg-sage-soft px-2.5 py-0.5 text-xs font-bold text-sage-ink">
                Best-mix saves {formatPriceCents(basketSummary.potentialSavingsCents)}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {basketSummary.stores.map((row) => (
              <div
                key={row.storeName}
                className="rounded-2xl border border-border-subtle bg-canvas px-3 py-2"
              >
                <p className="truncate text-xs font-bold text-ink">
                  {row.storeName}
                </p>
                <p className="text-sm font-extrabold text-sage-ink">
                  {formatPriceCents(row.totalCents)}
                </p>
                <p className="text-[10px] text-ink-muted">
                  {row.matchedCount} of {basketSummary.totalUncheckedItems} matched
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Grocery Items Comparison List */}
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-bold text-ink">
          Active grocery items ({uncheckedItems.length})
        </h2>
        {uncheckedItems.length === 0 ? (
          <div className="vine-box rounded-3xl bg-surface p-6 text-center text-sm text-ink-muted">
            No unchecked grocery items. Look up a food item above or add items from Lists or Cookbook.
          </div>
        ) : (
          uncheckedItems.map((item) => {
            const meta = normalizeGroceryMetadata(item.metadata);
            const itemKey = normalizeGroceryItemKey(item.title);
            const itemPrices = getLatestEntriesByStore(
              entriesByItemKey.get(itemKey) ?? []
            );
            const cheapest = findCheapestEntry(itemPrices);
            const maxPrice = itemPrices.reduce(
              (m, e) => (e.price_cents > m ? e.price_cents : m),
              cheapest?.price_cents ?? 0
            );
            const savings = cheapest ? Math.max(0, maxPrice - cheapest.price_cents) : 0;
            const searchLabel = meta.brand
              ? `${meta.brand} ${item.title.replace(meta.brand, '').trim()}`
              : item.title;
            const isLogging = loggingItemId === item.id;

            return (
              <article
                key={item.id}
                className="vine-box-sm flex flex-col gap-2.5 rounded-3xl bg-surface p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-start gap-2.5">
                    {meta.imageUrl ? (
                      <img
                        src={meta.imageUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-10 w-10 shrink-0 rounded-xl border border-border-subtle bg-white object-contain"
                      />
                    ) : null}
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-ink">
                        {item.title}
                      </h3>
                      <p className="text-[11px] text-ink-muted">
                        {[meta.quantity, meta.packageSize, meta.aisle, meta.brand]
                          .filter(Boolean)
                          .join(' · ') || 'Grocery item'}
                      </p>
                      {meta.productTags.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {meta.productTags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-ink"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (isLogging) {
                        setLoggingItemId(null);
                      } else {
                        setLoggingItemId(item.id);
                        setPriceValue('');
                        setPriceUnitNote('');
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-sage/40 bg-sage-soft px-3 py-1.5 text-[11px] font-semibold text-sage-ink hover:opacity-90"
                  >
                    {isLogging ? (
                      <>
                        <X className="h-3 w-3" aria-hidden="true" />
                        Cancel
                      </>
                    ) : (
                      <>
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        Log price
                      </>
                    )}
                  </button>
                </div>

                {/* Direct comparison links */}
                <div className="flex flex-wrap gap-1.5">
                  <a
                    href={buildInstacartSearchUrl(searchLabel)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                  >
                    Instacart
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                  <a
                    href={buildUberEatsSearchUrl(searchLabel)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                  >
                    Uber Eats
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                  {activeSupermarkets.map((store) => (
                    <a
                      key={store.id}
                      href={buildStoreSearchUrl(store, searchLabel)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
                    >
                      {store.shortLabel}
                      <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                    </a>
                  ))}
                </div>

                {/* Saved Store Prices */}
                {itemPrices.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5">
                    {itemPrices.map((entry) => {
                      const isBest = cheapest?.id === entry.id;
                      return (
                        <li
                          key={entry.id}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${
                            isBest
                              ? 'border-sage/50 bg-sage-soft font-bold text-sage-ink'
                              : 'border-border-subtle bg-canvas text-ink'
                          }`}
                        >
                          <span>
                            {entry.store_name} ({formatPlatformLabel(entry.platform)}):{' '}
                            {formatPriceCents(entry.price_cents)}
                          </span>
                          {entry.unit_note && (
                            <span className="opacity-75">{entry.unit_note}</span>
                          )}
                          {isBest && savings > 0 && (
                            <span className="rounded-full bg-surface px-1.5 py-0.5 text-[9px] font-bold text-sage-ink">
                              Save {formatPriceCents(savings)}
                            </span>
                          )}
                          <button
                            type="button"
                            aria-label={`Remove price at ${entry.store_name}`}
                            onClick={() => setPendingDeletePrice(entry)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full opacity-70 hover:bg-blush-soft hover:opacity-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* Inline Log Price Form */}
                {isLogging && (
                  <div className="grid grid-cols-1 gap-2 rounded-2xl border border-border-subtle bg-canvas p-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`price-store-${item.id}`}
                        className="mb-1 block text-[11px] font-semibold text-ink-muted"
                      >
                        Store
                      </label>
                      <input
                        id={`price-store-${item.id}`}
                        list={`stores-list-${item.id}`}
                        type="text"
                        value={priceStoreName}
                        onChange={(e) => {
                          const nextStore = e.target.value;
                          setPriceStoreName(nextStore);
                          if (
                            nextStore.trim().toLowerCase() === "trader joe's" &&
                            pricePlatform === 'instacart'
                          ) {
                            setPricePlatform('in_store');
                          }
                        }}
                        className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                      />
                      <datalist id={`stores-list-${item.id}`}>
                        {LOCAL_SUPERMARKETS.map((s) => (
                          <option key={s.id} value={s.name} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label
                        htmlFor={`price-platform-${item.id}`}
                        className="mb-1 block text-[11px] font-semibold text-ink-muted"
                      >
                        Platform
                      </label>
                      <select
                        id={`price-platform-${item.id}`}
                        value={pricePlatform}
                        onChange={(e) =>
                          setPricePlatform(e.target.value as GroceryPricePlatform)
                        }
                        className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                      >
                        {GROCERY_PRICE_PLATFORMS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor={`price-val-${item.id}`}
                        className="mb-1 block text-[11px] font-semibold text-ink-muted"
                      >
                        Price ($)
                      </label>
                      <input
                        id={`price-val-${item.id}`}
                        type="text"
                        inputMode="decimal"
                        value={priceValue}
                        onChange={(e) => setPriceValue(e.target.value)}
                        placeholder="4.99"
                        className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`price-unit-${item.id}`}
                        className="mb-1 block text-[11px] font-semibold text-ink-muted"
                      >
                        Unit note (optional)
                      </label>
                      <input
                        id={`price-unit-${item.id}`}
                        type="text"
                        value={priceUnitNote}
                        onChange={(e) => setPriceUnitNote(e.target.value)}
                        placeholder="per 16 oz"
                        className="w-full rounded-xl border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end">
                      <button
                        type="button"
                        disabled={savingPrice}
                        onClick={() => void handleSavePriceEntry(item)}
                        className="rounded-full bg-sage-ink px-4 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 dark:bg-sage dark:text-canvas"
                      >
                        {savingPrice ? 'Saving…' : 'Save price'}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingDeletePrice)}
        title={`Remove price at ${pendingDeletePrice?.store_name ?? 'store'}?`}
        description="This removes this logged price entry from your shared price book."
        confirmLabel="Remove"
        tone="danger"
        onConfirm={() => {
          const target = pendingDeletePrice;
          setPendingDeletePrice(null);
          if (target) void handleDeletePrice(target.id);
        }}
        onCancel={() => setPendingDeletePrice(null)}
      />
    </div>
  );
}
