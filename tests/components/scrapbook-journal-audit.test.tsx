import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ScrapbookHomeWidget } from '@/components/home/tool-widgets/scrapbook-home-widget';
import { JournalTool } from '@/components/tools/journal-tool';
import { ScrapbookTool } from '@/components/tools/scrapbook-tool';
import * as clientUtils from '@/lib/home/client-utils';
import {
  LOCAL_SUPERMARKETS,
  buildStoreSearchUrl,
  buildTraderJoesSearchUrl,
} from '@/lib/tools/grocery-compare';
import {
  applyJournalFormat,
  countJournalWords,
  parseJournalBlocks,
  stripJournalMarkdown,
} from '@/lib/tools/journal-markdown';
import type { JournalEntryRow, ListItemRow, ListRow } from '@/lib/types/domain';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const BUCKET_LIST: ListRow = {
  id: 'list-bucket',
  slug: 'bucket-list',
  name: 'Bucket List',
  type: 'bucket',
  icon: 'camera',
  color: 'blush',
  is_default: true,
  sort_order: 1,
  created_by: 'u-1',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

function makeListItem(id: string, title: string, checked = true): ListItemRow {
  return {
    id,
    list_id: 'list-bucket',
    title,
    notes: null,
    url: null,
    is_checked: checked,
    checked_at: checked ? '2026-10-01T12:00:00Z' : null,
    checked_by: checked ? 'u-1' : null,
    due_date: null,
    person_tag: null,
    metadata: {},
    add_to_calendar: false,
    linked_event_id: null,
    memory_note: null,
    memory_photos: [],
    sort_order: 1,
    created_by: 'u-1',
    updated_by: 'u-1',
    created_at: '2026-10-01T12:00:00Z',
    updated_at: '2026-10-01T12:00:00Z',
  };
}

describe('Scrapbook dynamic header, widget, and share menu', () => {
  test('shows sparse placeholder copy when fewer than 3 entries exist', () => {
    const items = [makeListItem('b-1', 'Item One'), makeListItem('b-2', 'Item Two')];
    const { unmount } = render(
      <ScrapbookTool
        initialLists={[BUCKET_LIST]}
        initialItems={items}
        currentUserId="u-maya"
      />
    );

    expect(screen.getByRole('heading', { name: /^scrapbook$/i })).toBeInTheDocument();
    expect(screen.getByText(/this will fill in as you add to mab's place\./i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /share scrapbook/i })).not.toBeInTheDocument();
    unmount();

    render(
      <ScrapbookHomeWidget
        size="md"
        lists={[BUCKET_LIST]}
        items={items}
        currentUserId="u-maya"
      />
    );
    expect(screen.getByText(/this will fill in as you add to mab's place\./i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /share scrapbook/i })).not.toBeInTheDocument();
  });

  test('replaces sparse copy with Open Lists and Share Scrapbook when populated (>= 3) and posts to chat', async () => {
    const insertMock = vi.fn(async () => ({ error: null }));
    vi.spyOn(clientUtils, 'tryCreateBrowserSupabaseClient').mockReturnValue({
      from: () => ({ insert: insertMock }),
    } as unknown as ReturnType<typeof clientUtils.tryCreateBrowserSupabaseClient>);

    const items = [
      makeListItem('b-1', 'First Trip'),
      makeListItem('b-2', 'Second Trip'),
      makeListItem('b-3', 'Third Trip'),
    ];

    render(
      <ScrapbookTool
        initialLists={[BUCKET_LIST]}
        initialItems={items}
        currentUserId="u-maya"
      />
    );

    expect(
      screen.queryByText(/this will fill in as you add to mab's place\./i)
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /open lists/i })).toHaveAttribute('href', '/lists');

    fireEvent.click(screen.getByRole('button', { name: /share scrapbook/i }));
    expect(screen.getByRole('menuitem', { name: /mab's place/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /messages/i })).toHaveAttribute(
      'href',
      expect.stringContaining('sms:&body=')
    );
    expect(screen.getByRole('menuitem', { name: /signal/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /email/i })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:?subject=')
    );
    expect(screen.getByRole('menuitem', { name: /copy link/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('menuitem', { name: /mab's place/i }));
    await waitFor(() => {
      expect(insertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          sender_id: 'u-maya',
          body: expect.stringContaining("Mab's Place — Scrapbook"),
        })
      );
      expect(screen.getByRole('status')).toHaveTextContent(/shared to chat/i);
    });
  });

  test('ScrapbookHomeWidget shows inline Open Lists and Share Scrapbook buttons when populated', () => {
    const items = [
      makeListItem('b-1', 'First'),
      makeListItem('b-2', 'Second'),
      makeListItem('b-3', 'Third'),
    ];
    render(
      <ScrapbookHomeWidget
        size="md"
        lists={[BUCKET_LIST]}
        items={items}
        currentUserId="u-maya"
      />
    );

    expect(screen.getByRole('link', { name: /open lists/i })).toHaveAttribute('href', '/lists');
    expect(screen.getByRole('button', { name: /share scrapbook/i })).toBeInTheDocument();
    expect(
      screen.queryByText(/this will fill in as you add to mab's place\./i)
    ).not.toBeInTheDocument();
  });
});

describe('Grocery Compare Trader Joe’s URL builders', () => {
  test('builds direct product search URLs for Trader Joe’s, Whole Foods, Walmart, and Instacart stores', () => {
    expect(buildTraderJoesSearchUrl('Mandarin Orange Chicken')).toBe(
      'https://www.traderjoes.com/home/search?q=Mandarin%20Orange%20Chicken&section=products'
    );

    const tj = LOCAL_SUPERMARKETS.find((s) => s.id === 'trader-joes')!;
    const wf = LOCAL_SUPERMARKETS.find((s) => s.id === 'whole-foods')!;
    const wm = LOCAL_SUPERMARKETS.find((s) => s.id === 'walmart')!;
    const mb = LOCAL_SUPERMARKETS.find((s) => s.id === 'market-basket')!;

    expect(buildStoreSearchUrl(tj, 'oat milk')).toContain('traderjoes.com/home/search?q=oat%20milk&section=products');
    expect(buildStoreSearchUrl(wf, 'oat milk')).toContain('amazon.com/s?k=oat%20milk&i=wholefoods');
    expect(buildStoreSearchUrl(wm, 'oat milk')).toContain('walmart.com/search?q=oat%20milk');
    expect(buildStoreSearchUrl(mb, 'oat milk')).toContain('instacart.com/store/market-basket/s?k=oat%20milk');
  });
});

describe('Shared Journal word processor and markdown helpers', () => {
  test('formats selections, counts words, strips markdown, and parses blocks safely', () => {
    const bolded = applyJournalFormat('hello world', 0, 5, 'bold');
    expect(bolded.text).toBe('**hello** world');

    const headed = applyJournalFormat('Weekend plan', 0, 12, 'heading');
    expect(headed.text).toBe('## Weekend plan');

    const bullets = applyJournalFormat('One\nTwo', 0, 7, 'bullet');
    expect(bullets.text).toBe('- One\n- Two');

    const checked = applyJournalFormat('Pack bags', 0, 9, 'checklist');
    expect(checked.text).toBe('- [ ] Pack bags');

    const divided = applyJournalFormat('Top', 3, 3, 'divider');
    expect(divided.text).toBe('Top\n\n---\n');

    expect(countJournalWords('## Heading\n**Two** words')).toBe(3);
    expect(stripJournalMarkdown('## Heading\n- **Bold** item')).toBe('Heading Bold item');

    const blocks = parseJournalBlocks('# Title\n\n> Quote\n\n- A\n- B\n\n- [x] Done');
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'quote',
      'bullet_list',
      'checklist',
    ]);
  });

  test('JournalTool renders word processor toolbar, preview mode, co-edit, and zero moods/prompts', () => {
    vi.spyOn(clientUtils, 'tryCreateBrowserSupabaseClient').mockReturnValue(null);
    const existing: JournalEntryRow = {
      id: 'je-1',
      title: 'Sunday notes',
      body: '## Morning\n\nBought **coffee** and bagels.',
      entry_date: '2026-12-20',
      mood: 'Cozy',
      prompt: 'What made you smile today?',
      photos: [],
      author_id: 'u-sheridan',
      created_at: '2026-12-20T12:00:00Z',
      updated_at: '2026-12-20T12:00:00Z',
    };

    render(
      <JournalTool
        currentUserId="u-maya"
        profilesById={{ 'u-maya': 'Maya', 'u-sheridan': 'Sheridan' }}
        initialEntries={[existing]}
        initialReplies={[]}
      />
    );

    // Zero moods or prompts rendered even when legacy rows have values
    for (const forbidden of [
      'Cozy',
      'Grateful',
      'Silly',
      'Tired',
      'Proud',
      'Adventurous',
      'What made you smile today?',
      'Cozy prompt',
    ]) {
      expect(screen.queryByText(forbidden)).not.toBeInTheDocument();
    }

    // Markdown rendered cleanly
    expect(screen.getByText('Morning').tagName).toBe('H4');
    expect(screen.getByText('coffee').tagName).toBe('STRONG');

    // Open Co-edit into word processor
    fireEvent.click(screen.getByRole('button', { name: /co-edit entry sunday notes/i }));
    expect(screen.getByRole('toolbar', { name: /text formatting/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^bold$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^italic$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^heading$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /bullet list/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /checklist item/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /block quote/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /horizontal rule/i })).toBeInTheDocument();

    // Switch to Preview mode
    fireEvent.click(screen.getByRole('button', { name: /^preview$/i }));
    expect(screen.getAllByText('coffee').length).toBeGreaterThanOrEqual(2);
  });
});
