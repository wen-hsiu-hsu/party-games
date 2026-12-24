import { joinRoom } from 'trystero'
import { parseMsg, type Msg, type PeerEvent } from './protocol'
import type { RoomCode } from './roomCode'

// One namespace for every origin (localhost, LAN address, production), so a QR scanned from any of them finds the room.
const APP_ID = 'party-games/telephone'

export type Net = {
  /** Sends to one peer, or to everyone in the room when `to` is omitted. Fails silently if the peer is gone. */
  send(msg: Msg, to?: string): void
  onMessage(cb: (msg: Msg, from: string) => void): void
  onPeer(cb: (e: PeerEvent) => void): void
  leave(): void
}

export function joinNet(code: RoomCode): Net {
  const room = joinRoom({ appId: APP_ID }, code)
  const action = room.makeAction<Msg>('m')
  return {
    send: (msg, to) => {
      // Sending to a peer that just left rejects; there is nothing to recover.
      action.send(msg, { target: to ?? null }).catch(() => {})
    },
    onMessage: (cb) => {
      action.onMessage((data, { peerId }) => {
        const msg = parseMsg(data)
        if (msg) cb(msg, peerId)
      })
    },
    onPeer: (cb) => {
      room.onPeerJoin(({ peerId, userId }) => cb({ kind: 'join', peer: peerId, user: userId }))
      room.onPeerLeave(({ peerId, userId }) => cb({ kind: 'leave', peer: peerId, user: userId }))
    },
    leave: () => {
      room.leave().catch(() => {})
    },
  }
}
