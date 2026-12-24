/** The host announces itself to every peer that joins its room. `term` is 0 until a host handover exists. */
export type HostMsg = { type: 'host'; term: number; openedAt: number }

/** Every message on the wire. The union grows as the game gets more steps. */
export type Msg = HostMsg

export type PeerEvent = { kind: 'join' | 'leave'; peer: string; user: string }

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0

/** Parses anything that came off the wire once, at the edge. Malformed input is dropped. */
export function parseMsg(raw: unknown): Msg | null {
  if (typeof raw !== 'object' || raw === null) return null
  const m = raw as Record<string, unknown>
  if (m.type === 'host' && isCount(m.term) && isCount(m.openedAt)) {
    return { type: 'host', term: m.term, openedAt: m.openedAt }
  }
  return null
}

/** True when `a` should win over `b`: it opened first, and the smaller peer id breaks a tie. */
export function olderHost(a: { openedAt: number; peer: string }, b: { openedAt: number; peer: string }): boolean {
  return a.openedAt !== b.openedAt ? a.openedAt < b.openedAt : a.peer < b.peer
}

/** Host side: peer id to user id. A player who reloads owns two peer ids until the old one times out. */
export function applyPeer(peers: ReadonlyMap<string, string>, e: PeerEvent): Map<string, string> {
  const next = new Map(peers)
  if (e.kind === 'join') next.set(e.peer, e.user)
  else next.delete(e.peer)
  return next
}

/** Counts people, not connections, so a reloading player is never counted twice. */
export function countUsers(peers: ReadonlyMap<string, string>): number {
  return new Set(peers.values()).size
}

/** Player side: the host to follow is the oldest one that announced itself and is still here. */
export function pickHost(hosts: ReadonlyMap<string, number>): string | null {
  let best: { openedAt: number; peer: string } | null = null
  for (const [peer, openedAt] of hosts) {
    if (!best || olderHost({ openedAt, peer }, best)) best = { openedAt, peer }
  }
  return best?.peer ?? null
}
