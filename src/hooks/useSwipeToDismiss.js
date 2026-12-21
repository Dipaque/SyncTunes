import { useRef, useEffect, useCallback } from 'react';

/**
 * Adds native Spotify-style swipe-down-to-dismiss to a bottom Offcanvas/drawer.
 * Zero React re-renders during drag; respects scrollable inner containers.
 *
 * @param {Object} params
 * @param {boolean} params.isOpen - Whether the drawer is currently open
 * @param {() => void} params.onClose - Callback to close the drawer (e.g. toggle)
 * @param {number} [params.threshold=100] - Minimum px downward drag to dismiss
 */
export const useSwipeToDismiss = ({ isOpen, onClose, threshold = 100 }) => {
  const sheetRef = useRef(null);
  const closeTimerRef = useRef(null);

  const gestureRef = useRef({
    active: false,
    dragging: false,
    startX: 0,
    startY: 0,
    startTime: 0,
    lastDeltaY: 0,
  });

  // Reset inline styles whenever the drawer opens & clean up timers on unmount
  useEffect(() => {
    const el = sheetRef.current;
    if (isOpen && el) {
      el.style.transition = '';
      el.style.transform = '';
      el.style.animation = '';
    }
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, [isOpen]);

  /**
   * Walks up from the touch target to check if a scrollable container inside
   * the drawer is currently scrolled down (scrollTop > 0).
   */
  const isInsideScrolledContent = (target, boundaryEl) => {
    let node = target;
    while (node && node !== boundaryEl) {
      const style = window.getComputedStyle(node);
      const isScrollable =
        (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
        node.scrollHeight > node.clientHeight;

      if (isScrollable && node.scrollTop > 0) {
        return true;
      }
      node = node.parentElement;
    }
    return false;
  };

  const onTouchStart = useCallback((e) => {
    if (e.touches.length !== 1) return;

    const el = sheetRef.current;
    if (!el) return;

    // Don't hijack scroll if the user is mid-list inside OffcanvasBody
    if (isInsideScrolledContent(e.target, el)) {
      gestureRef.current.active = false;
      return;
    }

    const touch = e.touches[0];
    gestureRef.current = {
      active: true,
      dragging: false,
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      lastDeltaY: 0,
    };
  }, []);

  const onTouchMove = useCallback((e) => {
    const g = gestureRef.current;
    const el = sheetRef.current;
    if (!g.active || !el || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const dx = touch.clientX - g.startX;
    const dy = touch.clientY - g.startY;

    // Lock direction after 8px of movement
    if (!g.dragging) {
      if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;

      // Cancel gesture if swiping upward or horizontally
      if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) {
        g.active = false;
        return;
      }

      g.dragging = true;
      // Clear Tailwind slide-in animation so inline transform tracks the finger 1:1
      el.style.animation = 'none';
      el.style.transition = 'none';
    }

    const offsetY = Math.max(0, dy);
    g.lastDeltaY = offsetY;
    el.style.transform = `translate3d(0, ${offsetY}px, 0)`;
  }, []);

  const finishGesture = useCallback(
    (canceled = false) => {
      const g = gestureRef.current;
      const el = sheetRef.current;

      if (!g.active || !g.dragging || !el) {
        g.active = false;
        g.dragging = false;
        return;
      }

      const elapsed = Math.max(Date.now() - g.startTime, 1);
      const velocity = g.lastDeltaY / elapsed; // px per ms
      const dynamicThreshold = Math.min(threshold, el.offsetHeight * 0.28);

      const shouldDismiss =
        !canceled &&
        (g.lastDeltaY >= dynamicThreshold ||
          (g.lastDeltaY >= 35 && velocity > 0.45));

      if (shouldDismiss) {
        // Animate smoothly off-screen, then trigger Reactstrap close
        el.style.transition = 'transform 180ms cubic-bezier(0.32, 0.72, 0, 1)';
        el.style.transform = 'translate3d(0, 100%, 0)';

        closeTimerRef.current = setTimeout(() => {
          closeTimerRef.current = null;
          onClose?.();
        }, 170);
      } else {
        // Spring back cleanly to open position
        el.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = 'translate3d(0, 0, 0)';
      }

      g.active = false;
      g.dragging = false;
      g.lastDeltaY = 0;
    },
    [onClose, threshold]
  );

  return {
    sheetRef,
    swipeHandlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd: () => finishGesture(false),
      onTouchCancel: () => finishGesture(true),
    },
  };
};