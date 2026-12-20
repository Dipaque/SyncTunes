import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Cookies from 'js-cookie';
import { useNavigate } from 'react-router-dom';

import { getPath } from '../utils/getPath';
import { getRoutes, PLAYER_MODE } from '../constants';
import { useStateContext } from '../Context/ContextProvider';
import { useTabSwipe } from '../hooks/useTabSwipe';
import { useLibraryData } from '../hooks/useLibraryData';
import { useIncrementalList } from '../hooks/useIncrementalList';
import bulkQueue from '../Functions/bulkQueue';
import shuffle from '../Functions/shuffle';
import deduplicateItems from '../utils/deduplicate';
import {
  TABS,
  TAB_ORDER,
  TAB_META,
  SEARCH_DEBOUNCE_MS,
  SORT_CYCLE,
  formatSongsForQueue,
  filterTabItems,
  sortItems,
} from '../utils/library.utils';

import Spinner from '../Components/loading/Spinner';
import LibraryHeader from '../Components/library/LibraryHeader';
import LibraryTabContent from '../Components/library/LibraryTabContent';

const Library = () => {
  const [activeTab, setActiveTab] = useState('songs');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('none');

  const nav = useNavigate();

  // Stable session & cookie reads
  const userId = useMemo(() => Cookies.get('uid') || '', []);
  const email = useMemo(() => Cookies.get('email') || '', []);
  const userName = useMemo(() => Cookies.get('name') || 'Solo Player', []);
  const roomCode = useMemo(() => sessionStorage.getItem('roomCode') || '', []);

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
  const ROUTE = useMemo(() => getRoutes(isSolo), [isSolo]);

  // 1. Fetch cached + fresh data
  const { libraryData, myPlaylists, myRooms, isLoading } = useLibraryData(
    userId,
    email
  );

  // 2. Debounce search query
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setDebouncedQuery('');
      return;
    }

    const timer = setTimeout(() => setDebouncedQuery(trimmed), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const isSearching = searchQuery.trim() !== debouncedQuery;
  const queryLower = debouncedQuery.toLowerCase();

  // 3. Deduplicate each dataset independently only when its source changes
  const datasets = useMemo(
    () => ({
      songs: deduplicateItems(
        libraryData.likedSongs || [],
        (song) => song?.id || song?.videoId
      ),
      playlists: deduplicateItems(myPlaylists || [], (p) => p?.id),
      artists: deduplicateItems(libraryData.likedArtists || [], (a) => a?.id),
      albums: deduplicateItems(
        [...(libraryData.likedAlbums || []), ...(libraryData.likedPlaylists || [])],
        (item) => item?.id
      ),
      rooms: deduplicateItems(myRooms || [], (r) => r?.roomId),
    }),
    [libraryData, myPlaylists, myRooms]
  );

  // 4. Filter & sort ONLY the active tab
  const activeItems = useMemo(() => {
    const base = datasets[activeTab] || [];
    const filtered = filterTabItems(activeTab, base, queryLower);
    const sortField = TAB_META[activeTab]?.sortField;
    return sortItems(filtered, sortField, sortOrder);
  }, [datasets, activeTab, queryLower, sortOrder]);

  // 5. Incremental scroll windowing
  const { visibleItems, hasMore, isLoadingMore, loadMoreRef } =
    useIncrementalList({
      items: activeItems,
      resetDeps: [activeTab, debouncedQuery, sortOrder],
      disabled: isLoading || isSearching,
    });

  // 6. Tab switching + mobile swipe
  const handleTabChange = useCallback((nextTab) => {
    setActiveTab(nextTab);
    setSearchQuery('');
    setDebouncedQuery('');
    setSortOrder('none');
  }, []);

  const { containerRef: swipeContainerRef, swipeHandlers } = useTabSwipe({
    tabs: TAB_ORDER,
    activeTab,
    onTabChange: handleTabChange,
  });

  const handleToggleSort = useCallback(() => {
    setSortOrder((prev) => SORT_CYCLE[prev]);
  }, []);

  const handleOpenPlaylist = useCallback(
    (playlistId) => {
      if (!playlistId) return;
      nav(getPath(ROUTE.PLAYLIST, roomCode).replace(':playlist', playlistId));
    },
    [nav, ROUTE.PLAYLIST, roomCode]
  );

  const isPlayingLikedSongs = useMemo(
    () =>
      activeTab === 'songs' &&
      Boolean(currentPlaying?.id) &&
      activeItems.some((song) => song.id === currentPlaying.id),
    [activeTab, activeItems, currentPlaying?.id]
  );

  const togglePlayPause = useCallback(async () => {
    if (activeTab !== 'songs' || !activeItems.length) return;

    if (isPlayingLikedSongs) {
      setIsPause(!isPause);
      return;
    }

    await bulkQueue({
      newSongs: formatSongsForQueue(activeItems, userName),
      queuedSongs: videoIds,
      playerMode,
      setVideoIds,
      setSongsList,
    });

    nav(getPath(ROUTE.PLAYER, roomCode));
  }, [
    activeTab,
    activeItems,
    isPlayingLikedSongs,
    isPause,
    setIsPause,
    userName,
    videoIds,
    playerMode,
    setVideoIds,
    setSongsList,
    nav,
    ROUTE.PLAYER,
    roomCode,
  ]);

  const handleShuffleLikedSongs = useCallback(async () => {
    if (activeTab !== 'songs' || !activeItems.length) return;

    await shuffle({
      newSongs: formatSongsForQueue(activeItems, userName),
      queuedSongs: videoIds,
      playerMode,
      setVideoIds,
      setSongsList,
    });

    nav(getPath(ROUTE.PLAYER, roomCode));
  }, [
    activeTab,
    activeItems,
    userName,
    videoIds,
    playerMode,
    setVideoIds,
    setSongsList,
    nav,
    ROUTE.PLAYER,
    roomCode,
  ]);

  const activeTabLabel = useMemo(
    () => TABS.find((t) => t.id === activeTab)?.label || '',
    [activeTab]
  );

  if (isLoading) {
    return (
      <div className="text-white text-center flex items-center justify-center h-screen">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white p-4 pb-24">
      <LibraryHeader
        activeTab={activeTab}
        activeTabLabel={activeTabLabel}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onTabChange={handleTabChange}
      />

      <div
        ref={swipeContainerRef}
        {...swipeHandlers}
        className="flex flex-col gap-2 pb-28 min-h-[60vh] touch-pan-y will-change-transform"
      >
        <LibraryTabContent
          activeTab={activeTab}
          isSearching={isSearching}
          hasQuery={Boolean(queryLower)}
          visibleItems={visibleItems}
          totalCount={activeItems.length}
          sortOrder={sortOrder}
          onToggleSort={handleToggleSort}
          isPlayingLikedSongs={isPlayingLikedSongs}
          isPause={isPause}
          onTogglePlayPause={togglePlayPause}
          onShuffleSongs={handleShuffleLikedSongs}
          onOpenPlaylist={handleOpenPlaylist}
        />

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