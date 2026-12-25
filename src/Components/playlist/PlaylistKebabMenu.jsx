import React, { useState, useMemo, useCallback, useRef, useEffect, memo } from 'react';
import { Offcanvas, OffcanvasHeader, OffcanvasBody } from 'reactstrap';
import {
  IoEllipsisVertical,
  IoPencilOutline,
  IoTrashOutline,
  IoImageOutline,
  IoCloseCircle,
  IoMusicalNotesOutline,
} from 'react-icons/io5';
import { HiOutlineQueueList } from 'react-icons/hi2';
import { VscPinned } from 'react-icons/vsc';
import { BsPinFill } from 'react-icons/bs';

import apiClient from '../../service/apiClient';
import { fontFamily, library_route, localStorage_pinSongs } from '../../constants';
import handlePin from '../../Functions/handlePin';
import { useSwipeToDismiss } from '../../hooks/useSwipeToDismiss';

const MAX_THUMBNAIL_BYTES = 100 * 1024; // 100 KB
const DRAWER_TRANSITION_MS = 250;

const DRAWER_STYLE = {
  fontFamily,
  borderTopLeftRadius: '14px',
  borderTopRightRadius: '14px',
};

const readIsPinned = (playlistId) => {
  if (!playlistId) return false;
  try {
    const raw = localStorage.getItem(localStorage_pinSongs);
    const lookup = raw ? JSON.parse(raw) : {};
    return Boolean(lookup[playlistId]);
  } catch {
    return false;
  }
};

const MenuAction = memo(({ icon, label, onClick, danger = false, disabled = false }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`w-full flex items-center gap-3 text-left  font-medium cursor-pointer transition-colors p-2.5 -mx-2 rounded-lg hover:bg-zinc-800 disabled:opacity-50 focus:outline-none ${
      danger
        ? 'text-red-500 hover:text-red-400'
        : 'text-gray-300 hover:text-white'
    }`}
  >
    <span
      className={`w-6 flex items-center justify-center shrink-0 ${
        danger ? 'text-red-500' : 'text-gray-400'
      }`}
    >
      {icon}
    </span>
    <span className="truncate">{label}</span>
  </button>
));
MenuAction.displayName = 'MenuAction';

