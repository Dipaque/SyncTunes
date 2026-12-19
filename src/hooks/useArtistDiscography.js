import { useState, useEffect, useCallback, useRef } from "react";
import apiClient from "../service/apiClient";

/**
 * Strips raw ytmusic-api song objects down to only UI-required fields
 * to minimize JS heap usage across large discographies.
 * @param {Object} song - Raw song item from API
 * @param {string} fallbackArtist - Artist name fallback
 */
const normalizeSong = (song, fallbackArtist = "") => ({
  videoId: song?.videoId || song?.id,
  name: song?.name || song?.title || "Unknown Track",
  thumbnail: song?.thumbnails?.[song.thumbnails.length - 1]?.url || song?.thumbnail || "",
  artistName:
    song?.artists?.map((a) => a.name).join(", ") ||
    song?.artist?.name ||
    fallbackArtist,
  artistId: song?.artist?.artistId || song?.artists?.[0]?.artistId || "",
});

/**
 * Strips raw ytmusic-api album objects down to only UI-required fields.
 * @param {Object} album - Raw album item from API
 */
const normalizeAlbum = (album) => ({
  albumId: album?.albumId || album?.browseId,
  browseId: album?.browseId || album?.albumId,
  name: album?.name || album?.title || "Untitled Album",
  year: album?.year || "",
  thumbnail: album?.thumbnails?.[album.thumbnails.length - 1]?.url || album?.thumbnail || "",
});

/**
 * Manages cursor-paginated artist songs or albums with deduplication,
 * request cancellation, and automatic memory cleanup on artist change.
 *
 * @param {Object} params
 * @param {string} params.artistId - Active artist ID
 * @param {"songs"|"albums"} params.resource - Paginated endpoint type
 * @param {Object|null} params.initialPage - First page from /artist/:id ({ items, nextCursor, hasMore, total })
 * @param {string} [params.fallbackArtist] - Fallback artist name for songs
 * @param {number} [params.limit=20] - Page size per cursor request
 */
export const useArtistDiscography = ({
  artistId,
  resource,
  initialPage,
  fallbackArtist = "",
  limit = 20,
}) => {
  const [items, setItems] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState(null);

  // Track seen IDs in a ref for O(1) deduplication without triggering renders
  const seenIdsRef = useRef(new Set());
  const abortControllerRef = useRef(null);
  const isFetchingRef = useRef(false);

  const normalize = useCallback(
    (raw) =>
      resource === "songs"
        ? normalizeSong(raw, fallbackArtist)
        : normalizeAlbum(raw),
    [resource, fallbackArtist]
  );

  // Hydrate from initial page & reset cleanly whenever artistId changes
  useEffect(() => {
    abortControllerRef.current?.abort();
    isFetchingRef.current = false;
    seenIdsRef.current = new Set();
    setError(null);
    setIsLoadingMore(false);

    if (!initialPage?.items?.length) {
      setItems([]);
      setNextCursor(null);
      setHasMore(false);
      setTotal(0);
      return;
    }

    const normalized = [];
    for (const raw of initialPage.items) {
      const item = normalize(raw);
      const key = resource === "songs" ? item.videoId : item.albumId;
      if (key && !seenIdsRef.current.has(key)) {
        seenIdsRef.current.add(key);
        normalized.push(item);
      }
    }

    setItems(normalized);
    setNextCursor(initialPage.nextCursor ?? null);
    setHasMore(Boolean(initialPage.hasMore));
    setTotal(initialPage.total ?? normalized.length);

    return () => {
      abortControllerRef.current?.abort();
    };
  }, [artistId, initialPage, resource, normalize]);

  /**
   * Fetches the next cursor page and appends deduplicated normalized items.
   */
  const loadMore = useCallback(async () => {
    if (!artistId || !hasMore || !nextCursor || isFetchingRef.current) return;

    isFetchingRef.current = true;
    setIsLoadingMore(true);
    setError(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const { data } = await apiClient.get(
        `/music/artist/${artistId}/${resource}`,
        {
          params: { cursor: nextCursor, limit },
          signal: controller.signal,
        }
      );

      const incoming = Array.isArray(data?.items) ? data.items : [];
      const freshItems = [];

      for (const raw of incoming) {
        const item = normalize(raw);
        const key = resource === "songs" ? item.videoId : item.albumId;
        if (key && !seenIdsRef.current.has(key)) {
          seenIdsRef.current.add(key);
          freshItems.push(item);
        }
      }

      if (freshItems.length > 0) {
        setItems((prev) => [...prev, ...freshItems]);
      }

      setNextCursor(data?.nextCursor ?? null);
      setHasMore(Boolean(data?.hasMore));
      if (typeof data?.total === "number") setTotal(data.total);
    } catch (err) {
      if (err.name === "CanceledError" || err.code === "ERR_CANCELED") return;
      console.error(`Failed to load more artist ${resource}:`, err);
      setError(`Could not load more ${resource}.`);
    } finally {
      if (!controller.signal.aborted) {
        isFetchingRef.current = false;
        setIsLoadingMore(false);
      }
    }
  }, [artistId, resource, hasMore, nextCursor, limit, normalize]);

  return { items, hasMore, total, isLoadingMore, error, loadMore };
};