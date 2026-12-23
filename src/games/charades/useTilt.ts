import { useEffect, useEffectEvent } from 'react'
import { initialTilt, readTilt, type Tilt } from './tilt'

export function useTilt(onTilt: (tilt: Tilt) => void): void {
  const handle = useEffectEvent(onTilt)

  useEffect(() => {
    let state = initialTilt

    function onMotion(event: DeviceMotionEvent) {
      const z = event.accelerationIncludingGravity?.z
      if (z == null) return
      const read = readTilt(z, state)
      state = read.state
      if (read.tilt) handle(read.tilt)
    }

    window.addEventListener('devicemotion', onMotion)
    return () => window.removeEventListener('devicemotion', onMotion)
  }, [])
}