const PlaylistKebabMenu = ({
  playlist,
  isDeleting,
  onAddToQueue,
  onDeletePlaylist,
  onPlaylistUpdated,
  onShowToast,
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);

  // Edit form state
  const [editName, setEditName] = useState('');
  const [newThumbnail, setNewThumbnail] = useState(null); // Base64 string
  const [removeThumbnail, setRemoveThumbnail] = useState(false);
  const [thumbnailError, setThumbnailError] = useState('');
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const fileInputRef = useRef(null);
  const transitionTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
    };
  }, []);

  const toggleMenu = useCallback(() => {
    setIsMenuOpen((prev) => !prev);
  }, []);

  const closeEditDrawer = useCallback(() => {
    setIsEditOpen(false);
    setThumbnailError('');
    setFormError('');
    setNewThumbnail(null);
    setRemoveThumbnail(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  // Swipe-down-to-dismiss for both drawers
  const { sheetRef: menuSheetRef, swipeHandlers: menuSwipeHandlers } =
    useSwipeToDismiss({ isOpen: isMenuOpen, onClose: toggleMenu });

  const { sheetRef: editSheetRef, swipeHandlers: editSwipeHandlers } =
    useSwipeToDismiss({ isOpen: isEditOpen, onClose: closeEditDrawer });

  const isPinned = useMemo(
    () => (isMenuOpen ? readIsPinned(playlist?.id) : false),
    [isMenuOpen, playlist?.id]
  );

  const fallbackCover = playlist?.thumbnail || playlist?.songs?.[0]?.image || '';

  // 1. Open Edit Drawer cleanly after closing Kebab Drawer
  const handleOpenEdit = useCallback(() => {
    setIsMenuOpen(false);
    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = setTimeout(() => {
      transitionTimerRef.current = null;
      setEditName(playlist?.title || '');
      setNewThumbnail(null);
      setRemoveThumbnail(false);
      setThumbnailError('');
      setFormError('');
      setIsEditOpen(true);
    }, DRAWER_TRANSITION_MS);
  }, [playlist?.title]);

  // 2. Pin / Unpin Playlist
  const handlePinPlaylist = useCallback(() => {
    if (!playlist?.id) return;
    const wasPinned = readIsPinned(playlist.id);

    handlePin({
      song: {
        id: playlist.id,
        title: playlist.title,
        image: fallbackCover,
        channelName: playlist.artist?.name || 'Playlist',
        type: 'PLAYLIST',
        itemType: 'Playlist',
      },
      finalFunc: () => setIsMenuOpen(false),
    });

    setIsMenuOpen(false);
    onShowToast?.(wasPinned ? 'Playlist Unpinned' : 'Playlist Pinned');
  }, [playlist, fallbackCover, onShowToast]);

  // 3. Queue Entire Playlist
  const handleQueueClick = useCallback(async () => {
    setIsMenuOpen(false);
    await onAddToQueue?.();
  }, [onAddToQueue]);

  // 4. Delete Playlist
  const handleDeleteClick = useCallback(() => {
    setIsMenuOpen(false);
    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = setTimeout(() => {
      transitionTimerRef.current = null;
      onDeletePlaylist?.();
    }, DRAWER_TRANSITION_MS);
  }, [onDeletePlaylist]);

  // Thumbnail file selection (<= 100 KB)
  const handleThumbnailChange = (e) => {
    const file = e.target.files?.[0];
    setThumbnailError('');

    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setThumbnailError('Please select a valid image file.');
      e.target.value = '';
      return;
    }

    if (file.size > MAX_THUMBNAIL_BYTES) {
      const sizeKb = (file.size / 1024).toFixed(1);
      setThumbnailError(`Image must be 100 KB or less (selected: ${sizeKb} KB).`);
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setNewThumbnail(reader.result);
      setRemoveThumbnail(false);
    };
    reader.onerror = () => {
      setThumbnailError('Failed to read image file.');
    };
    reader.readAsDataURL(file);
  };

  // Submit Edit Playlist form
  const handleSaveEdit = async (e) => {
    e.preventDefault();
    const trimmed = editName.trim();
    if (!trimmed) {
      setFormError('Playlist name is required.');
      return;
    }
    if (thumbnailError || isSaving) return;

    setIsSaving(true);
    setFormError('');

    try {
      const { data } = await apiClient.patch(
        `${library_route}/playlists/${playlist.id}`,
        {
          playlistName: trimmed,
          ...(newThumbnail ? { thumbnail: newThumbnail } : {}),
          ...(removeThumbnail ? { removeThumbnail: true } : {}),
        }
      );

      if (data?.playlist) {
        await onPlaylistUpdated?.(data.playlist);
      }

   // 1. Delete old cached thumbnail BEFORE updating UI state
   if ('caches' in window && (newThumbnail || removeThumbnail)) {
    const urlsToClear = new Set(
      [playlist?.thumbnail, data?.playlist?.thumbnail]
        .filter(Boolean)
        .map((url) => url.split('?')[0])
    );

    if (urlsToClear.size > 0) {
      const cache = await caches.open('synctunes-images-v2');
      await Promise.all([...urlsToClear].map((url) => cache.delete(url)));
    }
  }

  // 2. Now update state so <img> fetches the fresh image from network
    if (data?.playlist) {
        await onPlaylistUpdated?.(data.playlist);
    }

      closeEditDrawer();
      onShowToast?.('Playlist updated');
    } catch (err) {
      console.error('Failed to update playlist:', err);
      setFormError(err?.response?.data?.message || 'Failed to update playlist.');
    } finally {
      setIsSaving(false);
    }
  };

  const previewImage = removeThumbnail
    ? playlist?.songs?.[0]?.image || ''
    : newThumbnail || playlist?.thumbnail || playlist?.songs?.[0]?.image || '';

  const hasCustomPreview = Boolean(
    newThumbnail || (!removeThumbnail && playlist?.thumbnail)
  );

  return (
    <React.Fragment>
      {/* Top-Right Kebab Button */}
      <button
        type="button"
        aria-label="Playlist options"
        onClick={toggleMenu}
        className="text-gray-300 hover:text-white transition-colors cursor-pointer bg-transparent border-0 p-1.5 rounded-full hover:bg-zinc-900"
      >
        <IoEllipsisVertical size={22} />
      </button>

      {/* Drawer 1: Kebab Actions */}
      <Offcanvas
        innerRef={menuSheetRef}
        {...menuSwipeHandlers}
        isOpen={isMenuOpen}
        toggle={toggleMenu}
        direction="bottom"
        unmountOnClose={true}
        style={DRAWER_STYLE}
        className={`!bg-zinc-900 !text-slate-200 !h-auto !max-w-screen-sm !mx-auto overscroll-contain ${
          isMenuOpen ? '!animate-drawer' : 'translate-y-0 !animate-slide-down'
        }`}
      >
        <div
          className="w-full pt-3 pb-1 flex justify-center touch-none cursor-grab"
          onClick={toggleMenu}
        >
          <div className="bg-zinc-500 h-1 w-10 rounded-full" />
        </div>

        <OffcanvasHeader className="border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            {fallbackCover ? (
              <img
                src={fallbackCover}
                alt={playlist?.title}
                referrerPolicy="no-referrer"
                className="h-12 w-12 rounded-md object-cover shrink-0 bg-zinc-800"
              />
            ) : (
              <div className="h-12 w-12 rounded-md bg-zinc-800 flex items-center justify-center shrink-0 text-gray-400">
                <IoMusicalNotesOutline size={22} />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">
                {playlist?.title}
              </div>
              <div className="text-xs text-gray-400">
                {playlist?.songs?.length || 0}{' '}
                {playlist?.songs?.length === 1 ? 'track' : 'tracks'}
              </div>
            </div>
          </div>
        </OffcanvasHeader>

        <OffcanvasBody className="flex flex-col gap-1 pt-2 pb-6">
          {playlist?.isCustom && (
            <MenuAction
              icon={<IoPencilOutline size={21} />}
              label="Edit Playlist"
              onClick={handleOpenEdit}
            />
          )}

          <MenuAction
            icon={
              isPinned ? (
                <BsPinFill size={20} />
              ) : (
                <VscPinned size={23} strokeWidth="0.1" />
              )
            }
            label={isPinned ? 'Unpin Playlist' : 'Pin Playlist'}
            onClick={handlePinPlaylist}
          />

          {playlist?.songs?.length > 0 && (
            <MenuAction
              icon={<HiOutlineQueueList size={22} />}
              label="Add to Queue"
              onClick={handleQueueClick}
            />
          )}

          {playlist?.isCustom && (
            <MenuAction
              icon={<IoTrashOutline size={21} />}
              label="Delete Playlist"
              onClick={handleDeleteClick}
              disabled={isDeleting}
              danger
            />
          )}
        </OffcanvasBody>
      </Offcanvas>

      {/* Drawer 2: Edit Playlist (Rename & Thumbnail) */}
      <Offcanvas
        innerRef={editSheetRef}
        {...editSwipeHandlers}
        isOpen={isEditOpen}
        toggle={closeEditDrawer}
        direction="bottom"
        unmountOnClose={true}
        style={DRAWER_STYLE}
        className={`!bg-zinc-900 !text-slate-200 !h-auto !max-w-screen-sm !mx-auto overscroll-contain ${
          isEditOpen ? '!animate-drawer' : 'translate-y-0 !animate-slide-down'
        }`}
      >
        <div
          className="w-full pt-3 pb-1 flex justify-center touch-none cursor-grab"
          onClick={closeEditDrawer}
        >
          <div className="bg-zinc-500 h-1 w-10 rounded-full" />
        </div>

        <OffcanvasHeader className="border-b border-zinc-800 pb-2">
          <div className="text-base font-semibold text-white">Edit Playlist</div>
        </OffcanvasHeader>

        <OffcanvasBody className="pb-6">
          <form onSubmit={handleSaveEdit} className="flex flex-col gap-4">
            {formError && (
              <p className="text-xs text-red-400 bg-red-500/10 rounded-lg px-3 py-2 m-0">
                {formError}
              </p>
            )}

            {/* Thumbnail Editor */}
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                {previewImage ? (
                  <img
                    src={previewImage}
                    alt="Playlist preview"
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 rounded-md object-cover bg-zinc-800"
                  />
                ) : (
                  <div className="h-16 w-16 rounded-md bg-zinc-800 flex items-center justify-center text-gray-400">
                    <IoMusicalNotesOutline size={26} />
                  </div>
                )}

                {hasCustomPreview && (
                  <button
                    type="button"
                    aria-label="Remove custom thumbnail"
                    onClick={() => {
                      setNewThumbnail(null);
                      setRemoveThumbnail(true);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="absolute -top-2 -right-2 text-gray-300 hover:text-white bg-zinc-900 rounded-full border-0 p-0 cursor-pointer"
                  >
                    <IoCloseCircle size={20} />
                  </button>
                )}
              </div>

              <div className="flex-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-200 bg-zinc-800 hover:bg-zinc-700 px-3 py-2 rounded-lg cursor-pointer transition-colors">
                  <IoImageOutline size={16} />
                  {hasCustomPreview ? 'Change Thumbnail' : 'Upload Thumbnail'}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleThumbnailChange}
                    className="hidden"
                  />
                </label>
                <p className="text-[11px] text-gray-400 mt-1 mb-0">
                  Max 100 KB. Removing reverts to auto song covers.
                </p>
                {thumbnailError && (
                  <p className="text-xs text-red-400 mt-1 mb-0">{thumbnailError}</p>
                )}
              </div>
            </div>

            {/* Rename Input */}
            <div>
              <label
                htmlFor="edit-playlist-name"
                className="block text-xs text-gray-400 mb-1.5"
              >
                Playlist Name
              </label>
              <input
                id="edit-playlist-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                maxLength={60}
                required
                className="w-full bg-zinc-800 text-white text-sm rounded-lg px-3 py-2.5 border border-zinc-700 focus:outline-none focus:border-[#1ed760]"
              />
            </div>

            <button
              type="submit"
              disabled={isSaving || !editName.trim() || !!thumbnailError}
              className="w-full bg-[#1ed760] hover:bg-emerald-400 disabled:bg-zinc-700 disabled:text-gray-400 text-black font-semibold text-sm py-2.5 rounded-lg transition-colors"
            >
              {isSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        </OffcanvasBody>
      </Offcanvas>
    </React.Fragment>
  );
};

export default memo(PlaylistKebabMenu);