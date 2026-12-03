'use strict';
const MANIFEST = 'flutter-app-manifest';
const TEMP = 'flutter-temp-cache';
const CACHE_NAME = 'flutter-app-cache';

const RESOURCES = {"admin/index.html": "8112f6dd8b091ccd2e71c4bb46e90d3e",
"assets/AssetManifest.bin": "f995a13b493b5b36f49666dfe529f7e9",
"assets/AssetManifest.bin.json": "c39b989fb676fe83e976ee48ad86c103",
"assets/AssetManifest.json": "dc6a34604e176fe4077224598a53a71c",
"assets/assets/catalog.json": "6f40d39d2f98257317b81275cafe331b",
"assets/assets/fonts/BricolageGrotesque-Bold.ttf": "a373093e499c32831dfb2d27777b9d92",
"assets/assets/fonts/BricolageGrotesque-ExtraBold.ttf": "ceedc6f216aa83c5d7534f2894cfeb2c",
"assets/assets/fonts/BricolageGrotesque-Regular.ttf": "8789cd909cca6e8fdb6b47d6cae17f20",
"assets/assets/fonts/BricolageGrotesque-SemiBold.ttf": "cf95bf584280569da73edf0476429002",
"assets/assets/fonts/Figtree-Bold.ttf": "c01767a0f85a1604adfe529f675e802d",
"assets/assets/fonts/Figtree-ExtraBold.ttf": "ffadd7ff3bb83054bb3813bb6791b549",
"assets/assets/fonts/Figtree-Medium.ttf": "05f4d02660eeeb60b788822050537c4b",
"assets/assets/fonts/Figtree-Regular.ttf": "9fca170958cbd2835f6c0da41b6922b9",
"assets/assets/fonts/Figtree-SemiBold.ttf": "e8885885418b1a06e15c0cbf3a256e96",
"assets/assets/fonts/NotoSansEthiopic-Bold.ttf": "0d0ce5d93f77795d247ab7d97e78d2d3",
"assets/assets/fonts/NotoSansEthiopic-Medium.ttf": "bb76f189a910ed13dc00ce3333c8238a",
"assets/assets/fonts/NotoSansEthiopic-Regular.ttf": "8bb27ef9e5c56cfaa67c38c095b8828f",
"assets/assets/fonts/NotoSansEthiopic-SemiBold.ttf": "3f0b75f8e529a7e63009d0effe2961d7",
"assets/assets/fonts/OFL-bricolagegrotesque.txt": "ca124d9da1494f1d3c650b05144c8ceb",
"assets/assets/fonts/OFL-figtree.txt": "9d1b2335c80d1d9848f6918fad9c8872",
"assets/assets/fonts/OFL-notosansethiopic.txt": "17e41da38edb7b56b92b534637d5021f",
"assets/assets/tessdata/amh.traineddata": "c7110e87562b32a603db085f6df4f6e4",
"assets/assets/tessdata/tir.traineddata": "68807c43800b1277431b63697136e29f",
"assets/assets/tessdata_config.json": "c4fbe5c2ed65cbadcd8b812a8801b3d7",
"assets/FontManifest.json": "dc3d03800ccca4601324923c0b1d6d57",
"assets/fonts/MaterialIcons-Regular.otf": "d5f4b831ab5770e8144aab19523c466e",
"assets/NOTICES": "0bdd4c3a792502d164e550ad3dfae02b",
"assets/packages/cupertino_icons/assets/CupertinoIcons.ttf": "e986ebe42ef785b27164c36a9abc7818",
"assets/packages/flutter_tesseract_ocr/images/test_1.jpg": "0a2be1304ca3660cbd959ab65d45f98f",
"assets/packages/flutter_tesseract_ocr/images/test_11.jpg": "0d635defc90b9fa1df0ba9def0eeb9cb",
"assets/packages/flutter_tesseract_ocr/images/test_16.jpg": "35314971c77f915dd1bf0b9579a84960",
"assets/shaders/ink_sparkle.frag": "ecc85a2e95f5e9f53123dcaf8cb9b6ce",
"canvaskit/canvaskit.js": "66177750aff65a66cb07bb44b8c6422b",
"canvaskit/canvaskit.js.symbols": "48c83a2ce573d9692e8d970e288d75f7",
"canvaskit/canvaskit.wasm": "1f237a213d7370cf95f443d896176460",
"canvaskit/chromium/canvaskit.js": "671c6b4f8fcc199dcc551c7bb125f239",
"canvaskit/chromium/canvaskit.js.symbols": "a012ed99ccba193cf96bb2643003f6fc",
"canvaskit/chromium/canvaskit.wasm": "b1ac05b29c127d86df4bcfbf50dd902a",
"canvaskit/skwasm.js": "694fda5704053957c2594de355805228",
"canvaskit/skwasm.js.symbols": "262f4827a1317abb59d71d6c587a93e2",
"canvaskit/skwasm.wasm": "9f0c0c02b82a910d12ce0543ec130e60",
"canvaskit/skwasm.worker.js": "89990e8c92bcb123999aa81f7e203b1c",
"favicon.png": "9d83db28bed5a208542b7361e5a0f35f",
"flutter.js": "f393d3c16b631f36852323de8e583132",
"flutter_bootstrap.js": "5e572ecd87fdaa9e03c5df6f60a03de9",
"icons/Icon-192.png": "e63132d2eb375f812ce46da3c07a9b94",
"icons/Icon-512.png": "b6d1ae04e17be69d9adcd2b73814164d",
"icons/Icon-maskable-192.png": "8b2992012da09ce4de8f63852ae85764",
"icons/Icon-maskable-512.png": "a7e56605308b07f7ee099145dbdd12c9",
"index.html": "8e630b22e848f00d8ba0f4b091325892",
"/": "8e630b22e848f00d8ba0f4b091325892",
"main.dart.js": "1bbfc321cadb8a80f9b9648f013f0c50",
"manifest.json": "9810ca0cf001b4e10a712190cb1e0992",
"sqflite_sw.js": "25d6d1c279dd66ca05c13400851533ec",
"sqlite3.wasm": "fa7637a49a0e434f2a98f9981856d118",
"version.json": "e28ac5713f4bfe9a393e8fec3c7a733c"};
// The application shell files that are downloaded before a service worker can
// start.
const CORE = ["main.dart.js",
"index.html",
"flutter_bootstrap.js",
"assets/AssetManifest.bin.json",
"assets/FontManifest.json"];

