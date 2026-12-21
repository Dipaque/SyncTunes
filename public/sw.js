const IMAGE_CACHE = 'synctunes-images-v1';
const MAX_CACHED_IMAGES = 350;

const IMAGE_HOSTS = [
  'lh3.googleusercontent.com',
  'i.ytimg.com',
  'yt3.ggpht.com',
];

const isCacheableImage = (url) => {
  if (IMAGE_HOSTS.some((host) => url.hostname.endsWith(host))) {
    return true;
  }
  // Cache Supabase private playlist thumbnails
  if (
    url.hostname.endsWith('.supabase.co') &&
    url.pathname.includes('/storage/v1/object/sign/playlist_thumbnails/')
  ) {
    return true;
  }
  return false;
};

/**
 * Strips rotating `?token=...` from Supabase signed URLs so the same
 * playlist thumbnail always hits the same cache entry.
 */
const getNormalizedCacheKey = (request) => {
  const url = new URL(request.url);
  if (url.hostname.endsWith('.supabase.co')) {
    return new Request(`${url.origin}${url.pathname}`, { method: 'GET' });
  }
  return request;
};

/**
 * Keeps disk usage bounded by evicting oldest entries once over MAX_CACHED_IMAGES.
 */
const trimCache = async (cacheName, maxItems) => {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxItems) {
    const excess = keys.length - maxItems;
    await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
  }
};

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((name) => name.startsWith('synctunes-images-') && name !== IMAGE_CACHE)
          .map((name) => caches.delete(name))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (!isCacheableImage(url)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(IMAGE_CACHE);
      const cacheKey = getNormalizedCacheKey(request);

      // 1. Cache-First: return instantly if already on disk
      const cached = await cache.match(cacheKey);
      if (cached) return cached;

      // 2. Network fallback + save to cache
      try {
        const response = await fetch(request);
        // Save both standard 200 responses and opaque cross-origin image responses
        if (response && (response.ok || response.type === 'opaque')) {
          cache.put(cacheKey, response.clone());
          trimCache(IMAGE_CACHE, MAX_CACHED_IMAGES);
        }
        return response;
      } catch {
        return new Response('', { status: 504 });
      }
    })()
  );
});