import React, { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { useParams, useNavigate, useNavigationType } from "react-router-dom";
import Cookies from "js-cookie";
import {
  IoArrowBack,
  IoClose,
  IoPause,
  IoPlay,
  IoShuffleOutline,
} from "react-icons/io5";
import { HiOutlineSearch } from "react-icons/hi";

import { useMusicData } from "../../hooks/useMusicData";
import { useArtistDiscography } from "../../hooks/useArtistDiscography";
import { useStateContext } from "../../Context/ContextProvider";
import { getRoutes, PLAYER_MODE } from "../../constants";
import { getPath } from "../../utils/getPath";
import bulkQueue from "../../Functions/bulkQueue";
import shuffle from "../../Functions/shuffle";

import SongCard from "../../Components/SongCard";
import ArtistShimmer from "../../Components/loading/ArtistShimmer";
import GenericNotFound from "../../Components/NotFoundPage";
import LikeEntity from "../../Components/likes/LikeEntity";
import {
  VirtualizedSongsList,
  VirtualizedAlbumsGrid,
} from "../../Components/artist/VirtualizedDiscography";
import { useTabSwipe } from "../../hooks/useTabSwipe";
import PageHeader from "../../Components/layout/PageHeader";

const TABS = {
  OVERVIEW: "overview",
  SONGS: "songs",
  ALBUMS: "albums",
};

const TAB_ORDER = [TABS.OVERVIEW, TABS.SONGS, TABS.ALBUMS];
const SEARCH_DEBOUNCE_MS = 200;

/**
 * Persists artist view state (tab, scroll position, search) per artistId
 * so returning from an album/playlist restores the exact place the user left off.
 */
const artistViewStateCache = new Map();

const getSavedViewState = (artistId) => {
  if (!artistId) return null;
  if (artistViewStateCache.has(artistId)) {
    return artistViewStateCache.get(artistId);
  }
  try {
    const raw = sessionStorage.getItem(`artist_view_${artistId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const saveViewState = (artistId, state) => {
  if (!artistId) return;
  artistViewStateCache.set(artistId, state);
  try {
    sessionStorage.setItem(`artist_view_${artistId}`, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
};

const formatSongsForQueue = (songs = [], fallbackImage = "") =>
  songs.map((song) => ({
    image:
      song.thumbnail ||
      song.thumbnails?.[song.thumbnails.length - 1]?.url ||
      fallbackImage,
    channelName:
      song.artistName ||
      song.artists?.map((a) => a.name).join(", ") ||
      song?.artist?.name ||
      "",
    id: song.videoId,
    title: song.name,
    artistId: song.artistId || song?.artist?.artistId,
    playedBy: Cookies.get("name") || "Solo Player",
  }));

const ArtistView = () => {
  const { id: roomId, artist: artistId } = useParams();
  const navigate = useNavigate();
  const navigationType = useNavigationType(); // "POP" when returning via Back

  const {
    videoIds,
    currentPlaying,
    isPause,
    playerMode,
    setVideoIds,
    setSongsList,
  } = useStateContext();

  const isSolo = playerMode === PLAYER_MODE.SOLO;
  const ROUTE = useMemo(() => getRoutes(isSolo), [isSolo]);
  const activeRoomCode = useMemo(
    () => roomId || sessionStorage.getItem("roomCode"),
    [roomId]
  );

  // Restore saved tab & search only when returning via Back ("POP")
  const initialSavedState = useMemo(
    () => (navigationType === "POP" ? getSavedViewState(artistId) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [artistId]
  );

  const [activeTab, setActiveTab] = useState(
    initialSavedState?.activeTab || TABS.OVERVIEW
  );
  const [searchQuery, setSearchQuery] = useState(
    initialSavedState?.searchQuery || ""
  );
  const [debouncedQuery, setDebouncedQuery] = useState(
    initialSavedState?.searchQuery || ""
  );
  const [showStickyHeader, setShowStickyHeader] = useState(false);

  const heroRef = useRef(null);
  const hasRestoredScrollRef = useRef(false);
  const latestStateRef = useRef({ activeTab, searchQuery });

  useEffect(() => {
    latestStateRef.current = { activeTab, searchQuery };
  }, [activeTab, searchQuery]);

  // Fetch initial artist payload (cached in IndexedDB via useMusicData)
  const { data: rawResponse, isLoading } = useMusicData("artist", artistId);

  const artist = rawResponse?.artist ?? rawResponse;
  const initialSongsPage = rawResponse?.songs ?? null;
  const initialAlbumsPage = rawResponse?.albums ?? null;

  // Handle artistId changes (e.g. clicking a Similar Artist vs pressing Back)
  useEffect(() => {
    hasRestoredScrollRef.current = false;

    if (navigationType === "POP") {
      const saved = getSavedViewState(artistId);
      setActiveTab(saved?.activeTab || TABS.OVERVIEW);
      setSearchQuery(saved?.searchQuery || "");
      setDebouncedQuery(saved?.searchQuery || "");
    } else {
      setActiveTab(TABS.OVERVIEW);
      setSearchQuery("");
      setDebouncedQuery("");
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [artistId, navigationType]);

  // Save current tab, search, and scrollY on unmount
  useEffect(() => {
    return () => {
      saveViewState(artistId, {
        activeTab: latestStateRef.current.activeTab,
        searchQuery: latestStateRef.current.searchQuery,
        scrollY: window.scrollY,
      });
    };
  }, [artistId]);

  // Debounce tab search input
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setDebouncedQuery("");
      return;
    }
    const timer = setTimeout(() => setDebouncedQuery(trimmed), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Reset search when switching tabs
  const handleTabChange = useCallback((nextTab) => {
    setActiveTab(nextTab);
    setSearchQuery("");
    setDebouncedQuery("");
  }, []);

  const { containerRef: swipeContainerRef, swipeHandlers } = useTabSwipe({
    tabs: TAB_ORDER,
    activeTab,
    onTabChange: handleTabChange,
  });

  // Cursor-paginated discography hooks
  const songsFeed = useArtistDiscography({
    artistId,
    resource: "songs",
    initialPage: initialSongsPage,
    fallbackArtist: artist?.name || "",
  });

  const albumsFeed = useArtistDiscography({
    artistId,
    resource: "albums",
    initialPage: initialAlbumsPage,
  });

  // Observe Hero section -> smoothly reveal PageHeader when hero scrolls out
  useEffect(() => {
    const heroEl = heroRef.current;
    if (!heroEl || isLoading) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowStickyHeader(!entry.isIntersecting);
      },
      {
        threshold: 0,
        rootMargin: "-56px 0px 0px 0px",
      }
    );

    observer.observe(heroEl);
    return () => observer.disconnect();
  }, [isLoading, artist?.name]);

  // Restore scroll position once data renders on Back ("POP") navigation
  useEffect(() => {
    if (isLoading || !artist || hasRestoredScrollRef.current) return;
    hasRestoredScrollRef.current = true;

    if (navigationType === "POP") {
      const saved = getSavedViewState(artistId);
      if (saved?.scrollY > 0) {
        requestAnimationFrame(() => {
          window.scrollTo({ top: saved.scrollY, behavior: "instant" });
        });
      }
    }
  }, [isLoading, artist, artistId, navigationType]);

  // Snapshot state explicitly before navigating away
  const persistCurrentPosition = useCallback(() => {
    saveViewState(artistId, {
      activeTab,
      searchQuery,
      scrollY: window.scrollY,
    });
  }, [artistId, activeTab, searchQuery]);

  const handleOpenAlbum = useCallback(
    (albumId) => {
      if (!albumId) return;
      persistCurrentPosition();
      navigate(getPath(ROUTE.ALBUM, activeRoomCode).replace(":album", albumId));
    },
    [navigate, ROUTE.ALBUM, activeRoomCode, persistCurrentPosition]
  );

  const handleOpenPlaylist = useCallback(
    (playlistId) => {
      if (!playlistId) return;
      persistCurrentPosition();
      navigate(
        getPath(ROUTE.PLAYLIST, activeRoomCode).replace(":playlist", playlistId)
      );
    },
    [navigate, ROUTE.PLAYLIST, activeRoomCode, persistCurrentPosition]
  );

  const handleOpenSimilarArtist = useCallback(
    (nextArtistId) => {
      if (!nextArtistId) return;
      persistCurrentPosition();
      navigate(
        getPath(ROUTE.ARTIST, activeRoomCode).replace(":artist", nextArtistId)
      );
    },
    [navigate, ROUTE.ARTIST, activeRoomCode, persistCurrentPosition]
  );

  // Filter Songs & Albums in active tab when searching
  const queryLower = debouncedQuery.toLowerCase();

  const filteredSongs = useMemo(() => {
    if (!queryLower) return songsFeed.items;
    return songsFeed.items.filter(
      (song) =>
        String(song?.name ?? "").toLowerCase().includes(queryLower) ||
        String(song?.artistName ?? "").toLowerCase().includes(queryLower)
    );
  }, [songsFeed.items, queryLower]);

  const filteredAlbums = useMemo(() => {
    if (!queryLower) return albumsFeed.items;
    return albumsFeed.items.filter(
      (album) =>
        String(album?.name ?? "").toLowerCase().includes(queryLower) ||
        String(album?.year ?? "").toLowerCase().includes(queryLower)
    );
  }, [albumsFeed.items, queryLower]);

  const isPlayingFromArtist = useMemo(() => {
    if (!currentPlaying?.id) return false;
    const inTop = artist?.topSongs?.some((s) => s?.videoId === currentPlaying.id);
    const inDiscography = songsFeed.items.some((s) => s.videoId === currentPlaying.id);
    return Boolean(inTop || inDiscography);
  }, [artist?.topSongs, songsFeed.items, currentPlaying?.id]);

  const artistImage = artist?.thumbnails?.[artist.thumbnails.length - 1]?.url || "";

  const handlePlaySongs = async (sourceSongs) => {
    if (!sourceSongs?.length) return;
    const newSongs = formatSongsForQueue(sourceSongs, artistImage);

    await bulkQueue({
      newSongs,
      queuedSongs: videoIds,
      playerMode,
      setVideoIds,
    });
    navigate(getPath(ROUTE.PLAYER, activeRoomCode));
  };

  const handleShuffleSongs = async (sourceSongs) => {
    if (!sourceSongs?.length) return;
    const newSongs = formatSongsForQueue(sourceSongs, artistImage);

    await shuffle({
      newSongs,
      queuedSongs: videoIds,
      playerMode,
      setVideoIds,
      setSongsList,
    });
    navigate(getPath(ROUTE.PLAYER, activeRoomCode));
  };

  if (isLoading) {
    return (
      <div className="bg-black min-h-screen pt-10 px-4">
        <ArtistShimmer />
      </div>
    );
  }

  if (!artist || !artist?.name) return <GenericNotFound />;

  const playableSongs =
    activeTab === TABS.SONGS && filteredSongs.length > 0
      ? filteredSongs
      : artist.topSongs || songsFeed.items;

  const isSearchableTab = activeTab === TABS.SONGS || activeTab === TABS.ALBUMS;

  return (
    <div className="bg-black min-h-screen text-white pb-28">
      {/* Smooth Animated Sticky PageHeader on Scroll */}
      <div
        className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ease-out will-change-transform ${
          showStickyHeader
            ? "translate-y-0 opacity-100 pointer-events-auto shadow-lg"
            : "-translate-y-full opacity-0 pointer-events-none"
        }`}
      >
        <div className="[&>div]:!mb-0">
          <PageHeader title={artist.name} />
        </div>
      </div>

      {/* Spotify-style Hero Section */}
      <div ref={heroRef} className="relative w-full h-80 mb-4 overflow-hidden">
        <img
          src={artistImage}
          alt={artist.name}
          referrerPolicy="no-referrer"
          decoding="async"
          fetchPriority="high"
          className="w-full h-full object-cover"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/55 to-transparent" />

        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Go back"
          className="absolute top-4 left-4 p-2 bg-white/10 backdrop-blur-md rounded-full cursor-pointer hover:bg-white/20 transition-all z-10"
        >
          <IoArrowBack size={24} color="white" />
        </button>

        <div className="absolute bottom-4 left-4 right-4 flex flex-col gap-3">
          <div className="w-full">
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-white drop-shadow-lg mb-1 leading-tight break-words">
              {artist.name}
            </h1>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => handleShuffleSongs(playableSongs)}
              aria-label="Shuffle artist songs"
              title="Shuffle"
              className="p-1.5 rounded-full text-white hover:text-[#1ed760] hover:bg-zinc-900/60 transition-colors cursor-pointer bg-transparent border-0"
            >
              <IoShuffleOutline size={28} />
            </button>

            <div className="flex items-center">
              <LikeEntity id={artistId} type="artist" iconSize={28} />
            </div>

            {playableSongs?.length > 0 && (
              <button
                type="button"
                onClick={() => handlePlaySongs(playableSongs)}
                aria-label="Play artist songs"
                className="bg-white text-black p-2.5 rounded-full hover:scale-105 transition-transform flex items-center justify-center shadow-xl shrink-0"
              >
                {isPlayingFromArtist && !isPause ? (
                  <IoPause size={26} />
                ) : (
                  <IoPlay size={26} className="ml-0.5" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Full-Width Navigation Tabs */}
      <div
        data-no-tab-swipe="true"
        className="px-4 mb-4 flex items-center gap-2 overflow-x-auto no-scrollbar"
      >
        {[
          { id: TABS.OVERVIEW, label: "Overview" },
          {
            id: TABS.SONGS,
            label: songsFeed.total ? `Songs (${songsFeed.total})` : "Songs",
          },
          {
            id: TABS.ALBUMS,
            label: albumsFeed.total ? `Albums (${albumsFeed.total})` : "Albums",
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleTabChange(tab.id)}
            className={`px-3.5 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap transition-colors ${
              activeTab === tab.id
                ? "bg-white text-black"
                : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Sticky Search Bar for Songs & Albums Tabs */}
      {isSearchableTab && (
        <div
          data-no-tab-swipe="true"
          className={`sticky z-30 bg-black/95 backdrop-blur-md px-4 py-2.5 mb-2 transition-[top] duration-300 ${
            showStickyHeader ? "top-[48px]" : "top-0"
          }`}
        >
          <div className="relative w-full max-w-md">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <HiOutlineSearch className="text-gray-400" size={18} />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={`Search ${artist.name}'s ${activeTab}`}
              placeholder={`Search ${activeTab}...`}
              className="w-full bg-zinc-900 text-white text-sm rounded-lg pl-9 pr-9 py-2 focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchQuery("");
                  setDebouncedQuery("");
                }}
                className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-gray-400 hover:text-white bg-transparent border-0 cursor-pointer"
              >
                <IoClose size={18} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div
        ref={swipeContainerRef}
        {...swipeHandlers}
        className="px-4 touch-pan-y will-change-transform"
      >
        {/* TAB 1: OVERVIEW */}
        {activeTab === TABS.OVERVIEW && (
          <>
            {artist.topSongs?.length > 0 && (
              <div className="mb-8">
                <div className="flex items-center justify-between mb-2 ps-2">
                  <h2 className="text-xl font-bold">Popular</h2>
                  {songsFeed.items.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleTabChange(TABS.SONGS)}
                      className="text-xs font-semibold text-zinc-400 hover:text-white transition-colors"
                    >
                      See all
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  {artist.topSongs.map((song) => (
                    <SongCard
                      key={song.videoId}
                      id={song.videoId}
                      type="SONG"
                      title={song.name}
                      image={song.thumbnails?.[song.thumbnails?.length - 1]?.url}
                      channelName={artist.name}
                      artistId={song?.artist?.artistId}
                    />
                  ))}
                </div>
              </div>
            )}

            {artist.topAlbums?.length > 0 && (
              <div className="mb-8">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xl font-bold">Latest Releases</h2>
                  {albumsFeed.items.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleTabChange(TABS.ALBUMS)}
                      className="text-xs font-semibold text-zinc-400 hover:text-white transition-colors"
                    >
                      See all
                    </button>
                  )}
                </div>
                <div
                  data-no-tab-swipe="true"
                  className="flex overflow-x-auto gap-4 pb-4 no-scrollbar snap-x"
                >
                  {artist.topAlbums.map((album) => (
                    <div
                      key={album.browseId}
                      className="cursor-pointer group flex-none w-36 snap-start"
                      onClick={() => handleOpenAlbum(album.albumId)}
                    >
                      <img
                        src={album.thumbnails?.[album.thumbnails.length - 1]?.url}
                        alt={album.name}
                        referrerPolicy="no-referrer"
                        decoding="async"
                        loading="lazy"
                        className="w-full aspect-square object-cover rounded-md mb-2 group-hover:opacity-80 transition-opacity"
                      />
                      <p className="text-sm font-semibold truncate">{album.name}</p>
                      <p className="text-xs text-gray-400">{album.year}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {artist.topSingles?.length > 0 && (
              <div className="mb-8">
                <h2 className="text-xl font-bold mb-4">Singles & EPs</h2>
                <div
                  data-no-tab-swipe="true"
                  className="flex overflow-x-auto gap-4 pb-4 no-scrollbar snap-x"
                >
                  {artist.topSingles.map((single) => (
                    <div
                      key={single.browseId}
                      className="cursor-pointer group flex-none w-36 snap-start"
                      onClick={() => handleOpenAlbum(single.albumId)}
                    >
                      <img
                        src={single.thumbnails?.[single.thumbnails.length - 1]?.url}
                        alt={single.name}
                        referrerPolicy="no-referrer"
                        decoding="async"
                        loading="lazy"
                        className="w-full aspect-square object-cover rounded-md mb-2 group-hover:opacity-80 transition-opacity"
                      />
                      <p className="text-sm font-semibold truncate">{single.name}</p>
                      <p className="text-xs text-gray-400">{single.year}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {artist.featuredOn?.length > 0 && (
              <div className="mb-8">
                <h2 className="text-xl font-bold mb-4">Featured On</h2>
                <div
                  data-no-tab-swipe="true"
                  className="flex overflow-x-auto gap-4 pb-4 no-scrollbar snap-x"
                >
                  {artist.featuredOn.map((featured) => (
                    <div
                      key={featured.browseId || featured.playlistId}
                      className="cursor-pointer group flex-none w-36 snap-start"
                      onClick={() => handleOpenPlaylist(featured.playlistId)}
                    >
                      <img
                        src={featured.thumbnails?.[featured.thumbnails.length - 1]?.url}
                        alt={featured.title || featured.name}
                        referrerPolicy="no-referrer"
                        decoding="async"
                        loading="lazy"
                        className="w-full aspect-square object-cover rounded-md mb-2 group-hover:opacity-80 transition-opacity"
                      />
                      <p className="text-sm font-semibold truncate">
                        {featured.title || featured.name}
                      </p>
                      <p className="text-xs text-gray-400">
                        {featured.year || "Playlist"}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {artist?.similarArtists?.length > 0 && (
              <div className="mb-8">
                <h2 className="text-xl font-bold mb-4">Fans also like</h2>
                <div
                  data-no-tab-swipe="true"
                  className="flex overflow-x-auto gap-4 pb-4 no-scrollbar snap-x"
                >
                  {artist.similarArtists.map((similarArtist) => (
                    <div
                      key={similarArtist.browseId || similarArtist.artistId}
                      className="cursor-pointer group flex-none w-28 snap-start flex flex-col items-center text-center"
                      onClick={() =>
                        handleOpenSimilarArtist(
                          similarArtist.artistId || similarArtist.browseId
                        )
                      }
                    >
                      <img
                        src={
                          similarArtist.thumbnails?.[
                            similarArtist.thumbnails.length - 1
                          ]?.url
                        }
                        referrerPolicy="no-referrer"
                        decoding="async"
                        alt={similarArtist.name}
                        loading="lazy"
                        className="w-24 h-24 object-cover rounded-full mb-2 group-hover:opacity-80 transition-opacity shadow-md"
                      />
                      <p className="text-sm font-semibold line-clamp-2">
                        {similarArtist.name}
                      </p>
                      {similarArtist.subscribers && (
                        <p className="text-xs text-gray-400 truncate w-full">
                          {similarArtist.subscribers}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 2: VIRTUALIZED DISCOGRAPHY (ALL SONGS) */}
        {activeTab === TABS.SONGS && (
          <VirtualizedSongsList
            songs={filteredSongs}
            hasMore={!queryLower && songsFeed.hasMore}
            isLoadingMore={songsFeed.isLoadingMore}
            error={songsFeed.error}
            loadMore={songsFeed.loadMore}
            emptyMessage={
              queryLower
                ? `No songs matching "${debouncedQuery}".`
                : "No songs available."
            }
          />
        )}

        {/* TAB 3: VIRTUALIZED ALBUMS */}
        {activeTab === TABS.ALBUMS && (
          <VirtualizedAlbumsGrid
            albums={filteredAlbums}
            hasMore={!queryLower && albumsFeed.hasMore}
            isLoadingMore={albumsFeed.isLoadingMore}
            error={albumsFeed.error}
            loadMore={albumsFeed.loadMore}
            onSelectAlbum={handleOpenAlbum}
            emptyMessage={
              queryLower
                ? `No albums matching "${debouncedQuery}".`
                : "No albums available."
            }
          />
        )}
      </div>
    </div>
  );
};

export default ArtistView;