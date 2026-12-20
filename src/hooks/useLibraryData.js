import { useEffect, useState } from 'react';
import apiClient from '../service/apiClient';
import { appCache } from '../service/cache';
import { library_route } from '../constants';
import { INITIAL_LIBRARY_DATA } from '../utils/library.utils';

/**
 * Hydrates user library, playlists, and rooms from IndexedDB cache first,
 * then refreshes fresh data (and fresh signed URLs) in parallel.
 */
export const useLibraryData = (userId, email) => {
  const [libraryData, setLibraryData] = useState(INITIAL_LIBRARY_DATA);
  const [myPlaylists, setMyPlaylists] = useState([]);
  const [myRooms, setMyRooms] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();

    const fetchAll = async () => {
      if (!userId || !email) {
        if (isMounted) setIsLoading(false);
        return;
      }

      const libCacheKey = `library_data_${userId}`;
      const playlistsCacheKey = `playlists_data_${userId}`;
      const roomsCacheKey = `rooms_data_${email}`;

      // 1. Instant cache hydration
      try {
        const [cachedLibrary, cachedPlaylists, cachedRooms] = await Promise.all([
          appCache.get(libCacheKey),
          appCache.get(playlistsCacheKey),
          appCache.get(roomsCacheKey),
        ]);

        if (!isMounted) return;

        if (cachedLibrary) {
          setLibraryData({ ...INITIAL_LIBRARY_DATA, ...cachedLibrary });
          setIsLoading(false);
        }
        if (Array.isArray(cachedPlaylists)) setMyPlaylists(cachedPlaylists);
        if (Array.isArray(cachedRooms)) setMyRooms(cachedRooms);
      } catch (cacheErr) {
        console.error('Cache read failed:', cacheErr);
      }

      // 2. Background network refresh (isolated via Promise.allSettled)
      try {
        const { signal } = controller;
        const [libRes, playlistsRes, roomsRes] = await Promise.allSettled([
          apiClient.post(`${library_route}/all`, { userId }, { signal }),
          apiClient.get(`${library_route}/playlists`, { signal }),
          apiClient.post(`${library_route}/my-rooms`, { email }, { signal }),
        ]);

        if (!isMounted) return;

        const cacheWrites = [];

        if (libRes.status === 'fulfilled') {
          const freshLibrary = { ...INITIAL_LIBRARY_DATA, ...libRes.value.data };
          setLibraryData(freshLibrary);
          cacheWrites.push(appCache.set(libCacheKey, freshLibrary));
        } else if (libRes.reason?.code !== 'ERR_CANCELED') {
          console.error('Failed to fetch library:', libRes.reason);
        }

        if (playlistsRes.status === 'fulfilled') {
          const raw = playlistsRes.value.data;
          const freshPlaylists = Array.isArray(raw) ? raw : raw?.playlists || [];
          setMyPlaylists(freshPlaylists);
          cacheWrites.push(appCache.set(playlistsCacheKey, freshPlaylists));
        } else if (playlistsRes.reason?.code !== 'ERR_CANCELED') {
          console.error('Failed to fetch user playlists:', playlistsRes.reason);
        }

        if (roomsRes.status === 'fulfilled') {
          const freshRooms = Array.isArray(roomsRes.value.data) ? roomsRes.value.data : [];
          setMyRooms(freshRooms);
          cacheWrites.push(appCache.set(roomsCacheKey, freshRooms));
        } else if (roomsRes.reason?.code !== 'ERR_CANCELED') {
          console.error('Failed to fetch rooms:', roomsRes.reason);
        }

        setIsLoading(false);

        if (cacheWrites.length > 0) {
          await Promise.all(cacheWrites);
        }
      } catch (err) {
        if (err?.code !== 'ERR_CANCELED') {
          console.error('Failed to fetch fresh library data:', err);
        }
        if (isMounted) setIsLoading(false);
      }
    };

    fetchAll();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [userId, email]);

  return { libraryData, myPlaylists, myRooms, isLoading };
};