import { useEffect, useMemo, useRef, useState } from 'react';
import { PAGE_SIZE, LOAD_MORE_DELAY_MS } from '../utils/library.utils';

/**
 * Progressively reveals items in chunks as the sentinel enters the viewport.
 */
export const useIncrementalList = ({
  items,
  resetDeps,
  disabled = false,
  pageSize = PAGE_SIZE,
}) => {
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const loadMoreRef = useRef(null);

  const hasMore = visibleCount < items.length;

  // Reset window when tab, search query, or sort changes
  useEffect(() => {
    setVisibleCount(pageSize);
    setIsLoadingMore(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...resetDeps, pageSize]);

  // Observe sentinel -> trigger load
  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasMore || disabled || isLoadingMore) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsLoadingMore(true);
        }
      },
      { rootMargin: '150px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, disabled, isLoadingMore, visibleCount]);

  // Append next batch cleanly without observer cleanup cancelling the timer
  useEffect(() => {
    if (!isLoadingMore) return;

    const timer = setTimeout(() => {
      setVisibleCount((prev) => prev + pageSize);
      setIsLoadingMore(false);
    }, LOAD_MORE_DELAY_MS);

    return () => clearTimeout(timer);
  }, [isLoadingMore, pageSize]);

  const visibleItems = useMemo(
    () => items.slice(0, visibleCount),
    [items, visibleCount]
  );

  return { visibleItems, hasMore, isLoadingMore, loadMoreRef };
};