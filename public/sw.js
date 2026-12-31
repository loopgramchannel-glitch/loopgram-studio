// LoopgramChannel service worker: the app's own files and video thumbnails only (no videos, no data files).
const V = "lg-v9";
const OFFLINE = "/offline.html";
// The bare page frame of the Cloudflare Pages build: it draws whichever page the address asks for.
const FRAME = "/app-frame.html";
const ICONS = ["/manifest.webmanifest", "/icon.svg", "/icon-192.png", "/icon-512.png"];
const MEDIA_HOST = "media.loopgramchannel.com";
const PICTURE = /\.(webp|jpe?g|png)$/i;
// Thumbnails under /t/ are named after their content, so a saved copy is never out of date.
// Any other picture can be replaced under the same address: those are asked for first.
const FIXED = /^\/t\//;
// Stored as a fresh copy: the host may answer this address with a redirect, and a browser refuses
// a redirected answer for a page.
async function savePage(path) {
  const r = await fetch(path);
  if (!r.ok) return;
  const page = new Response(await r.blob(), { headers: { "content-type": "text/html; charset=utf-8" } });
  await (await caches.open(V)).put(path, page);
}
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(V)
      .then((c) => c.addAll(["/", ...ICONS]))
      .catch(() => {}),
  );
  e.waitUntil(savePage(OFFLINE).catch(() => {}));
  e.waitUntil(savePage(FRAME).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) =>
        Promise.all(ks.filter((k) => k.startsWith("lg-") && k !== V).map((k) => caches.delete(k))),
      ),
  );
  self.clients.claim();
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.pathname.startsWith("/~oauth")) return;
  if (e.request.mode === "navigate") {
    // Network-first for pages so deploys are never stuck. Without a connection: the saved Home
    // page, or the page frame for any other address, and the offline page when neither is saved.
    // Only a good answer for Home itself is saved as Home.
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          if (r.ok && !r.redirected && u.origin === location.origin && u.pathname === "/") {
            const c = r.clone();
            e.waitUntil(caches.open(V).then((x) => x.put("/", c)).catch(() => {}));
          }
          return r;
        })
        .catch(
          async () =>
            (await caches.match(u.pathname === "/" ? "/" : FRAME)) || (await caches.match(OFFLINE)) || Response.error(),
        ),
    );
    return;
  }
  const same = u.origin === location.origin;
  const cacheable =
    (same && (u.pathname.startsWith("/assets/") || ICONS.includes(u.pathname))) ||
    (u.hostname === MEDIA_HOST && PICTURE.test(u.pathname));
  if (!cacheable) return;
  if (!same && !FIXED.test(u.pathname)) {
    // Replaceable picture: the current one from the network, the saved one only without a connection.
    e.respondWith(
      caches.open(V).then((c) =>
        fetch(e.request)
          .then((r) => {
            if (r.ok || r.type === "opaque") c.put(e.request, r.clone());
            return r;
          })
          .catch(async () => (await c.match(e.request)) || Response.error()),
      ),
    );
    return;
  }
  e.respondWith(
    caches.open(V).then(async (c) => {
      const hit = await c.match(e.request);
      const net = fetch(e.request)
        .then((r) => {
          if (r.ok || r.type === "opaque") c.put(e.request, r.clone());
          return r;
        })
        .catch(() => hit || Response.error());
      if (hit) {
        e.waitUntil(net.catch(() => {}));
        return hit;
      }
      return net;
    }),
  );
});
