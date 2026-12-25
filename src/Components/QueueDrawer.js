import React, { useState, useEffect, useRef, useMemo, useCallback, memo } from "react";
import { useStateContext } from "../Context/ContextProvider";
import { Offcanvas, OffcanvasBody, OffcanvasHeader } from "reactstrap";
import { HiOutlineQueueList } from "react-icons/hi2";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { HiOutlineMenuAlt4 } from "react-icons/hi";
import {
  fontFamily,
  localStorage_currentPlaying,
  localStorage_soloQueue,
  PLAYER_MODE,
} from "../constants";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { db } from "../firebase-config";
import { IoPause, IoPlay, IoTrashOutline } from "react-icons/io5";
import NotFoundGraphic from "../assests/notFound";

const SWIPE_THRESHOLD_PX = 95;
const SWIPE_VELOCITY_THRESHOLD = 0.45; // px/ms

/**
 * Wraps a queue row with horizontal swipe-left / swipe-right to remove.
 * Uses direct DOM transforms for 60fps feedback and avoids conflicting with
 * vertical scroll or @hello-pangea/dnd drag handles.
 */
const SwipeableQueueItem = memo(({ isDragging, onRemove, children }) => {
  const foregroundRef = useRef(null);
  const removeTimerRef = useRef(null);

  const gestureRef = useRef({
    active: false,
    axis: null, // "x" | "y" | null
    startX: 0,
    startY: 0,
    startTime: 0,
    lastDeltaX: 0,
  });

  useEffect(() => {
    return () => {
      if (removeTimerRef.current) clearTimeout(removeTimerRef.current);
    };
  }, []);

  const onTouchStart = useCallback(
    (e) => {
      if (isDragging || e.touches.length !== 1) return;

      // Do not hijack touches starting on the drag handle or play/pause button
      if (e.target?.closest?.('[data-no-swipe="true"]')) return;

      const touch = e.touches[0];
      gestureRef.current = {
        active: true,
        axis: null,
        startX: touch.clientX,
        startY: touch.clientY,
        startTime: Date.now(),
        lastDeltaX: 0,
      };

      if (foregroundRef.current) {
        foregroundRef.current.style.transition = "none";
      }
    },
    [isDragging]
  );

  const onTouchMove = useCallback((e) => {
    const g = gestureRef.current;
    const el = foregroundRef.current;
    if (!g.active || g.axis === "y" || !el || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const dx = touch.clientX - g.startX;
    const dy = touch.clientY - g.startY;

    // Lock axis after 10px of movement so vertical scrolling stays uninterrupted
    if (!g.axis) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dy) >= Math.abs(dx)) {
        g.axis = "y";
        return;
      }
      g.axis = "x";
    }

    g.lastDeltaX = dx;
    el.style.transform = `translate3d(${dx}px, 0, 0)`;
  }, []);

  const finishSwipe = useCallback(
    (canceled = false) => {
      const g = gestureRef.current;
      const el = foregroundRef.current;

      if (!g.active || g.axis !== "x" || !el) {
        g.active = false;
        g.axis = null;
        g.lastDeltaX = 0;
        return;
      }

      const elapsed = Math.max(Date.now() - g.startTime, 1);
      const velocity = Math.abs(g.lastDeltaX) / elapsed;
      const dynamicThreshold = Math.min(SWIPE_THRESHOLD_PX, el.offsetWidth * 0.32);

      const shouldRemove =
        !canceled &&
        (Math.abs(g.lastDeltaX) >= dynamicThreshold ||
          (Math.abs(g.lastDeltaX) >= 40 && velocity > SWIPE_VELOCITY_THRESHOLD));

      if (shouldRemove) {
        const direction = g.lastDeltaX > 0 ? 1 : -1;
        el.style.transition = "transform 180ms cubic-bezier(0.32, 0.72, 0, 1), opacity 180ms ease";
        el.style.transform = `translate3d(${direction * 100}%, 0, 0)`;
        el.style.opacity = "0";

        removeTimerRef.current = setTimeout(() => {
          removeTimerRef.current = null;
          onRemove();
        }, 170);
      } else {
        // Snap back cleanly
        el.style.transition = "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)";
        el.style.transform = "translate3d(0, 0, 0)";
      }

      g.active = false;
      g.axis = null;
      g.lastDeltaX = 0;
    },
    [onRemove]
  );

  return (
    <div className="relative overflow-hidden rounded-md mb-4">
      {/* Red delete backdrop revealed on swipe left or right */}
      <div className="absolute inset-0 bg-red-600/90 flex items-center justify-between px-4 rounded-md pointer-events-none">
        <div className="flex items-center gap-1.5 text-white text-xs font-medium">
          <IoTrashOutline size={18} />
          <span>Remove</span>
        </div>
        <div className="flex items-center gap-1.5 text-white text-xs font-medium">
          <span>Remove</span>
          <IoTrashOutline size={18} />
        </div>
      </div>

      {/* Foreground swipeable row */}
      <div
        ref={foregroundRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={() => finishSwipe(false)}
        onTouchCancel={() => finishSwipe(true)}
        className={`relative bg-zinc-900 rounded-md touch-pan-y will-change-transform ${
          isDragging ? "bg-zinc-800 shadow-xl z-50 p-2 -mx-2" : ""
        }`}
      >
        {children}
      </div>
    </div>
  );
});
SwipeableQueueItem.displayName = "SwipeableQueueItem";