// During install, the TEMP cache is populated with the application shell files.
self.addEventListener("install", (event) => {
  self.skipWaiting();
  return event.waitUntil(
    caches.open(TEMP).then((cache) => {
      return cache.addAll(
        CORE.map((value) => new Request(value, {'cache': 'reload'})));
    })
  );
});
// During activate, the cache is populated with the temp files downloaded in
// install. If this service worker is upgrading from one with a saved
// MANIFEST, then use this to retain unchanged resource files.
self.addEventListener("activate", function(event) {
  return event.waitUntil(async function() {
    try {
      var contentCache = await caches.open(CACHE_NAME);
      var tempCache = await caches.open(TEMP);
      var manifestCache = await caches.open(MANIFEST);
      var manifest = await manifestCache.match('manifest');
      // When there is no prior manifest, clear the entire cache.
      if (!manifest) {
        await caches.delete(CACHE_NAME);
        contentCache = await caches.open(CACHE_NAME);
        for (var request of await tempCache.keys()) {
          var response = await tempCache.match(request);
          await contentCache.put(request, response);
        }
        await caches.delete(TEMP);
        // Save the manifest to make future upgrades efficient.
        await manifestCache.put('manifest', new Response(JSON.stringify(RESOURCES)));
        // Claim client to enable caching on first launch
        self.clients.claim();
        return;
      }
      var oldManifest = await manifest.json();
      var origin = self.location.origin;
      for (var request of await contentCache.keys()) {
        var key = request.url.substring(origin.length + 1);
        if (key == "") {
          key = "/";
        }
        // If a resource from the old manifest is not in the new cache, or if
        // the MD5 sum has changed, delete it. Otherwise the resource is left
        // in the cache and can be reused by the new service worker.
        if (!RESOURCES[key] || RESOURCES[key] != oldManifest[key]) {
          await contentCache.delete(request);
        }
      }
      // Populate the cache with the app shell TEMP files, potentially overwriting
      // cache files preserved above.
      for (var request of await tempCache.keys()) {
        var response = await tempCache.match(request);
        await contentCache.put(request, response);
      }
      await caches.delete(TEMP);
      // Save the manifest to make future upgrades efficient.
      await manifestCache.put('manifest', new Response(JSON.stringify(RESOURCES)));
      // Claim client to enable caching on first launch
      self.clients.claim();
      return;
    } catch (err) {
      // On an unhandled exception the state of the cache cannot be guaranteed.
      console.error('Failed to upgrade service worker: ' + err);
      await caches.delete(CACHE_NAME);
      await caches.delete(TEMP);
      await caches.delete(MANIFEST);
    }
  }());
});
// The fetch handler redirects requests for RESOURCE files to the service
// worker cache.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== 'GET') {
    return;
  }
  var origin = self.location.origin;
  var key = event.request.url.substring(origin.length + 1);
  // Redirect URLs to the index.html
  if (key.indexOf('?v=') != -1) {
    key = key.split('?v=')[0];
  }
  if (event.request.url == origin || event.request.url.startsWith(origin + '/#') || key == '') {
    key = '/';
  }
  // If the URL is not the RESOURCE list then return to signal that the
  // browser should take over.
  if (!RESOURCES[key]) {
    return;
  }
  // If the URL is the index.html, perform an online-first request.
  if (key == '/') {
    return onlineFirst(event);
  }
  event.respondWith(caches.open(CACHE_NAME)
    .then((cache) =>  {
      return cache.match(event.request).then((response) => {
        // Either respond with the cached resource, or perform a fetch and
        // lazily populate the cache only if the resource was successfully fetched.
        return response || fetch(event.request).then((response) => {
          if (response && Boolean(response.ok)) {
            cache.put(event.request, response.clone());
          }
          return response;
        });
      })
    })
  );
});
self.addEventListener('message', (event) => {
  // SkipWaiting can be used to immediately activate a waiting service worker.
  // This will also require a page refresh triggered by the main worker.
  if (event.data === 'skipWaiting') {
    self.skipWaiting();
    return;
  }
  if (event.data === 'downloadOffline') {
    downloadOffline();
    return;
  }
});
// Download offline will check the RESOURCES for all files not in the cache
// and populate them.
async function downloadOffline() {
  var resources = [];
  var contentCache = await caches.open(CACHE_NAME);
  var currentContent = {};
  for (var request of await contentCache.keys()) {
    var key = request.url.substring(origin.length + 1);
    if (key == "") {
      key = "/";
    }
    currentContent[key] = true;
  }
  for (var resourceKey of Object.keys(RESOURCES)) {
    if (!currentContent[resourceKey]) {
      resources.push(resourceKey);
    }
  }
  return contentCache.addAll(resources);
}
// Attempt to download the resource online before falling back to
// the offline cache.
function onlineFirst(event) {
  return event.respondWith(
    fetch(event.request).then((response) => {
      return caches.open(CACHE_NAME).then((cache) => {
        cache.put(event.request, response.clone());
        return response;
      });
    }).catch((error) => {
      return caches.open(CACHE_NAME).then((cache) => {
        return cache.match(event.request).then((response) => {
          if (response != null) {
            return response;
          }
          throw error;
        });
      });
    })
  );
}
