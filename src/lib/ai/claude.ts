export const CLAUDE_DEFAULT_MODEL = 'claude-sonnet-5-5';
export const CLAUDE_FAST_MODEL = 'claude-haiku-5-5';

const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
const MAX_TOTAL_IMAGE_BASE64_CHARS = 4_800_000;

export type AiImageMediaType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/gif';

export interface AiImageInput {
  mediaType: AiImageMediaType;
  base64: string;
}

export interface AiSourceCitation {
  title: string;
  url: string;
}

export interface ClaudeMessageInput {
  role: 'user' | 'assistant';
  text: string;
  images?: AiImageInput[];
}

export type ClaudeApiErrorCode =
  | 'MISSING_KEY'
  | 'RATE_LIMIT'
  | 'UPSTREAM_ERROR'
  | 'NETWORK_ERROR'
  | 'INVALID_RESPONSE';

export class ClaudeApiError extends Error {
  readonly code: ClaudeApiErrorCode;
  readonly status: number;

  constructor(code: ClaudeApiErrorCode, status: number, message: string) {
    super(message);
    this.name = 'ClaudeApiError';
    this.code = code;
    this.status = status;
  }
}

const ALLOWED_MEDIA_TYPES = new Set<AiImageMediaType>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export function isClaudeConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

export function sanitizeAiImages(raw: unknown, maxCount = 3): AiImageInput[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const results: AiImageInput[] = [];
  let totalChars = 0;

  for (const entry of raw) {
    if (results.length >= maxCount) break;
    if (!entry || typeof entry !== 'object') continue;
    const candidate = entry as { mediaType?: unknown; base64?: unknown };
    const mediaType =
      typeof candidate.mediaType === 'string'
        ? (candidate.mediaType.trim().toLowerCase() as AiImageMediaType)
        : null;
    const rawBase64 =
      typeof candidate.base64 === 'string' ? candidate.base64.trim() : '';

    if (!mediaType || !ALLOWED_MEDIA_TYPES.has(mediaType) || !rawBase64) {
      continue;
    }

    const stripped = rawBase64.replace(/^data:[^;]+;base64,/i, '').trim();
    if (!stripped) continue;
    if (totalChars + stripped.length > MAX_TOTAL_IMAGE_BASE64_CHARS) {
      break;
    }
    totalChars += stripped.length;
    results.push({ mediaType, base64: stripped });
  }

  return results;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function pushCitation(
  list: AiSourceCitation[],
  seen: Set<string>,
  rawUrl: unknown,
  rawTitle: unknown
) {
  if (list.length >= 6) return;
  if (typeof rawUrl !== 'string') return;
  const url = rawUrl.trim();
  if (!url || !isSafeHttpUrl(url) || seen.has(url)) return;
  seen.add(url);
  const title =
    typeof rawTitle === 'string' && rawTitle.trim()
      ? rawTitle.trim().slice(0, 120)
      : (() => {
          try {
            return new URL(url).hostname.replace(/^www\./, '');
          } catch {
            return 'Source';
          }
        })();
  list.push({ title, url });
}

interface AnthropicContentBlock {
  type?: string;
  text?: string;
  citations?: Array<{ url?: string; title?: string }>;
  content?: unknown;
}

interface AnthropicResponseBody {
  content?: AnthropicContentBlock[];
  error?: { type?: string; message?: string };
}

export async function callClaudeText(params: {
  model?: string;
  system?: string;
  messages: ClaudeMessageInput[];
  maxTokens?: number;
  enableWebSearch?: boolean;
}): Promise<{ text: string; sources: AiSourceCitation[] }> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    throw new ClaudeApiError(
      'MISSING_KEY',
      503,
      'ANTHROPIC_API_KEY is not configured.'
    );
  }

  const formattedMessages = params.messages.map((msg) => {
    const blocks: Array<Record<string, unknown>> = [];
    if (msg.images && msg.images.length > 0) {
      for (const img of msg.images) {
        blocks.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: img.mediaType,
            data: img.base64,
          },
        });
      }
    }
    blocks.push({
      type: 'text',
      text: msg.text || 'See attached image.',
    });
    return {
      role: msg.role,
      content: blocks,
    };
  });

  const payload: Record<string, unknown> = {
    model: params.model ?? CLAUDE_DEFAULT_MODEL,
    max_tokens: params.maxTokens ?? 1400,
    messages: formattedMessages,
  };

  if (params.system && params.system.trim()) {
    payload.system = params.system.trim();
  }

  if (params.enableWebSearch) {
    payload.tools = [
      {
        type: 'web_search_20250305',
        name: 'web_search',
        max_uses: 3,
      },
    ];
  }

  let response: Response;
  try {
    response = await fetch(ANTHROPIC_MESSAGES_URL, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(45_000),
      cache: 'no-store',
    });
  } catch {
    throw new ClaudeApiError(
      'NETWORK_ERROR',
      503,
      'Unable to reach Claude right now. Try again shortly.'
    );
  }

  if (response.status === 429) {
    throw new ClaudeApiError(
      'RATE_LIMIT',
      429,
      'Rate limit reached. Try again in a moment.'
    );
  }

  const body = (await response.json().catch(() => null)) as
    | AnthropicResponseBody
    | null;

  if (!response.ok) {
    throw new ClaudeApiError(
      'UPSTREAM_ERROR',
      response.status >= 400 && response.status < 600 ? response.status : 502,
      body?.error?.message?.slice(0, 180) ||
        'Claude could not complete that request.'
    );
  }

  const blocks = Array.isArray(body?.content) ? body.content : [];
  const textParts: string[] = [];
  const sources: AiSourceCitation[] = [];
  const seenUrls = new Set<string>();

  for (const block of blocks) {
    if (block.type === 'text' && typeof block.text === 'string') {
      textParts.push(block.text);
      if (Array.isArray(block.citations)) {
        for (const citation of block.citations) {
          pushCitation(sources, seenUrls, citation.url, citation.title);
        }
      }
    } else if (
      block.type === 'web_search_tool_result' &&
      Array.isArray(block.content)
    ) {
      for (const item of block.content) {
        if (item && typeof item === 'object') {
          const entry = item as { url?: unknown; title?: unknown };
          pushCitation(sources, seenUrls, entry.url, entry.title);
        }
      }
    }
  }

  const text = textParts.join('\n').trim();
  if (!text) {
    throw new ClaudeApiError(
      'INVALID_RESPONSE',
      502,
      'Received an empty response from Claude.'
    );
  }

  return { text, sources };
}

