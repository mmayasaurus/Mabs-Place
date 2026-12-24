import { lookup as dnsLookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';

const MAX_REDIRECTS = 3;
const MAX_HTML_BYTES = 350_000;
const MAX_TEXT_CHARS = 10_000;
const REQUEST_TIMEOUT_MS = 8_000;

export function normalizeHostname(rawHostname: string): string {
  return rawHostname.trim().toLowerCase().replace(/\.+$/, '');
}

function parseIpv4Octets(ip: string): number[] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!match) return null;
  const octets = match.slice(1).map((n) => Number(n));
  if (octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return octets;
}

function isBlockedIpv4(ip: string): boolean {
  const octets = parseIpv4Octets(ip);
  if (!octets) return true;
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 127) return true; // Loopback 127.0.0.0/8
  if (a === 169 && b === 254) return true; // Link-local / IMDS 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // 192.0.0.0/24, TEST-NET-1
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // Multicast / reserved 224.0.0.0/4+
  return false;
}

function expandIpv6ToWords(rawIp: string): number[] | null {
  let clean = rawIp.trim().toLowerCase();
  const zoneIdx = clean.indexOf('%');
  if (zoneIdx !== -1) clean = clean.slice(0, zoneIdx);

  // Convert trailing dotted IPv4 (e.g. ::ffff:127.0.0.1) into two hex words.
  const lastColon = clean.lastIndexOf(':');
  if (lastColon !== -1 && clean.slice(lastColon + 1).includes('.')) {
    const v4 = parseIpv4Octets(clean.slice(lastColon + 1));
    if (!v4) return null;
    const w1 = ((v4[0] << 8) | v4[1]).toString(16);
    const w2 = ((v4[2] << 8) | v4[3]).toString(16);
    clean = `${clean.slice(0, lastColon + 1)}${w1}:${w2}`;
  }

  const halves = clean.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right =
    halves.length === 2 && halves[1]
      ? halves[1].split(':').filter(Boolean)
      : [];

  if (halves.length === 1 && left.length !== 8) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 0) return null;

  const words = [
    ...left,
    ...Array.from({ length: missing }, () => '0'),
    ...right,
  ].map((part) => {
    if (!/^[0-9a-f]{1,4}$/.test(part)) return Number.NaN;
    return parseInt(part, 16);
  });

  if (words.length !== 8 || words.some((w) => Number.isNaN(w))) return null;
  return words;
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const clean = rawIp.trim().replace(/^\[|\]$/g, '');
  const version = isIP(clean);
  if (version === 4) {
    return isBlockedIpv4(clean);
  }
  if (version === 6) {
    const words = expandIpv6ToWords(clean);
    if (!words) return true;
    const isAllZero = words.slice(0, 7).every((w) => w === 0);
    // :: and ::1
    if (isAllZero && (words[7] === 0 || words[7] === 1)) return true;
    // IPv4-mapped ::ffff:a.b.c.d
    if (
      words[0] === 0 &&
      words[1] === 0 &&
      words[2] === 0 &&
      words[3] === 0 &&
      words[4] === 0 &&
      words[5] === 0xffff
    ) {
      const a = (words[6] >> 8) & 0xff;
      const b = words[6] & 0xff;
      const c = (words[7] >> 8) & 0xff;
      const d = words[7] & 0xff;
      return isBlockedIpv4(`${a}.${b}.${c}.${d}`);
    }
    // Unique local fc00::/7
    if ((words[0] & 0xfe00) === 0xfc00) return true;
    // Link-local fe80::/10
    if ((words[0] & 0xffc0) === 0xfe80) return true;
    // Multicast ff00::/8
    if ((words[0] & 0xff00) === 0xff00) return true;
    // Documentation 2001:db8::/32
    if (words[0] === 0x2001 && words[1] === 0x0db8) return true;
    return false;
  }
  return true;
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

  const host = normalizeHostname(parsed.hostname);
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

  if (isIP(host) === 4 && isBlockedIpv4(host)) {
    throw new Error('Private IP addresses are not allowed.');
  }

  return parsed;
}

export interface ResolvedPublicHost {
  address: string;
  family: 4 | 6;
}

