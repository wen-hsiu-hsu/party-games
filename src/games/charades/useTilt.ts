import { useEffect, useEffectEvent } from 'react'
import { initialTilt, readTilt, type Tilt } from './tilt'

// iOS Safari reports gravity with the opposite sign to the spec and Android. requestPermission exists only
// on iOS (every iOS browser is WebKit), so it doubles as the platform check.
const zSign =
  typeof (globalThis.DeviceMotionEvent as { requestPermission?: unknown } | undefined)?.requestPermission ===
  'function'
    ? -1
    : 1

export function useTilt(onTilt: (tilt: Tilt) => void): void {
  const handle = useEffectEvent(onTilt)

  useEffect(() => {
    let state = initialTilt

    function onMotion(event: DeviceMotionEvent) {
      const z = event.accelerationIncludingGravity?.z
      if (z == null) return
      const read = readTilt(z * zSign, state)
      state = read.state
      if (read.tilt) handle(read.tilt)
    }

    window.addEventListener('devicemotion', onMotion)
    return () => window.removeEventListener('devicemotion', onMotion)
  }, [])
}
