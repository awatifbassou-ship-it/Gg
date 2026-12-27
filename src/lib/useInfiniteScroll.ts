import { useEffect, useRef } from 'react';

/**
 * Calls onReach when the returned sentinel comes within `margin` of the viewport.
 * `page` re-arms the observer after each request, so a sentinel that stays visible loads again.
 */
export function useInfiniteScroll(onReach: () => void, enabled: boolean, page: number, margin = '800px') {
  const ref = useRef<HTMLDivElement>(null);
  const callback = useRef(onReach);
  callback.current = onReach;

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        callback.current();
      },
      { rootMargin: `0px 0px ${margin} 0px` }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [enabled, page, margin]);

  return ref;
}
