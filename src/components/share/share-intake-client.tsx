'use client';

import { useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  Check,
  ChefHat,
  Copy,
  ListChecks,
  MessageCircleHeart,
  Sparkles,
} from '@/components/icons';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import { sanitizeExternalUrl } from '@/lib/lists/schemas';
import { parseSharedPayload } from '@/lib/share/parse-share';
import type { ListRow } from '@/lib/types/domain';

export interface ShareIntakeClientProps {
  currentUserId: string;
  lists: ListRow[];
  initialTitle?: string;
  initialText?: string;
  initialUrl?: string;
}

export function ShareIntakeClient({
  currentUserId,
  lists,
  initialTitle = '',
  initialText = '',
  initialUrl = '',
}: ShareIntakeClientProps) {
  const parsed = useMemo(
    () =>
      parseSharedPayload({
        title: initialTitle,
        text: initialText,
        url: initialUrl,
      }),
    [initialTitle, initialText, initialUrl]
  );

  const defaultDestination = useMemo(() => {
    if (parsed.suggestedTarget === 'cookbook') return 'tool:cookbook';
    if (parsed.suggestedTarget === 'chat') return 'tool:chat';
    const match = lists.find((l) => l.type === parsed.suggestedTarget);
    if (match) return `list:${match.id}`;
    return lists[0] ? `list:${lists[0].id}` : 'tool:chat';
  }, [parsed.suggestedTarget, lists]);

  const [title, setTitle] = useState(parsed.title);
  const [url, setUrl] = useState(parsed.url ?? '');
  const [notes, setNotes] = useState(parsed.notes);
  const [destination, setDestination] = useState(defaultDestination);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedLink, setSavedLink] = useState<{ href: string; label: string } | null>(
    null
  );
  const [copiedShortcut, setCopiedShortcut] = useState(false);

  const shortcutTemplateUrl = 'https://mabs-place.vercel.app/share?url=';

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanUrl = sanitizeExternalUrl(url);
    if (!cleanTitle && !cleanUrl) {
      setErrorMsg('Enter a title or link to save.');
      return;
    }

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setErrorMsg('Reconnect to save shared items.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setSavedLink(null);

    try {
      if (destination === 'tool:cookbook') {
        const { error } = await supabase.from('recipes').insert({
          title: cleanTitle || 'Saved Recipe',
          template_type: 'weeknight',
          description: notes.trim() || null,
          source_url: cleanUrl,
          tags: ['Shared'],
          steps: [],
          is_favorite: false,
          created_by: currentUserId || null,
          updated_by: currentUserId || null,
        });
        if (error) throw error;
        setSavedLink({ href: '/tools/cookbook', label: 'Open Cookbook' });
        return;
      }

      if (destination === 'tool:chat') {
        const bodyParts = [cleanTitle, notes.trim(), cleanUrl].filter(Boolean);
        const { error } = await supabase.from('chat_messages').insert({
          sender_id: currentUserId || null,
          kind: 'text',
          body: bodyParts.join('\n'),
        });
        if (error) throw error;
        setSavedLink({ href: '/chat', label: 'Open Private Chat' });
        return;
      }

      const listId = destination.replace(/^list:/, '');
      const list = lists.find((l) => l.id === listId);
      if (!list) {
        setErrorMsg('Pick a destination list.');
        return;
      }

      const { error } = await supabase.from('list_items').insert({
        list_id: list.id,
        title: cleanTitle || cleanUrl || 'Shared item',
        notes: notes.trim() || null,
        url: cleanUrl,
        is_checked: false,
        metadata: {},
        sort_order: 9999,
        created_by: currentUserId || null,
        updated_by: currentUserId || null,
      });
      if (error) throw error;
      setSavedLink({
        href: `/lists/${list.id}`,
        label: `Open ${list.name}`,
      });
    } catch {
      setErrorMsg("Couldn't save that right now. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyTemplate() {
    try {
      await navigator.clipboard.writeText(shortcutTemplateUrl);
      setCopiedShortcut(true);
      window.setTimeout(() => setCopiedShortcut(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <section className="vine-box flex items-center justify-between gap-4 rounded-3xl bg-surface px-5 py-4 shadow-xs">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
            Quick Share Inbox
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            Save any link, movie, restaurant, or recipe into Mab&apos;s Place
          </p>
        </div>
        <MabelIllustration
          mood="happy"
          size={72}
          className="shrink-0"
          label="Mabel catching a shared link"
        />
      </section>

      {savedLink ? (
        <section
          role="status"
          className="vine-box flex flex-col items-center gap-3 rounded-3xl bg-surface px-5 py-8 text-center shadow-xs"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-sage-soft text-sage-ink">
            <Check className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="text-base font-bold text-ink">Saved to Mab&apos;s Place!</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link
              href={savedLink.href}
              className="inline-flex h-10 items-center rounded-full bg-sage-ink px-5 text-xs font-semibold text-white hover:opacity-90 dark:bg-sage dark:text-canvas"
            >
              {savedLink.label}
            </Link>
            <button
              type="button"
              onClick={() => {
                setSavedLink(null);
                setTitle('');
                setUrl('');
                setNotes('');
              }}
              className="inline-flex h-10 items-center rounded-full border border-border-subtle bg-canvas px-4 text-xs font-semibold text-ink"
            >
              Share another
            </button>
          </div>
        </section>
      ) : (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="vine-box flex flex-col gap-4 rounded-3xl bg-surface p-5 shadow-xs"
        >
          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2 text-xs font-medium text-ink"
            >
              {errorMsg}
            </div>
          )}

          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">
            Title
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Restaurant, movie, recipe, or note…"
              className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">
            Link URL (optional)
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://…"
              className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-sm font-normal text-ink"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-muted">
            Notes (optional)
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Why we want to check this out…"
              className="rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm font-normal text-ink"
            />
          </label>

          <div className="flex flex-col gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
              <Sparkles className="h-3.5 w-3.5 text-sage-ink" aria-hidden="true" />
              Save to (auto-picked based on your link)
            </p>
            <div className="flex flex-wrap gap-2">
              {lists.map((list) => {
                const value = `list:${list.id}`;
                const active = destination === value;
                return (
                  <button
                    key={list.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDestination(value)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-sage bg-sage-soft text-sage-ink'
                        : 'border-border-subtle bg-canvas text-ink-muted hover:text-ink'
                    }`}
                  >
                    <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                    {list.name}
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={destination === 'tool:cookbook'}
                onClick={() => setDestination('tool:cookbook')}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  destination === 'tool:cookbook'
                    ? 'border-sage bg-sage-soft text-sage-ink'
                    : 'border-border-subtle bg-canvas text-ink-muted hover:text-ink'
                }`}
              >
                <ChefHat className="h-3.5 w-3.5" aria-hidden="true" />
                Recipe Cookbook
              </button>
              <button
                type="button"
                aria-pressed={destination === 'tool:chat'}
                onClick={() => setDestination('tool:chat')}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  destination === 'tool:chat'
                    ? 'border-sage bg-sage-soft text-sage-ink'
                    : 'border-border-subtle bg-canvas text-ink-muted hover:text-ink'
                }`}
              >
                <MessageCircleHeart className="h-3.5 w-3.5" aria-hidden="true" />
                Private Chat
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 items-center justify-center rounded-full bg-sage-ink px-6 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50 dark:bg-sage dark:text-canvas"
          >
            {saving ? 'Saving…' : "Save to Mab's Place"}
          </button>
        </form>
      )}

      <details className="vine-box-sm rounded-3xl bg-surface p-4 text-xs text-ink-muted shadow-xs">
        <summary className="cursor-pointer font-bold text-ink">
          Set up iPhone Share Sheet (Apple Shortcuts)
        </summary>
        <div className="mt-3 flex flex-col gap-2 leading-relaxed">
          <p>
            iOS Safari doesn&apos;t yet read manifest <code>share_target</code>{' '}
            directly, so you can make a 2-step Apple Shortcut that shows up in
            every app&apos;s Share Sheet:
          </p>
          <ol className="list-decimal space-y-1 pl-4">
            <li>
              Open <strong>Shortcuts</strong> → tap <strong>+</strong> → enable{' '}
              <strong>Show in Share Sheet</strong> (URLs &amp; Text).
            </li>
            <li>
              Add <strong>URL Encode</strong> on Shortcut Input, then{' '}
              <strong>Open URLs</strong> with the prefix below + encoded input.
            </li>
          </ol>
          <div className="mt-1 flex items-center gap-2 rounded-xl border border-border-subtle bg-canvas px-3 py-2">
            <code className="min-w-0 flex-1 truncate text-[11px] text-ink">
              {shortcutTemplateUrl}
            </code>
            <button
              type="button"
              onClick={() => void handleCopyTemplate()}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sage-soft px-2.5 py-1 text-[11px] font-semibold text-sage-ink"
            >
              {copiedShortcut ? (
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
        </div>
      </details>
    </div>
  );
}
