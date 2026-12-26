/** Serves the opened app from this device. The map and terrain files come from the site as they are. */
const CACHE = "radio-planner-app", SCOPE = self.registration.scope, GATE = new URL("../", SCOPE).href;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

async function page() {
  const cache = await caches.open(CACHE);
  const [app, mark] = await Promise.all([cache.match(new URL("index.html", SCOPE)), cache.match(new URL("opened", SCOPE))]);
  if (!app || !mark) return Response.redirect(GATE);
  // A newer app, or a changed password, sends everyone back to the password page. Without a network the opened app still works.
  const current = await fetch(new URL("lock.json", GATE), { cache: "no-store", signal: AbortSignal.timeout(4000) }).then((r) => r.json()).then((l) => l.version, () => null);
  return current && current !== await mark.text() ? Response.redirect(GATE) : app;
}

self.addEventListener("fetch", (e) => {
  const path = e.request.url.split(/[?#]/)[0].slice(SCOPE.length);
  if (!e.request.url.startsWith(SCOPE)) return;
  if (path === "" || path === "index.html") e.respondWith(page());
  else if (path.startsWith("assets/")) e.respondWith(caches.open(CACHE).then((c) => c.match(e.request.url)).then((r) => r ?? fetch(e.request)));
});
