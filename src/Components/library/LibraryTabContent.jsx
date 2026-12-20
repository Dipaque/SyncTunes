import React, { memo } from 'react';
import { IoPlay, IoPause, IoShuffleOutline } from 'react-icons/io5';

import SongCard from '../SongCard';
import RoomTemplate from '../RoomTemplate';
import Spinner from '../loading/Spinner';
import GenericNotFound from '../NotFoundPage';
import PlaylistCard from './PlaylistCard';
import TabSectionHeader from './TabSectionHeader';
import { TAB_META, getTabCountInfo } from '../../utils/library.utils';

const LibraryTabContent = memo(
  ({
    activeTab,
    isSearching,
    hasQuery,
    visibleItems,
    totalCount,
    sortOrder,
    onToggleSort,
    isPlayingLikedSongs,
    isPause,
    onTogglePlayPause,
    onShuffleSongs,
    onOpenPlaylist,
  }) => {
    if (isSearching) {
      return (
        <div className="flex items-center justify-center py-16">
          <Spinner />
        </div>
      );
    }

    const meta = TAB_META[activeTab];
    if (!meta) return null;

    if (visibleItems.length === 0) {
      return (
        <GenericNotFound
          content={hasQuery ? meta.emptySearchText : meta.emptyText}
        />
      );
    }

    if (activeTab === 'rooms') {
      return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleItems.map((room) => (
            <RoomTemplate data={room} key={room.roomId} />
          ))}
        </div>
      );
    }

    const countLabel = getTabCountInfo(activeTab, totalCount);

    const songActions =
      activeTab === 'songs' ? (
        <>
          <button
            type="button"
            aria-label="Shuffle liked songs"
            onClick={onShuffleSongs}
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
            onClick={onTogglePlayPause}
            className="bg-white text-black p-2 rounded-full hover:scale-105 transition-transform flex items-center justify-center shadow-xl"
          >
            {isPlayingLikedSongs && !isPause ? (
              <IoPause size={28} />
            ) : (
              <IoPlay size={28} className="ml-1" />
            )}
          </button>
        </>
      ) : null;

    return (
      <>
        <TabSectionHeader
          title={meta.heading}
          countLabel={countLabel}
          sortOrder={sortOrder}
          onToggleSort={onToggleSort}
          extraActions={songActions}
        />

        {activeTab === 'songs' &&
          visibleItems.map((song) => (
            <SongCard key={song.id} {...song} type="SONG" />
          ))}

        {activeTab === 'playlists' &&
          visibleItems.map((playlist) => (
            <PlaylistCard
              key={playlist.id}
              playlist={playlist}
              onSelect={onOpenPlaylist}
            />
          ))}

        {activeTab === 'artists' &&
          visibleItems.map((artist) => (
            <SongCard key={artist.id} {...artist} type="ARTIST" />
          ))}

        {activeTab === 'albums' &&
          visibleItems.map((item) => (
            <SongCard key={item.id} {...item} type={item.type} />
          ))}
      </>
    );
  }
);
LibraryTabContent.displayName = 'LibraryTabContent';

export default LibraryTabContent;