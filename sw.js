const cacheName = "camp-log-v1";
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(cacheName)
      .then((c) =>
        c.addAll([
          "./",
          "index.html",
          "app.js",
          "style.css",
          "leaflet-leaflet.css",
          "leaflet-leaflet.js",
          "lucide-lucide.min.js",
          "manifest.json",
          "icon.png",
        ]),
      ),
  );
self.onfetch = (e) => {
  if (new URL(e.request.url).origin === location.origin)
    e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
};
