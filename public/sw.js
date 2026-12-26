const CACHE_NAME = 'mabs-place-static-v3';
const NEXT_STATIC_CACHE = 'mabs-place-next-v3';
const MAX_NEXT_STATIC_ENTRIES = 120;

const PRECACHE_URLS = [
  '/manifest.webmanifest',
  '/icons/app-icon-home-screen-180.png',
  '/icons/app-icon-maskable-512.png',
  '/icons/app-icon-pwa-192.png',
  '/icons/app-icon-pwa-512.png',
  '/icons/favicon-32.png',
  '/icons/favicon.svg',
  '/fonts/lato-bold.woff2',
  '/fonts/lato-medium.woff2',
  '/fonts/lato-normal-italic.woff2',
  '/fonts/lato-normal.woff2',
  '/fonts/lato-semibold.woff2',
];

const STATIC_PREFIXES = ['/icons/', '/fonts/', '/images/'];
const STATIC_PATHS = new Set(['/manifest.webmanifest']);
const SENSITIVE_NAV_PREFIXES = [
  '/tools/vault',
  '/chat',
  '/tools/journal',
  '/tools/albums',
  '/settings',
];
const DEFAULT_ICON_PATH = '/icons/app-icon-pwa-192.png';

const OFFLINE_FALLBACK_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>Offline · Mab's Place</title>
    <style>
      body {
        margin: 0;
        min-height: 100dvh;
        display: grid;
        place-items: center;
        padding: 24px;
        background: #F3F1FA;
        color: #1F1C2E;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      @media (prefers-color-scheme: dark) {
        body {
          background: #161522;
          color: #F2EFFA;
        }
        main {
          background: #1F1D2E;
          border-color: rgba(242, 239, 250, 0.14);
        }
        p {
          color: rgba(242, 239, 250, 0.78);
        }
        a.secondary {
          background: #2A273D;
          color: #F2EFFA;
          border-color: rgba(242, 239, 250, 0.22);
        }
      }
      main {
        max-width: 360px;
        width: 100%;
        padding: 28px 24px;
        border-radius: 20px;
        border: 1px solid rgba(31, 28, 46, 0.14);
        background: #FFFFFF;
        text-align: center;
        box-shadow: 0 10px 30px rgba(31, 28, 46, 0.08);
      }
      img {
        width: 64px;
        height: 64px;
        border-radius: 16px;
        margin-bottom: 12px;
      }
      h1 {
        margin: 0 0 8px;
        font-size: 20px;
      }
      p {
        margin: 0 0 20px;
        font-size: 14px;
        line-height: 1.5;
        color: #544F6A;
      }
      .actions {
        display: flex;
        justify-content: center;
        gap: 10px;
        flex-wrap: wrap;
      }
      button,
      a.secondary {
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: 44px;
        border-radius: 999px;
        padding: 10px 20px;
        font-size: 14px;
        font-weight: 600;
        text-decoration: none;
        cursor: pointer;
      }
      button {
        border: 0;
        background: #5E4FA2;
        color: #FFFFFF;
      }
      a.secondary {
        border: 1px solid rgba(31, 28, 46, 0.2);
        background: #F3F1FA;
        color: #1F1C2E;
      }
    </style>
  </head>
  <body>
    <main>
      <img src="/icons/app-icon-pwa-192.png" alt="Mab's Place" />
      <h1>You're offline</h1>
      <p>This screen needs an internet connection. Cached list &amp; Mabel care edits queue automatically.</p>
      <div class="actions">
        <button type="button" onclick="location.reload()">Try again</button>
        <a class="secondary" href="/">Go Home</a>
      </div>
    </main>
  </body>
