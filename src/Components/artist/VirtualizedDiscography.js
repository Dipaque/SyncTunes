import React, { useEffect, useRef, useState, memo } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import SongCard from "../SongCard";

/**
 * Memoized album tile to avoid unnecessary re-renders during fast scrolling.
 */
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
    <p className="text-sm font-semibold text-white truncate">{album.name}</p>
    <p className="text-xs text-gray-400">{album.year || "Album"}</p>
  </div>
));
AlbumTile.displayName = "AlbumTile";

/**
 * Shimmer skeleton shown at the bottom while fetching the next cursor page.
 */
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
 * Virtualized vertical list for artist songs with automatic cursor infinite-scroll.
 *
 * @param {Object} props
 * @param {Array} props.songs - Normalized songs array
 * @param {boolean} props.hasMore - Whether more pages exist on the server
 * @param {boolean} props.isLoadingMore - Active cursor request state
 * @param {string|null} props.error - Error message if last fetch failed
 * @param {Function} props.loadMore - Trigger next cursor fetch
 */
export const VirtualizedSongsList = ({
  songs,
  hasMore,
  isLoadingMore,
  error,
  loadMore,
}) => {
  const parentRef = useRef(null);

  // Include 1 extra sentinel row when more items can be loaded
  const rowCount = hasMore ? songs.length + 1 : songs.length;

  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 68, // Approx height of SongCard + gap
    overscan: 6,
  });

  const virtualItems = rowVirtualizer.getVirtualItems();

  // Trigger cursor fetch when the last rendered virtual row approaches the end
  useEffect(() => {
    const lastItem = virtualItems[virtualItems.length - 1];
    if (!lastItem) return;

    if (lastItem.index >= songs.length - 3 && hasMore && !isLoadingMore && !error) {
      loadMore();
    }
  }, [virtualItems, songs.length, hasMore, isLoadingMore, error, loadMore]);

  if (!songs.length && !isLoadingMore) {
    return <p className="text-center text-gray-400 py-10 text-sm">No songs available.</p>;
  }

  return (
    <div
      ref={parentRef}
      className="h-[65vh] overflow-y-auto pr-1 custom-scrollbar"
    >
      <div
        className="relative w-full"
        style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
      >
        {virtualItems.map((virtualRow) => {
          const isLoaderRow = virtualRow.index >= songs.length;
          const song = songs[virtualRow.index];

          return (
            <div
              key={isLoaderRow ? "loader-row" : song.videoId}
              className="absolute top-0 left-0 w-full"
              style={{
                height: `${virtualRow.size}px`,
                transform: `translateY(${virtualRow.start}px)`,
              }}
            >
              {isLoaderRow ? (
                <RowLoader />
              ) : (
                <SongCard
                  id={song.videoId}
                  type="SONG"
                  title={song.name}
                  image={song.thumbnail}
                  channelName={song.artistName}
                  artistId={song.artistId}
                />
              )}
            </div>
          );
        })}
      </div>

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

/**
 * Virtualized responsive grid for artist albums.
 * Virtualizes rows of 2–4 columns depending on container width.
 *
 * @param {Object} props
 * @param {Array} props.albums - Normalized albums array
 * @param {boolean} props.hasMore - Whether more pages exist
 * @param {boolean} props.isLoadingMore - Active cursor request state
 * @param {string|null} props.error - Error message if last fetch failed
 * @param {Function} props.loadMore - Trigger next cursor fetch
 * @param {Function} props.onSelectAlbum - Callback with albumId
 */
export const VirtualizedAlbumsGrid = ({
  albums,
  hasMore,
  isLoadingMore,
  error,
  loadMore,
  onSelectAlbum,
}) => {
  const parentRef = useRef(null);
  const [columns, setColumns] = useState(2);

  // Adapt column count cleanly to container width
  useEffect(() => {
    const el = parentRef.current;
    if (!el) return;

    const updateCols = () => {
      const w = el.clientWidth;
      if (w >= 768) setColumns(4);
      else if (w >= 520) setColumns(3);
      else setColumns(2);
    };

    updateCols();
    const observer = new ResizeObserver(updateCols);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const totalRows = Math.ceil(albums.length / columns) + (hasMore ? 1 : 0);

  const rowVirtualizer = useVirtualizer({
    count: totalRows,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 225, // Card square image + 2 text lines + gap
    overscan: 3,
  });

  const virtualRows = rowVirtualizer.getVirtualItems();

  useEffect(() => {
    const lastRow = virtualRows[virtualRows.length - 1];
    if (!lastRow) return;

    const loadedRows = Math.ceil(albums.length / columns);
    if (lastRow.index >= loadedRows - 2 && hasMore && !isLoadingMore && !error) {
      loadMore();
    }
  }, [virtualRows, albums.length, columns, hasMore, isLoadingMore, error, loadMore]);

  if (!albums.length && !isLoadingMore) {
    return <p className="text-center text-gray-400 py-10 text-sm">No albums available.</p>;
  }

  return (
    <div
      ref={parentRef}
      className="h-[65vh] overflow-y-auto pr-1 custom-scrollbar"
    >
      <div
        className="relative w-full"
        style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
      >
        {virtualRows.map((virtualRow) => {
          const startIdx = virtualRow.index * columns;
          const rowAlbums = albums.slice(startIdx, startIdx + columns);
          const isLoaderRow = rowAlbums.length === 0;

          console.log(rowAlbums)

          return (
            <div
              key={isLoaderRow ? "album-loader-row" : `row-${virtualRow.index}`}
              className="absolute top-0 left-0 w-full grid gap-4 pb-4"
              style={{
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                transform: `translateY(${virtualRow.start}px)`,
              }}
            >
              {isLoaderRow
                ? Array.from({ length: columns }).map((_, idx) => (
                    <div key={idx} className="animate-pulse">
                      <div className="w-full aspect-square rounded-md bg-zinc-800 mb-2" />
                      <div className="h-3.5 bg-zinc-800 rounded w-3/4 mb-1.5" />
                      <div className="h-3 bg-zinc-800 rounded w-1/3" />
                    </div>
                  ))
                : rowAlbums.map((album) => (
                    <AlbumTile
                      key={album.albumId}
                      album={album}
                      onSelect={onSelectAlbum}
                    />
                  ))}
            </div>
          );
        })}
      </div>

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