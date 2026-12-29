/* Offline support. The network is always tried first, so a new deploy shows up at once;
   the cached copy is used only when there is no connection. */
const CACHE = "gradesphere-v1";
const FILES = [
  "index.html",
  "dashboard.html",
  "calculator.html",
  "history.html",
  "import.html",
  "account.html",
  "css/style.css",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "Javascript/branches.js",
  "Javascript/extract.js",
  "Javascript/grading.js",
  "Javascript/import.js",
  "Javascript/parse-marksheet.js",
  "Javascript/parse-scheme.js",
  "Javascript/preprocess.js",
  "Javascript/script.js",
  "Javascript/store.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
  self.skipWaiting();
});

/* The github.io origin is shared between projects, so remove only our own old caches. */
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("gradesphere-") && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && !url.search) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(e.request, { ignoreSearch: true });
        return hit || Response.error();
      }),
  );
});
