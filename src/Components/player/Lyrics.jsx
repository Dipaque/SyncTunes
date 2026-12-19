import React, { useState, useEffect, useRef, useCallback, memo } from 'react';
import apiClient from '../../service/apiClient';
import { useStateContext } from '../../Context/ContextProvider';
import { IoMusicalNotesOutline } from 'react-icons/io5';
import { CgTranscript } from 'react-icons/cg';

/**
 * O(log n) binary search for the active lyric line given playback time in ms.
 */
const findActiveLineIndex = (lines, timeMs) => {
  let low = 0;
  let high = lines.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lines[mid].startTime <= timeMs) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  if (result !== -1 && lines[result].endTime != null && timeMs >= lines[result].endTime) {
    return -1;
  }

  return result;
};

/**
 * Memoized single lyric line.
 * Custom comparator prevents re-renders from the inline lineRef callback.
 */
const LyricLine = memo(
  ({ line, isActive, isPast, onSeek, lineRef }) => {
    const isInstrumental = line.text.trim() === '♪';

    return (
      <button
        ref={lineRef}
        type="button"
        onClick={() => onSeek(line.startTime)}
        className={[
          'w-full text-center px-3 py-2 rounded-lg transition-all duration-300 cursor-pointer',
          'focus:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400',
          isActive
            ? 'text-white font-bold text-lg scale-[1.03] bg-white/5'
            : isPast
              ? 'text-zinc-500 font-medium text-base hover:text-zinc-300'
              : 'text-zinc-400 font-medium text-base hover:text-zinc-200',
        ].join(' ')}
        aria-current={isActive ? 'true' : undefined}
      >
        {isInstrumental ? (
          <span className="inline-flex items-center justify-center gap-1.5 opacity-80">
            <IoMusicalNotesOutline className={isActive ? 'animate-bounce' : ''} size={18} />
            <IoMusicalNotesOutline className={isActive ? 'animate-pulse' : ''} size={14} />
            <IoMusicalNotesOutline className={isActive ? 'animate-bounce' : ''} size={18} />
          </span>
        ) : (
          line.text
        )}
      </button>
    );
  },
  (prev, next) =>
    prev.line === next.line &&
    prev.isActive === next.isActive &&
    prev.isPast === next.isPast &&
    prev.onSeek === next.onSeek
);

LyricLine.displayName = 'LyricLine';

