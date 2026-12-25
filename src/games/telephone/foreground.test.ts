import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PONG_MS, probeHost, type Probe } from './foreground'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

/**
 * A phone that just came back to the foreground, talking to a host that answers a ping after `latency` ms,
 * or never when `latency` is null (the connection iOS dropped while the phone was locked).
 */
function comeBack(latency: number | null, host: string | null = 'host') {
  const log = { pings: 0, reloads: 0, order: [] as string[] }
  let pong: (() => void) | null = null
  const env: Probe = {
    host,
    ping: () => {
      log.pings++
      log.order.push('ping')
      if (latency !== null) setTimeout(() => pong?.(), latency)
    },
    after: (fn, ms) => {
      const timer = setTimeout(fn, ms)
      return () => clearTimeout(timer)
    },
    reload: () => {
      log.reloads++
      log.order.push('reload')
    },
  }
  pong = probeHost(env)
  return log
}

// A6 is an assumption about phones, not about this code: a connection that survived the background answers a ping
// quickly, and one iOS dropped never does. These two tests are the branches that assumption chooses between, so
// they fail if the decision does not follow the answer. Whether iOS really behaves that way is the real-phone check.
describe('coming back to the foreground', () => {
  it.each([0, 40, PONG_MS - 1])('stays on the page when the host answers after %i ms', (latency) => {
    const log = comeBack(latency)
    vi.advanceTimersByTime(PONG_MS * 5)
    expect(log).toMatchObject({ pings: 1, reloads: 0 })
  })

  it('reloads once, exactly when PONG_MS has passed, when the host never answers', () => {
    const log = comeBack(null)
    vi.advanceTimersByTime(PONG_MS - 1)
    expect(log.reloads).toBe(0)
    vi.advanceTimersByTime(1)
    expect(log.reloads).toBe(1)
    vi.advanceTimersByTime(PONG_MS * 5)
    expect(log.reloads).toBe(1)
  })

  it('reloads when the answer comes too late to count', () => {
    const log = comeBack(PONG_MS + 1)
    vi.advanceTimersByTime(PONG_MS * 5)
    expect(log).toMatchObject({ pings: 1, reloads: 1 })
  })

  it('reloads after PONG_MS without pinging when no host is known', () => {
    const log = comeBack(null, null)
    vi.advanceTimersByTime(PONG_MS - 1)
    expect(log).toMatchObject({ pings: 0, reloads: 0 })
    vi.advanceTimersByTime(1)
    expect(log).toMatchObject({ pings: 0, reloads: 1 })
  })

  it('pings first and reloads only after that', () => {
    const log = comeBack(null)
    vi.advanceTimersByTime(PONG_MS)
    expect(log.order).toEqual(['ping', 'reload'])
  })
})
