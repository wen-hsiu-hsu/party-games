import { useEffect, useMemo, useState } from 'react'
import { renderSVG } from 'uqr'
import { Button } from '@/components/ui/button'
import { joinNet } from './net'
import { addHello, MAX_PLAYERS, MIN_PLAYERS, newRoster, removePeer, type Player, type Roster } from './player'
import type { Msg } from './protocol'
import { randomRoomCode } from './roomCode'

type Props = {
  self: Player
  online: boolean
  onClose: () => void
}

export default function Lobby({ self, online, onClose }: Props) {
  const [code, setCode] = useState(randomRoomCode)
  const [players, setPlayers] = useState<readonly Player[]>([self])

  useEffect(() => {
    if (!online) return
    const openedAt = Date.now()
    const me: Player = { id: self.id, name: self.name }
    const net = joinNet(code)
    // The effect owns the roster and changes it only in the callbacks below. React state just mirrors it for the screen.
    let roster = newRoster(me)
    const rosterMsg = (): Msg => ({ type: 'roster', term: 0, players: [...roster.players] })

    // Takes the roster the callback computed. Tells the screen and everyone in the room when the list itself changed.
    const update = (next: Roster): boolean => {
      const changed = next.players !== roster.players
      roster = next
      if (changed) {
        setPlayers(next.players)
        net.send(rosterMsg())
      }
      return changed
    }

    net.onPeer((e) => {
      if (e.kind === 'join') net.send({ type: 'host', term: 0, openedAt }, e.peer)
      else update(removePeer(roster, e.peer))
    })
    net.onMessage((msg, from) => {
      if (msg.type === 'host') {
        // Another host already has this room, or opened it in the same millisecond (neither side can tell who wins
        // without its own peer id, so both move). Take a fresh code; the effect rejoins under it.
        if (msg.openedAt <= openedAt) setCode(randomRoomCode())
      } else if (msg.type === 'hello') {
        const next = addHello(roster, from, { id: msg.playerId, name: msg.name })
        if (next === 'full') {
          net.send({ type: 'full', term: 0 }, from)
          return
        }
        // A reload leaves the list as it was, but the new connection still needs to see it.
        if (!update(next)) net.send(rosterMsg(), from)
      }
    })
    return () => {
      net.leave()
      setPlayers([me])
    }
  }, [code, online, self.id, self.name])

  const url = `${location.origin}/telephone?room=${code}`
  const qr = useMemo(() => renderSVG(url, { ecc: 'M', border: 2 }), [url])

  return (
    <main className="flex flex-1 flex-col gap-6 py-2">
      <h1 className="misprint text-4xl font-display font-black">開房</h1>

      <div className="flex flex-1 flex-col items-center justify-center gap-6 landscape:flex-row landscape:gap-10">
        <div className="flex flex-col items-center gap-4">
          <p className="sr-only">房號</p>
          <p data-testid="room-code" className="misprint text-8xl font-display font-black tracking-[0.1em] tabular-nums">
            {code}
          </p>
          {online ? (
            <p role="status" className="text-2xl font-display font-black">
              {`${players.length} / ${MAX_PLAYERS} 人`}
            </p>
          ) : (
            <p role="status" className="stamp text-lg text-destructive">
              需要網路連線
            </p>
          )}
          <ul aria-label="玩家名單" className="flex w-full flex-col gap-2">
            {players.map((p, i) => (
              <li key={p.id} className="flex items-center gap-2 text-xl font-display font-black">
                <span data-testid="roster-name" className="min-w-0 truncate">
                  {p.name}
                </span>
                {i === 0 && <span className="stamp shrink-0 text-sm">主機</span>}
              </li>
            ))}
          </ul>
        </div>
        <div
          role="img"
          aria-label={`加入房間 ${code} 的 QR code`}
          className="size-64 shrink-0 rounded-sm bg-white p-1 [&>svg]:size-full"
          style={{ shapeRendering: 'crispEdges' }}
          dangerouslySetInnerHTML={{ __html: qr }}
        />
      </div>

      <div className="flex flex-col gap-3">
        <Button variant="pop" size="lg" className="h-16 w-full text-xl" disabled={players.length < MIN_PLAYERS}>
          {players.length < MIN_PLAYERS ? `還差 ${MIN_PLAYERS - players.length} 人` : '開始'}
        </Button>
        <Button variant="outline" size="lg" className="w-full" onClick={onClose}>
          關房
        </Button>
      </div>
    </main>
  )
}
