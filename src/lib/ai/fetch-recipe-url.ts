const MAX_REDIRECTS = 3;
const MAX_HTML_BYTES = 350_000;
const MAX_TEXT_CHARS = 10_000;

function isBlockedIpv4(hostname: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!match) return false;
  const octets = match.slice(1).map((n) => Number(n));
  if (octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function validateSafePublicUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Enter a valid http or https recipe URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are allowed.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    throw new Error('URL is missing a hostname.');
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Private or local URLs are not allowed.');
  }

  if (host.includes(':') || host.startsWith('[') || host.endsWith(']')) {
    throw new Error('IPv6 literals are not allowed.');
  }

  if (isBlockedIpv4(host)) {
    throw new Error('Private IP addresses are not allowed.');
  }

  return parsed;
}

function findRecipeJsonLd(node: unknown): Record<string, unknown> | null {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findRecipeJsonLd(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof node !== 'object') return null;

  const obj = node as Record<string, unknown>;
  const typeVal = obj['@type'];
  if (
    (typeof typeVal === 'string' && typeVal.toLowerCase().includes('recipe')) ||
    (Array.isArray(typeVal) &&
      typeVal.some(
        (t) => typeof t === 'string' && t.toLowerCase().includes('recipe')
      ))
  ) {
    return obj;
  }

  if (Array.isArray(obj['@graph'])) {
    return findRecipeJsonLd(obj['@graph']);
  }

  return null;
}

export function extractRecipeTextFromHtml(html: string): string {
  const ldJsonRegex =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = ldJsonRegex.exec(html)) !== null) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as unknown;
      const recipe = findRecipeJsonLd(parsed);
      if (recipe) {
        return JSON.stringify(recipe).slice(0, MAX_TEXT_CHARS);
      }
    } catch {
      // Ignore malformed JSON-LD blocks and keep checking.
    }
  }

  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();

  return stripped.slice(0, MAX_TEXT_CHARS);
}

export async function fetchSafeRecipeText(
  rawUrl: string
): Promise<{ url: string; text: string }> {
  let currentUrl = validateSafePublicUrl(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'MabsPlace/1.0 (personal-household-app)',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
      },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error('Recipe page redirected too many times.');
      }
      currentUrl = validateSafePublicUrl(new URL(location, currentUrl).toString());
      continue;
    }

    if (!response.ok) {
      throw new Error('Could not fetch that recipe URL.');
    }

    const reader = response.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder();
      let bytesRead = 0;
      while (bytesRead < MAX_HTML_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        bytesRead += value.byteLength;
        html += decoder.decode(value, { stream: true });
      }
      await reader.cancel().catch(() => {});
    } else {
      html = (await response.text()).slice(0, MAX_HTML_BYTES);
    }

    const text = extractRecipeTextFromHtml(html);
    if (!text) {
      throw new Error('Could not find readable recipe text on that page.');
    }

    return { url: currentUrl.toString(), text };
  }

  throw new Error('Could not fetch that recipe URL.');
}
