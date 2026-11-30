import { useEffect, useRef, useState } from 'react';

const callbacks = new Map();
let observer;

/** Starts work once an element comes within 200px of the visible area. */
export function useNearViewport(enabled = true) {
  const ref = useRef(null);
  const [near, setNear] = useState(false);
  const canObserve = typeof IntersectionObserver !== 'undefined';

  useEffect(() => {
    const element = ref.current;
    if (!enabled || near || !canObserve || !element) return;
    observer ??= new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) callbacks.get(entry.target)?.();
      }
    }, { rootMargin: '200px' });

    callbacks.set(element, () => setNear(true));
    observer.observe(element);
    return () => {
      observer.unobserve(element);
      callbacks.delete(element);
    };
  }, [enabled, near, canObserve]);

  return [ref, !enabled || !canObserve || near];
}
