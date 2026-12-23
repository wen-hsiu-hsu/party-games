import { useEffect, useEffectEvent } from 'react'
import { initialTilt, readTilt, type Tilt } from './tilt'

// iOS reports gravity with the opposite sign to the spec and Android. Feature checks cannot tell them
// apart (Chrome also has DeviceMotionEvent.requestPermission), so look at the platform. iPadOS claims to be a Mac.
const isIOS =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
const zSign = isIOS ? -1 : 1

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