const Lyrics = () => {
  const { currentPlaying, onReady, isPause, setCurrentTime } = useStateContext();

  const [lyrics, setLyrics] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef(null);
  const lineRefs = useRef([]);
  const isUserScrollingRef = useRef(false);
  const scrollTimeoutRef = useRef(null);

  const isTimedLyrics = Array.isArray(lyrics);

  // 1. Fetch lyrics with AbortController
  useEffect(() => {
    const trackId = currentPlaying?.id;
    if (!trackId) {
      setLyrics(null);
      setActiveIndex(-1);
      setError(null);
      return;
    }

    const controller = new AbortController();

    const fetchLyrics = async () => {
      setIsLoading(true);
      setError(null);
      setActiveIndex(-1);

      try {
        const { data } = await apiClient.get(`/music/lyrics/${trackId}`, {
          signal: controller.signal,
        });

        if (Array.isArray(data) && data.length > 0) {
          const sorted = [...data].sort((a, b) => a.startTime - b.startTime);
          setLyrics(sorted);
        } else if (typeof data === 'string' && data.trim().length > 0) {
          setLyrics(data);
        } else {
          setLyrics(null);
          setError('No lyrics available for this track.');
        }
      } catch (err) {
        if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') return;
        console.error('Lyrics fetch error:', err);
        setLyrics(null);
        setError('Could not load lyrics. They might not be available.');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    fetchLyrics();

    return () => controller.abort();
  }, [currentPlaying?.id]);

  // 2. Sync active line by polling the YouTube player (onReady)
  useEffect(() => {
    if (!isTimedLyrics || !onReady || typeof onReady.getCurrentTime !== 'function') return;

    const syncActiveLine = () => {
      try {
        if (!onReady.getIframe?.()) return;
        const timeSec = onReady.getCurrentTime();
        if (typeof timeSec !== 'number' || Number.isNaN(timeSec)) return;

        const nextIndex = findActiveLineIndex(lyrics, timeSec * 1000);
        setActiveIndex((prev) => (prev === nextIndex ? prev : nextIndex));
      } catch {
        // Ignore if YouTube iframe is temporarily unmounted during track switches
      }
    };

    // Sync immediately on mount, resume, or track change
    syncActiveLine();

    if (isPause) return;

    const intervalId = setInterval(syncActiveLine, 200);
    return () => clearInterval(intervalId);
  }, [isTimedLyrics, lyrics, onReady, isPause]);

  // 3. Auto-scroll active line to center of the container
  useEffect(() => {
    if (!isTimedLyrics || activeIndex < 0 || isUserScrollingRef.current) return;

    const container = containerRef.current;
    const activeEl = lineRefs.current[activeIndex];
    if (!container || !activeEl) return;

    const targetTop =
      activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;

    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  }, [activeIndex, isTimedLyrics]);

  // 4. Pause auto-scroll briefly while user manually scrolls
  const handleUserScroll = useCallback(() => {
    isUserScrollingRef.current = true;
    clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => {
      isUserScrollingRef.current = false;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => clearTimeout(scrollTimeoutRef.current);
  }, []);

  // 5. Click-to-seek using YouTube player API
  const handleSeek = useCallback(
    (startTimeMs) => {
      if (typeof startTimeMs !== 'number') return;

      const seekToSec = startTimeMs / 1000;
      try {
        if (onReady && typeof onReady.seekTo === 'function' && onReady.getIframe?.()) {
          onReady.seekTo(seekToSec, true);
          setCurrentTime(seekToSec);
        }
      } catch (err) {
        console.warn('Ignored lyrics seek: YouTube player not ready.', err);
      }

      if (isTimedLyrics) {
        setActiveIndex(findActiveLineIndex(lyrics, startTimeMs));
      }
      isUserScrollingRef.current = false;
    },
    [onReady, setCurrentTime, isTimedLyrics, lyrics]
  );

  useEffect(() => {
    lineRefs.current = [];
  }, [lyrics]);

  if (!currentPlaying?.id) return null;

  return (
    <div className="w-full max-w-screen-sm mx-auto px-3 mb-20">
      <div className="bg-zinc-800/50 rounded-2xl p-6 backdrop-blur-sm">
        {/* Header */}
        <div className="flex items-center gap-2 mb-4">
          <CgTranscript size={20} color="white" />
          <h3 className="text-white font-bold text-lg m-0">Lyrics</h3>
        </div>

        {/* Scrollable Content Area */}
        <div
          ref={containerRef}
          onWheel={handleUserScroll}
          onTouchMove={handleUserScroll}
          className="relative min-h-[200px] max-h-[500px] overflow-y-auto pr-2 custom-scrollbar"
        >
          {isLoading && (
            <div className="flex flex-col gap-3 animate-pulse pt-4">
              <div className="h-4 bg-zinc-700 rounded w-3/4 mx-auto" />
              <div className="h-4 bg-zinc-700 rounded w-2/4 mx-auto" />
              <div className="h-4 bg-zinc-700 rounded w-5/6 mx-auto" />
              <div className="h-4 bg-zinc-700 rounded w-1/2 mx-auto mt-4" />
              <div className="h-4 bg-zinc-700 rounded w-3/4 mx-auto" />
            </div>
          )}

          {!isLoading && error && (
            <div className="flex flex-col items-center justify-center h-full text-zinc-500 pt-10 pb-10">
              <p className="text-sm">{error}</p>
            </div>
          )}

          {!isLoading && !error && isTimedLyrics && (
            <div className="flex flex-col gap-1 py-8">
              {lyrics.map((line, index) => (
                <LyricLine
                  key={`${line.startTime}-${index}`}
                  line={line}
                  isActive={index === activeIndex}
                  isPast={activeIndex !== -1 && index < activeIndex}
                  onSeek={handleSeek}
                  lineRef={(el) => {
                    lineRefs.current[index] = el;
                  }}
                />
              ))}
            </div>
          )}

          {!isLoading && !error && !isTimedLyrics && lyrics && (
            <div className="text-zinc-300 text-base leading-relaxed text-center font-medium">
              <p style={{ whiteSpace: 'pre-wrap' }}>{lyrics}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Lyrics;