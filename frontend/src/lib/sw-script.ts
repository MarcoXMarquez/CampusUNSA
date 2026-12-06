/**
 * Deterministic Service Worker builder with automatic per-deploy and per-API cache rotation.
 * Ensures clients never remain pinned to stale HTML shells or outdated backend URLs after redeploys.
 */

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function sanitizeVersionSegment(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]/g, "");
  return cleaned.slice(0, 16) || "local";
}

export function resolveSwBuildVersion(
  env?: Record<string, string | undefined>
): string {
  const deploySource = env
    ? env.VERCEL_DEPLOYMENT_ID ||
      env.VERCEL_GIT_COMMIT_SHA ||
      env.SW_BUILD_VERSION ||
      env.GITHUB_SHA ||
      "local"
    : process.env.VERCEL_DEPLOYMENT_ID ||
      process.env.VERCEL_GIT_COMMIT_SHA ||
      process.env.SW_BUILD_VERSION ||
      process.env.GITHUB_SHA ||
      "local";
  const deploySegment = sanitizeVersionSegment(deploySource);
  const apiUrl = ((env ? env.NEXT_PUBLIC_API_URL : process.env.NEXT_PUBLIC_API_URL) || "default").trim();
  const apiHash = fnv1aHex(apiUrl);
  return `${deploySegment}-${apiHash}`;
}

