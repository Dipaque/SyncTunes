const IMAGE_CACHE = 'synctunes-images-v2';
const MAX_CACHED_IMAGES = 350;

const IMAGE_HOSTS = [
  'lh3.googleusercontent.com',
  'i.ytimg.com',
  'yt3.ggpht.com',
];

const isSupabaseThumbnail = (url) =>
  url.hostname.endsWith('.supabase.co') &&
  url.pathname.includes('/storage/v1/object/sign/playlist_thumbnails/');

const isCacheableImage = (url) =>
  IMAGE_HOSTS.some((host) => url.hostname.endsWith(host)) ||
  isSupabaseThumbnail(url);

/**
 * Strips rotating `?token=...` from Supabase signed URLs so the same
 * playlist thumbnail always hits the same cache entry.
 */
const getNormalizedCacheKey = (request, url) => {
  if (isSupabaseThumbnail(url)) {
    return `${url.origin}${url.pathname}`;
  }
  return request;
};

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
  if (request.method !== 'GET' || request.destination !== 'image') return;

  const url = new URL(request.url);
  if (!isCacheableImage(url)) return;

  const isSupabase = isSupabaseThumbnail(url);

  event.respondWith(
    (async () => {
      const cache = await caches.open(IMAGE_CACHE);
      const cacheKey = getNormalizedCacheKey(request, url);

      // 1. Cache-First
      const cached = await cache.match(cacheKey);
      if (cached) return cached;

      // 2. Network fallback
      try {
        // Use CORS mode for Supabase so we can verify 200 OK + image/* content-type
        const response = isSupabase
          ? await fetch(request.url, { mode: 'cors', credentials: 'omit' })
          : await fetch(request);

        const contentType = response.headers.get('content-type') || '';
        const isValidToCache = isSupabase
          ? response.ok && contentType.startsWith('image/')
          : response.ok || response.type === 'opaque';

        if (isValidToCache) {
          event.waitUntil(
            cache
              .put(cacheKey, response.clone())
              .then(() => trimCache(IMAGE_CACHE, MAX_CACHED_IMAGES))
          );
        }

        return response;
      } catch {
        return new Response('', { status: 504 });
      }
    })()
  );
});