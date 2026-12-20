import React, { useState, useEffect, useRef } from "react";
import { Offcanvas, OffcanvasBody, OffcanvasHeader } from "reactstrap";
import {
  IoAddCircleOutline,
  IoChevronBack,
  IoCloseCircle,
  IoImageOutline,
  IoMusicalNotesOutline,
} from "react-icons/io5";
import apiClient from "../../service/apiClient";
import { fontFamily } from "../../constants";

const MAX_THUMBNAIL_BYTES = 100 * 1024; // 100 KB

/**
 * Renders the playlist's custom thumbnail if set;
 * otherwise builds a 1-to-4 song thumbnail cover from the playlist's songs.
 */
const PlaylistThumbnail = ({ thumbnail, songs = [], fallbackImage = "" }) => {
  if (thumbnail) {
    return (
      <img
        src={thumbnail}
        alt="Playlist cover"
        referrerPolicy="no-referrer"
        className="h-12 w-12 rounded-md object-cover shrink-0 bg-zinc-800"
      />
    );
  }

  const songThumbs = songs
    .map((s) => s?.image || s?.thumbnail)
    .filter(Boolean)
    .slice(0, 4);

  if (songThumbs.length >= 4) {
    return (
      <div className="h-12 w-12 rounded-md overflow-hidden grid grid-cols-2 grid-rows-2 shrink-0 bg-zinc-800">
        {songThumbs.map((src, idx) => (
          <img
            key={idx}
            src={src}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ))}
      </div>
    );
  }

  const singleThumb = songThumbs[0] || fallbackImage;
  if (singleThumb) {
    return (
      <img
        src={singleThumb}
        alt="Playlist cover"
        referrerPolicy="no-referrer"
        className="h-12 w-12 rounded-md object-cover shrink-0 bg-zinc-800"
      />
    );
  }

  return (
    <div className="h-12 w-12 rounded-md bg-zinc-800 flex items-center justify-center shrink-0 text-gray-400">
      <IoMusicalNotesOutline size={22} />
    </div>
  );
};

