import React, { useEffect, useMemo, useRef, useState } from 'react';
import Cookies from 'js-cookie';
import { useNavigate } from 'react-router-dom';
import {
  HiOutlineSearch,
  HiOutlineSortAscending,
  HiOutlineSortDescending,
} from 'react-icons/hi';
import { IoPlay, IoPause, IoShuffleOutline } from 'react-icons/io5';

import apiClient from '../service/apiClient';
import { appCache } from '../service/cache';
import { getPath } from '../utils/getPath';
import { library_route, getRoutes, PLAYER_MODE } from '../constants';
import { useStateContext } from '../Context/ContextProvider';
import bulkQueue from '../Functions/bulkQueue';
import shuffle from '../Functions/shuffle';

import SongCard from '../Components/SongCard';
import RoomTemplate from '../Components/RoomTemplate';
import Spinner from '../Components/loading/Spinner';
import GenericNotFound from '../Components/NotFoundPage';
import deduplicateItems from '../utils/deduplicate';

const TABS = [
  { id: 'songs', label: 'Liked Songs' },
  { id: 'artists', label: 'Artists' },
  { id: 'albums', label: 'Albums & Playlists' },
  { id: 'rooms', label: 'My Rooms' },
];

const INITIAL_LIBRARY_DATA = {
  likedSongs: [],
  likedArtists: [],
  likedAlbums: [],
  likedPlaylists: [],
};

const SEARCH_DEBOUNCE_MS = 300;
const PAGE_SIZE = 30;
const LOAD_MORE_DELAY_MS = 200;
const SORT_CYCLE = { none: 'asc', asc: 'desc', desc: 'none' };

const formatSongsForQueue = (songs, playedBy) =>
  songs.map((song) => ({
    image: song.image,
    channelName: song.channelName,
    id: song.id,
    title: song.title,
    artistId: song.artistId,
    playedBy,
  }));

const sortItems = (items, field, order) => {
  if (order === 'none') return items;

  return [...items].sort((a, b) => {
    const valA = String(a?.[field] ?? '').toLowerCase();
    const valB = String(b?.[field] ?? '').toLowerCase();
    const comparison = valA.localeCompare(valB);
    return order === 'asc' ? comparison : -comparison;
  });
};

