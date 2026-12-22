/*
 * Venkat Sai Global service worker: phone job alerts (Web Push) and offline copies of the free worker tools.
 * Push payload (src/modules/push): { title, body, url, tag, icon, badge }.
 * Offline copies (src/modules/pwa, switch site.offline_tools): see the end of this file. Until a worker saves pages
 * there is no offline cache and the fetch handler lets every request pass, so pages come from the network as before.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

function sameOriginPath(url) {
  try {
    const target = new URL(url || "/", self.location.origin);
    return target.origin === self.location.origin ? target.href : self.location.origin + "/";
  } catch {
    return self.location.origin + "/";
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = typeof data.title === "string" && data.title ? data.title : "Venkat Sai Global";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "",
      icon: data.icon || "/icon",
      badge: data.badge || "/icon",
      tag: typeof data.tag === "string" ? data.tag : undefined,
      data: { url: sameOriginPath(data.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = sameOriginPath(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (client.url === url && "focus" in client) return client.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});

/*
 * Offline copies (src/modules/pwa; names in src/modules/pwa/constants.ts, keep them in step).
 * - The page posts { type: "vsg-offline-save", paths } (public pages from /offline/list) with a MessageChannel port:
 *   each path is fetched without cookies and stored with the /_next/static/ files it needs and the date it was saved.
 *   Progress and the result go back on the port.
 * - { type: "vsg-offline-clear" } deletes every vsg-offline- cache (switch off, or "Remove saved copies").
 * - fetch: only while copies exist (or, right after this worker starts, while the phone has no network), and only for
 *   GET same-origin navigations to public pages (network first; the saved copy, else the saved /offline page, when the
 *   network fails) and /_next/static/ files (saved copy first). Everything else, and every request while nothing is
 *   saved, passes through untouched. Signed-in areas, private links and POSTs are never saved or answered.
 */
const OFFLINE_CACHE = "vsg-offline-v1";
const OFFLINE_PREFIX = "vsg-offline-";
const OFFLINE_SAVED_HEADER = "x-vsg-saved-at";
const OFFLINE_PAGE = "/offline";
const OFFLINE_MAX_PAGES = 100;
const OFFLINE_MAX_FILES = 400;
// Signed-in areas, portals, APIs and private-link (token) pages.
const PRIVATE_PREFIXES = [
  "/talent", "/admin", "/api", "/account", "/employer", "/recruiter", "/institution", "/billing", "/notifications",
  "/dev", "/embed", "/media", "/auth", "/sign-in", "/sign-up", "/sign-out", "/forgot-password", "/reset-password",
  "/verify", "/invite", "/checkin", "/family", "/documents", "/pay", "/shortlist", "/queue", "/queue-display", "/q",
  "/drive", "/r", "/review", "/v", "/status", "/intern", "/interview-scores", "/share", "/offline/list",
];

// null = not known yet since this worker started (the check below answers within milliseconds).
let offlineReady = null;
caches.has(OFFLINE_CACHE).then(
  (has) => {
    if (offlineReady === null) offlineReady = has;
  },
  () => undefined,
);

function isPrivatePath(pathname) {
  return PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix + "/"));
}

