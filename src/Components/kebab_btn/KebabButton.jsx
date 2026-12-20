import React, { useState, useMemo, useCallback, useRef, useEffect, memo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Cookies from "js-cookie";
import { Offcanvas, OffcanvasBody, OffcanvasHeader } from "reactstrap";
import { deleteDoc, doc } from "firebase/firestore";

// Icons
import {
  HiOutlineCollection,
  HiOutlineShare,
  HiOutlineTrash,
  HiOutlineUser,
} from "react-icons/hi";
import { HiOutlineQueueList } from "react-icons/hi2";
import {
  IoEllipsisVertical,
  IoRepeatOutline,
  IoShuffleOutline,
} from "react-icons/io5";
import { VscSignOut, VscPinned } from "react-icons/vsc";
import { BsPinFill } from "react-icons/bs";

// Context & Constants
import { useStateContext } from "../../Context/ContextProvider";
import { fontFamily, localStorage_pinSongs, PLAYER_MODE } from "../../constants";

// Components
import ChangeRoomVisibility from "./ChangeRoomVisibility";
import DeleteRoom from "../modal/DeleteRoom";
import AddToPlaylistDrawer from "./AddToPlaylistDrawer";

// Utilities & Firebase
import { db } from "../../firebase-config";
import { handleShare } from "../../Functions/handleShare";
import addToQueue from "../../Functions/addToQueue";
import shuffle from "../../Functions/shuffle";
import handlePin from "../../Functions/handlePin";
import playNext from "../../Functions/playNext";

/** Static drawer styles hoisted outside render to keep object reference stable */
const DRAWER_STYLE = {
  fontFamily,
  borderTopLeftRadius: "14px",
  borderTopRightRadius: "14px",
};

const DRAWER_TRANSITION_MS = 250;
const MODAL_TRANSITION_MS = 300;

/**
 * Safely checks O(1) pinned status from localStorage without risking JSON.parse crashes.
 * @param {string|undefined} songId
 * @returns {boolean}
 */
const readIsSongPinned = (songId) => {
  if (!songId) return false;
  try {
    const raw = localStorage.getItem(localStorage_pinSongs);
    if (!raw) return false;
    const lookup = JSON.parse(raw);
    return Boolean(lookup && lookup[songId]);
  } catch {
    return false;
  }
};

/**
 * Reusable, accessible menu row with consistent icon alignment.
 */
const MenuAction = memo(({ icon, label, onClick, danger = false }) => (
  <button
    type="button"
    onClick={onClick}
    className={`w-full flex items-center gap-3 text-left text-sm font-medium cursor-pointer transition-colors p-2.5 pt-3 pb-3 -mx-2 rounded-lg hover:bg-zinc-800 focus:outline-none focus-visible:ring-1 focus-visible:ring-zinc-500 ${
      danger
        ? "text-red-500 hover:text-red-400"
        : "text-gray-300 hover:text-white"
    }`}
  >
    <span
      className={`w-6 flex items-center justify-center shrink-0 ${
        danger ? "text-red-500" : "text-gray-400"
      }`}
    >
      {icon}
    </span>
    <span className="truncate">{label}</span>
  </button>
));
MenuAction.displayName = "MenuAction";

/**
 * KebabButton Component
 * Renders the track/room action menu drawer and orchestrates secondary drawers/modals.
 *
 * @param {Object} props
 * @param {Function} props.handleExit - Callback to exit the active room
 */
const KebabButton = ({ handleExit }) => {
  const { id } = useParams();
  const nav = useNavigate();

  const {
    thumbnail,
    title,
    admin,
    setIsPause,
    handleClear,
    playerMode,
    currentPlaying,
    videoIds,
    setVideoIds,
    setCurrentPlaying,
  } = useStateContext();

  const [isOpen, setIsOpen] = useState(false);
  const [isOpenDeleteModal, setIsOpenDeleteModal] = useState(false);
  const [isOpenPlaylistDrawer, setIsOpenPlaylistDrawer] = useState(false);

  const transitionTimerRef = useRef(null);
  const isDeletingRef = useRef(false);

  // Clean up any pending drawer-to-modal transition timers on unmount
  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  /**
   * Schedules an action after closing the main drawer to prevent overlapping backdrops.
   */
  const scheduleAfterClose = useCallback((fn, delay = DRAWER_TRANSITION_MS) => {
    setIsOpen(false);
    if (transitionTimerRef.current) {
      clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = setTimeout(() => {
      transitionTimerRef.current = null;
      fn();
    }, delay);
  }, []);

  // Memoized session/cookie reads (avoids re-parsing document.cookie on every tick)
  const email = useMemo(() => Cookies.get("email") || "", []);
  const userName = useMemo(() => Cookies.get("name") || "Solo Player", []);
  const roomCode = useMemo(
    () => id || sessionStorage.getItem("roomCode"),
    [id]
  );

  const isSolo = playerMode === PLAYER_MODE.SOLO;
  const isAdmin = Boolean(email && admin?.email && email === admin.email);

  // Only read localStorage when the drawer opens or the active track changes
  const isPinned = useMemo(
    () => (isOpen ? readIsSongPinned(currentPlaying?.id) : false),
    [currentPlaying?.id, isOpen]
  );

  // Stable song payload passed to AddToPlaylistDrawer
  const songDetails = useMemo(
    () => ({
      image: currentPlaying?.image || thumbnail || "",
      title: currentPlaying?.title || title || "",
      id: currentPlaying?.id,
      channelName: currentPlaying?.channelName || "",
      artistId: currentPlaying?.artistId || "",
      playedBy: userName,
    }),
    [
      currentPlaying?.id,
      currentPlaying?.image,
      currentPlaying?.title,
      currentPlaying?.channelName,
      currentPlaying?.artistId,
      thumbnail,
      title,
      userName,
    ]
  );

  const toggleMainDrawer = useCallback(() => {
    setIsOpen((prev) => !prev);
  }, []);

  const closeMainDrawer = useCallback(() => {
    setIsOpen(false);
  }, []);

  const toggleDeleteModal = useCallback(() => {
    setIsOpenDeleteModal((prev) => !prev);
  }, []);

  const togglePlaylistDrawer = useCallback(() => {
    setIsOpenPlaylistDrawer((prev) => !prev);
  }, []);

  // Action Handlers
  const onShareClick = useCallback(() => {
    handleShare();
    closeMainDrawer();
  }, [closeMainDrawer]);

  const onPinClick = useCallback(() => {
    if (!currentPlaying) return;
    handlePin({ song: currentPlaying, finalFunc: closeMainDrawer });
  }, [currentPlaying, closeMainDrawer]);

  const onAddToQueueClick = useCallback(() => {
    if (!currentPlaying?.id) return;
    const trackImg = currentPlaying.image || thumbnail;
    addToQueue(
      trackImg,
      currentPlaying.title,
      currentPlaying.id,
      currentPlaying.channelName,
      videoIds,
      "Solo Playing",
      currentPlaying.artistId,
      playerMode,
      setVideoIds,
      setCurrentPlaying
    );
    closeMainDrawer();
  }, [
    currentPlaying,
    thumbnail,
    videoIds,
    playerMode,
    setVideoIds,
    setCurrentPlaying,
    closeMainDrawer,
  ]);

  const onShuffleClick = useCallback(() => {
    if (!currentPlaying?.id) return;
    shuffle({
      newSongs: {
        image: currentPlaying.image,
        title,
        id: currentPlaying.id,
        channelName: currentPlaying.channelName,
        artistId: currentPlaying.artistId,
        playedBy: userName,
      },
      queuedSongs: videoIds,
      playerMode,
      setVideoIds,
    });
    closeMainDrawer();
  }, [currentPlaying, title, userName, videoIds, playerMode, setVideoIds, closeMainDrawer]);

  const onRepeatClick = useCallback(() => {
    if (!currentPlaying?.id) return;
    const trackImg = currentPlaying.image || thumbnail;
    playNext(
      trackImg,
      currentPlaying.title,
      currentPlaying.id,
      currentPlaying.channelName,
      videoIds,
      videoIds,
      currentPlaying,
      userName,
      currentPlaying.artistId,
      playerMode,
      setVideoIds
    );
    closeMainDrawer();
  }, [currentPlaying, thumbnail, videoIds, userName, playerMode, setVideoIds, closeMainDrawer]);

  const onAddToPlaylistClick = useCallback(() => {
    scheduleAfterClose(() => setIsOpenPlaylistDrawer(true), DRAWER_TRANSITION_MS);
  }, [scheduleAfterClose]);

  const onGoToArtistClick = useCallback(() => {
    closeMainDrawer();
    if (currentPlaying?.artistId) {
      nav(`/artists/${currentPlaying.artistId}`);
    }
  }, [closeMainDrawer, currentPlaying?.artistId, nav]);

  const onExitRoomClick = useCallback(() => {
    scheduleAfterClose(() => handleExit?.(), MODAL_TRANSITION_MS);
  }, [scheduleAfterClose, handleExit]);

  const onDeleteRoomClick = useCallback(() => {
    scheduleAfterClose(() => setIsOpenDeleteModal(true), MODAL_TRANSITION_MS);
  }, [scheduleAfterClose]);

  const handleDeleteRoom = useCallback(async () => {
    if (!roomCode || isDeletingRef.current) return;
    isDeletingRef.current = true;
    try {
      const docRef = doc(db, "room", roomCode);
      setIsPause(true);
      await deleteDoc(docRef);
      handleClear();
      sessionStorage.removeItem("roomCode");
      nav("/home");
    } catch (err) {
      console.error("Failed to delete room:", err);
    } finally {
      isDeletingRef.current = false;
    }
  }, [roomCode, setIsPause, handleClear, nav]);

  // Solo menu items built only when relevant dependencies change
  const soloOptions = useMemo(() => {
    if (!isSolo) return [];

    return [
      {
        key: "pin",
        icon: isPinned ? (
          <BsPinFill size={22} />
        ) : (
          <VscPinned size={24} strokeWidth="0.1" />
        ),
        label: isPinned ? "Unpin Song" : "Pin Song",
        onClick: onPinClick,
        show: true,
      },
      {
        key: "queue",
        icon: <HiOutlineQueueList size={23} />,
        label: "Add to Queue",
        onClick: onAddToQueueClick,
        show: true,
      },
      {
        key: "shuffle",
        icon: <IoShuffleOutline size={23} />,
        label: "Added to Shuffle",
        onClick: onShuffleClick,
        show: true,
      },
      {
        key: "repeat",
        icon: <IoRepeatOutline size={24} strokeWidth="0.2" />,
        label: "Repeat Song",
        onClick: onRepeatClick,
        show: true,
      },
      {
        key: "playlist",
        icon: <HiOutlineCollection strokeWidth="1.5" size={23} />,
        label: "Add to Playlist",
        onClick: onAddToPlaylistClick,
        show: Boolean(currentPlaying?.id),
      },
      {
        key: "artist",
        icon: <HiOutlineUser strokeWidth="1.5" size={23} />,
        label: "Go to artist",
        onClick: onGoToArtistClick,
        show: Boolean(currentPlaying?.artistId),
      },
    ];
  }, [
    isSolo,
    isPinned,
    currentPlaying?.id,
    currentPlaying?.artistId,
    onPinClick,
    onAddToQueueClick,
    onShuffleClick,
    onRepeatClick,
    onAddToPlaylistClick,
    onGoToArtistClick,
  ]);

  const headerImage = currentPlaying?.image || thumbnail || "";
  const headerTitle = currentPlaying?.title || "Song name";
  const headerSubtitle = !isSolo
    ? currentPlaying?.playedBy || ""
    : currentPlaying?.channelName || "artist";

  return (
    <React.Fragment>
      <button
        type="button"
        onClick={toggleMainDrawer}
        aria-label="More options"
        className="p-1 bg-transparent border-0 text-gray-300 hover:text-slate-400 cursor-pointer flex items-center justify-center focus:outline-none"
      >
        <IoEllipsisVertical size={20} />
      </button>

      <Offcanvas
        className={`!bg-zinc-900 !text-slate-200 !h-[50%] !max-w-screen-sm ${
          isOpen ? "!animate-drawer" : "translate-y-0 !animate-slide-down"
        }`}
        direction="bottom"
        toggle={toggleMainDrawer}
        isOpen={isOpen}
        unmountOnClose={true}
        style={DRAWER_STYLE}
      >
        {/* Drag Handle */}
        <button
          type="button"
          aria-label="Close options"
          onClick={toggleMainDrawer}
          className="border-0 p-0 bg-gray-500 h-1 w-8 rounded-full mx-auto mt-3 cursor-pointer block"
        />

        <OffcanvasHeader className="border-b border-b-gray-700 pb-0">
          <div className="flex items-center justify-start !text-sm text-gray-200 gap-3 mb-2 min-w-0">
            <img
              src={headerImage}
              alt={headerTitle}
              referrerPolicy="no-referrer"
              loading="lazy"
              className="h-12 w-16 rounded-md object-cover shrink-0 bg-zinc-800"
            />
            <div className="flex-1 min-w-0 text-base">
              <div className="line-clamp-1 font-medium">{headerTitle}</div>
              <p className="mt-1 mb-0 text-sm text-gray-500">
                <span className="line-clamp-1">{headerSubtitle}</span>
              </p>
            </div>
          </div>
        </OffcanvasHeader>

        <OffcanvasBody className="flex flex-col gap-1 overflow-y-auto">
          <MenuAction
            icon={<HiOutlineShare size={22} />}
            label="Share"
            onClick={onShareClick}
          />

          {/* Solo Mode Actions */}
          {isSolo &&
            soloOptions.map(
              (option) =>
                option.show && (
                  <MenuAction
                    key={option.key}
                    icon={option.icon}
                    label={option.label}
                    onClick={option.onClick}
                  />
                )
            )}

          {/* Room Mode Actions */}
          {!isSolo && isAdmin && <ChangeRoomVisibility />}

          {!isSolo && (
            <MenuAction
              icon={<VscSignOut size={22} />}
              label="Exit Room"
              onClick={onExitRoomClick}
            />
          )}

          {!isSolo && isAdmin && (
            <MenuAction
              icon={<HiOutlineTrash size={22} />}
              label="Delete Room"
              onClick={onDeleteRoomClick}
              danger
            />
          )}
        </OffcanvasBody>
      </Offcanvas>

      {/* Secondary Modals / Drawers */}
      {isOpenDeleteModal && (
        <DeleteRoom
          isOpenDeleteModal={isOpenDeleteModal}
          toggle={toggleDeleteModal}
          handleDeleteRoom={handleDeleteRoom}
        />
      )}

      <AddToPlaylistDrawer
        isOpen={isOpenPlaylistDrawer}
        toggle={togglePlaylistDrawer}
        songDetails={songDetails}
      />
    </React.Fragment>
  );
};

export default memo(KebabButton);