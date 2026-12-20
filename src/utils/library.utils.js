export const TABS = [
    { id: 'songs', label: 'Liked Songs' },
    { id: 'playlists', label: 'My Playlists' },
    { id: 'artists', label: 'Artists' },
    { id: 'albums', label: 'Albums & Playlists' },
    { id: 'rooms', label: 'My Rooms' },
  ];
  
  export const TAB_ORDER = TABS.map((t) => t.id);
  
  export const INITIAL_LIBRARY_DATA = {
    likedSongs: [],
    likedArtists: [],
    likedAlbums: [],
    likedPlaylists: [],
  };
  
  export const SEARCH_DEBOUNCE_MS = 300;
  export const PAGE_SIZE = 30;
  export const LOAD_MORE_DELAY_MS = 200;
  export const SORT_CYCLE = { none: 'asc', asc: 'desc', desc: 'none' };
  
  export const TAB_META = {
    songs: {
      heading: 'Liked Songs',
      sortField: 'title',
      emptyText: "You haven't liked any songs yet.",
      emptySearchText: 'No matching songs found.',
    },
    playlists: {
      heading: 'My Playlists',
      sortField: 'name',
      emptyText: "You haven't created any playlists yet.",
      emptySearchText: 'No matching playlists found.',
    },
    artists: {
      heading: 'Fav Artists',
      sortField: 'title',
      emptyText: 'No saved artist yet.',
      emptySearchText: 'No matching artists found.',
    },
    albums: {
      heading: 'Liked Albums',
      sortField: 'title',
      emptyText: 'No saved albums yet.',
      emptySearchText: 'No matching albums found.',
    },
    rooms: {
      heading: 'My Rooms',
      sortField: 'roomName',
      emptyText: "You haven't created any room yet.",
      emptySearchText: 'No matching rooms found.',
    },
  };
  
  export const formatSongsForQueue = (songs, playedBy) =>
    songs.map((song) => ({
      image: song.image,
      channelName: song.channelName,
      id: song.id,
      title: song.title,
      artistId: song.artistId,
      playedBy,
    }));
  
  export const sortItems = (items, field, order) => {
    if (order === 'none') return items;
  
    return [...items].sort((a, b) => {
      const valA = String(a?.[field] ?? '').toLowerCase();
      const valB = String(b?.[field] ?? '').toLowerCase();
      const comparison = valA.localeCompare(valB);
      return order === 'asc' ? comparison : -comparison;
    });
  };
  
  export const filterTabItems = (tabId, items, queryLower) => {
    if (!queryLower) return items;
  
    switch (tabId) {
      case 'songs':
      case 'albums':
        return items.filter(
          (item) =>
            String(item?.title ?? '').toLowerCase().includes(queryLower) ||
            String(item?.channelName ?? '').toLowerCase().includes(queryLower)
        );
      case 'playlists':
        return items.filter((p) =>
          String(p?.name ?? '').toLowerCase().includes(queryLower)
        );
      case 'artists':
        return items.filter((a) =>
          String(a?.title ?? '').toLowerCase().includes(queryLower)
        );
      case 'rooms':
        return items.filter((r) =>
          String(r?.roomName ?? '').toLowerCase().includes(queryLower)
        );
      default:
        return items;
    }
  };
  
  export const getTabCountInfo = (tabId, count) => {
    const plural = count !== 1 ? 's' : '';
    switch (tabId) {
      case 'songs':
        return `${count} Song${plural}`;
      case 'playlists':
        return `${count} Playlist${plural}`;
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
  
  export const getSortAriaLabel = (sortOrder) => {
    if (sortOrder === 'none') return 'Sort ascending';
    if (sortOrder === 'asc') return 'Sort descending';
    return 'Reset sort order';
  };