'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowUp,
  Bike,
  Car,
  CarFront,
  Coffee,
  DollarSign,
  Heart,
  Home,
  Link2,
  MapPin,
  Music,
  Pencil,
  Phone,
  Plus,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Star,
  Trash2,
  Utensils,
  Wallet,
  X,
  type LucideIcon,
} from '@/components/icons';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  getContrastIconColor,
  isHttpShortcutUrl,
  isSafeShortcutUrl,
  resolveShortcutUrl,
  SHORTCUT_CATEGORIES,
  SHORTCUT_COLOR_SWATCHES,
  type PartnerPaymentHandles,
  type ShortcutRow,
} from '@/lib/shortcuts/defaults';

export interface ShortcutsGridProps {
  initialShortcuts: ShortcutRow[];
  partnerName: string;
  partnerHandles: PartnerPaymentHandles;
  currentUserId?: string;
  loadWarning?: string | null;
}

const ICON_OPTIONS: ReadonlyArray<{
  key: string;
  label: string;
  Icon: LucideIcon;
}> = [
  { key: 'dollar-sign', label: 'Dollar', Icon: DollarSign },
  { key: 'wallet', label: 'Wallet', Icon: Wallet },
  { key: 'shopping-cart', label: 'Cart', Icon: ShoppingCart },
  { key: 'shopping-bag', label: 'Bag', Icon: ShoppingBag },
  { key: 'car', label: 'Car', Icon: Car },
  { key: 'car-front', label: 'Ride', Icon: CarFront },
  { key: 'utensils', label: 'Food', Icon: Utensils },
  { key: 'bike', label: 'Delivery', Icon: Bike },
  { key: 'map-pin', label: 'Pin', Icon: MapPin },
  { key: 'coffee', label: 'Coffee', Icon: Coffee },
  { key: 'phone', label: 'Phone', Icon: Phone },
  { key: 'heart', label: 'Heart', Icon: Heart },
  { key: 'home', label: 'Home', Icon: Home },
  { key: 'music', label: 'Music', Icon: Music },
  { key: 'star', label: 'Star', Icon: Star },
  { key: 'link', label: 'Link', Icon: Link2 },
];

const ICON_MAP = new Map<string, LucideIcon>(
  ICON_OPTIONS.map((option) => [option.key, option.Icon])
);

function getShortcutIcon(name: string): LucideIcon {
  return ICON_MAP.get(name) ?? Link2;
}

function sortShortcuts(rows: ShortcutRow[]): ShortcutRow[] {
  return [...rows].sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.created_at.localeCompare(b.created_at);
  });
}

function getShortcutSubtitle(
  shortcut: ShortcutRow,
  partnerName: string,
  partnerHandles: PartnerPaymentHandles
): string {
  if (shortcut.url_template.includes('{cashapp}')) {
    return partnerHandles.cashapp?.trim()
      ? `Pay ${partnerName}`
      : 'Add $cashtag in Settings';
  }
  if (shortcut.url_template.includes('{paypal}')) {
    return partnerHandles.paypal?.trim()
      ? `Pay ${partnerName}`
      : 'Add PayPal in Settings';
  }
  const slug = shortcut.slug?.toLowerCase() ?? '';
  const lowerUrl = shortcut.url_template.trim().toLowerCase();
  if (
    slug === 'uber' ||
    slug === 'lyft' ||
    lowerUrl.startsWith('uber://') ||
    lowerUrl.startsWith('lyft://')
  ) {
    return 'Get rides';
  }
  if (
    slug === 'uber-eats' ||
    slug === 'doordash' ||
    lowerUrl.startsWith('ubereats://') ||
    lowerUrl.startsWith('doordash://')
  ) {
    return 'Get food delivered';
  }
  if (slug === 'apple-find-my' || lowerUrl.startsWith('findmy://')) {
    return 'Find your things & each other';
  }
  if (isHttpShortcutUrl(shortcut.url_template)) {
    return shortcut.category.charAt(0).toUpperCase() + shortcut.category.slice(1);
  }
  return 'Opens app';
}

