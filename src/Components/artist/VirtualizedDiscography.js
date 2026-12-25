import React, { useEffect, useRef, memo } from "react";
import SongCard from "../SongCard";

const AlbumTile = memo(({ album, onSelect }) => (
  <div
    className="cursor-pointer group flex flex-col"
    onClick={() => onSelect(album.albumId)}
  >
    <img
      src={album.thumbnail}
      alt={album.name}
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      className="w-full aspect-square object-cover rounded-md mb-2 bg-zinc-900 group-hover:opacity-80 transition-opacity"
    />
    <p className="text-sm font-semibold text-white truncate m-0">{album.name}</p>
    <p className="text-xs text-gray-400 m-0 mt-0.5">{album.year || "Album"}</p>
  </div>
));
AlbumTile.displayName = "AlbumTile";

const RowLoader = () => (
  <div className="flex items-center gap-3 px-2 py-2 animate-pulse">
    <div className="w-12 h-12 rounded-md bg-zinc-800 shrink-0" />
    <div className="flex-1 space-y-2">
      <div className="h-3.5 bg-zinc-800 rounded w-3/5" />
      <div className="h-3 bg-zinc-800 rounded w-2/5" />
    </div>
  </div>
);

/**
 * Triggers `loadMore` whenever the bottom sentinel approaches the viewport.
 * Works with both `window` scroll and nested `overflow-y-auto` containers.
 */
const useInfiniteSentinel = ({
  hasMore,
  isLoadingMore,
  error,
  loadMore,
  itemCount,
}) => {
  const sentinelRef = useRef(null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || isLoadingMore || error) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          loadMore();
        }
      },
      { rootMargin: "400px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, error, loadMore, itemCount]);

  return sentinelRef;
};

export const VirtualizedSongsList = ({
  songs = [],
  hasMore,
  isLoadingMore,
  error,
  loadMore,
  emptyMessage = "No songs available.",
}) => {
  const sentinelRef = useInfiniteSentinel({
    hasMore,
    isLoadingMore,
    error,
    loadMore,
    itemCount: songs.length,
  });

  if (!songs.length && !isLoadingMore) {
    return (
      <p className="text-center text-gray-400 py-10 text-sm">{emptyMessage}</p>
    );
  }

  return (
    <div className="w-full flex flex-col gap-1">
      {songs.map((song, idx) => (
        <div
          key={song.videoId || `song-${idx}`}
          style={{
            contentVisibility: "auto",
            containIntrinsicSize: "auto 68px",
          }}
        >
          <SongCard
            id={song.videoId}
            type="SONG"
            title={song.name}
            image={song.thumbnail}
            channelName={song.artistName}
            artistId={song.artistId}
          />
        </div>
      ))}

      {hasMore && (
        <div ref={sentinelRef} className="w-full py-2 min-h-[56px]">
          {isLoadingMore && <RowLoader />}
        </div>
      )}

      {error && (
        <div className="text-center py-4">
          <p className="text-xs text-red-400 mb-2">{error}</p>
          <button
            type="button"
            onClick={loadMore}
            className="text-xs px-3 py-1.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-white transition-colors"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
};

export const VirtualizedAlbumsGrid = ({
  albums = [],
  hasMore,
  isLoadingMore,
  error,
  loadMore,
  onSelectAlbum,
  emptyMessage = "No albums available.",
}) => {
  const sentinelRef = useInfiniteSentinel({
    hasMore,
    isLoadingMore,
    error,
    loadMore,
    itemCount: albums.length,
  });

  if (!albums.length && !isLoadingMore) {
    return (
      <p className="text-center text-gray-400 py-10 text-sm">{emptyMessage}</p>
    );
  }

  return (
    <div className="w-full">
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
        {albums.map((album, idx) => (
          <div
            key={album.albumId || `album-${idx}`}
            style={{
              contentVisibility: "auto",
              containIntrinsicSize: "auto 220px",
            }}
          >
            <AlbumTile album={album} onSelect={onSelectAlbum} />
          </div>
        ))}
      </div>

      {hasMore && (
        <div
          ref={sentinelRef}
          className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 mt-4 min-h-[60px]"
        >
          {isLoadingMore &&
            Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="animate-pulse">
                <div className="w-full aspect-square rounded-md bg-zinc-800 mb-2" />
                <div className="h-3.5 bg-zinc-800 rounded w-3/4 mb-1.5" />
                <div className="h-3 bg-zinc-800 rounded w-1/3" />
              </div>
            ))}
        </div>
      )}

      {error && (
        <div className="text-center py-4">
          <p className="text-xs text-red-400 mb-2">{error}</p>
          <button
            type="button"
            onClick={loadMore}
            className="text-xs px-3 py-1.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-white transition-colors"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
};