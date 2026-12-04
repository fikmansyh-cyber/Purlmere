import { useEffect, useState } from 'react';

/** The browser releases a screen wake lock when a document becomes hidden. */
export default function KnittingLight() {
  const [wanted, setWanted] = useState(false);
  const [held, setHeld] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!wanted || !('wakeLock' in navigator)) return;
    let active = true,
      pending = false;
    let lock: WakeLockSentinel | null = null;
    async function acquire() {
      if (!active || document.visibilityState !== 'visible' || pending || (lock && !lock.released))
        return;
      pending = true;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (!active) {
          await next.release();
          return;
        }
        lock = next;
        setHeld(true);
        next.addEventListener(
          'release',
          () => {
            if (active && lock === next) {
              setHeld(false);
              if (document.visibilityState === 'visible') {
                setWanted(false);
                setError('The browser released the screen lock.');
              }
            }
          },
          { once: true },
        );
      } catch {
        if (active) {
          setWanted(false);
          setError('This browser could not keep the screen awake.');
        }
      } finally {
        pending = false;
      }
    }
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', acquire);
      if (lock && !lock.released) void lock.release().catch(() => {});
    };
  }, [wanted]);
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return null;
  return (
    <span className="ce-screen">
      <button
        type="button"
        aria-pressed={wanted}
        onClick={() => {
          setError('');
          setHeld(false);
          setWanted(!wanted);
        }}
      >
        {held ? 'Screen stays on' : 'Keep screen awake'}
      </button>
      {error && <span role="status">{error}</span>}
    </span>
  );
}
