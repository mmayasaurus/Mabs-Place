'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Image,
  KeyRound,
  Loader2,
  Pencil,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from '@/components/icons';
import { ToolBackHeader } from '@/components/tools/tool-back-header';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { prepareAiImageData } from '@/lib/ai/client-image';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import type { VaultCategory, VaultItemRow } from '@/lib/types/domain';

const CATEGORIES: ReadonlyArray<{ id: VaultCategory; label: string }> = [
  { id: 'home', label: 'Home & Wi-Fi' },
  { id: 'mabel', label: 'Mabel & Vet' },
  { id: 'contacts', label: 'Contacts' },
  { id: 'misc', label: 'Sizes & Misc' },
];

export interface VaultToolProps {
  currentUserId: string;
  initialItems: VaultItemRow[];
}

export function VaultTool({ currentUserId, initialItems }: VaultToolProps) {
  const [items, setItems] = useState<VaultItemRow[]>(initialItems);
  const [categoryFilter, setCategoryFilter] = useState<'all' | VaultCategory>('all');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<VaultCategory>('home');
  const [label, setLabel] = useState('');
  const [value, setValue] = useState('');
  const [notes, setNotes] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingDeleteItem, setPendingDeleteItem] = useState<VaultItemRow | null>(null);
  const [scanText, setScanText] = useState('');
  const [scanningVault, setScanningVault] = useState(false);
  const vaultFileRef = useRef<HTMLInputElement>(null);

  async function runVaultParse(payload: { text?: string; photo?: File }) {
    setScanningVault(true);
    setErrorMessage(null);
    try {
      const images = payload.photo ? [await prepareAiImageData(payload.photo)] : [];
      const res = await fetch('/api/ai/vault/parse', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: payload.text?.trim() || undefined,
          images,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        entry?: {
          category?: VaultCategory;
          label?: string;
          value?: string;
          notes?: string | null;
        };
        error?: string;
      } | null;

      if (!res.ok || !data?.entry) {
        setErrorMessage(data?.error || 'Could not extract info from that input.');
        return;
      }
      if (data.entry.category) setCategory(data.entry.category);
      if (data.entry.label) setLabel(data.entry.label);
      if (data.entry.value) setValue(data.entry.value);
      if (data.entry.notes) setNotes(data.entry.notes);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not scan label.'
      );
    } finally {
      setScanningVault(false);
    }
  }

  function handleVaultPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void runVaultParse({ photo: file });
    }
  }

  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('mabs-vault-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'vault_items' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as VaultItemRow;
            setItems((prev) =>
              prev.some((i) => i.id === row.id) ? prev : [row, ...prev]
            );
          } else if (payload.eventType === 'UPDATE') {
            const row = payload.new as VaultItemRow;
            setItems((prev) => prev.map((i) => (i.id === row.id ? row : i)));
          } else if (payload.eventType === 'DELETE') {
            const id = (payload.old as { id?: string }).id;
            if (id) setItems((prev) => prev.filter((i) => i.id !== id));
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...items]
      .filter((item) => {
        if (categoryFilter !== 'all' && item.category !== categoryFilter) {
          return false;
        }
        if (!q) return true;
        return (
          item.label.toLowerCase().includes(q) ||
          item.value.toLowerCase().includes(q) ||
          (item.notes ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        return b.created_at.localeCompare(a.created_at);
      });
  }, [items, categoryFilter, search]);

  function resetForm() {
    setEditingId(null);
    setCategory('home');
    setLabel('');
    setValue('');
    setNotes('');
    setIsPinned(false);
  }

  function startEdit(item: VaultItemRow) {
    setEditingId(item.id);
    setCategory(item.category);
    setLabel(item.label);
    setValue(item.value);
    setNotes(item.notes ?? '');
    setIsPinned(item.is_pinned);
    setFormOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!label.trim() || !value.trim()) {
      setErrorMessage('Enter both a label and a value before saving.');
      return;
    }
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMessage('Reconnect to save vault cards.');
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    try {
      if (editingId) {
        const { data, error } = await supabase
          .from('vault_items')
          .update({
            category,
            label: label.trim(),
            value: value.trim(),
            notes: notes.trim() || null,
            is_pinned: isPinned,
            updated_by: currentUserId || null,
          })
          .eq('id', editingId)
          .select('*')
          .single();
        if (error || !data) {
          setErrorMessage("Couldn't update that vault card right now.");
          return;
        }
        const updated = data as VaultItemRow;
        setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      } else {
        const { data, error } = await supabase
          .from('vault_items')
          .insert({
            category,
            label: label.trim(),
            value: value.trim(),
            notes: notes.trim() || null,
            is_pinned: isPinned,
            created_by: currentUserId || null,
            updated_by: currentUserId || null,
          })
          .select('*')
          .single();
        if (error || !data) {
          setErrorMessage("Couldn't save that vault card right now.");
          return;
        }
        const created = data as VaultItemRow;
        setItems((prev) =>
          prev.some((i) => i.id === created.id) ? prev : [created, ...prev]
        );
      }
      resetForm();
      setFormOpen(false);
    } catch {
      setErrorMessage("Couldn't save that vault card right now.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMessage('Reconnect to delete vault cards.');
      return;
    }
    setErrorMessage(null);
    const { error } = await supabase.from('vault_items').delete().eq('id', id);
    if (error) {
      setErrorMessage("Couldn't delete that vault card right now.");
      return;
    }
    setItems((prev) => prev.filter((i) => i.id !== id));
  }

  async function handleCopy(item: VaultItemRow) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(item.value);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = item.value;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (ok) {
          setCopiedId(item.id);
          window.setTimeout(() => setCopiedId(null), 1500);
        } else {
          setErrorMessage('Copy failed — long-press or select the text to copy.');
        }
      } catch {
        setErrorMessage('Copy failed — long-press or select the text to copy.');
      }
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ToolBackHeader
        title="House & Pet Vault"
        subtitle="One-tap copy for Wi-Fi, Mabel's vet, contacts & sizes"
        icon={<KeyRound className="h-6 w-6" aria-hidden="true" />}
        action={
          <button
            type="button"
            onClick={() => {
              if (formOpen) {
                resetForm();
                setFormOpen(false);
              } else {
                setFormOpen(true);
              }
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-sage-ink px-3.5 text-xs font-semibold text-white hover:opacity-90 dark:bg-sage dark:text-canvas"
          >
            {formOpen ? (
              <>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Close
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Info
              </>
            )}
          </button>
        }
      />

      {errorMessage && (
        <p
          role="alert"
          className="rounded-2xl border border-blush bg-blush-soft px-3.5 py-2 text-xs font-medium text-ink"
        >
          {errorMessage}
        </p>
      )}

      {formOpen && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="vine-box flex flex-col gap-3 rounded-3xl bg-surface p-4 shadow-xs sm:p-5"
        >
          <h2 className="text-sm font-bold text-ink">
            {editingId ? 'Edit vault card' : 'Add important info'}
          </h2>
          {!editingId && (
            <div className="flex flex-col gap-2 rounded-2xl border border-sage/35 bg-sage-soft/40 p-3">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sage-ink">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Snap a label or paste text to auto-fill
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={scanText}
                  onChange={(e) => setScanText(e.target.value)}
                  aria-label="Paste label or contact text"
                  placeholder="Wi-Fi router label, vet phone, policy #…"
                  className="min-w-0 flex-1 rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-xs text-ink"
                />
                <input
                  ref={vaultFileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleVaultPhoto}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={scanningVault}
                  onClick={() => vaultFileRef.current?.click()}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-border-subtle bg-surface px-2.5 text-[11px] font-semibold text-ink hover:bg-surface-muted disabled:opacity-45"
                >
                  <Image className="h-3.5 w-3.5" aria-hidden="true" />
                  Label photo
                </button>
                <button
                  type="button"
                  disabled={scanningVault || !scanText.trim()}
                  onClick={() => void runVaultParse({ text: scanText })}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-sage-ink px-3 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-45 dark:bg-sage dark:text-canvas"
                >
                  {scanningVault ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    'Fill'
                  )}
                </button>
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as VaultCategory)}
                className="rounded-2xl border border-border-subtle bg-canvas px-3 py-2 text-sm text-ink"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
              Label
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Wi-Fi Password, Vet Phone"
                className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink sm:col-span-2">
              Value (copied with one tap)
              <input
                type="text"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="Password, phone number, microchip ID, paint hex…"
                className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-ink sm:col-span-2">
              Notes (optional)
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Extra context, hours, or instructions…"
                className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="h-4 w-4 rounded accent-sage"
              />
              Pin to top
            </label>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-sage-ink px-5 py-2 text-xs font-semibold text-white dark:bg-sage dark:text-canvas"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-col gap-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vault…"
            aria-label="Search vault"
            className="w-full rounded-full border border-border-subtle bg-surface py-2 pr-3 pl-9 text-sm text-ink"
          />
        </div>
        <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold ${
              categoryFilter === 'all'
                ? 'border-sage bg-sage-soft text-sage-ink'
                : 'border-border-subtle bg-surface text-ink-muted'
            }`}
          >
            All
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoryFilter(c.id)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                categoryFilter === c.id
                  ? 'border-sage bg-sage-soft text-sage-ink'
                  : 'border-border-subtle bg-surface text-ink-muted'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="vine-box flex flex-col items-center rounded-3xl bg-surface p-8 text-center">
          <MabelIllustration mood="peeking" size={96} label="Mabel guarding your vault" />
          <p className="mt-2 text-sm font-bold text-ink">
            {items.length === 0 ? 'Nothing stored here yet' : 'No matching items'}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {items.length === 0
              ? "Save Wi-Fi info, Mabel's microchip, vet numbers, paint colors & sizes so neither of you has to dig for them."
              : 'Try a different category or search query.'}
          </p>
          {(categoryFilter !== 'all' || search.trim().length > 0) && (
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('all');
                setSearch('');
              }}
              className="mt-3 rounded-full border border-border-subtle bg-canvas px-4 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {filteredItems.map((item) => {
            const catLabel =
              CATEGORIES.find((c) => c.id === item.category)?.label ?? 'Misc';
            return (
              <article
                key={item.id}
                className="vine-box-sm flex flex-col gap-2 rounded-3xl bg-surface p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                      {item.is_pinned && (
                        <Pin className="h-3 w-3 text-blush" aria-hidden="true" />
                      )}
                      <span>{catLabel}</span>
                    </div>
                    <h3 className="truncate text-sm font-bold text-ink">
                      {item.label}
                    </h3>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      aria-label={`Edit ${item.label}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface-muted text-ink"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteItem(item)}
                      aria-label={`Delete ${item.label}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-blush-soft text-ink"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-2xl border border-border-subtle bg-canvas px-3 py-2">
                  <span className="min-w-0 break-all font-mono text-xs font-semibold text-ink">
                    {item.value}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(item)}
                    aria-label={`Copy ${item.label}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sage-soft px-2.5 py-1 text-[11px] font-bold text-sage-ink"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>
                </div>

                {item.notes && (
                  <p className="text-xs text-ink-muted">{item.notes}</p>
                )}
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteItem)}
        title={`Delete "${pendingDeleteItem?.label ?? 'vault card'}"?`}
        description="This removes this card from the shared vault on both phones."
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => {
          const target = pendingDeleteItem;
          setPendingDeleteItem(null);
          if (target) void handleDelete(target.id);
        }}
        onCancel={() => setPendingDeleteItem(null)}
      />
    </div>
  );
}
