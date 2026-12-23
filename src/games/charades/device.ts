import { useSyncExternalStore } from 'react'

type MotionPermissionEvent = typeof DeviceMotionEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>
}

// Each of these is missing or refused on some device; the game still works with tap input.
function attempt(action: () => unknown): void {
  try {
    void Promise.resolve(action()).catch(() => {})
  } catch {
    // unsupported here
  }
}

// Call from the tap that starts a round: iOS grants motion access, and browsers allow fullscreen, only from a gesture.
export function enterLandscape(): void {
  attempt(() => (globalThis.DeviceMotionEvent as MotionPermissionEvent | undefined)?.requestPermission?.())
  attempt(async () => {
    try {
      await document.documentElement.requestFullscreen?.()
    } catch {
      // an installed app can lock the orientation without fullscreen
    }
    await screen.orientation.lock?.('landscape')
  })
}

export function leaveLandscape(): void {
  attempt(() => screen.orientation.unlock?.())
  attempt(() => document.fullscreenElement && document.exitFullscreen())
}

const PORTRAIT = '(orientation: portrait)'

function subscribePortrait(onChange: () => void) {
  const query = window.matchMedia(PORTRAIT)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

export function usePortrait(): boolean {
  return useSyncExternalStore(subscribePortrait, () => window.matchMedia(PORTRAIT).matches)
}
