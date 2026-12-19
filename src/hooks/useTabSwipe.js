import { useRef, useEffect, useCallback } from "react";

/**
 * Adds mobile swipe-to-switch-tab behavior with axis locking,
 * carousel conflict protection, and zero React re-renders during drag.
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

  const gestureRef = useRef({
    active: false,
    ignored: false,
    axis: null, // "x" | "y" | null
    startX: 0,
    startY: 0,
    startTime: 0,
    lastDeltaX: 0,
  });

  // Run a lightweight GPU slide-in animation whenever the active tab changes
  useEffect(() => {
    const nextIndex = tabs.indexOf(activeTab);
    const prevIndex = prevTabIndexRef.current;
    prevTabIndexRef.current = nextIndex;

    const el = containerRef.current;
    if (!el || prevIndex === -1 || nextIndex === -1 || prevIndex === nextIndex) {
      return;
    }

    const fromX = nextIndex > prevIndex ? 32 : -32;
    el.animate(
      [
        { transform: `translate3d(${fromX}px, 0, 0)`, opacity: 0.65 },
        { transform: "translate3d(0, 0, 0)", opacity: 1 },
      ],
      {
        duration: 220,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      }
    );
  }, [activeTab, tabs]);

  const onTouchStart = useCallback((e) => {
    if (e.touches.length !== 1) return;

    // Ignore gestures starting inside horizontal carousels (albums, singles, similar artists)
    const insideCarousel = Boolean(
      e.target?.closest?.('[data-no-tab-swipe="true"]')
    );

    const touch = e.touches[0];
    gestureRef.current = {
      active: !insideCarousel,
      ignored: insideCarousel,
      axis: null,
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      lastDeltaX: 0,
    };

    if (!insideCarousel && containerRef.current) {
      containerRef.current.style.transition = "none";
    }
  }, []);

  const onTouchMove = useCallback(
    (e) => {
      const g = gestureRef.current;
      if (!g.active || g.ignored || g.axis === "y" || e.touches.length !== 1) {
        return;
      }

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

      const currentIndex = tabs.indexOf(activeTab);
      const isAtEdge =
        (currentIndex === 0 && dx > 0) ||
        (currentIndex === tabs.length - 1 && dx < 0);

      // Subtle rubber-band drag feedback without exposing empty space
      const damping = isAtEdge ? 0.18 : 0.4;
      const clampedOffset = Math.max(-100, Math.min(100, dx * damping));

      if (containerRef.current) {
        containerRef.current.style.transform = `translate3d(${clampedOffset}px, 0, 0)`;
      }
    },
    [activeTab, tabs]
  );

  const finishGesture = useCallback(
    (canceled = false) => {
      const g = gestureRef.current;
      if (!g.active) return;

      const el = containerRef.current;
      if (el) {
        el.style.transition = "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
        el.style.transform = "translate3d(0, 0, 0)";
      }

      if (!canceled && g.axis === "x") {
        const elapsed = Math.max(Date.now() - g.startTime, 1);
        const velocity = Math.abs(g.lastDeltaX) / elapsed; // px/ms
        const passedThreshold =
          Math.abs(g.lastDeltaX) >= threshold ||
          (Math.abs(g.lastDeltaX) >= 30 && velocity > 0.35);

        if (passedThreshold) {
          const currentIndex = tabs.indexOf(activeTab);
          const nextIndex =
            g.lastDeltaX < 0 ? currentIndex + 1 : currentIndex - 1;

          if (nextIndex >= 0 && nextIndex < tabs.length) {
            onTabChange(tabs[nextIndex]);
          }
        }
      }

      g.active = false;
      g.axis = null;
      g.lastDeltaX = 0;
    },
    [activeTab, tabs, onTabChange, threshold]
  );

  return {
    containerRef,
    swipeHandlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd: () => finishGesture(false),
      onTouchCancel: () => finishGesture(true),
    },
  };
};