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
import GenericNotFound from '../../Components/NotFoundPage';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

    const controller = new AbortController();

    const fetchCustomPlaylist = async () => {
      setIsCustomLoading(true);
      try {
        const { data } = await apiClient.get(
          `${library_route}/playlists/${playlistId}`,
          { signal: controller.signal }
        );
        setCustomPlaylist(data?.playlist || data || null);
      } catch (err) {
        if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
        console.error('Failed to fetch custom playlist:', err);
        setCustomPlaylist(null);
      } finally {
        if (!controller.signal.aborted) {
          setIsCustomLoading(false);
        }
      }
    };

    fetchCustomPlaylist();
    return () => controller.abort();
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

  const isLoading = isCustomPlaylist ? isCustomLoading : isYtLoading;

  if (isLoading) {
    return (
      <div className="bg-black min-h-screen pt-5 px-4 flex flex-col gap-4">
        <div className="w-48 h-48 bg-zinc-800 animate-pulse rounded-lg mx-auto" />
        {Array.from({ length: 10 }).map((_, i) => (
          <Shimmer key={i} />
        ))}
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

        {playlist.isCustom && (
          <button
            type="button"
            disabled={isDeleting}
            aria-label="Delete playlist"
            title="Delete playlist"
            onClick={handleDeletePlaylist}
            className="text-gray-400 hover:text-red-500 disabled:opacity-50 transition-colors cursor-pointer bg-transparent border-0 p-1"
          >
            <IoTrashOutline size={22} />
          </button>
        )}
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