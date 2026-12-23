export type Tilt = 'down' | 'up'
export type TiltState = { armed: boolean }

export const initialTilt: TiltState = { armed: false }

const TRIGGER = 6
const REARM = 3

// z is accelerationIncludingGravity.z, the axis out of the screen, positive with the screen facing the
// ceiling, so it does not depend on which way the phone is turned in landscape. Fires once per tilt and
// waits until the phone is back upright.
export function readTilt(z: number, state: TiltState): { tilt: Tilt | null; state: TiltState } {
  if (!state.armed) {
    return { tilt: null, state: Math.abs(z) < REARM ? { armed: true } : state }
  }
  if (z < -TRIGGER) return { tilt: 'down', state: { armed: false } }
  if (z > TRIGGER) return { tilt: 'up', state: { armed: false } }
  return { tilt: null, state }
}