function savablePath(path) {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return null;
  try {
    const url = new URL(path, self.location.origin);
    if (url.origin !== self.location.origin || isPrivatePath(url.pathname)) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

function staticFiles(text) {
  return text.match(/\/_next\/static\/[^"'\s)\\<>&]+/g) || [];
}

function stamped(body, response, savedAt) {
  const headers = new Headers(response.headers);
  // The body is stored decoded, so the original encoding and length no longer describe it.
  headers.delete("content-encoding");
  headers.delete("content-length");
  headers.set(OFFLINE_SAVED_HEADER, savedAt);
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

async function saveOffline(paths, reply) {
  const pages = [...new Set((Array.isArray(paths) ? paths : []).map(savablePath).filter(Boolean))].slice(0, OFFLINE_MAX_PAGES);
  const savedAt = new Date().toISOString();
  const cache = await caches.open(OFFLINE_CACHE);
  const keep = new Set();
  const files = new Set();
  let saved = 0;
  for (let i = 0; i < pages.length; i++) {
    reply({ type: "progress", done: i, total: pages.length });
    try {
      const response = await fetch(pages[i], { credentials: "omit", cache: "no-store" });
      if (!response.ok || response.redirected || !(response.headers.get("content-type") || "").includes("text/html")) continue;
      const html = await response.text();
      staticFiles(html).forEach((file) => files.add(file));
      await cache.put(pages[i], stamped(html, response, savedAt));
      keep.add(new URL(pages[i], self.location.origin).href);
      saved++;
    } catch {
      // Not saved (no network or the page is off); reported in the count.
    }
  }
  reply({ type: "progress", done: pages.length, total: pages.length });
  const queue = [...files];
  for (let i = 0; i < queue.length && i < OFFLINE_MAX_FILES; i++) {
    try {
      const response = await fetch(queue[i], { credentials: "omit" });
      if (!response.ok) continue;
      let body;
      if (queue[i].split("?")[0].endsWith(".css")) {
        body = await response.text();
        staticFiles(body).forEach((file) => {
          if (!files.has(file)) {
            files.add(file);
            queue.push(file);
          }
        });
      } else {
        body = await response.blob();
      }
      await cache.put(queue[i], stamped(body, response, savedAt));
      keep.add(new URL(queue[i], self.location.origin).href);
    } catch {
      // A missing file only affects buttons on that page; the text still shows.
    }
  }
  if (saved === 0) {
    await caches.delete(OFFLINE_CACHE);
  } else if (saved === pages.length) {
    // A complete save replaces the previous one: drop pages and files that are no longer needed.
    for (const request of await cache.keys()) if (!keep.has(request.url)) await cache.delete(request);
  }
  offlineReady = await caches.has(OFFLINE_CACHE);
  reply({ type: "done", saved, total: pages.length });
}

async function clearOffline() {
  offlineReady = false;
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith(OFFLINE_PREFIX)).map((name) => caches.delete(name)));
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then(async (names) => {
      // Copies saved by an older version of this file are removed; the page saves again on its next refresh.
      await Promise.all(names.filter((name) => name.startsWith(OFFLINE_PREFIX) && name !== OFFLINE_CACHE).map((name) => caches.delete(name)));
      offlineReady = names.includes(OFFLINE_CACHE);
    }),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  const port = event.ports && event.ports[0];
  const reply = (message) => {
    if (port) port.postMessage(message);
  };
  if (data.type === "vsg-offline-save") {
    event.waitUntil(saveOffline(data.paths, reply).catch(() => reply({ type: "done", saved: 0, total: 0 })));
  } else if (data.type === "vsg-offline-clear") {
    event.waitUntil(clearOffline().then(() => reply({ type: "cleared" }), () => reply({ type: "cleared" })));
  }
});

async function networkThenSaved(request, url) {
  try {
    return await fetch(request);
  } catch (error) {
    const options = { cacheName: OFFLINE_CACHE, ignoreVary: true };
    const saved =
      (await caches.match(url.pathname + url.search, options)) ||
      (await caches.match(url.pathname, { ...options, ignoreSearch: true })) ||
      (await caches.match(OFFLINE_PAGE, { ...options, ignoreSearch: true }));
    if (saved) return saved;
    throw error;
  }
}

async function savedThenNetwork(request) {
  const saved = await caches.match(request, { cacheName: OFFLINE_CACHE, ignoreVary: true });
  return saved || fetch(request);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (!(offlineReady === true || (offlineReady === null && self.navigator.onLine === false))) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    if (!isPrivatePath(url.pathname)) event.respondWith(networkThenSaved(request, url));
    return;
  }
  if (url.pathname.startsWith("/_next/static/")) event.respondWith(savedThenNetwork(request));
});
