/* RWA Sewa resident app: same-origin shell/assets only. API and session data are never cached. */
const CACHE = "rwa-mobile-shell-v4";
const SCOPE = new URL(self.registration.scope).pathname.replace(/\/$/, "");
const at = (path = "") => `${SCOPE}/${path}`;
const MOBILE = at("mobile/");
const SHELL = [MOBILE, at("manifest.webmanifest"), at("brand/logo-mark.png"), at("images/mobile-community.svg"), at("icons/icon-192.png"), at("icons/icon-512.png")];

async function warmShell() {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL);
  const shell = await cache.match(MOBILE);
  if (!shell) return;
  const html = await shell.text();
  const assets = [...html.matchAll(/(?:src|href)=["']([^"']*\/assets\/[^"']+)["']/g)].map(match => match[1]);
  await Promise.all(assets.map(async asset => {
    try {
      const response = await fetch(asset);
      if (!response.ok) return;
      await cache.put(asset, response.clone());
      if (asset.endsWith(".css")) {
        const css = await response.text();
        const fonts = [...css.matchAll(/url\(["']?([^"')]+\.woff2?)["']?\)/g)].map(match => new URL(match[1], new URL(asset, self.location.origin)).href);
        await Promise.all(fonts.map(font => cache.add(font).catch(() => {})));
      }
    } catch { /* development or an unavailable asset should not block installation */ }
  }));
}

self.addEventListener("install", event => {
  event.waitUntil(warmShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE && key.startsWith("rwa-mobile-")).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method !== "GET" || url.origin !== self.location.origin || path.startsWith(at("api/")) || path.startsWith(at("src/")) || path.startsWith(at("@")) || path.startsWith(at("node_modules/")) || path === at("sw.js")) return;

  if (request.mode === "navigate") {
    const mobile = at("mobile");
    if (path !== at() && path !== SCOPE && path !== mobile && !path.startsWith(`${mobile}/`)) return;
    event.respondWith(fetch(request).then(response => {
      if (response.ok && (path === mobile || path === MOBILE)) { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(MOBILE, copy)); }
      return response;
    }).catch(() => caches.match(MOBILE)));
    return;
  }

  if (["assets/", "images/", "icons/", "brand/"].some(prefix => path.startsWith(at(prefix))) || path === at("manifest.webmanifest")) {
    event.respondWith(caches.match(request, { ignoreVary: true }).then(cached => cached || fetch(request).then(response => {
      if (response.ok) { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(request, copy)); }
      return response;
    })));
  }
});