export function extractJsonFromClaudeText<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const fencedMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  const tryParse = (value: string): { ok: true; data: T } | { ok: false } => {
    try {
      return { ok: true, data: JSON.parse(value) as T };
    } catch {
      return { ok: false };
    }
  };

  const direct = tryParse(candidate);
  if (direct.ok) return direct.data;

  const firstObj = candidate.indexOf('{');
  const lastObj = candidate.lastIndexOf('}');
  const firstArr = candidate.indexOf('[');
  const lastArr = candidate.lastIndexOf(']');

  let start = -1;
  let end = -1;
  if (firstObj !== -1 && lastObj > firstObj) {
    start = firstObj;
    end = lastObj;
  }
  if (
    firstArr !== -1 &&
    lastArr > firstArr &&
    (start === -1 || firstArr < start)
  ) {
    start = firstArr;
    end = lastArr;
  }

  if (start !== -1 && end > start) {
    const sliced = tryParse(candidate.slice(start, end + 1));
    if (sliced.ok) return sliced.data;
  }

  throw new ClaudeApiError(
    'INVALID_RESPONSE',
    502,
    'Could not parse structured response from Claude.'
  );
}

export async function callClaudeJson<T>(params: {
  model?: string;
  system: string;
  userText: string;
  images?: AiImageInput[];
  maxTokens?: number;
}): Promise<T> {
  const systemWithJsonRule = `${params.system.trim()}\n\nReturn ONLY valid JSON matching the requested schema. No markdown fences, no commentary outside the JSON.`;
  const result = await callClaudeText({
    model: params.model ?? CLAUDE_DEFAULT_MODEL,
    system: systemWithJsonRule,
    messages: [
      {
        role: 'user',
        text: params.userText,
        images: params.images,
      },
    ],
    maxTokens: params.maxTokens ?? 1600,
    enableWebSearch: false,
  });
  return extractJsonFromClaudeText<T>(result.text);
}

export function claudeErrorStatus(error: unknown): {
  status: number;
  message: string;
  code: string;
} {
  if (error instanceof ClaudeApiError) {
    return {
      status: error.status,
      message: error.message,
      code: error.code,
    };
  }
  return {
    status: 500,
    message: 'Unexpected AI request error.',
    code: 'INTERNAL_ERROR',
  };
}
