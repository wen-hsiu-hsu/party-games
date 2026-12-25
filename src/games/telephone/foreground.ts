/**
 * How long a phone back in the foreground waits for the host's `pong` before it reloads.
 * 假設，待真機驗證（A6）: a connection that survived the background answers within this time and one iOS dropped does not,
 * so the reload brings an unlocked phone back to its step within 10 s. Rejoining in the same page is no option (T0: 4 in 18 failed).
 */
export const PONG_MS = 2000

/** The three things the check needs from the page, passed in so a test can stand in for each. */
export type Probe = {
  /** The host as the page knows it now, or null when it knows none (then there is nobody to ping, and the page reloads). */
  host: string | null
  /** Sends `ping` to the host. */
  ping(host: string): void
  /** Runs `fn` after `ms`; the function it returns cancels that. */
  after(fn: () => void, ms: number): () => void
  reload(): void
}

/** Pings the host and reloads the page unless the host answers within `PONG_MS`. Returns what to call when the `pong` arrives. */
export function probeHost(env: Probe): () => void {
  const cancel = env.after(env.reload, PONG_MS)
  if (env.host !== null) env.ping(env.host)
  return cancel
}
