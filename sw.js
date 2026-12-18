/* Eye Talk service worker — cache-first so the app works fully
   offline after the first load with internet.
   Host this file next to index.html (same folder) on GitHub Pages. */
var CACHE = "eye-talk-v2";
var MP_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh@0.4.1633559619";
var PRECACHE = [
  "./",
  "index.html",
  MP_BASE + "/face_mesh.js",
  MP_BASE + "/face_mesh.binarypb",
  MP_BASE + "/face_mesh_solution_packed_assets_loader.js",
  MP_BASE + "/face_mesh_solution_packed_assets.data",
  MP_BASE + "/face_mesh_solution_simd_wasm_bin.js",
  MP_BASE + "/face_mesh_solution_simd_wasm_bin.wasm"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* Cache each file on its own so one failure doesn't lose the rest. */
      return Promise.all(PRECACHE.map(function (url) {
        return cache.add(url).catch(function () { /* retried at runtime */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  if (event.request.method !== "GET") return;
  /* Page itself: network-first so updates reach the phone when
     online, cache fallback keeps it working fully offline.
     Model files stay cache-first (they never change). */
  var isPage = event.request.mode === "navigate" ||
    /index\.html($|\?)/.test(event.request.url) ||
    /\/($|\?)/.test(new URL(event.request.url).pathname + (new URL(event.request.url).search || ""));
  if (isPage) {
    event.respondWith(
      fetch(event.request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) {
            cache.put("index.html", copy);
          });
        }
        return response;
      }).catch(function () {
        return caches.match("index.html", { ignoreSearch: true })
          .then(function (cached) { return cached || caches.match("./", { ignoreSearch: true }); });
      })
    );
    return;
  }
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then(function (cached) {
      if (cached) return cached;
      return fetch(event.request).then(function (response) {
        /* Runtime-cache anything the app actually loads (e.g. the
           non-SIMD wasm fallback on older phones) for offline use. */
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) {
            cache.put(event.request, copy);
          });
        }
        return response;
      }).catch(function (err) {
        if (event.request.mode === "navigate") {
          return caches.match("index.html", { ignoreSearch: true });
        }
        throw err;
      });
    })
  );
});