function formatHexOrDefault(color: string): string {
  if (/^#[0-9a-fA-F]{6}$/.test(color.trim())) return color.trim();
  switch (color) {
    case 'blush':
      return '#F2A7B5';
    case 'olive':
      return '#A8B44A';
    default:
      return '#5F8575';
  }
}

interface ShortcutFormState {
  label: string;
  url_template: string;
  category: string;
  icon: string;
  color: string;
}

const EMPTY_FORM: ShortcutFormState = {
  label: '',
  url_template: 'https://',
  category: 'general',
  icon: 'link',
  color: '#5F8575',
};

function getWebFallbackUrl(href: string): string | null {
  const lower = href.trim().toLowerCase();
  if (lower.startsWith('uber://')) return 'https://m.uber.com';
  if (lower.startsWith('lyft://')) return 'https://ride.lyft.com';
  if (lower.startsWith('ubereats://')) return 'https://www.ubereats.com';
  if (lower.startsWith('doordash://')) return 'https://www.doordash.com';
  return null;
}

export function ShortcutsGrid({
  initialShortcuts,
  partnerName,
  partnerHandles,
  currentUserId,
  loadWarning = null,
}: ShortcutsGridProps) {
  const [shortcuts, setShortcuts] = useState<ShortcutRow[]>(() =>
    sortShortcuts(initialShortcuts)
  );
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [isReordering, setIsReordering] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingShortcut, setEditingShortcut] = useState<ShortcutRow | null>(
    null
  );
  const [form, setForm] = useState<ShortcutFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const missingPaymentHandles =
    !partnerHandles.cashapp?.trim() || !partnerHandles.paypal?.trim();

  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-shortcuts-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'shortcuts' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as ShortcutRow;
            setShortcuts((prev) =>
              prev.some((s) => s.id === row.id) ? prev : sortShortcuts([...prev, row])
            );
          } else if (payload.eventType === 'UPDATE') {
            const row = payload.new as ShortcutRow;
            setShortcuts((prev) =>
              sortShortcuts(prev.map((s) => (s.id === row.id ? row : s)))
            );
          } else if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) setShortcuts((prev) => prev.filter((s) => s.id !== id));
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    if (!isModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen]);

  function openAddModal() {
    setEditingShortcut(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setConfirmingDelete(false);
    setIsModalOpen(true);
  }

  function openEditModal(shortcut: ShortcutRow) {
    setEditingShortcut(shortcut);
    setForm({
      label: shortcut.label,
      url_template: shortcut.url_template,
      category: shortcut.category || 'general',
      icon: ICON_MAP.has(shortcut.icon) ? shortcut.icon : 'link',
      color: formatHexOrDefault(shortcut.color),
    });
    setFormError(null);
    setConfirmingDelete(false);
    setIsModalOpen(true);
  }

  function closeModal() {
    setIsModalOpen(false);
    setFormError(null);
    setConfirmingDelete(false);
  }

  async function handleSaveShortcut(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = form.label.trim();
    const urlTemplate = form.url_template.trim();

    if (!label) {
      setFormError('Please enter a label for this shortcut.');
      return;
    }

    if (!isSafeShortcutUrl(urlTemplate)) {
      setFormError(
        'Please use https, http, or a supported app link (uber://, lyft://, findmy://, doordash://, ubereats://, cashme://, tel:, facetime:).'
      );
      return;
    }

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setFormError("Couldn't save right now — try again when connected.");
      return;
    }

    setIsSaving(true);
    setFormError(null);
    setStatusError(null);

    try {
      if (editingShortcut && !editingShortcut.id.startsWith('fallback-')) {
        const { data, error } = await supabase
          .from('shortcuts')
          .update({
            label,
            url_template: urlTemplate,
            category: form.category,
            icon: form.icon,
            color: form.color,
          })
          .eq('id', editingShortcut.id)
          .select('*')
          .single();

        if (error || !data) throw error ?? new Error('Update failed');

        const updated = data as ShortcutRow;
        setShortcuts((prev) =>
          sortShortcuts(
            prev.map((entry) => (entry.id === updated.id ? updated : entry))
          )
        );
      } else if (editingShortcut && editingShortcut.slug) {
        const { data, error } = await supabase
          .from('shortcuts')
          .upsert(
            {
              slug: editingShortcut.slug,
              label,
              url_template: urlTemplate,
              category: form.category,
              icon: form.icon,
              color: form.color,
              sort_order: editingShortcut.sort_order,
              is_default: editingShortcut.is_default,
              created_by: currentUserId || null,
            },
            { onConflict: 'slug' }
          )
          .select('*')
          .single();

        if (error || !data) throw error ?? new Error('Save failed');

        const saved = data as ShortcutRow;
        setShortcuts((prev) =>
          sortShortcuts(
            prev.map((entry) =>
              entry.id === editingShortcut.id || entry.id === saved.id
                ? saved
                : entry
            )
          )
        );
      } else {
        const maxSort = shortcuts.reduce(
          (max, entry) => (entry.sort_order > max ? entry.sort_order : max),
          0
        );
        const { data, error } = await supabase
          .from('shortcuts')
          .insert({
            label,
            url_template: urlTemplate,
            category: form.category,
            icon: form.icon,
            color: form.color,
            sort_order: editingShortcut ? editingShortcut.sort_order : maxSort + 1,
            is_default: false,
            created_by: currentUserId || null,
          })
          .select('*')
          .single();

        if (error || !data) throw error ?? new Error('Insert failed');

        const inserted = data as ShortcutRow;
        setShortcuts((prev) =>
          sortShortcuts(
            editingShortcut
              ? prev.map((entry) =>
                  entry.id === editingShortcut.id ? inserted : entry
                )
              : [...prev, inserted]
          )
        );
      }

      closeModal();
    } catch {
      setFormError("Couldn't save that shortcut right now. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteShortcut() {
    if (!editingShortcut || editingShortcut.id.startsWith('fallback-')) {
      setFormError('This default shortcut cannot be deleted while offline.');
      return;
    }

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setFormError("Couldn't delete right now — try again when connected.");
      return;
    }

    setIsSaving(true);
    setFormError(null);
    setStatusError(null);

    try {
      const { error } = await supabase
        .from('shortcuts')
        .delete()
        .eq('id', editingShortcut.id);
      if (error) throw error;

      setShortcuts((prev) =>
        prev.filter((entry) => entry.id !== editingShortcut.id)
      );
      closeModal();
    } catch {
      setFormError("Couldn't delete that shortcut right now. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleMoveShortcut(shortcutId: string, direction: -1 | 1) {
    const index = shortcuts.findIndex((entry) => entry.id === shortcutId);
    const targetIndex = index + direction;
    if (index === -1 || targetIndex < 0 || targetIndex >= shortcuts.length) {
      return;
    }

    const currentItem = shortcuts[index];
    const targetItem = shortcuts[targetIndex];
    if (
      currentItem.id.startsWith('fallback-') ||
      targetItem.id.startsWith('fallback-')
    ) {
      setStatusError('Reorder shortcuts once connected to Supabase.');
      return;
    }

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setStatusError("Couldn't reorder while offline — try again when connected.");
      return;
    }

    const previous = shortcuts;
    const reordered = [...shortcuts];
    reordered[index] = targetItem;
    reordered[targetIndex] = currentItem;
    const withSortOrder = reordered.map((entry, idx) => ({
      ...entry,
      sort_order: idx + 1,
    }));

    setShortcuts(withSortOrder);
    setIsReordering(true);
    setStatusError(null);

    try {
      const updates = withSortOrder.filter((entry, idx) => {
        const original = previous.find((p) => p.id === entry.id);
        return original && original.sort_order !== idx + 1;
      });
      for (const row of updates) {
        const { error } = await supabase
          .from('shortcuts')
          .update({ sort_order: row.sort_order })
          .eq('id', row.id);
        if (error) throw error;
      }
    } catch {
      setShortcuts(previous);
      setStatusError("Couldn't save the new order right now. Please try again.");
    } finally {
      setIsReordering(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="vine-box flex flex-col items-start justify-between gap-4 rounded-3xl bg-surface px-4 py-4 shadow-xs sm:flex-row sm:items-center sm:px-6 sm:py-5">
        <div className="flex items-center gap-3.5">
          <MabelIllustration
            mood="happy"
            size={64}
            className="shrink-0"
            label="Mabel ready to launch shortcuts"
          />
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Quick-Launch Dock
            </h1>
            <p className="mt-0.5 text-sm text-ink-muted">
              One-tap shortcuts for payments, errands, rides, dinner &amp; Find My
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsCustomizing((prev) => !prev)}
            aria-pressed={isCustomizing}
            className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
              isCustomizing
                ? 'border-sage bg-sage-soft text-sage-ink'
                : 'border-border-subtle bg-surface text-ink hover:bg-surface-muted'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            {isCustomizing ? 'Done' : 'Customize'}
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex min-h-10 items-center gap-2 rounded-full bg-sage-ink px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Shortcut
          </button>
        </div>
      </section>

      {loadWarning && (
        <div
          role="status"
          className="rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2.5 text-xs font-medium text-ink"
        >
          {loadWarning}
        </div>
      )}

      {statusError && (
        <div
          role="alert"
          className="rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2.5 text-xs font-medium text-ink"
        >
          {statusError}
        </div>
      )}

      {missingPaymentHandles && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-surface px-4 py-3 text-xs text-ink-muted">
          <span>
            Want Cash App &amp; PayPal tiles pre-addressed to {partnerName}? Add
            payment handles in Settings.
          </span>
          <Link
            href="/settings#handles"
            className="font-semibold text-sage-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            Open Settings
          </Link>
        </div>
      )}

      {shortcuts.length === 0 ? (
        <div className="vine-box rounded-3xl bg-surface p-8 text-center">
          <div className="mx-auto mb-3 flex justify-center">
            <MabelIllustration mood="loaf" size={96} />
          </div>
          <p className="text-sm font-semibold text-ink">No shortcuts yet</p>
          <p className="mt-1 text-xs text-ink-muted">
            Tap &ldquo;Add Shortcut&rdquo; to build your cozy quick-launch dock.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
          {shortcuts.map((shortcut, index) => {
            const Icon = getShortcutIcon(shortcut.icon);
            const badgeColor = formatHexOrDefault(shortcut.color);
            const iconColor = getContrastIconColor(badgeColor);
            const href = resolveShortcutUrl(
              shortcut.url_template,
              partnerHandles
            );
            const isSafe = isSafeShortcutUrl(href);
            const isWeb = isHttpShortcutUrl(href);
            const webFallback = !isWeb ? getWebFallbackUrl(href) : null;
            const subtitle = getShortcutSubtitle(
              shortcut,
              partnerName,
              partnerHandles
            );

            const tileBody = (
              <>
                <span
                  className="flex h-12 w-12 items-center justify-center rounded-2xl shadow-xs ring-1 ring-black/10 dark:ring-white/15"
                  style={{ backgroundColor: badgeColor, color: iconColor }}
                >
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 text-center">
                  <p className="truncate text-sm font-bold text-ink">
                    {shortcut.label}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] font-medium leading-snug text-ink-muted">
                    {subtitle}
                  </p>
                </div>
              </>
            );

            return (
              <div
                key={shortcut.id}
                className="vine-box-sm relative flex flex-col rounded-3xl bg-surface shadow-xs transition hover:shadow-sm"
              >
                {isSafe ? (
                  <a
                    href={href}
                    target={isWeb ? '_blank' : undefined}
                    rel={isWeb ? 'noopener noreferrer' : undefined}
                    className="flex flex-1 flex-col items-center justify-center gap-3 rounded-3xl px-4 py-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                  >
                    {tileBody}
                  </a>
                ) : (
                  <div
                    aria-disabled="true"
                    className="flex flex-1 flex-col items-center justify-center gap-3 rounded-3xl px-4 py-6 opacity-60"
                  >
                    {tileBody}
                  </div>
                )}

                {webFallback && !isCustomizing && (
                  <a
                    href={webFallback}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${shortcut.label} on the web`}
                    className="hidden border-t border-border-subtle py-1.5 text-center text-[11px] font-semibold text-ink-muted transition hover:bg-surface-muted hover:text-ink md:block"
                  >
                    Open on web
                  </a>
                )}

                {isCustomizing && (
                  <div className="flex items-center justify-center gap-1 border-t border-border-subtle px-2 py-2">
                    <button
                      type="button"
                      onClick={() => void handleMoveShortcut(shortcut.id, -1)}
                      disabled={index === 0 || isReordering}
                      aria-label={`Move ${shortcut.label} up`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-ink transition hover:bg-sage-soft disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleMoveShortcut(shortcut.id, 1)}
                      disabled={index === shortcuts.length - 1 || isReordering}
                      aria-label={`Move ${shortcut.label} down`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-ink transition hover:bg-sage-soft disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(shortcut)}
                      aria-label={`Edit ${shortcut.label}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-sage-soft text-sage-ink transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="shortcut-modal-title"
            className="flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-border-subtle bg-surface shadow-xl sm:max-w-lg sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
              <h2
                id="shortcut-modal-title"
                className="text-base font-bold text-ink"
              >
                {editingShortcut ? 'Edit Shortcut' : 'Add Shortcut'}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close shortcut dialog"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-muted text-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={(event) => void handleSaveShortcut(event)}
              className="flex flex-col gap-4 overflow-y-auto px-5 py-4"
            >
              {formError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-blush/50 bg-blush-soft px-3.5 py-2.5 text-xs font-medium text-ink"
                >
                  {formError}
                </div>
              )}

              <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
                Label
                <input
                  type="text"
                  value={form.label}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, label: event.target.value }))
                  }
                  placeholder="e.g. Trader Joe's, Venmo, Maps"
                  className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
                URL or App Link
                <input
                  type="text"
                  value={form.url_template}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      url_template: event.target.value,
                    }))
                  }
                  placeholder="https://... or uber://, findmy://"
                  className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
                />
                <span className="text-[11px] font-normal text-ink-muted">
                  Supports <code>{'${cashapp}'}</code> and{' '}
                  <code>{'{paypal}'}</code> placeholders for pre-addressed
                  partner links.
                </span>
              </label>

              <label className="flex flex-col gap-1.5 text-xs font-semibold text-ink">
                Category
                <select
                  value={form.category}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      category: event.target.value,
                    }))
                  }
                  className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
                >
                  {SHORTCUT_CATEGORIES.map((category) => (
                    <option key={category.value} value={category.value}>
                      {category.label}
                    </option>
                  ))}
                </select>
              </label>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-ink">Icon</p>
                <div className="grid grid-cols-8 gap-1.5">
                  {ICON_OPTIONS.map(({ key, label, Icon }) => {
                    const selected = form.icon === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, icon: key }))
                        }
                        aria-label={`Choose ${label} icon`}
                        aria-pressed={selected}
                        className={`inline-flex h-9 w-full items-center justify-center rounded-xl border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                          selected
                            ? 'border-sage bg-sage-soft text-sage-ink'
                            : 'border-border-subtle bg-canvas text-ink-muted hover:text-ink'
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-ink">Color</p>
                <div className="flex flex-wrap gap-2">
                  {SHORTCUT_COLOR_SWATCHES.map((swatch) => {
                    const selected = form.color.toUpperCase() === swatch;
                    return (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, color: swatch }))
                        }
                        aria-label={`Choose color ${swatch}`}
                        aria-pressed={selected}
                        className={`h-8 w-8 rounded-full border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                          selected
                            ? 'scale-110 border-ink'
                            : 'border-black/10 dark:border-white/20'
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3">
                {editingShortcut ? (
                  confirmingDelete ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleDeleteShortcut()}
                        disabled={isSaving}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-blush px-4 py-2 text-xs font-bold text-[#1C1920] transition hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(false)}
                        className="inline-flex min-h-10 items-center rounded-full px-3 py-2 text-xs font-semibold text-ink-muted hover:text-ink"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(true)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-blush/60 bg-blush-soft px-3.5 py-2 text-xs font-semibold text-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </button>
                  )
                ) : (
                  <span />
                )}

                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex min-h-10 items-center justify-center rounded-full bg-sage-ink px-5 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink"
                >
                  {isSaving ? 'Saving…' : 'Save Shortcut'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
