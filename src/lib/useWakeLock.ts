import { useEffect } from 'react'

// The browser drops the lock whenever the page is hidden, so take it again when the page is visible.
export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return
    let sentinel: WakeLockSentinel | undefined
    let stopped = false

    async function acquire() {
      if (stopped || document.visibilityState !== 'visible' || sentinel?.released === false) return
      try {
        const lock = await navigator.wakeLock.request('screen')
        if (stopped) void lock.release()
        else sentinel = lock
      } catch {
        // denied (low battery, unsupported context): the game still works without it
      }
    }

    void acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', acquire)
      void sentinel?.release()
    }
  }, [enabled])
}