export async function resolveAndValidatePublicHost(
  rawHostname: string,
  lookupFn: typeof dnsLookup = dnsLookup
): Promise<ResolvedPublicHost> {
  const host = normalizeHostname(rawHostname);
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Private or local URLs are not allowed.');
  }

  if (isIP(host)) {
    if (isBlockedIpAddress(host)) {
      throw new Error('Private IP addresses are not allowed.');
    }
    return { address: host, family: isIP(host) === 6 ? 6 : 4 };
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookupFn(host, { all: true, verbatim: true });
  } catch {
    throw new Error('Could not resolve recipe URL host.');
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new Error('Could not resolve recipe URL host.');
  }

  for (const record of records) {
    if (!record.address || isBlockedIpAddress(record.address)) {
      throw new Error('Private or non-public IP addresses are not allowed.');
    }
  }

  const first = records[0];
  return {
    address: first.address,
    family: first.family === 6 ? 6 : 4,
  };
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

interface PinnedResponse {
  statusCode: number;
  location: string | null;
  body: string;
}

function requestPinnedUrl(
  url: URL,
  pinned: ResolvedPublicHost
): Promise<PinnedResponse> {
  const isHttps = url.protocol === 'https:';
  const lib = isHttps ? https : http;
  const normalizedHost = normalizeHostname(url.hostname);
  const path = `${url.pathname}${url.search}`;
  const port = url.port ? Number(url.port) : isHttps ? 443 : 80;

  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        hostname: normalizedHost,
        port,
        path,
        method: 'GET',
        headers: {
          Host: url.host,
          'User-Agent': 'MabsPlace/1.0 (personal-household-app)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
        },
        servername: isHttps ? normalizedHost : undefined,
        lookup: (_host, opts, cb) => {
          if (opts && typeof opts === 'object' && opts.all) {
            cb(null, [{ address: pinned.address, family: pinned.family }]);
          } else {
            cb(null, pinned.address, pinned.family);
          }
        },
      },
      (res) => {
        const statusCode = res.statusCode ?? 500;
        const locationHeader = res.headers.location;
        const location = Array.isArray(locationHeader)
          ? locationHeader[0] ?? null
          : locationHeader ?? null;

        if (statusCode >= 300 && statusCode < 400) {
          res.resume();
          resolve({ statusCode, location, body: '' });
          return;
        }

        const chunks: Buffer[] = [];
        let bytesRead = 0;
        let finished = false;
        const done = () => {
          if (finished) return;
          finished = true;
          resolve({
            statusCode,
            location: null,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        };

        res.on('data', (chunk: Buffer) => {
          if (finished) return;
          const remaining = MAX_HTML_BYTES - bytesRead;
          if (remaining <= 0) {
            res.destroy();
            done();
            return;
          }
          const slice = chunk.byteLength > remaining ? chunk.subarray(0, remaining) : chunk;
          chunks.push(slice);
          bytesRead += slice.byteLength;
          if (bytesRead >= MAX_HTML_BYTES) {
            res.destroy();
            done();
          }
        });
        res.on('end', done);
        res.on('close', done);
        res.on('error', (err) => {
          if (finished) return;
          finished = true;
          reject(err);
        });
      }
    );

    req.setTimeout(REQUEST_TIMEOUT_MS, () => {
      req.destroy(new Error('Recipe URL request timed out.'));
    });
    req.on('error', (err) => reject(err));
    req.end();
  });
}

export async function fetchSafeRecipeText(
  rawUrl: string
): Promise<{ url: string; text: string }> {
  let currentUrl = validateSafePublicUrl(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const pinned = await resolveAndValidatePublicHost(currentUrl.hostname);
    const response = await requestPinnedUrl(currentUrl, pinned);

    if (response.statusCode >= 300 && response.statusCode < 400) {
      if (!response.location || hop === MAX_REDIRECTS) {
        throw new Error('Recipe page redirected too many times.');
      }
      currentUrl = validateSafePublicUrl(
        new URL(response.location, currentUrl).toString()
      );
      continue;
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw new Error('Could not fetch that recipe URL.');
    }

    const text = extractRecipeTextFromHtml(response.body);
    if (!text) {
      throw new Error('No readable recipe text found on that page.');
    }
    return { url: currentUrl.toString(), text };
  }

  throw new Error('Could not fetch that recipe URL.');
}
