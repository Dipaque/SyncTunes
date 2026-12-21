import React, { useEffect, useState, useMemo, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import Cookies from "js-cookie";
import {
  IoArrowBack,
  IoPause,
  IoPlay,
  IoShuffleOutline,
} from "react-icons/io5";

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

const TABS = {
  OVERVIEW: "overview",
  SONGS: "songs",
  ALBUMS: "albums",
};

const TAB_ORDER = [TABS.OVERVIEW, TABS.SONGS, TABS.ALBUMS];
/**
 * Formats artist song objects into the queue item shape expected by bulkQueue / shuffle.
 * @param {Array} songs - Raw or normalized song objects
 * @param {string} fallbackImage - Artist image fallback
 */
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

/**
 * ArtistView Component.
 * Displays artist hero, overview sections, and virtualized paginated discography & albums.
 */
const ArtistView = () => {
  const { id: roomId, artist: artistId } = useParams();
  const navigate = useNavigate();

  const {
    videoIds,
    currentPlaying,
    isPause,
    playerMode,
    setVideoIds,
    setSongsList,
  } = useStateContext();

  const isSolo = playerMode === PLAYER_MODE.SOLO;
  const ROUTE = getRoutes(isSolo);
  const activeRoomCode = roomId || sessionStorage.getItem("roomCode");

  // Fetch initial artist payload (cached in IndexedDB via useMusicData)
  const { data: rawResponse, isLoading } = useMusicData("artist", artistId);

  // Supports both new paginated response `{ artist, songs, albums }` and legacy flat `artist`
  const artist = rawResponse?.artist ?? rawResponse;
  const initialSongsPage = rawResponse?.songs ?? null;
  const initialAlbumsPage = rawResponse?.albums ?? null;

  const [activeTab, setActiveTab] = useState(TABS.OVERVIEW);

  const { containerRef: swipeContainerRef, swipeHandlers } = useTabSwipe({
    tabs: TAB_ORDER,
    activeTab,
    onTabChange: setActiveTab,
  });

  // Reset tab when navigating to a different artist
  useEffect(() => {
    setActiveTab(TABS.OVERVIEW);
  }, [artistId]);

  // Cursor-paginated discography hooks (ephemeral state; does not bloat IndexedDB)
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

  // Derived playing state (fixes stale true state when switching to another artist's song)
  const isPlayingFromArtist = useMemo(() => {
    if (!currentPlaying?.id) return false;
    const inTop = artist?.topSongs?.some((s) => s?.videoId === currentPlaying.id);
    const inDiscography = songsFeed.items.some((s) => s.videoId === currentPlaying.id);
    return Boolean(inTop || inDiscography);
  }, [artist?.topSongs, songsFeed.items, currentPlaying?.id]);

  const artistImage = artist?.thumbnails?.[artist.thumbnails.length - 1]?.url || "";

  const handleOpenAlbum = useCallback(
    (albumId) => {
      if (!albumId) return;
      navigate(getPath(ROUTE.ALBUM, activeRoomCode).replace(":album", albumId));
    },
    [navigate, ROUTE.ALBUM, activeRoomCode]
  );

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
    activeTab === TABS.SONGS && songsFeed.items.length > 0
      ? songsFeed.items
      : artist.topSongs || songsFeed.items;

  return (
    <div 
    className="bg-black min-h-screen text-white pb-28 overflow-y-auto">
      {/* Spotify-style Hero Section */}
      <div className="relative w-full h-80 mb-4">
        <img
          src={artistImage}
          alt={artist.name}
          referrerPolicy="no-referrer"
          decoding="async"
          className="w-full h-full object-cover"
          loading="lazy"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />

        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Go back"
          className="absolute top-4 left-4 p-2 bg-white/10 backdrop-blur-md rounded-full cursor-pointer hover:bg-white/20 transition-all z-10"
        >
          <IoArrowBack size={24} color="white" />
        </button>

        <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between">
          <div>
            <h1 className="text-4xl md:text-5xl font-extrabold text-white drop-shadow-lg mb-1">
              {artist.name}
            </h1>
            <p className="text-gray-300 text-sm font-medium drop-shadow-md">
              {artist.subscribers || "Artist"}
            </p>
          </div>

          <div className="flex items-center gap-2">
                {/* Global Actions Row (Like & Shuffle) */}
    {/* <div className="px-4 mb-3 flex items-center justify-end gap-3"> */}
        <button
          type="button"
          onClick={() => handleShuffleSongs(playableSongs)}
          aria-label="Shuffle artist songs"
          title="Shuffle"
          className="p-1.5 rounded-full text-white hover:text-[#1ed760] hover:bg-zinc-900 transition-colors cursor-pointer bg-transparent border-0"
        >
          <IoShuffleOutline size={32} />
        </button>
        <div className="flex items-center">
          <LikeEntity id={artistId} type="artist" iconSize={32} />
        </div>
      {/* </div> */}

            {playableSongs?.length > 0 && (
              <button
                type="button"
                onClick={() => handlePlaySongs(playableSongs)}
                aria-label="Play artist songs"
                className="bg-white text-black p-2 rounded-full hover:scale-105 transition-transform flex items-center justify-center shadow-xl"
              >
                {isPlayingFromArtist && !isPause ? (
                  <IoPause size={28} />
                ) : (
                  <IoPlay size={28} className="ml-1" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Full-Width Navigation Tabs */}
      <div
        data-no-tab-swipe="true"
        className="px-4 mb-5 flex items-center gap-2  no-scrollbar"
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
            onClick={() => setActiveTab(tab.id)}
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

      {/* Main Content Area */}
      <div ref={swipeContainerRef}
      {...swipeHandlers}
      className="px-4 touch-pan-y will-change-transform">
        {/* TAB 1: OVERVIEW */}
        {activeTab === TABS.OVERVIEW && (
          <>
            {/* Popular Songs */}
            {artist.topSongs?.length > 0 && (
              <div className="mb-8">
                <div className="flex items-center justify-between mb-2 ps-2">
                  <h2 className="text-xl font-bold">Popular</h2>
                  {songsFeed.items.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab(TABS.SONGS)}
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

            {/* Latest Releases / Albums */}
            {artist.topAlbums?.length > 0 && (
              <div className="mb-8">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-xl font-bold">Latest Releases</h2>
                  {albumsFeed.items.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab(TABS.ALBUMS)}
                      className="text-xs font-semibold text-zinc-400 hover:text-white transition-colors"
                    >
                      See all
                    </button>
                  )}
                </div>
                <div
                 data-no-tab-swipe="true"
                 className="flex overflow-x-auto gap-4 pb-4 no-scrollbar snap-x">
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

            {/* Singles & EPs */}
            {artist.topSingles?.length > 0 && (
              <div className="mb-8">
                <h2 className="text-xl font-bold mb-4">Singles & EPs</h2>
                <div 
                data-no-tab-swipe="true"
                className="flex overflow-x-auto gap-4 pb-4 no-scrollbar snap-x">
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

            {/* Featured On */}
            {artist.featuredOn?.length > 0 && (
              <div className="mb-8">
                <h2 className="text-xl font-bold mb-4">Featured On</h2>
                <div
                data-no-tab-swipe="true" 
                className="flex overflow-x-auto gap-4 pb-4 no-scrollbar snap-x">
                  {artist.featuredOn.map((featured) => (
                    <div
                      key={featured.browseId || featured.playlistId}
                      className="cursor-pointer group flex-none w-36 snap-start"
                      onClick={() =>
                        navigate(
                          getPath(ROUTE.PLAYLIST, activeRoomCode).replace(
                            ":playlist",
                            featured.playlistId
                          )
                        )
                      }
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

            {/* Fans Also Like */}
            {artist?.similarArtists?.length > 0 && (
              <div className="mb-8">
                <h2 className="text-xl font-bold mb-4">Fans also like</h2>
                <div
                data-no-tab-swipe="true"
                 className="flex overflow-x-auto gap-4 pb-4 no-scrollbar snap-x">
                  {artist.similarArtists.map((similarArtist) => (
                    <div
                      key={similarArtist.browseId || similarArtist.artistId}
                      className="cursor-pointer group flex-none w-28 snap-start flex flex-col items-center text-center"
                      onClick={() =>
                        navigate(
                          getPath(ROUTE.ARTIST, activeRoomCode).replace(
                            ":artist",
                            similarArtist.artistId || similarArtist.browseId
                          )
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
            songs={songsFeed.items}
            hasMore={songsFeed.hasMore}
            isLoadingMore={songsFeed.isLoadingMore}
            error={songsFeed.error}
            loadMore={songsFeed.loadMore}
          />
        )}

        {/* TAB 3: VIRTUALIZED ALBUMS */}
        {activeTab === TABS.ALBUMS && (
          <VirtualizedAlbumsGrid
            albums={albumsFeed.items}
            hasMore={albumsFeed.hasMore}
            isLoadingMore={albumsFeed.isLoadingMore}
            error={albumsFeed.error}
            loadMore={albumsFeed.loadMore}
            onSelectAlbum={handleOpenAlbum}
          />
        )}
      </div>
    </div>
  );
};

export default ArtistView;