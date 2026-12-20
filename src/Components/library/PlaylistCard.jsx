import React, { memo } from 'react';
import { IoMusicalNotesOutline } from 'react-icons/io5';

export const PlaylistCover = memo(({ thumbnail, songs = [], name = '' }) => {
  if (thumbnail) {
    return (
      <img
        src={thumbnail}
        alt={name}
        referrerPolicy="no-referrer"
        loading="lazy"
        className="h-14 w-14 rounded-md object-cover shrink-0 bg-zinc-800"
      />
    );
  }

  const songThumbs = songs
    .map((s) => s?.image || s?.thumbnail)
    .filter(Boolean)
    .slice(0, 4);

  if (songThumbs.length >= 4) {
    return (
      <div className="h-14 w-14 rounded-md overflow-hidden grid grid-cols-2 grid-rows-2 shrink-0 bg-zinc-800">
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
        alt={name}
        referrerPolicy="no-referrer"
        loading="lazy"
        className="h-14 w-14 rounded-md object-cover shrink-0 bg-zinc-800"
      />
    );
  }

  return (
    <div className="h-14 w-14 rounded-md bg-zinc-800 flex items-center justify-center shrink-0 text-gray-400">
      <IoMusicalNotesOutline size={24} />
    </div>
  );
});
PlaylistCover.displayName = 'PlaylistCover';

const PlaylistCard = memo(({ playlist, onSelect }) => {
  const count = playlist.songCount ?? playlist.songs?.length ?? 0;

  return (
    <button
      type="button"
      onClick={() => onSelect(playlist.id)}
      className="w-full flex items-center gap-3 p-2 rounded-lg text-left hover:bg-zinc-900 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-zinc-600"
    >
      <PlaylistCover
        thumbnail={playlist.thumbnail}
        songs={playlist.songs}
        name={playlist.name}
      />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-white truncate m-0">
          {playlist.name}
        </p>
        <p className="text-xs text-gray-400 mt-1 mb-0">
          Playlist • {count} {count === 1 ? 'song' : 'songs'}
        </p>
      </div>
    </button>
  );
});
PlaylistCard.displayName = 'PlaylistCard';

export default PlaylistCard;