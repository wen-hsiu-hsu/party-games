export type Tilt = 'down' | 'up'
export type TiltState = { armed: boolean }

export const initialTilt: TiltState = { armed: false }

// Android Chrome reports z as +9.8 with the screen facing the ceiling. Some iOS versions are reported to flip
// it. This is the only place the sign lives; set it to -1 if down and up turn out reversed on a real device.
const Z_SIGN = 1

const TRIGGER = 6
const REARM = 3

// z is accelerationIncludingGravity.z, the axis out of the screen, so it does not depend on which way
// the phone is turned in landscape. Fires once per tilt and waits until the phone is back upright.
export function readTilt(z: number, state: TiltState): { tilt: Tilt | null; state: TiltState } {
  const value = z * Z_SIGN
  if (!state.armed) {
    return { tilt: null, state: Math.abs(value) < REARM ? { armed: true } : state }
  }
  if (value < -TRIGGER) return { tilt: 'down', state: { armed: false } }
  if (value > TRIGGER) return { tilt: 'up', state: { armed: false } }
  return { tilt: null, state }
}
