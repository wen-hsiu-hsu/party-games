import { joinRoom } from 'trystero'
import { probeHost } from './foreground'
import { parseMsg, type Msg, type PeerEvent } from './protocol'
import type { RoomCode } from './roomCode'

// One namespace for every origin (localhost, LAN address, production), so a QR scanned from any of them finds the room.
const APP_ID = 'party-games/telephone'

export type Net = {
  /** Sends to one peer, or to everyone in the room when `to` is omitted. Fails silently if the peer is gone or the room is closed. */
  send(msg: Msg, to?: string): void
  /** Returns what stops the listening. A listener stays through `close` and the next `open`. */
  onMessage(cb: (msg: Msg, from: string) => void): () => void
  onPeer(cb: (e: PeerEvent) => void): () => void
  /** The peers whose connection is up right now, not just the ones listed: a closed or dropped link is not counted. */
  peers(): string[]
  /**
   * Back in the foreground: pings everyone and reloads the page unless someone answers within PONG_MS (A6). It lives with the
   * connection so that a switch between the host and player screens cannot cancel it.
   */
  probe(): void
}

/**
 * A page's one connection to its room, whatever its role. The host and player screens take turns listening on it, so a
 * player who becomes host, or a host who becomes a player, keeps its peer id: rejoining from the same page failed 4 in 18
 * times (T0).
 */
export type Link = Net & { open(code: RoomCode): void; close(): void }

export function createNet(): Link {
  const messages = new Set<(msg: Msg, from: string) => void>()
  const peers = new Set<(e: PeerEvent) => void>()
  let room: { send: Net['send']; peers: Net['peers']; leave(): void } | null = null
  let pending: (() => void) | null = null
  const stop = () => {
    pending?.()
    pending = null
  }
  const listen = <T,>(set: Set<T>, cb: T) => {
    set.add(cb)
    return () => {
      set.delete(cb)
    }
  }
  const send: Net['send'] = (msg, to) => room?.send(msg, to)
  return {
    send,
    onMessage: (cb) => listen(messages, cb),
    onPeer: (cb) => listen(peers, cb),
    peers: () => room?.peers() ?? [],
    probe: () => {
      stop()
      pending = probeHost({
        ping: () => send({ type: 'ping' }),
        after: (fn, ms) => {
          const timer = setTimeout(fn, ms)
          return () => clearTimeout(timer)
        },
        reload: () => location.reload(),
      })
    },
    open: (code) => {
      const joined = joinRoom({ appId: APP_ID }, code)
      const action = joined.makeAction<Msg>('m')
      action.onMessage((data, { peerId }) => {
        const msg = parseMsg(data)
        if (msg?.type === 'pong') stop()
        if (msg) for (const cb of [...messages]) cb(msg, peerId)
      })
      const tell = (e: PeerEvent) => {
        for (const cb of [...peers]) cb(e)
      }
      joined.onPeerJoin(({ peerId, userId }) => tell({ kind: 'join', peer: peerId, user: userId }))
      joined.onPeerLeave(({ peerId, userId }) => tell({ kind: 'leave', peer: peerId, user: userId }))
      room = {
        // Sending to a peer that just left rejects; there is nothing to recover.
        send: (msg, to) => void action.send(msg, { target: to ?? null }).catch(() => {}),
        peers: () =>
          Object.entries(joined.getPeers())
            .filter(([, peer]) => peer.connection?.connectionState === 'connected')
            .map(([id]) => id),
        leave: () => void joined.leave().catch(() => {}),
      }
    },
    close: () => {
      stop()
      room?.leave()
      room = null
    },
  }
}