export function buildServiceWorkerScript(version: string): string {
  const safeVersion = version.replace(/[^a-zA-Z0-9._-]/g, "") || "local";

  return `const SW_VERSION = "${safeVersion}";
const SHELL_CACHE = \`campusunsa-shell-\${SW_VERSION}\`;
const STATIC_CACHE = \`campusunsa-static-\${SW_VERSION}\`;
const API_CACHE = \`campusunsa-api-\${SW_VERSION}\`;
const ACTIVE_CACHES = [SHELL_CACHE, STATIC_CACHE, API_CACHE];
const NAVIGATION_TIMEOUT_MS = 6000;
const API_TIMEOUT_MS = 8000;

const PRECACHE_URLS = [
  "/",
  "/manifest.webmanifest",
  "/icons/favicon.ico",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-192.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
  "/images/onboarding/penguin-hero.png",
];

const CACHEABLE_API_SUFFIXES = [
  "/courses/enrolled",
  "/courses/assignments",
  "/courses/catalog",
  "/courses/pending-links",
  "/auth/me",
  "/auth/google/classroom/status",
  "/dutic/ical/status",
];

function decodeBase64UrlSegment(segment) {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padding = "===".slice((normalized.length + 3) % 4);
  return atob(\`\${normalized}\${padding}\`);
}

function extractSubjectFromAuth(authHeader) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return null;
  }
  try {
    const parts = token.split(".");
    if (parts.length < 2 || !parts[1]) {
      return null;
    }
    const json = decodeBase64UrlSegment(parts[1]);
    const payload = JSON.parse(json);
    return payload.sub ? String(payload.sub) : null;
  } catch {
    return null;
  }
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/icons/") ||
    pathname.startsWith("/images/") ||
    pathname.startsWith("/data/") ||
    pathname === "/manifest.webmanifest" ||
    /\\.(?:png|jpg|jpeg|webp|svg|ico|woff2?|css|js|pmtiles)$/i.test(pathname)
  );
}

async function buildRangeResponse(cachedResponse, rangeHeader) {
  const match = /^bytes=(\\d+)-(\\d*)$/i.exec(rangeHeader.trim());
  if (!match) {
    return cachedResponse;
  }
  const buffer = await cachedResponse.arrayBuffer();
  const total = buffer.byteLength;
  const start = Number.parseInt(match[1], 10);
  const end = match[2] ? Math.min(Number.parseInt(match[2], 10), total - 1) : total - 1;
  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": \`bytes */\${total}\` },
    });
  }
  const slice = buffer.slice(start, end + 1);
  return new Response(slice, {
    status: 206,
    statusText: "Partial Content",
    headers: {
      "Content-Type": cachedResponse.headers.get("Content-Type") || "application/octet-stream",
      "Content-Range": \`bytes \${start}-\${end}/\${total}\`,
      "Content-Length": String(slice.byteLength),
      "Accept-Ranges": "bytes",
    },
  });
}

function isCacheableApiPath(pathname) {
  if (pathname.endsWith("/health") || pathname.endsWith("/api/v1/lost-found")) {
    return { cacheable: true, requiresAuth: false };
  }
  const matched = CACHEABLE_API_SUFFIXES.some((suffix) => pathname.endsWith(suffix));
  return { cacheable: matched, requiresAuth: true };
}

function buildScopedApiCacheRequest(requestUrl, subject) {
  const scopePrefix = subject ? encodeURIComponent(subject) : "public";
  const url = new URL(requestUrl);
  return new Request(
    \`\${self.location.origin}/__sw_api_cache/\${scopePrefix}\${url.pathname}\${url.search}\`,
    { method: "GET" }
  );
}

async function notifyClientsToSync() {
  const clients = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  for (const client of clients) {
    client.postMessage({ type: "CAMPUSUNSA_BACKGROUND_SYNC" });
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_URLS.map(async (assetUrl) => {
          const response = await fetch(assetUrl, { cache: "no-store" });
          if (response.ok) {
            await cache.put(assetUrl, response);
          }
        })
      );
      await self.skipWaiting();
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !ACTIVE_CACHES.includes(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") {
    return;
  }
  if (data.type === "SKIP_WAITING") {
    void self.skipWaiting();
  } else if (data.type === "CLEAR_API_CACHE") {
    event.waitUntil(caches.delete(API_CACHE));
  } else if (data.type === "TRIGGER_SYNC") {
    event.waitUntil(notifyClientsToSync());
  }
});

self.addEventListener("sync", (event) => {
  if (event.tag === "campusunsa-academic-sync") {
    event.waitUntil(notifyClientsToSync());
  }
});

async function matchCachedShell(shellCache, request) {
  const cachedExact = await shellCache.match(request);
  if (cachedExact) {
    return cachedExact;
  }
  return shellCache.match("/");
}

async function handleNavigationRequest(request) {
  const shellCache = await caches.open(SHELL_CACHE);

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    const cachedOffline = await matchCachedShell(shellCache, request);
    if (cachedOffline) {
      return cachedOffline;
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), NAVIGATION_TIMEOUT_MS);

  try {
    const networkResponse = await fetch(request, {
      cache: "no-cache",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (networkResponse && networkResponse.ok) {
      const requestUrl = new URL(request.url);
      const cacheKey = requestUrl.pathname === "/" ? "/" : request.url;
      await shellCache.put(cacheKey, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    clearTimeout(timeoutId);
    const cachedFallback = await matchCachedShell(shellCache, request);
    if (cachedFallback) {
      return cachedFallback;
    }
    return new Response("Offline", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

async function handleStaticAssetRequest(event, request, pathname) {
  const staticCache = await caches.open(STATIC_CACHE);
  const rangeHeader = request.headers.get("range");

  if (rangeHeader) {
    const cachedFull = await staticCache.match(new Request(request.url, { method: "GET" }));
    if (cachedFull && cachedFull.status === 200) {
      return buildRangeResponse(cachedFull, rangeHeader);
    }
    try {
      return await fetch(request);
    } catch {
      return new Response("Asset unavailable offline", { status: 504 });
    }
  }

  const cached = await staticCache.match(request);

  if (cached && typeof navigator !== "undefined" && navigator.onLine === false) {
    return cached;
  }

  if (cached && pathname.startsWith("/_next/static/")) {
    return cached;
  }

  const networkPromise = fetch(request, { cache: "no-cache" })
    .then((response) => {
      if (response && response.ok && response.status === 200) {
        void staticCache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(networkPromise);
    return cached;
  }

  const networkResponse = await networkPromise;
  if (networkResponse) {
    return networkResponse;
  }
  return new Response("Asset unavailable offline", { status: 504 });
}

async function handleApiRequest(request, requiresAuth) {
  const authHeader = request.headers.get("Authorization");
  const subject = extractSubjectFromAuth(authHeader);
  if (requiresAuth && !subject) {
    return fetch(request);
  }

  const apiCache = await caches.open(API_CACHE);
  const scopedKey = buildScopedApiCacheRequest(request.url, subject);

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    const cachedOffline = await apiCache.match(scopedKey);
    if (cachedOffline) {
      return cachedOffline;
    }
    return new Response(JSON.stringify({ detail: "Offline cache miss" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const networkResponse = await fetch(request, {
      cache: "no-cache",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (networkResponse && networkResponse.ok) {
      await apiCache.put(scopedKey, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    clearTimeout(timeoutId);
    const cached = await apiCache.match(scopedKey);
    if (cached) {
      return cached;
    }
    return new Response(JSON.stringify({ detail: "Offline cache miss" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.pathname.startsWith("/_next/webpack-hmr") || url.pathname === "/sw.js") {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(handleNavigationRequest(request));
    return;
  }

  const apiPolicy = isCacheableApiPath(url.pathname);
  if (apiPolicy.cacheable) {
    event.respondWith(handleApiRequest(request, apiPolicy.requiresAuth));
    return;
  }

  if (url.origin === self.location.origin && isStaticAssetPath(url.pathname)) {
    event.respondWith(handleStaticAssetRequest(event, request, url.pathname));
  }
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "CampusUNSA",
    body: "Tienes una entrega pendiente por revisar.",
    url: "/",
    tag: "campusunsa-reminder",
  };
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          title: typeof parsed.title === "string" && parsed.title ? parsed.title : payload.title,
          body: typeof parsed.body === "string" && parsed.body ? parsed.body : payload.body,
          url: typeof parsed.url === "string" && parsed.url.startsWith("/") ? parsed.url : "/",
          tag: typeof parsed.tag === "string" && parsed.tag ? parsed.tag : payload.tag,
        };
      }
    } catch {
      const fallbackText = event.data.text();
      if (fallbackText) {
        payload.body = fallbackText;
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    event.notification &&
    event.notification.data &&
    typeof event.notification.data.url === "string" &&
    event.notification.data.url.startsWith("/")
      ? event.notification.data.url
      : "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ("focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
`;
}