const Library = () => {
  const [activeTab, setActiveTab] = useState('songs');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('none'); // 'none' | 'asc' | 'desc'
  const [libraryData, setLibraryData] = useState(INITIAL_LIBRARY_DATA);
  const [myRooms, setMyRooms] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const loadMoreRef = useRef(null);

  const nav = useNavigate();
  const userId = Cookies.get('uid');
  const email = Cookies.get('email');
  const userName = Cookies.get('name') || 'Solo Player';

  const {
    videoIds,
    setVideoIds,
    currentPlaying,
    isPause,
    setIsPause,
    playerMode,
    setSongsList,
  } = useStateContext();

  const isSolo = playerMode === PLAYER_MODE.SOLO;
  const ROUTE = getRoutes(isSolo);
  const roomCode = sessionStorage.getItem('roomCode') || '';

  // 1. Debounce search input
  useEffect(() => {
    const trimmed = searchQuery.trim();

    if (!trimmed) {
      setDebouncedQuery('');
      return;
    }

    const timer = setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const isSearching = searchQuery.trim() !== debouncedQuery;

  // 2. Fetch library & rooms (cache-first + background refresh)
  useEffect(() => {
    let isMounted = true;

    const fetchLibraryAndRooms = async () => {
      if (!userId || !email) {
        if (isMounted) setIsLoading(false);
        return;
      }

      const libCacheKey = `library_data_${userId}`;
      const roomsCacheKey = `rooms_data_${email}`;

      try {
        const [cachedLibrary, cachedRooms] = await Promise.all([
          appCache.get(libCacheKey),
          appCache.get(roomsCacheKey),
        ]);

        if (!isMounted) return;

        if (cachedLibrary) {
          setLibraryData({ ...INITIAL_LIBRARY_DATA, ...cachedLibrary });
          setIsLoading(false);
        }
        if (Array.isArray(cachedRooms)) {
          setMyRooms(cachedRooms);
        }
      } catch (cacheError) {
        console.error('Cache read failed:', cacheError);
      }

      try {
        const [libRes, roomsRes] = await Promise.all([
          apiClient.post(`${library_route}/all`, { userId }),
          apiClient.post(`${library_route}/my-rooms`, { email }),
        ]);

        if (!isMounted) return;

        const freshLibrary = { ...INITIAL_LIBRARY_DATA, ...libRes.data };
        const freshRooms = Array.isArray(roomsRes.data) ? roomsRes.data : [];

        setLibraryData(freshLibrary);
        setMyRooms(freshRooms);
        setIsLoading(false);

        await Promise.all([
          appCache.set(libCacheKey, freshLibrary),
          appCache.set(roomsCacheKey, freshRooms),
        ]);
      } catch (error) {
        console.error('Failed to fetch fresh library data:', error);
        if (isMounted) setIsLoading(false);
      }
    };

    fetchLibraryAndRooms();

    return () => {
      isMounted = false;
    };
  }, [userId, email]);

  // 3. Filter and sort
  const queryLower = debouncedQuery.toLowerCase();

  const filteredData = useMemo(() => {
    const likedSongs = deduplicateItems(
      libraryData.likedSongs || [],
      (song) => song?.id || song?.videoId
    );
    const likedArtists = deduplicateItems(
      libraryData.likedArtists || [],
      (artist) => artist?.id
    );
    const combinedAlbums = deduplicateItems(
      [...(libraryData.likedAlbums || []), ...(libraryData.likedPlaylists || [])],
      (item) => item?.id
    );
    const roomsList = deduplicateItems(
      myRooms || [],
      (room) => room?.roomId
    );
  
    const songs = queryLower
      ? likedSongs.filter(
          (song) =>
            String(song?.title ?? '').toLowerCase().includes(queryLower) ||
            String(song?.channelName ?? '').toLowerCase().includes(queryLower)
        )
      : likedSongs;
  
    const artists = queryLower
      ? likedArtists.filter((artist) =>
          String(artist?.title ?? '').toLowerCase().includes(queryLower)
        )
      : likedArtists;
  
    const albums = queryLower
      ? combinedAlbums.filter(
          (item) =>
            String(item?.title ?? '').toLowerCase().includes(queryLower) ||
            String(item?.channelName ?? '').toLowerCase().includes(queryLower)
        )
      : combinedAlbums;
  
    const rooms = queryLower
      ? roomsList.filter((room) =>
          String(room?.roomName ?? '').toLowerCase().includes(queryLower)
        )
      : roomsList;
  
    return {
      songs: sortItems(songs, 'title', sortOrder),
      artists: sortItems(artists, 'title', sortOrder),
      albums: sortItems(albums, 'title', sortOrder),
      rooms: sortItems(rooms, 'roomName', sortOrder),
    };
  }, [queryLower, libraryData, myRooms, sortOrder]);

  const activeItems = filteredData[activeTab] || [];
  const hasMore = visibleCount < activeItems.length;

  // 4. Reset visible window when tab, query, or sort changes
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    setIsLoadingMore(false);
  }, [activeTab, debouncedQuery, sortOrder]);

  // 5. Observe scroll sentinel -> only triggers isLoadingMore(true)
  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasMore || isLoading || isSearching || isLoadingMore) {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsLoadingMore(true);
        }
      },
      { rootMargin: '150px' }
    );

    observer.observe(sentinel);

    return () => observer.disconnect();
  }, [hasMore, isLoading, isSearching, isLoadingMore, visibleCount, activeTab]);

  // 6. Dedicated effect to load the next 30 items without being canceled by observer cleanup
  useEffect(() => {
    if (!isLoadingMore) return;

    const timer = setTimeout(() => {
      setVisibleCount((prev) => prev + PAGE_SIZE);
      setIsLoadingMore(false);
    }, LOAD_MORE_DELAY_MS);

    return () => clearTimeout(timer);
  }, [isLoadingMore]);

  const isPlayingLikedSongs = useMemo(
    () =>
      Boolean(currentPlaying?.id) &&
      filteredData.songs.some((song) => song.id === currentPlaying.id),
    [filteredData.songs, currentPlaying?.id]
  );

  const activeTabLabel = TABS.find((t) => t.id === activeTab)?.label || '';

  const handleToggleSort = () => {
    setSortOrder((prev) => SORT_CYCLE[prev]);
  };

  const getSortAriaLabel = () => {
    if (sortOrder === 'none') return 'Sort ascending';
    if (sortOrder === 'asc') return 'Sort descending';
    return 'Reset sort order';
  };

  const getActiveTabCountInfo = () => {
    const count = activeItems.length;
    const plural = count !== 1 ? 's' : '';

    switch (activeTab) {
      case 'songs':
        return `${count} Song${plural}`;
      case 'artists':
        return `${count} Artist${plural}`;
      case 'albums':
        return `${count} Album${plural} & Playlist${plural}`;
      case 'rooms':
        return `${count} Room${plural}`;
      default:
        return '';
    }
  };

  const togglePlayPause = async () => {
    if (!filteredData.songs.length) return;

    if (isPlayingLikedSongs) {
      setIsPause(!isPause);
      return;
    }

    const newSongs = formatSongsForQueue(filteredData.songs, userName);

    await bulkQueue({
      newSongs,
      queuedSongs: videoIds,
      playerMode,
      setVideoIds,
      setSongsList,
    });

    nav(getPath(ROUTE.PLAYER, roomCode));
  };

  const handleShuffleLikedSongs = async () => {
    if (!filteredData.songs.length) return;

    const newSongs = formatSongsForQueue(filteredData.songs, userName);

    await shuffle({
      newSongs,
      queuedSongs: videoIds,
      playerMode,
      setVideoIds,
      setSongsList,
    });

    nav(getPath(ROUTE.PLAYER, roomCode));
  };

  const renderLibrary = () => {
    if (isSearching) {
      return (
        <div className="flex items-center justify-center py-16">
          <Spinner />
        </div>
      );
    }

    const visibleItems = activeItems.slice(0, visibleCount);

    switch (activeTab) {
      case 'songs':
        return visibleItems.length > 0 ? (
          <>
            <div className="flex items-center justify-between gap-4 mb-4 px-1">
              <div className="text-sm flex flex-col items-start gap-2 font-medium text-gray-400 px-1">
                <span className="text-lg text-white">Liked Songs</span>
                {getActiveTabCountInfo()}
              </div>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  aria-label={getSortAriaLabel()}
                  title={getSortAriaLabel()}
                  onClick={handleToggleSort}
                  className={`transition-colors ${
                    sortOrder !== 'none'
                      ? 'text-[#1ed760]'
                      : 'text-white hover:text-[#1ed760]'
                  }`}
                >
                  {sortOrder === 'desc' ? (
                    <HiOutlineSortDescending size={28} />
                  ) : (
                    <HiOutlineSortAscending size={28} />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Shuffle liked songs"
                  onClick={handleShuffleLikedSongs}
                  className="text-white hover:text-[#1ed760] transition-colors"
                >
                  <IoShuffleOutline size={32} />
                </button>
                <button
                  type="button"
                  aria-label={
                    isPlayingLikedSongs && !isPause
                      ? 'Pause liked songs'
                      : 'Play liked songs'
                  }
                  onClick={togglePlayPause}
                  className="bg-white text-black p-2 rounded-full hover:scale-105 transition-transform flex items-center justify-center shadow-xl"
                >
                  {isPlayingLikedSongs && !isPause ? (
                    <IoPause size={28} />
                  ) : (
                    <IoPlay size={28} className="ml-1" />
                  )}
                </button>
              </div>
            </div>

            {visibleItems.map((song) => (
              <SongCard key={song.id} {...song} type="SONG" />
            ))}
          </>
        ) : (
          <GenericNotFound
            content={
              queryLower
                ? 'No matching songs found.'
                : "You haven't liked any songs yet."
            }
          />
        );

      case 'artists':
        return visibleItems.length > 0 ? (
          <>
           <div className="flex items-center justify-between gap-4 mb-4 px-1">
              <div className="text-sm flex flex-col items-start gap-2 font-medium text-gray-400 px-1">
                <span className="text-lg text-white">Fav Artists</span>
                {getActiveTabCountInfo()}
              </div>
              <button
                  type="button"
                  aria-label={getSortAriaLabel()}
                  title={getSortAriaLabel()}
                  onClick={handleToggleSort}
                  className={`transition-colors float-end ${
                    sortOrder !== 'none'
                      ? 'text-[#1ed760]'
                      : 'text-white hover:text-[#1ed760]'
                  }`}
                >
                  {sortOrder === 'desc' ? (
                    <HiOutlineSortDescending size={28} />
                  ) : (
                    <HiOutlineSortAscending size={28} />
                  )}
          </button>
              </div>
          
         { visibleItems.map((artist) => (
            <SongCard key={artist.id} {...artist} type="ARTIST" />
          ))}
          </>
        ) : (
          <GenericNotFound
            content={
              queryLower ? 'No matching artists found.' : 'No saved artist yet.'
            }
          />
        );

      case 'albums':
        return visibleItems.length > 0 ? (
          <>
             <div className="flex items-center justify-between gap-4 mb-4 px-1">
              <div className="text-sm flex flex-col items-start gap-2 font-medium text-gray-400 px-1">
                <span className="text-lg text-white">Liked Albums</span>
                {getActiveTabCountInfo()}
              </div>
              <button
                  type="button"
                  aria-label={getSortAriaLabel()}
                  title={getSortAriaLabel()}
                  onClick={handleToggleSort}
                  className={`transition-colors float-end ${
                    sortOrder !== 'none'
                      ? 'text-[#1ed760]'
                      : 'text-white hover:text-[#1ed760]'
                  }`}
                >
                  {sortOrder === 'desc' ? (
                    <HiOutlineSortDescending size={28} />
                  ) : (
                    <HiOutlineSortAscending size={28} />
                  )}
          </button>
              </div>
         { visibleItems.map((item) => (
            <SongCard key={item.id} {...item} type={item.type} />
          ))}
          </>
        ) : (
          <GenericNotFound
            content={
              queryLower ? 'No matching albums found.' : 'No saved albums yet.'
            }
          />
        );

      case 'rooms':
        return visibleItems.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleItems.map((room) => (
              <RoomTemplate data={room} key={room.roomId} />
            ))}
          </div>
        ) : (
          <GenericNotFound
            content={
              queryLower
                ? 'No matching rooms found.'
                : "You haven't created any room yet."
            }
          />
        );

      default:
        return null;
    }
  };

  if (isLoading) {
    return (
      <div className="text-white text-center flex items-center justify-center h-screen">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white p-4 pb-24">
      <div className="flex flex-col gap-4 mb-6">
        <h1 className="text-xl font-bold">Your Library</h1>

        <div className="relative w-full max-w-md">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <HiOutlineSearch className="text-gray-400" size={20} />
          </div>
          <input
            type="text"
            aria-label={`Search in ${activeTabLabel}`}
            placeholder={`Search in ${activeTabLabel}...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-zinc-900 text-white text-sm rounded-lg focus:ring-zinc-700 focus:border-zinc-700 block pl-10 p-2.5 outline-none transition-colors"
          />
        </div>
      </div>

      <div className="flex overflow-x-auto gap-3 mb-4 no-scrollbar pb-2">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id);
              setSearchQuery('');
              setDebouncedQuery('');
              setSortOrder('none');
            }}
            className={`whitespace-nowrap px-4 py-2 rounded-full text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? 'bg-white text-black'
                : 'bg-zinc-800 text-gray-300 hover:bg-zinc-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2 pb-28">
        {renderLibrary()}

        {!isSearching && hasMore && (
          <div
            ref={loadMoreRef}
            className="flex items-center justify-center py-6 min-h-[48px]"
          >
            {isLoadingMore && <Spinner />}
          </div>
        )}
      </div>
    </div>
  );
};

export default Library;