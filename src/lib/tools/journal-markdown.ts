export type JournalFormatAction =
  | 'bold'
  | 'italic'
  | 'heading'
  | 'bullet'
  | 'checklist'
  | 'quote'
  | 'divider';

export interface JournalFormatResult {
  text: string;
  selectionStart: number;
  selectionEnd: number;
}

export type JournalInlineSpan =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'code'; value: string };

export type JournalBlock =
  | { type: 'heading'; level: 1 | 2 | 3; content: JournalInlineSpan[] }
  | { type: 'quote'; content: JournalInlineSpan[] }
  | { type: 'divider' }
  | { type: 'bullet_list'; items: JournalInlineSpan[][] }
  | {
      type: 'checklist';
      items: Array<{ checked: boolean; content: JournalInlineSpan[] }>;
    }
  | { type: 'paragraph'; content: JournalInlineSpan[] };

function wrapSelection(
  text: string,
  start: number,
  end: number,
  marker: string,
  placeholder: string
): JournalFormatResult {
  const safeStart = Math.max(0, Math.min(start, text.length));
  const safeEnd = Math.max(safeStart, Math.min(end, text.length));
  const selected = text.slice(safeStart, safeEnd);
  const inner = selected || placeholder;
  const replacement = `${marker}${inner}${marker}`;
  const nextText = text.slice(0, safeStart) + replacement + text.slice(safeEnd);
  return {
    text: nextText,
    selectionStart: safeStart + marker.length,
    selectionEnd: safeStart + marker.length + inner.length,
  };
}

function prefixSelectedLines(
  text: string,
  start: number,
  end: number,
  prefix: string
): JournalFormatResult {
  const safeStart = Math.max(0, Math.min(start, text.length));
  const safeEnd = Math.max(safeStart, Math.min(end, text.length));
  const lineStart = text.lastIndexOf('\n', Math.max(0, safeStart - 1)) + 1;
  const nextNewline = text.indexOf('\n', safeEnd);
  const lineEnd = nextNewline === -1 ? text.length : nextNewline;

  const block = text.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  const updated = lines.map((line) =>
    line.startsWith(prefix) ? line.slice(prefix.length) : `${prefix}${line}`
  );
  const joined = updated.join('\n');
  const nextText = text.slice(0, lineStart) + joined + text.slice(lineEnd);
  return {
    text: nextText,
    selectionStart: lineStart,
    selectionEnd: lineStart + joined.length,
  };
}

export function applyJournalFormat(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  action: JournalFormatAction
): JournalFormatResult {
  switch (action) {
    case 'bold':
      return wrapSelection(text, selectionStart, selectionEnd, '**', 'bold');
    case 'italic':
      return wrapSelection(text, selectionStart, selectionEnd, '*', 'italic');
    case 'heading':
      return prefixSelectedLines(text, selectionStart, selectionEnd, '## ');
    case 'bullet':
      return prefixSelectedLines(text, selectionStart, selectionEnd, '- ');
    case 'checklist':
      return prefixSelectedLines(text, selectionStart, selectionEnd, '- [ ] ');
    case 'quote':
      return prefixSelectedLines(text, selectionStart, selectionEnd, '> ');
    case 'divider': {
      const safeStart = Math.max(0, Math.min(selectionStart, text.length));
      const safeEnd = Math.max(safeStart, Math.min(selectionEnd, text.length));
      const before = text.slice(0, safeStart);
      const after = text.slice(safeEnd);
      const lead = before.length > 0 && !before.endsWith('\n') ? '\n\n' : '';
      const trail = after.length > 0 && !after.startsWith('\n') ? '\n\n' : '\n';
      const insertion = `${lead}---${trail}`;
      const cursor = before.length + insertion.length;
      return {
        text: `${before}${insertion}${after}`,
        selectionStart: cursor,
        selectionEnd: cursor,
      };
    }
  }
}

export function countJournalWords(text: string): number {
  const cleaned = stripJournalMarkdown(text).trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function stripJournalMarkdown(text: string): string {
  return text
    .replace(/^\s*#{1,3}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*]\s+\[[ xX]\]\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^\s*---+\s*$/gm, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const INLINE_TOKEN_RE = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g;

export function parseJournalInline(text: string): JournalInlineSpan[] {
  if (!text) return [];
  const spans: JournalInlineSpan[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      spans.push({ type: 'text', value: text.slice(lastIndex, idx) });
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      spans.push({ type: 'bold', value: token.slice(2, -2) });
    } else if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      spans.push({ type: 'code', value: token.slice(1, -1) });
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      spans.push({ type: 'italic', value: token.slice(1, -1) });
    } else {
      spans.push({ type: 'text', value: token });
    }
    lastIndex = idx + token.length;
  }

  if (lastIndex < text.length) {
    spans.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return spans;
}

export function parseJournalBlocks(text: string): JournalBlock[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: JournalBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i] ?? '';
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      blocks.push({ type: 'divider' });
      i += 1;
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = Math.min(3, Math.max(1, headingMatch[1].length)) as 1 | 2 | 3;
      blocks.push({
        type: 'heading',
        level,
        content: parseJournalInline(headingMatch[2]),
      });
      i += 1;
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test((lines[i] ?? '').trim())) {
        quoteLines.push((lines[i] ?? '').trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({
        type: 'quote',
        content: parseJournalInline(quoteLines.join(' ')),
      });
      continue;
    }

    if (/^[-*]\s+\[[ xX]\]\s+/.test(trimmed)) {
      const items: Array<{ checked: boolean; content: JournalInlineSpan[] }> = [];
      while (i < lines.length) {
        const m = /^[-*]\s+\[([ xX])\]\s+(.*)$/.exec((lines[i] ?? '').trim());
        if (!m) break;
        items.push({
          checked: m[1].toLowerCase() === 'x',
          content: parseJournalInline(m[2]),
        });
        i += 1;
      }
      blocks.push({ type: 'checklist', items });
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: JournalInlineSpan[][] = [];
      while (i < lines.length) {
        const line = (lines[i] ?? '').trim();
        if (/^[-*]\s+\[[ xX]\]\s+/.test(line)) break;
        const m = /^[-*]\s+(.*)$/.exec(line);
        if (!m) break;
        items.push(parseJournalInline(m[1]));
        i += 1;
      }
      blocks.push({ type: 'bullet_list', items });
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const line = (lines[i] ?? '').trim();
      if (
        !line ||
        /^---+$/.test(line) ||
        /^#{1,3}\s+/.test(line) ||
        /^>\s?/.test(line) ||
        /^[-*]\s+/.test(line)
      ) {
        break;
      }
      paraLines.push(line);
      i += 1;
    }
    blocks.push({
      type: 'paragraph',
      content: parseJournalInline(paraLines.join(' ')),
    });
  }

  return blocks;
}