const QueueDrawer = ({ handlePlay, handlePause }) => {
  const [isOpen, setIsOpen] = useState(false);
  const {
    setSongsList,
    songsList,
    currentPlaying,
    isPause,
    playerMode,
    setVideoIds,
    setCurrentPlaying,
  } = useStateContext();

  const roomCode = sessionStorage.getItem("roomCode") || "";
  const lastValidIndexRef = useRef(0);

  useEffect(() => {
    const fetchRoomData = async () => {
      if (playerMode === PLAYER_MODE.SOLO) {
        try {
          const savedQueue = localStorage.getItem(localStorage_soloQueue);
          const parsedQueue =
            savedQueue && savedQueue !== "undefined"
              ? JSON.parse(savedQueue)
              : [];
          const localQueue = Array.isArray(parsedQueue) ? parsedQueue : [];
          setSongsList(localQueue);
        } catch (error) {
          console.error("Failed to parse solo queue from local storage:", error);
          setSongsList([]);
        }
      } else {
        if (!roomCode) return;
        try {
          const docRef = doc(db, "room", roomCode);
          const snapshot = await getDoc(docRef);

          if (snapshot.exists()) {
            const data = snapshot.data();
            setSongsList(Array.isArray(data?.currentSong) ? data.currentSong : []);
          }
        } catch (error) {
          console.error("Error fetching songs:", error);
          setSongsList([]);
        }
      }
    };

    fetchRoomData();
  }, [roomCode, playerMode, currentPlaying?.id, currentPlaying?.queueIndex, isOpen, setSongsList]);

  const handleOpen = () => {
    setIsOpen((prev) => !prev);
  };

  // Resolve the exact playing index without snapping back to an earlier duplicate
  const validCurrentIndex = useMemo(() => {
    if (!Array.isArray(songsList) || songsList.length === 0) return 0;

    const explicitIdx = currentPlaying?.queueIndex;
    if (
      typeof explicitIdx === "number" &&
      explicitIdx >= 0 &&
      explicitIdx < songsList.length &&
      songsList[explicitIdx]?.id === currentPlaying?.id
    ) {
      return explicitIdx;
    }

    if (!currentPlaying?.id) return 0;

    const startFrom = Math.min(lastValidIndexRef.current, songsList.length - 1);
    for (let i = Math.max(0, startFrom); i < songsList.length; i++) {
      if (songsList[i]?.id === currentPlaying.id) {
        return i;
      }
    }

    const fallbackIdx = songsList.findIndex((s) => s?.id === currentPlaying.id);
    return fallbackIdx !== -1 ? fallbackIdx : 0;
  }, [songsList, currentPlaying?.id, currentPlaying?.queueIndex]);

  useEffect(() => {
    lastValidIndexRef.current = validCurrentIndex;
  }, [validCurrentIndex]);

  // Slice the list to hide previously played songs from the UI
  const visibleSongs = useMemo(
    () => (Array.isArray(songsList) ? songsList.slice(validCurrentIndex) : []),
    [songsList, validCurrentIndex]
  );

  /**
   * Persists queue + currentPlaying changes to localStorage (Solo) or Firestore (Jam).
   */
  const persistQueueUpdate = useCallback(
    async (nextQueue, nextCurrentPlaying) => {
      try {
        const isSolo = playerMode === PLAYER_MODE.SOLO;
        if (isSolo) {
          localStorage.setItem(localStorage_soloQueue, JSON.stringify(nextQueue));
          if (nextCurrentPlaying) {
            localStorage.setItem(
              localStorage_currentPlaying,
              JSON.stringify(nextCurrentPlaying)
            );
          } else {
            localStorage.removeItem(localStorage_currentPlaying);
          }
        } else if (roomCode) {
          await updateDoc(doc(db, "room", roomCode), {
            currentSong: nextQueue,
            currentPlaying: nextCurrentPlaying,
          });
        }
      } catch (err) {
        console.error("Failed to sync queue update:", err);
      }
    },
    [playerMode, roomCode]
  );

  /**
   * Removes a song at its absolute index in songsList and keeps queueIndex aligned.
   */
  const handleRemoveSong = useCallback(
    async (absoluteIndex) => {
      if (!Array.isArray(songsList) || absoluteIndex < 0 || absoluteIndex >= songsList.length) {
        return;
      }

      const updatedQueue = Array.from(songsList);
      updatedQueue.splice(absoluteIndex, 1);

      let nextPlayingIndex = validCurrentIndex;
      let updatedCurrentPlaying = currentPlaying;

      if (updatedQueue.length === 0) {
        nextPlayingIndex = 0;
        updatedCurrentPlaying = null;
      } else if (absoluteIndex === validCurrentIndex) {
        // Removed the currently playing track -> play the next track (or clamp to last)
        nextPlayingIndex = Math.min(validCurrentIndex, updatedQueue.length - 1);
        updatedCurrentPlaying = {
          ...updatedQueue[nextPlayingIndex],
          queueIndex: nextPlayingIndex,
        };
      } else if (absoluteIndex < validCurrentIndex) {
        nextPlayingIndex = validCurrentIndex - 1;
        updatedCurrentPlaying = {
          ...currentPlaying,
          queueIndex: nextPlayingIndex,
        };
      } else {
        updatedCurrentPlaying = {
          ...currentPlaying,
          queueIndex: validCurrentIndex,
        };
      }

      lastValidIndexRef.current = nextPlayingIndex;
      setVideoIds(updatedQueue);
      setSongsList(updatedQueue);
      setCurrentPlaying(updatedCurrentPlaying);

      await persistQueueUpdate(updatedQueue, updatedCurrentPlaying);
    },
    [
      songsList,
      validCurrentIndex,
      currentPlaying,
      setVideoIds,
      setSongsList,
      setCurrentPlaying,
      persistQueueUpdate,
    ]
  );

  const handleDragEnd = async (result) => {
    if (!result.destination) return;

    const sourceIndex = result.source.index;
    const destinationIndex = result.destination.index;

    if (destinationIndex === sourceIndex) return;

    const absoluteSourceIndex = validCurrentIndex + sourceIndex;
    const absoluteDestinationIndex = validCurrentIndex + destinationIndex;

    const reorderedQueue = Array.from(songsList);
    const [movedItem] = reorderedQueue.splice(absoluteSourceIndex, 1);
    reorderedQueue.splice(absoluteDestinationIndex, 0, movedItem);

    let newPlayingIndex = validCurrentIndex;

    if (absoluteSourceIndex === newPlayingIndex) {
      newPlayingIndex = absoluteDestinationIndex;
    } else if (
      absoluteSourceIndex < newPlayingIndex &&
      absoluteDestinationIndex >= newPlayingIndex
    ) {
      newPlayingIndex -= 1;
    } else if (
      absoluteSourceIndex > newPlayingIndex &&
      absoluteDestinationIndex <= newPlayingIndex
    ) {
      newPlayingIndex += 1;
    }

    const updatedCurrentPlaying = {
      ...currentPlaying,
      queueIndex: newPlayingIndex,
    };

    lastValidIndexRef.current = newPlayingIndex;
    setVideoIds(reorderedQueue);
    setSongsList(reorderedQueue);
    setCurrentPlaying(updatedCurrentPlaying);

    await persistQueueUpdate(reorderedQueue, updatedCurrentPlaying);
  };

  return (
    <React.Fragment>
      <HiOutlineQueueList
        size={20}
        cursor={"pointer"}
        className="text-white hover:text-slate-400"
        onClick={handleOpen}
      />
      <Offcanvas
        className={`!bg-zinc-900 !text-slate-200 !h-[50%] !max-w-screen-sm ${
          isOpen ? "!animate-drawer" : "!animate-slide-down"
        }`}
        direction="bottom"
        toggle={handleOpen}
        isOpen={isOpen}
        unmountOnClose={true}
        style={{
          fontFamily: fontFamily,
          borderTopLeftRadius: "14px",
          borderTopRightRadius: "14px",
        }}
      >
        <div
          className="border-1 border-gray-500 p-[1px] bg-gray-500 w-8 rounded-full mx-auto mt-3 cursor-pointer"
          onClick={handleOpen}
        />
        <OffcanvasHeader>
          <h6 className="font-bold">Queue</h6>
          <p className="text-gray-500 text-sm">Upcoming Tracks</p>
        </OffcanvasHeader>
        <OffcanvasBody className="-mt-7">
          <DragDropContext onDragEnd={handleDragEnd}>
            <Droppable droppableId="playlist-droppable">
              {(provided) => (
                <div
                  {...provided.droppableProps}
                  ref={provided.innerRef}
                  className="w-full"
                >
                  {visibleSongs.length > 0 ? (
                    visibleSongs.map((song, i) => {
                      const absoluteIndex = validCurrentIndex + i;
                      const isExactlyThisSong =
                        absoluteIndex === validCurrentIndex &&
                        currentPlaying?.id === song.id;

                      return (
                        <Draggable
                          key={`${song.id || "fallback"}-${absoluteIndex}`}
                          draggableId={`${song.id || "fallback"}-${absoluteIndex}`}
                          index={i}
                        >
                          {(provided, snapshot) => (
                            <div
                              ref={provided.innerRef}
                              {...provided.draggableProps}
                            >
                              <SwipeableQueueItem
                                isDragging={snapshot.isDragging}
                                onRemove={() => handleRemoveSong(absoluteIndex)}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex flex-row gap-2 flex-1 min-w-0">
                                    <img
                                      src={song.image || ""}
                                      alt="thumbnail"
                                      referrerPolicy="no-referrer"
                                      className="h-12 w-14 rounded-sm object-cover shrink-0"
                                    />
                                    <span className="flex items-start gap-2 flex-1 min-w-0">
                                      {isExactlyThisSong ? (
                                        !isPause ? (
                                          <div className="sound-bars shrink-0 mt-1">
                                            <div className="bar bar1"></div>
                                            <div className="bar bar2"></div>
                                            <div className="bar bar3"></div>
                                          </div>
                                        ) : (
                                          <div className="text-slate-200 text-lg shrink-0 mt-[-4px]">
                                            ...
                                          </div>
                                        )
                                      ) : null}

                                      <div className="flex-1 min-w-0">
                                        <div className="line-clamp-1 text-sm font-medium">
                                          {song.title || "Song name"}
                                        </div>
                                        <p className="flex items-center gap-1 text-xs text-gray-500 mt-1 truncate">
                                          {playerMode === PLAYER_MODE.JAM
                                            ? song.playedBy
                                            : song?.channelName}
                                        </p>
                                      </div>
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-3 shrink-0">
                                    {isExactlyThisSong && (
                                      <div
                                        data-no-swipe="true"
                                        className="bg-slate-200 rounded-full p-2 cursor-pointer hover:bg-white transition-colors"
                                        onClick={isPause ? handlePlay : handlePause}
                                      >
                                        {isPause ? (
                                          <IoPlay
                                            size={16}
                                            color="black"
                                            className="ml-0.5"
                                          />
                                        ) : (
                                          <IoPause size={16} color="black" />
                                        )}
                                      </div>
                                    )}

                                    <div
                                      {...provided.dragHandleProps}
                                      data-no-swipe="true"
                                      className="cursor-grab active:cursor-grabbing text-gray-500 hover:text-white p-1"
                                    >
                                      <HiOutlineMenuAlt4 size={22} />
                                    </div>
                                  </div>
                                </div>
                              </SwipeableQueueItem>
                            </div>
                          )}
                        </Draggable>
                      );
                    })
                  ) : (
                    <p className="text-zinc-500 mx-auto text-center text-sm pt-4">
                      <NotFoundGraphic className={"h-40 w-40 mx-auto"} />
                      No song played yet!
                    </p>
                  )}
                  {provided.placeholder}
                </div>
              )}
            </Droppable>
          </DragDropContext>
        </OffcanvasBody>
      </Offcanvas>
    </React.Fragment>
  );
};

export default QueueDrawer;