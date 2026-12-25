import { useRef, useEffect, useCallback, useMemo } from "react";

const AXIS_LOCK_PX = 10;
const VELOCITY_THRESHOLD = 0.35; // px/ms
const MIN_FLICK_PX = 28;

/**
 * Adds mobile swipe-to-switch-tab behavior with axis locking,
 * carousel conflict protection, and zero React re-renders during drag.
 *
 * Drop-in compatible with ArtistView and Library.
 *
 * @param {Object} params
 * @param {string[]} params.tabs - Ordered list of tab IDs (e.g. ["overview", "songs", "albums"])
 * @param {string} params.activeTab - Currently active tab ID
 * @param {(tabId: string) => void} params.onTabChange - Callback to update the active tab
 * @param {number} [params.threshold=60] - Minimum horizontal px to trigger a tab switch
 */
export const useTabSwipe = ({
  tabs,
  activeTab,
  onTabChange,
  threshold = 60,
}) => {
  const containerRef = useRef(null);
  const prevTabIndexRef = useRef(tabs.indexOf(activeTab));
  const rafRef = useRef(null);
  const activeAnimRef = useRef(null);

  // Keep latest props in refs so touch handlers stay referentially stable
  const latestRef = useRef({ tabs, activeTab, onTabChange, threshold });
  latestRef.current = { tabs, activeTab, onTabChange, threshold };

  const gestureRef = useRef({
    active: false,
    axis: null, // "x" | "y" | null
    startX: 0,
    startY: 0,
    startTime: 0,
    lastDeltaX: 0,
  });

  // Clean up any pending animation frame on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      activeAnimRef.current?.cancel?.();
    };
  }, []);

  // Run a lightweight GPU slide-in animation whenever the active tab changes
  useEffect(() => {
    const nextIndex = tabs.indexOf(activeTab);
    const prevIndex = prevTabIndexRef.current;
    prevTabIndexRef.current = nextIndex;

    const el = containerRef.current;
    if (!el || prevIndex === -1 || nextIndex === -1 || prevIndex === nextIndex) {
      return;
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    if (prefersReducedMotion || typeof el.animate !== "function") return;

    activeAnimRef.current?.cancel?.();

    const fromX = nextIndex > prevIndex ? 36 : -36;
    activeAnimRef.current = el.animate(
      [
        { transform: `translate3d(${fromX}px, 0, 0)`, opacity: 0.7 },
        { transform: "translate3d(0, 0, 0)", opacity: 1 },
      ],
      {
        duration: 210,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      }
    );
  }, [activeTab, tabs]);

  const onTouchStart = useCallback((e) => {
    if (e.touches.length !== 1) return;

    // Ignore gestures starting inside horizontal carousels or scrollable tab pills
    if (e.target?.closest?.('[data-no-tab-swipe="true"]')) {
      gestureRef.current.active = false;
      return;
    }

    const touch = e.touches[0];
    gestureRef.current = {
      active: true,
      axis: null,
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: performance.now(),
      lastDeltaX: 0,
    };

    activeAnimRef.current?.cancel?.();

    if (containerRef.current) {
      containerRef.current.style.transition = "none";
    }
  }, []);

  const onTouchMove = useCallback((e) => {
    const g = gestureRef.current;
    if (!g.active || g.axis === "y" || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const dx = touch.clientX - g.startX;
    const dy = touch.clientY - g.startY;

    // Lock axis after 10px; bias slightly toward vertical so diagonal scrolling stays natural
    if (!g.axis) {
      if (Math.abs(dx) < AXIS_LOCK_PX && Math.abs(dy) < AXIS_LOCK_PX) return;
      if (Math.abs(dy) * 1.15 >= Math.abs(dx)) {
        g.axis = "y";
        return;
      }
      g.axis = "x";
    }

    g.lastDeltaX = dx;

    const { tabs: currentTabs, activeTab: currentTab } = latestRef.current;
    const currentIndex = currentTabs.indexOf(currentTab);
    const isAtEdge =
      (currentIndex === 0 && dx > 0) ||
      (currentIndex === currentTabs.length - 1 && dx < 0);

    // Progressive rubber-band curve (no abrupt clamp wall)
    const resistance = isAtEdge ? 0.2 : 0.55;
    const maxOffset = isAtEdge ? 48 : 110;
    const absScaled = Math.abs(dx) * resistance;
    const smoothOffset =
      Math.sign(dx) * ((maxOffset * absScaled) / (maxOffset + absScaled));

    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      if (containerRef.current) {
        containerRef.current.style.transform = `translate3d(${smoothOffset}px, 0, 0)`;
      }
    });
  }, []);

  const finishGesture = useCallback((canceled = false) => {
    const g = gestureRef.current;
    if (!g.active) return;

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const {
      tabs: currentTabs,
      activeTab: currentTab,
      onTabChange: triggerTabChange,
      threshold: minDistance,
    } = latestRef.current;

    let nextTab = null;

    if (!canceled && g.axis === "x") {
      const elapsed = Math.max(performance.now() - g.startTime, 1);
      const velocity = Math.abs(g.lastDeltaX) / elapsed;
      const passedThreshold =
        Math.abs(g.lastDeltaX) >= minDistance ||
        (Math.abs(g.lastDeltaX) >= MIN_FLICK_PX && velocity > VELOCITY_THRESHOLD);

      if (passedThreshold) {
        const currentIndex = currentTabs.indexOf(currentTab);
        const nextIndex =
          g.lastDeltaX < 0 ? currentIndex + 1 : currentIndex - 1;

        if (nextIndex >= 0 && nextIndex < currentTabs.length) {
          nextTab = currentTabs[nextIndex];
        }
      }
    }

    const el = containerRef.current;
    if (el) {
      if (nextTab) {
        // Hand off cleanly to the WAAPI slide-in without a competing CSS snap-back
        el.style.transition = "none";
        el.style.transform = "";
      } else {
        el.style.transition = "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)";
        el.style.transform = "translate3d(0, 0, 0)";
      }
    }

    g.active = false;
    g.axis = null;
    g.lastDeltaX = 0;

    if (nextTab) {
      triggerTabChange(nextTab);
    }
  }, []);

  const onTouchEnd = useCallback(() => finishGesture(false), [finishGesture]);
  const onTouchCancel = useCallback(() => finishGesture(true), [finishGesture]);

  const swipeHandlers = useMemo(
    () => ({
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel,
    }),
    [onTouchStart, onTouchMove, onTouchEnd, onTouchCancel]
  );

  return {
    containerRef,
    swipeHandlers,
  };
};