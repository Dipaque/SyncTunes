import React, { useState, useEffect, useMemo, useCallback, memo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Cookies from 'js-cookie';
import {
  IoArrowBack,
  IoPlay,
  IoPause,
  IoShuffleOutline,
  IoMusicalNotesOutline,
  IoTrashOutline,
} from 'react-icons/io5';

import { useMusicData } from '../../hooks/useMusicData';
import { useStateContext } from '../../Context/ContextProvider';
import apiClient from '../../service/apiClient';
import { appCache } from '../../service/cache';
import { library_route, getRoutes, PLAYER_MODE } from '../../constants';
import { getPath } from '../../utils/getPath';
import { formatText } from '../../utils/formatText';
import bulkQueue from '../../Functions/bulkQueue';
import shuffle from '../../Functions/shuffle';

import Shimmer from '../../Components/Shimmer';
import SongCard from '../../Components/SongCard';
import Toast from '../../Components/Toast';
import PlaylistKebabMenu from '../../Components/playlist/PlaylistKebabMenu';
import GenericNotFound from '../../Components/NotFoundPage';
import AlbumShimmer from '../../Components/loading/AlbumShimmer';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const PLAYLIST_CACHE_TRACKER_KEY = 'playlist_cache_tracker';
  const MAX_PLAYLIST_CACHE_LIMIT = 10;
  
  const getPlaylistDetailCacheKey = (id) => `playlist_detail_${id}`;
  
  /**
   * Moves `cacheKey` to the most-recent position in `playlist_cache_tracker`
   * and evicts the oldest cached playlists beyond MAX_PLAYLIST_CACHE_LIMIT (10).
   */
  const touchPlaylistCacheLRU = async (cacheKey) => {
    try {
      let historyKeys = (await appCache.get(PLAYLIST_CACHE_TRACKER_KEY)) || [];
      if (!Array.isArray(historyKeys)) historyKeys = [];
  
      // Move current key to the most-recent end
      historyKeys = historyKeys.filter((k) => k !== cacheKey);
      historyKeys.push(cacheKey);
  
      // Evict oldest keys past the 10-playlist limit
      while (historyKeys.length > MAX_PLAYLIST_CACHE_LIMIT) {
        const oldestKey = historyKeys.shift();
        if (oldestKey && appCache.remove) {
          await appCache.remove(oldestKey);
        }
      }
  
      await appCache.set(PLAYLIST_CACHE_TRACKER_KEY, historyKeys);
    } catch (trackerErr) {
      console.warn('Failed to update playlist cache tracker:', trackerErr);
    }
  };
  
  /**
   * Removes a deleted playlist key from IndexedDB and `playlist_cache_tracker`.
   */
  const removePlaylistFromCacheLRU = async (cacheKey) => {
    try {
      if (appCache.remove) {
        await appCache.remove(cacheKey);
      }
  
      const historyKeys = await appCache.get(PLAYLIST_CACHE_TRACKER_KEY);
      if (Array.isArray(historyKeys)) {
        await appCache.set(
          PLAYLIST_CACHE_TRACKER_KEY,
          historyKeys.filter((k) => k !== cacheKey)
        );
      }
    } catch (trackerErr) {
      console.warn('Failed to clean playlist cache tracker:', trackerErr);
    }
  };

/**
 * Renders the hero playlist cover (56x56):
 * uses custom thumbnail if set, otherwise builds a 1-to-4 song cover collage.
 */
const HeroCover = memo(({ thumbnail, songs = [], alt = 'Playlist cover' }) => {
  if (thumbnail) {
    return (
      <img
        src={thumbnail}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        className="w-56 h-56 object-cover rounded-md shadow-[0_0_15px_rgba(255,255,255,0.1)] mb-6 bg-zinc-900"
      />
    );
  }

  const songThumbs = songs
    .map((s) => s?.image)
    .filter(Boolean)
    .slice(0, 4);

  if (songThumbs.length >= 4) {
    return (
      <div className="w-56 h-56 rounded-md overflow-hidden grid grid-cols-2 grid-rows-2 shadow-[0_0_15px_rgba(255,255,255,0.1)] mb-6 bg-zinc-900">
        {songThumbs.map((src, idx) => (
          <img
            key={idx}
            src={src}
            alt=""
            referrerPolicy="no-referrer"
            loading="lazy"
            className="w-full h-full object-cover"
          />
        ))}
      </div>
    );
  }

  if (songThumbs[0]) {
    return (
      <img
        src={songThumbs[0]}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        className="w-56 h-56 object-cover rounded-md shadow-[0_0_15px_rgba(255,255,255,0.1)] mb-6 bg-zinc-900"
      />
    );
  }

  return (
    <div className="w-56 h-56 rounded-md bg-zinc-900 shadow-[0_0_15px_rgba(255,255,255,0.1)] mb-6 flex items-center justify-center text-gray-500">
      <IoMusicalNotesOutline size={64} />
    </div>
  );
});
HeroCover.displayName = 'HeroCover';

const PlaylistView = () => {
  const { id: roomCode, playlist: playlistId } = useParams();
  const nav = useNavigate();

  const isCustomPlaylist = useMemo(
    () => UUID_REGEX.test(playlistId || ''),
    [playlistId]
  );

  // 1. Fetch YouTube Music playlist only when ID is NOT a custom UUID
  const { data: ytPlaylist, isLoading: isYtLoading } = useMusicData(
    'playlist',
    isCustomPlaylist ? null : playlistId
  );

  // 2. Fetch custom user playlist when ID IS a UUID
  const [customPlaylist, setCustomPlaylist] = useState(null);
  const [isCustomLoading, setIsCustomLoading] = useState(isCustomPlaylist);
  const [isDeleting, setIsDeleting] = useState(false);

  const [toastMsg, setToastMsg] = useState('');
  const [toastDisplay, setToastDisplay] = useState(false);

  const {
    videoIds,
    setVideoIds,
    setSongsList,
    currentPlaying,
    isPause,
    setIsPause,
    playerMode,
  } = useStateContext();

  const isSolo = playerMode === PLAYER_MODE.SOLO;
  const ROUTE = useMemo(() => getRoutes(isSolo), [isSolo]);
  const activeRoomCode = useMemo(
    () => roomCode || sessionStorage.getItem('roomCode') || '',
    [roomCode]
  );
  const userName = useMemo(() => Cookies.get('name') || 'Solo Player', []);
  const userId = useMemo(() => Cookies.get('uid') || '', []);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setToastDisplay(true);
    setTimeout(() => setToastDisplay(false), 3000);
  }, []);

  useEffect(() => {
    if (!isCustomPlaylist || !playlistId) {
      setCustomPlaylist(null);
      setIsCustomLoading(false);
      return;
    }

    let isMounted = true;
    const controller = new AbortController();
    const detailCacheKey = getPlaylistDetailCacheKey(playlistId);

    const fetchCustomPlaylist = async () => {
      let hasCachedData = false;

      // 1. Instant hydration from IndexedDB
      try {
        const cached = await appCache.get(detailCacheKey);
        if (!isMounted) return;

        if (cached?.id) {
          hasCachedData = true;
          setCustomPlaylist(cached);
          setIsCustomLoading(false);
          touchPlaylistCacheLRU(detailCacheKey); // Mark as recently visited
        } else {
          setIsCustomLoading(true);
        }
      } catch (cacheErr) {
        console.error('Failed to read playlist cache:', cacheErr);
        if (isMounted) setIsCustomLoading(true);
      }

      // 2. Background refresh from API
      try {
        const { data } = await apiClient.get(
          `${library_route}/playlists/${playlistId}`,
          { signal: controller.signal }
        );
        if (!isMounted) return;

        const freshPlaylist = data?.playlist || data || null;
        setCustomPlaylist(freshPlaylist);

        if (freshPlaylist?.id) {
          await appCache.set(detailCacheKey, freshPlaylist);
          await touchPlaylistCacheLRU(detailCacheKey); // Enforce max 10 limit
        }
      } catch (cacheErr) {
        console.error('Failed to read playlist cache:', cacheErr);
        if (isMounted) setIsCustomLoading(true);
      }

      // 2. Background refresh from API (also refreshes signed thumbnail URLs)
      try {
        const { data } = await apiClient.get(
          `${library_route}/playlists/${playlistId}`,
          { signal: controller.signal }
        );
        if (!isMounted) return;

        const freshPlaylist = data?.playlist || data || null;
        setCustomPlaylist(freshPlaylist);

        if (freshPlaylist?.id) {
          await appCache.set(detailCacheKey, freshPlaylist);
        }
      } catch (err) {
        if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
        console.error('Failed to fetch custom playlist:', err);

        // Only clear UI if we didn't already hydrate from IndexedDB
        if (isMounted && !hasCachedData) {
          setCustomPlaylist(null);
        }
      } finally {
        if (isMounted && !controller.signal.aborted) {
          setIsCustomLoading(false);
        }
      }
    };

    fetchCustomPlaylist();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [isCustomPlaylist, playlistId]);

  // 3. Normalize both data sources into a single consistent structure
  const playlist = useMemo(() => {
    if (isCustomPlaylist) {
      if (!customPlaylist) return null;

      const songs = Array.isArray(customPlaylist.songs)
        ? customPlaylist.songs.map((song) => ({
            id: song.id,
            title: song.title || 'Untitled',
            image: song.image || customPlaylist.thumbnail || '',
            channelName: song.channelName || 'Unknown Artist',
            artistId: song.artistId || '',
          }))
        : [];

      return {
        isCustom: true,
        id: customPlaylist.id,
        title: customPlaylist.name || 'Untitled Playlist',
        subtitle: null,
        thumbnail: customPlaylist.thumbnail || null,
        artist: null,
        typeLabel: 'My Playlist',
        year: customPlaylist.created_at
          ? new Date(customPlaylist.created_at).getFullYear()
          : null,
        songs,
      };
    }

    if (!ytPlaylist || !ytPlaylist.songs) return null;

    const coverImage =
      ytPlaylist.thumbnails?.[ytPlaylist.thumbnails.length - 1]?.url || null;

    const songs = ytPlaylist.songs.map((song) => ({
      id: song.videoId,
      title: song.name,
      image:
        song.thumbnails?.[3]?.url ||
        song.thumbnails?.[song.thumbnails.length - 1]?.url ||
        coverImage ||
        '',
      channelName:
        song.artists?.map((a) => a.name).join(', ') || song?.artist?.name || '',
      artistId: song?.artist?.artistId || '',
    }));

    return {
      isCustom: false,
      id: playlistId,
      title: ytPlaylist.title || ytPlaylist.name || 'Playlist',
      subtitle: ytPlaylist.title && ytPlaylist.name ? ytPlaylist.name : null,
      thumbnail: coverImage,
      artist: ytPlaylist.artist || null,
      typeLabel: formatText(ytPlaylist.type) || 'Playlist',
      year: ytPlaylist.year || null,
      songs,
    };
  }, [isCustomPlaylist, customPlaylist, ytPlaylist, playlistId]);

  const isPlayingThisPlaylist = useMemo(
    () =>
      Boolean(currentPlaying?.id) &&
      Boolean(playlist?.songs?.some((s) => s.id === currentPlaying.id)),
    [playlist?.songs, currentPlaying?.id]
  );

  const buildQueueSongs = useCallback(
    () =>
      (playlist?.songs || []).map((song) => ({
        image: song.image,
        title: song.title,
        id: song.id,
        channelName: song.channelName,
        artistId: song.artistId,
        playedBy: userName,
      })),
    [playlist?.songs, userName]
  );

  const handlePlayAll = useCallback(async () => {
    if (!playlist?.songs?.length) return;

    if (isPlayingThisPlaylist) {
      setIsPause(!isPause);
      return;
    }

    showToast('Adding tracks to queue...');
    await bulkQueue({
      newSongs: buildQueueSongs(),
      queuedSongs: videoIds,
      playerMode,
      setVideoIds,
      setSongsList,
    });

    nav(getPath(ROUTE.PLAYER, activeRoomCode));
  }, [
    playlist?.songs?.length,
    isPlayingThisPlaylist,
    isPause,
    setIsPause,
    showToast,
    buildQueueSongs,
    videoIds,
    playerMode,
    setVideoIds,
    setSongsList,
    nav,
    ROUTE.PLAYER,
    activeRoomCode,
  ]);

  const handleShuffleAll = useCallback(async () => {
    if (!playlist?.songs?.length) return;

    showToast('Shuffling playlist...');
    await shuffle({
      newSongs: buildQueueSongs(),
      queuedSongs: videoIds,
      playerMode,
      setVideoIds,
      setSongsList,
    });

    nav(getPath(ROUTE.PLAYER, activeRoomCode));
  }, [
    playlist?.songs?.length,
    showToast,
    buildQueueSongs,
    videoIds,
    playerMode,
    setVideoIds,
    setSongsList,
    nav,
    ROUTE.PLAYER,
    activeRoomCode,
  ]);

  // Queue all songs in the playlist without navigating away
  const handleAddPlaylistToQueue = useCallback(async () => {
    if (!playlist?.songs?.length) return;

    await bulkQueue({
      newSongs: buildQueueSongs(),
      queuedSongs: videoIds,
      playerMode,
      setVideoIds,
      setSongsList,
    });

    const count = playlist.songs.length;
    showToast(`Added ${count} ${count === 1 ? 'song' : 'songs'} to queue`);
  }, [
    playlist?.songs?.length,
    buildQueueSongs,
    videoIds,
    playerMode,
    setVideoIds,
    setSongsList,
    showToast,
  ]);

  // Sync local view + Library IndexedDB cache immediately after editing
  const handlePlaylistUpdated = useCallback(
    async (updatedPlaylist) => {
      setCustomPlaylist(updatedPlaylist);

      if (userId) {
        const cacheKey = `playlists_data_${userId}`;
        const cached = await appCache.get(cacheKey);
        if (Array.isArray(cached)) {
          await appCache.set(
            cacheKey,
            cached.map((p) =>
              p.id === updatedPlaylist.id
                ? {
                    ...p,
                    name: updatedPlaylist.name,
                    thumbnail: updatedPlaylist.thumbnail,
                  }
                : p
            )
          );
        }
      }
    },
    [userId]
  );

  const handleDeletePlaylist = useCallback(async () => {
    if (!isCustomPlaylist || !playlist?.id || isDeleting) return;

    const confirmed = window.confirm(
      `Delete "${playlist.title}"? This cannot be undone.`
    );
    if (!confirmed) return;

    setIsDeleting(true);
    try {
      await apiClient.delete(`${library_route}/playlists/${playlist.id}`);

      // Keep Library IndexedDB cache in sync immediately
      if (userId) {
        const cacheKey = `playlists_data_${userId}`;
        const cached = await appCache.get(cacheKey);
        if (Array.isArray(cached)) {
          await appCache.set(
            cacheKey,
            cached.filter((p) => p.id !== playlist.id)
          );
        }
      }

      nav(-1);
    } catch (err) {
      console.error('Failed to delete playlist:', err);
      showToast('Failed to delete playlist.');
      setIsDeleting(false);
    }
  }, [isCustomPlaylist, playlist?.id, playlist?.title, isDeleting, userId, nav, showToast]);

  const handleRemoveSong = useCallback(
    async (songId) => {
      if (!isCustomPlaylist || !customPlaylist?.id || !songId) return;

      const previousPlaylist = customPlaylist;
      const optimisticSongs = (customPlaylist.songs || []).filter(
        (s) => s.id !== songId
      );

      // Optimistic UI update
      setCustomPlaylist((prev) =>
        prev ? { ...prev, songs: optimisticSongs } : prev
      );

      try {
        const { data } = await apiClient.delete(
          `${library_route}/playlists/${customPlaylist.id}/songs/${encodeURIComponent(songId)}`
        );

        const updatedPlaylist = data?.playlist || {
          ...customPlaylist,
          songs: optimisticSongs,
        };
        setCustomPlaylist(updatedPlaylist);

        await appCache.set(getPlaylistDetailCacheKey(updatedPlaylist.id), updatedPlaylist);

        // Keep Library IndexedDB cache in sync (songCount + first 4 cover thumbs)
        if (userId) {
          const cacheKey = `playlists_data_${userId}`;
          const cached = await appCache.get(cacheKey);
          if (Array.isArray(cached)) {
            const nextSongs = Array.isArray(updatedPlaylist.songs)
              ? updatedPlaylist.songs
              : optimisticSongs;

            await appCache.set(
              cacheKey,
              cached.map((p) =>
                p.id === updatedPlaylist.id
                  ? {
                      ...p,
                      songCount: nextSongs.length,
                      songs: nextSongs.slice(0, 4),
                    }
                  : p
              )
            );
          }
        }

        showToast('Removed from playlist');
      } catch (err) {
        // Roll back UI if API call fails
        console.error('Failed to remove song from playlist:', err);
        setCustomPlaylist(previousPlaylist);
        showToast(
          err?.response?.data?.message || 'Failed to remove song from playlist'
        );
      }
    },
    [isCustomPlaylist, customPlaylist, userId, showToast]
  );

  const isLoading = isCustomPlaylist ? isCustomLoading : isYtLoading;

  if (isLoading) {
    return (
      <div className="bg-black min-h-screen pt-10 px-4">
        <AlbumShimmer />
      </div>
    );
  }

  if (!playlist) return <GenericNotFound />;

  const trackCount = playlist.songs.length;

  return (
    <div className="bg-black min-h-screen text-white pb-28 pt-8 px-3 overflow-y-auto">
      {/* Top Bar */}
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          aria-label="Go back"
          onClick={() => nav(-1)}
          className="text-white hover:text-gray-300 cursor-pointer bg-transparent border-0 p-1"
        >
          <IoArrowBack size={26} />
        </button>    

        <PlaylistKebabMenu
          playlist={playlist}
          isDeleting={isDeleting}
          onAddToQueue={handleAddPlaylistToQueue}
          onDeletePlaylist={handleDeletePlaylist}
          onPlaylistUpdated={handlePlaylistUpdated}
          onShowToast={showToast}
        />
      </div>

      {/* Hero Section */}
      <div className="flex flex-col items-center mb-8">
        <HeroCover
          thumbnail={playlist.thumbnail}
          songs={playlist.songs}
          alt={playlist.title}
        />

        {playlist.subtitle && (
          <h4 className="font-semibold text-gray-300 text-sm mb-1">
            {playlist.subtitle}
          </h4>
        )}

        {/* Text & Action Buttons */}
        <div className="w-full max-w-md flex flex-col items-start text-left px-2">
          <h1 className="text-2xl font-bold mb-2">{playlist.title}</h1>

          <div className="flex flex-row items-center justify-between w-full gap-4">
            <div className="text-gray-400 text-xs m-0 flex flex-col items-start gap-1.5">
              {playlist.artist?.name && (
                <button
                  type="button"
                  onClick={() =>
                    playlist.artist?.artistId &&
                    nav(
                      getPath(ROUTE.ARTIST, activeRoomCode).replace(
                        ':artist',
                        playlist.artist.artistId
                      )
                    )
                  }
                  className="font-semibold text-start text-white hover:underline bg-transparent border-0 p-0 cursor-pointer"
                >
                  {playlist.artist.name}
                </button>
              )}
              <span>
                {playlist.typeLabel}
                {playlist.year ? ` • ${playlist.year}` : ''}
                {` • ${trackCount} ${trackCount === 1 ? 'track' : 'tracks'}`}
              </span>
            </div>

            {trackCount > 0 && (
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  aria-label="Shuffle playlist"
                  onClick={handleShuffleAll}
                  className="text-white hover:text-[#1ed760] transition-colors bg-transparent border-0 p-1 cursor-pointer"
                >
                  <IoShuffleOutline size={28} />
                </button>
                <button
                  type="button"
                  aria-label={
                    isPlayingThisPlaylist && !isPause
                      ? 'Pause playlist'
                      : 'Play playlist'
                  }
                  onClick={handlePlayAll}
                  className="bg-white text-black p-2 rounded-full hover:scale-105 transition-transform flex items-center justify-center shadow-xl cursor-pointer"
                >
                  {isPlayingThisPlaylist && !isPause ? (
                    <IoPause size={28} />
                  ) : (
                    <IoPlay size={28} className="ml-1" />
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tracklist */}
      {trackCount === 0 ? (
        <p className="text-center text-gray-400 text-sm py-10">
          This playlist has no songs yet.
        </p>
      ) : (
        <div className="flex flex-col gap-1">
          {playlist.songs.map((song) => (
            <SongCard
              key={song.id}
              id={song.id}
              type="SONG"
              title={song.title}
              image={song.image}
              channelName={song.channelName}
              artistId={song.artistId}
              setToastDisplay={setToastDisplay}
              setToastMsg={setToastMsg}
              onRemoveFromPlaylist={playlist.isCustom ? handleRemoveSong : undefined}
            />
          ))}
        </div>
      )}

      {toastDisplay && (
        <div className="flex justify-center">
          <Toast message={toastMsg} showToast={toastDisplay} />
        </div>
      )}
    </div>
  );
};

export default PlaylistView;