const AddToPlaylistDrawer = ({ isOpen, toggle, songDetails }) => {
  const [playlists, setPlaylists] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  // Second drawer state (Create New Playlist)
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [playlistName, setPlaylistName] = useState("");
  const [thumbnailFile, setThumbnailFile] = useState(null); // Base64 data URL
  const [thumbnailError, setThumbnailError] = useState("");
  const fileInputRef = useRef(null);

  // Fetch user-created playlists whenever the list drawer opens
  useEffect(() => {
    if (!isOpen) return;

    const controller = new AbortController();

    const fetchPlaylists = async () => {
      setIsLoading(true);
      setError("");
      setStatusMessage("");
      try {
        const { data } = await apiClient.get("/library/playlists", {
          signal: controller.signal,
        });
        const list = Array.isArray(data) ? data : data?.playlists || [];
        setPlaylists(list);
      } catch (err) {
        if (err.name === "CanceledError" || err.code === "ERR_CANCELED") return;
        console.error("Failed to fetch playlists:", err);
        setError("Could not load your playlists.");
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    fetchPlaylists();
    return () => controller.abort();
  }, [isOpen]);

  const resetCreateForm = () => {
    setPlaylistName("");
    setThumbnailFile(null);
    setThumbnailError("");
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Switch cleanly from List Drawer -> Create Drawer
  const handleOpenCreateDrawer = () => {
    toggle(); // close playlist list drawer
    setTimeout(() => {
      resetCreateForm();
      setIsCreateOpen(true);
    }, 250);
  };

  const handleCloseCreateDrawer = () => {
    setIsCreateOpen(false);
    resetCreateForm();
  };

  // Validate <= 100 KB image and convert to Base64
  const handleThumbnailChange = (e) => {
    const file = e.target.files?.[0];
    setThumbnailError("");

    if (!file) {
      setThumbnailFile(null);
      return;
    }

    if (!file.type.startsWith("image/")) {
      setThumbnailError("Please select a valid image file.");
      e.target.value = "";
      return;
    }

    if (file.size > MAX_THUMBNAIL_BYTES) {
      const sizeKb = (file.size / 1024).toFixed(1);
      setThumbnailError(`Image must be 100 KB or less (selected: ${sizeKb} KB).`);
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setThumbnailFile(reader.result);
    };
    reader.onerror = () => {
      setThumbnailError("Failed to read image file.");
    };
    reader.readAsDataURL(file);
  };

  // Add song to an existing playlist
  const handleAddToExisting = async (playlist) => {
    if (isSubmitting || !songDetails?.id) return;

    setIsSubmitting(true);
    setError("");
    setStatusMessage("");

    try {
      const playlistId = playlist.id || playlist._id;
      await apiClient.post(`/library/playlists/${playlistId}/songs`, {
        song: songDetails,
      });

      setStatusMessage(`Added to "${playlist.name || playlist.playlistName}"`);
      setTimeout(() => {
        toggle();
      }, 600);
    } catch (err) {
      console.error("Failed to add song to playlist:", err);
      setError(err?.response?.data?.message || "Failed to add song to playlist.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Create a new playlist with the current song
  const handleCreatePlaylist = async (e) => {
    e.preventDefault();
    const trimmedName = playlistName.trim();

    if (!trimmedName) {
      setError("Playlist name is required.");
      return;
    }
    if (thumbnailError || isSubmitting) return;

    setIsSubmitting(true);
    setError("");

    try {
      await apiClient.post("/library/playlists", {
        playlistName: trimmedName,
        // null tells backend to auto-use the first 1-4 songs' thumbnails
        thumbnail: thumbnailFile || null,
        song: songDetails,
      });

      handleCloseCreateDrawer();
    } catch (err) {
      console.error("Failed to create playlist:", err);
      setError(err?.response?.data?.message || "Failed to create playlist.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const drawerStyle = {
    fontFamily: fontFamily,
    borderTopLeftRadius: "14px",
    borderTopRightRadius: "14px",
  };

  return (
    <React.Fragment>
      {/* Drawer 1: Existing Playlists + "Add New" Button */}
      <Offcanvas
        className={`!bg-zinc-900 !text-slate-200 !h-[55%] !max-w-screen-sm ${
          isOpen ? "!animate-drawer" : "translate-y-0 !animate-slide-down"
        }`}
        direction="bottom"
        toggle={toggle}
        isOpen={isOpen}
        unmountOnClose={true}
        style={drawerStyle}
      >
        <div
          className="border-1 border-gray-500 p-[1px] bg-gray-500 w-8 rounded-full mx-auto mt-3 cursor-pointer"
          onClick={toggle}
        />

        <OffcanvasHeader className="border-b border-b-gray-700 pb-2">
          <div className="text-base font-semibold text-gray-100">
            Add to Playlist
          </div>
        </OffcanvasHeader>

        <OffcanvasBody className="flex flex-col justify-between overflow-y-auto">
          <div>
            {error && (
              <p className="text-xs text-red-400 bg-red-500/10 rounded-lg px-3 py-2 mb-3">
                {error}
              </p>
            )}
            {statusMessage && (
              <p className="text-xs text-emerald-400 bg-emerald-500/10 rounded-lg px-3 py-2 mb-3">
                {statusMessage}
              </p>
            )}

            {isLoading ? (
              <div className="flex flex-col gap-3 animate-pulse">
                {[1, 2, 3].map((item) => (
                  <div key={item} className="flex items-center gap-3 p-2">
                    <div className="h-12 w-12 rounded-md bg-zinc-800" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 bg-zinc-800 rounded w-1/2" />
                      <div className="h-3 bg-zinc-800 rounded w-1/4" />
                    </div>
                  </div>
                ))}
              </div>
            ) : playlists.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-6">
                No playlists yet. Create your first one below.
              </p>
            ) : (
              <div className="flex flex-col gap-1">
                {playlists.map((playlist) => {
                  const key = playlist.id || playlist._id;
                  const count = playlist.songs?.length ?? playlist.songCount ?? 0;

                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => handleAddToExisting(playlist)}
                      className="flex items-center gap-3 text-left text-gray-200 cursor-pointer hover:text-white transition-colors p-2 -mx-2 rounded-lg hover:bg-zinc-800 disabled:opacity-50"
                    >
                      <PlaylistThumbnail
                        thumbnail={playlist.thumbnail}
                        songs={playlist.songs}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">
                          {playlist.name || playlist.playlistName}
                        </div>
                        <div className="text-xs text-gray-400">
                          {count} {count === 1 ? "song" : "songs"}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Last item: Add New Playlist Button */}
          <button
            type="button"
            onClick={handleOpenCreateDrawer}
            className="flex items-center gap-3 text-emerald-400 cursor-pointer hover:text-emerald-300 transition-colors p-2 -mx-2 rounded-lg hover:bg-zinc-800 mt-3 border-t border-zinc-800 pt-3"
          >
            <IoAddCircleOutline size={26} />
            <span className="font-medium text-sm">Add New Playlist</span>
          </button>
        </OffcanvasBody>
      </Offcanvas>

      {/* Drawer 2: Create New Playlist Form */}
      <Offcanvas
        className={`!bg-zinc-900 !text-slate-200 !h-[60%] !max-w-screen-sm ${
          isCreateOpen ? "!animate-drawer" : "translate-y-0 !animate-slide-down"
        }`}
        direction="bottom"
        toggle={handleCloseCreateDrawer}
        isOpen={isCreateOpen}
        unmountOnClose={true}
        style={drawerStyle}
      >
        <div
          className="border-1 border-gray-500 p-[1px] bg-gray-500 w-8 rounded-full mx-auto mt-3 cursor-pointer"
          onClick={handleCloseCreateDrawer}
        />

        <OffcanvasHeader className="border-b border-b-gray-700 pb-2">
          <div className="flex items-center gap-2 text-base font-semibold text-gray-100">
            <button
              type="button"
              onClick={() => {
                handleCloseCreateDrawer();
                setTimeout(() => toggle(), 250);
              }}
              className="text-gray-400 hover:text-white"
              aria-label="Back to playlists"
            >
              <IoChevronBack size={20} />
            </button>
            New Playlist
          </div>
        </OffcanvasHeader>

        <OffcanvasBody>
          <form onSubmit={handleCreatePlaylist} className="flex flex-col gap-4">
            {error && (
              <p className="text-xs text-red-400 bg-red-500/10 rounded-lg px-3 py-2 m-0">
                {error}
              </p>
            )}

            {/* Thumbnail Picker (Optional, Max 100 KB) */}
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                <PlaylistThumbnail
                  thumbnail={thumbnailFile}
                  fallbackImage={songDetails?.image}
                />
                {thumbnailFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setThumbnailFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    className="absolute -top-2 -right-2 text-gray-300 hover:text-white bg-zinc-900 rounded-full"
                    aria-label="Remove custom thumbnail"
                  >
                    <IoCloseCircle size={18} />
                  </button>
                )}
              </div>

              <div className="flex-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-gray-200 bg-zinc-800 hover:bg-zinc-700 px-3 py-2 rounded-lg cursor-pointer transition-colors">
                  <IoImageOutline size={16} />
                  {thumbnailFile ? "Change Thumbnail" : "Upload Thumbnail (Optional)"}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleThumbnailChange}
                    className="hidden"
                  />
                </label>
                <p className="text-[11px] text-gray-400 mt-1 mb-0">
                  Max 100 KB. If omitted, the first 1–4 songs&apos; thumbnails will be used.
                </p>
                {thumbnailError && (
                  <p className="text-xs text-red-400 mt-1 mb-0">{thumbnailError}</p>
                )}
              </div>
            </div>

            {/* Playlist Name */}
            <div>
              <label
                htmlFor="playlist-name-input"
                className="block text-xs text-gray-400 mb-1.5"
              >
                Playlist Name
              </label>
              <input
                id="playlist-name-input"
                type="text"
                value={playlistName}
                onChange={(e) => setPlaylistName(e.target.value)}
                placeholder="e.g. Late Night Vibes"
                maxLength={60}
                required
                className="w-full bg-zinc-800 text-white text-sm rounded-lg px-3 py-2.5 border border-zinc-700 focus:outline-none focus:border-emerald-500"
              />
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={isSubmitting || !playlistName.trim() || !!thumbnailError}
              className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-700 disabled:text-gray-400 text-black font-semibold text-sm py-2.5 rounded-lg transition-colors mt-1"
            >
              {isSubmitting ? "Creating..." : "Create & Add Song"}
            </button>
          </form>
        </OffcanvasBody>
      </Offcanvas>
    </React.Fragment>
  );
};

export default React.memo(AddToPlaylistDrawer);