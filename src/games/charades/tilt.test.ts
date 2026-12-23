import { describe, expect, it } from 'vitest'
import { initialTilt, readTilt, type Tilt, type TiltState } from './tilt'

function feed(zs: number[], from: TiltState = { armed: true }): (Tilt | null)[] {
  let state = from
  return zs.map((z) => {
    const read = readTilt(z, state)
    state = read.state
    return read.tilt
  })
}

describe('readTilt', () => {
  it('reads the screen turning toward the floor as down', () => {
    expect(readTilt(-9.8, { armed: true })).toEqual({ tilt: 'down', state: { armed: false } })
  })

  it('reads the screen turning toward the ceiling as up', () => {
    expect(readTilt(9.8, { armed: true })).toEqual({ tilt: 'up', state: { armed: false } })
  })

  it('stays quiet while the phone is roughly upright', () => {
    expect(feed([0, 2, -2, 5.9, -5.9])).toEqual([null, null, null, null, null])
  })

  it('fires once and then waits for the phone to come back upright', () => {
    expect(feed([-9.8, -9.8, -7, -9.8])).toEqual(['down', null, null, null])
  })

  it('does not re-arm in the dead zone between the two thresholds', () => {
    expect(feed([-9.8, -4, 4, -9.8, 9.8])).toEqual(['down', null, null, null, null])
  })

  it('fires again after coming back upright', () => {
    expect(feed([-9.8, 0, 9.8, 1, -9.8])).toEqual(['down', null, 'up', null, 'down'])
  })

  it('does not fire across the swing from down to up without passing upright', () => {
    expect(feed([-9.8, 9.8])).toEqual(['down', null])
  })

  it('needs to be seen upright first, so a phone lying face up does not skip at once', () => {
    expect(feed([9.8, 9.8, 0, 9.8], initialTilt)).toEqual([null, null, null, 'up'])
  })
})