</html>`;

function isBypassPath(pathname) {
  return (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === '/auth' ||
    pathname.startsWith('/auth/')
  );
}

function isStaticAssetPath(pathname) {
  if (STATIC_PATHS.has(pathname)) return true;
  return STATIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isNextStaticPath(pathname) {
  return pathname.startsWith('/_next/static/');
}

function isSensitiveNavPath(pathname) {
  return SENSITIVE_NAV_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function isCacheableResponse(response) {
  if (!response || !response.ok || response.type !== 'basic' || response.redirected) {
    return false;
  }
  const cacheControl = (response.headers.get('cache-control') || '').toLowerCase();
  if (cacheControl.includes('no-store')) return false;
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (
    contentType.includes('text/html') &&
    (cacheControl.includes('private') || cacheControl.includes('no-cache'))
  ) {
    return false;
  }
  if (response.url) {
    try {
      const responseUrl = new URL(response.url);
      if (responseUrl.origin !== self.location.origin) return false;
      if (isBypassPath(responseUrl.pathname)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function sanitizeSameOriginUrl(value) {
  if (typeof value !== 'string') return '/';
  const trimmed = value.trim();
  if (!trimmed || /[\u0000-\u001f\u007f\\]/.test(trimmed)) return '/';
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin !== self.location.origin) return '/';
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '/';
    const relative = parsed.pathname + parsed.search + parsed.hash;
    if (!relative.startsWith('/') || relative.startsWith('//')) return '/';
    const verified = new URL(relative, self.location.origin);
    if (verified.origin !== self.location.origin) return '/';
    return relative;
  } catch {
    return '/';
  }
}

async function openStaticCache(name = CACHE_NAME) {
  try {
    return await caches.open(name);
  } catch {
    return null;
  }
}

async function trimCache(cache, maxEntries) {
  if (
    !cache ||
    typeof cache.keys !== 'function' ||
    typeof cache.delete !== 'function'
  ) {
    return;
  }
  try {
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const toDelete = keys.slice(0, keys.length - maxEntries);
    await Promise.all(toDelete.map((key) => cache.delete(key)));
  } catch {
    // Best-effort cache eviction.
  }
}

async function safeCachePut(cache, request, response) {
  if (!cache || !isCacheableResponse(response)) return;
  try {
    await cache.put(request, response.clone());
  } catch {
    // Best-effort cache write; never discard a live network response.
  }
}

async function handleNextStaticAsset(request, event) {
  const cache = await openStaticCache(NEXT_STATIC_CACHE);
  const cached = cache ? await cache.match(request).catch(() => null) : null;
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (cache && isCacheableResponse(response)) {
      const write = safeCachePut(cache, request, response.clone()).then(() =>
        trimCache(cache, MAX_NEXT_STATIC_ENTRIES)
      );
      if (event && typeof event.waitUntil === 'function') {
        event.waitUntil(write);
      }
    }
    return response;
  } catch {
    return new Response('', { status: 504, statusText: 'Gateway Timeout' });
  }
}

async function handleStaticAsset(request, event) {
  const cache = await openStaticCache();
  const cached = cache ? await cache.match(request).catch(() => null) : null;

  const networkPromise = fetch(request)
    .then(async (response) => {
      await safeCachePut(cache, request, response);
      return response;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(networkPromise);
    return cached;
  }

  const networkResponse = await networkPromise;
  if (networkResponse) return networkResponse;

  return new Response('', { status: 504, statusText: 'Gateway Timeout' });
}

async function handleNavigation(request, event, pathname) {
  let response;
  try {
    response = await fetch(request);
  } catch {
    if (!isSensitiveNavPath(pathname)) {
      const cache = await openStaticCache();
      if (cache) {
        const cachedRoute = await cache.match(request).catch(() => null);
        if (cachedRoute) return cachedRoute;

        if (pathname === '/') {
          const cachedShell = await cache.match('/').catch(() => null);
          if (cachedShell) return cachedShell;
        }
      }
    }

    return new Response(OFFLINE_FALLBACK_HTML, {
      status: 503,
      statusText: 'Service Unavailable',
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  if (!isSensitiveNavPath(pathname)) {
    const cloneForCache = response.clone();
    const cacheWrite = openStaticCache().then((cache) =>
      safeCachePut(cache, request, cloneForCache)
    );
    if (event && typeof event.waitUntil === 'function') {
      event.waitUntil(cacheWrite);
    }
  }
  return response;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== NEXT_STATIC_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event && event.data;
  if (!data || data.type !== 'CLEAR_USER_DATA') return;

  const cleanup = caches
    .keys()
    .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
    .then(() => {
      if (event.ports && event.ports[0]) {
        event.ports[0].postMessage({ ok: true });
      }
    });
  if (event && typeof event.waitUntil === 'function') {
    event.waitUntil(cleanup);
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  if (isBypassPath(url.pathname)) return;

  if (isNextStaticPath(url.pathname)) {
    event.respondWith(handleNextStaticAsset(request, event));
    return;
  }

  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(handleStaticAsset(request, event));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request, event, url.pathname));
  }
});

self.addEventListener('push', (event) => {
  let title = "Mab's Place";
  let body = "You have a new update in Mab's Place.";
  let url = '/';
  let tag;

  if (event.data) {
    let parsed = null;
    try {
      parsed = event.data.json();
    } catch {
      parsed = null;
    }

    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      if (typeof parsed.title === 'string' && parsed.title.trim()) {
        title = parsed.title.trim();
      }
      if (typeof parsed.body === 'string') {
        body = parsed.body;
      }
      if (typeof parsed.url === 'string') {
        url = sanitizeSameOriginUrl(parsed.url);
      }
      if (typeof parsed.tag === 'string' && parsed.tag.trim()) {
        tag = parsed.tag.trim();
      }
    } else {
      try {
        const text = event.data.text();
        if (typeof text === 'string' && text.trim()) {
          body = text.trim();
        }
      } catch {
        // Keep safe default body copy.
      }
    }
  }

  const options = {
    body,
    icon: DEFAULT_ICON_PATH,
    badge: DEFAULT_ICON_PATH,
    data: { url },
  };
  if (tag) {
    options.tag = tag;
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawUrl =
    event.notification && event.notification.data
      ? event.notification.data.url
      : '/';
  const safePath = sanitizeSameOriginUrl(rawUrl);
  const fullTargetUrl = new URL(safePath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (clients) => {
        const existingClient = clients.find((client) => {
          try {
            return new URL(client.url).origin === self.location.origin;
          } catch {
            return false;
          }
        });

        if (existingClient) {
          if (typeof existingClient.focus === 'function') {
            await existingClient.focus();
          }
          if (
            existingClient.url !== fullTargetUrl &&
            typeof existingClient.navigate === 'function'
          ) {
            try {
              return await existingClient.navigate(fullTargetUrl);
            } catch {
              if (typeof self.clients.openWindow === 'function') {
                return self.clients.openWindow(fullTargetUrl);
              }
            }
          }
          return existingClient;
        }

        if (typeof self.clients.openWindow === 'function') {
          return self.clients.openWindow(fullTargetUrl);
        }
        return undefined;
      })
  );
});
