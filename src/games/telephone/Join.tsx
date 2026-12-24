import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { joinNet } from './net'
import type { Player } from './player'
import { pickHost } from './protocol'
import type { RoomCode } from './roomCode'

const SLOW_MS = 15_000

function without<T>(map: ReadonlyMap<string, T>, key: string): Map<string, T> {
  const next = new Map(map)
  next.delete(key)
  return next
}

type Props = {
  self: Player
  code: RoomCode
  online: boolean
  onLeave: () => void
}

export default function Join({ self, code, online, onLeave }: Props) {
  // Peers that announced themselves as host, by peer id. The host to follow is derived, not stored.
  const [hosts, setHosts] = useState<ReadonlyMap<string, number>>(new Map())
  // What each peer last told us about the lobby. Only the followed host's entry is shown.
  const [lobbies, setLobbies] = useState<ReadonlyMap<string, readonly Player[] | 'full'>>(new Map())
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (!online) return
    const net = joinNet(code)
    net.onMessage((msg, from) => {
      if (msg.type === 'host') {
        setHosts((prev) => new Map(prev).set(from, msg.openedAt))
        net.send({ type: 'hello', playerId: self.id, name: self.name }, from)
      } else if (msg.type === 'roster') {
        // Once turned away, stay turned away: the roster broadcast after someone else joins does not include us.
        setLobbies((prev) => (prev.get(from) === 'full' ? prev : new Map(prev).set(from, msg.players)))
      } else if (msg.type === 'full') {
        setLobbies((prev) => new Map(prev).set(from, 'full'))
      }
    })
    net.onPeer((e) => {
      if (e.kind !== 'leave') return
      setHosts((prev) => without(prev, e.peer))
      setLobbies((prev) => without(prev, e.peer))
    })
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => {
      clearTimeout(timer)
      net.leave()
      setHosts(new Map())
      setLobbies(new Map())
      setSlow(false)
    }
  }, [code, online, self.id, self.name])

  const host = pickHost(hosts)
  const lobby = host === null ? undefined : lobbies.get(host)

  return (
    <main className="flex flex-1 flex-col gap-6 py-2">
      <h1 className="misprint text-4xl font-display font-black">加入房間</h1>

      <div className="flex flex-1 flex-col items-center justify-center gap-4">
        <p className="sr-only">房號</p>
        <p data-testid="room-code" className="misprint text-8xl font-display font-black tracking-[0.1em] tabular-nums">
          {code}
        </p>
        {!online ? (
          <p role="status" className="stamp text-lg text-destructive">
            需要網路連線
          </p>
        ) : lobby === 'full' ? (
          <p role="status" className="stamp text-2xl text-destructive">
            房間已滿
          </p>
        ) : host !== null ? (
          <>
            <p role="status" className="stamp text-2xl">
              已連上主機
            </p>
            {lobby && (
              <ul aria-label="玩家名單" className="flex w-full flex-col gap-2">
                {lobby.map((p, i) => (
                  <li key={p.id} className="flex items-center gap-2 text-xl font-display font-black">
                    <span data-testid="roster-name" className="min-w-0 truncate">
                      {p.name}
                    </span>
                    {p.id === self.id && <span className="shrink-0">（你）</span>}
                    {i === 0 && <span className="stamp shrink-0 text-sm">主機</span>}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            <p role="status" className="text-2xl font-display font-black">
              連線中…
            </p>
            {slow && <p className="text-center text-muted-foreground">連不上嗎？請和主機連同一個 Wi‑Fi</p>}
          </>
        )}
      </div>

      <Button variant="outline" size="lg" className="w-full" onClick={onLeave}>
        離開
      </Button>
    </main>
  )
}
