import { useEffect } from 'react';

/** Stops the screen from dimming and locking while `active`. Browsers without it just carry on. */
export function useWakeLock(active) {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return undefined;
    let lock = null;
    let done = false;
    const take = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then((l) => { if (done) l.release(); else lock = l; }).catch(() => {});
    };
    take();
    // The lock is dropped when the app goes to the background.
    document.addEventListener('visibilitychange', take);
    return () => { done = true; document.removeEventListener('visibilitychange', take); lock?.release().catch(() => {}); };
  }, [active]);
}
