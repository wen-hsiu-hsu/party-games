import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useWakeLock } from '@/lib/useWakeLock'
import { slotOf, type Task } from './game'
import { joinNet, type Net } from './net'
import type { Player } from './player'
import { pickHost } from './protocol'
import Review from './Review'
import { foldReview, type ReviewView } from './reviewView'
import type { RoomCode } from './roomCode'
import Step from './Step'

/** Where the game stands, as one host last told us. `endsAt` is on this phone's clock. */
type Play = { kind: 'step'; task: Task; submitted: number } | { kind: 'review'; view: ReviewView } | { kind: 'end' }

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
  const [plays, setPlays] = useState<ReadonlyMap<string, Play>>(new Map())
  const netRef = useRef<Net | null>(null)

  useEffect(() => {
    if (!online) return
    const net = joinNet(code)
    netRef.current = net
    net.onMessage((msg, from) => {
      if (msg.type === 'host') {
        setHosts((prev) => new Map(prev).set(from, msg.openedAt))
        net.send({ type: 'hello', playerId: self.id, name: self.name }, from)
      } else if (msg.type === 'roster') {
        // Once turned away, stay turned away: the roster broadcast after someone else joins does not include us.
        setLobbies((prev) => (prev.get(from) === 'full' ? prev : new Map(prev).set(from, msg.players)))
      } else if (msg.type === 'full') {
        setLobbies((prev) => new Map(prev).set(from, 'full'))
      } else if (msg.type === 'task') {
        const endsAt = Date.now() + msg.remainingMs
        const task: Task =
          msg.kind === 'write'
            ? { kind: 'write', players: msg.players, endsAt }
            : { kind: msg.kind, step: msg.step, total: msg.total, players: msg.players, show: msg.show, endsAt }
        setPlays((prev) => new Map(prev).set(from, { kind: 'step', task, submitted: 0 }))
      } else if (msg.type === 'progress') {
        setPlays((prev) => {
          const play = prev.get(from)
          if (play?.kind !== 'step' || slotOf(play.task) !== msg.step) return prev
          return new Map(prev).set(from, { ...play, submitted: msg.submitted.length })
        })
      } else if (msg.type === 'review') {
        setPlays((prev) => {
          const play = prev.get(from)
          return new Map(prev).set(from, { kind: 'review', view: foldReview(play?.kind === 'review' ? play.view : null, msg) })
        })
      } else if (msg.type === 'end') {
        setPlays((prev) => new Map(prev).set(from, { kind: 'end' }))
      } else if (msg.type === 'lobby') {
        setPlays((prev) => without(prev, from))
      }
    })
    net.onPeer((e) => {
      if (e.kind !== 'leave') return
      setHosts((prev) => without(prev, e.peer))
      setLobbies((prev) => without(prev, e.peer))
      setPlays((prev) => without(prev, e.peer))
    })
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => {
      clearTimeout(timer)
      netRef.current = null
      net.leave()
      setHosts(new Map())
      setLobbies(new Map())
      setPlays(new Map())
      setSlow(false)
    }
  }, [code, online, self.id, self.name])

  const host = pickHost(hosts)
  const lobby = host === null ? undefined : lobbies.get(host)
  const play = host === null ? undefined : plays.get(host)
  useWakeLock(play !== undefined)

  if (host !== null && play?.kind === 'step') {
    return (
      <Step
        key={slotOf(play.task)}
        task={play.task}
        submitted={play.submitted}
        onSubmit={(drawing) => netRef.current?.send({ type: 'submit', step: slotOf(play.task), drawing }, host)}
      />
    )
  }
  if (play?.kind === 'review') {
    const { chain, total, pageCount, page, pages } = play.view
    return <Review chain={chain} total={total} pageCount={pageCount} page={page} pages={[...pages.values()]} />
  }
  if (play?.kind === 'end') {
    return (
      <main className="flex flex-1 flex-col gap-6 py-2">
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <p role="status" className="stamp text-5xl">回顧完了</p>
          <p className="text-lg text-muted-foreground">等主機再玩一局或關房</p>
        </div>
        <Button variant="outline" size="lg" className="w-full" onClick={onLeave}>
          離開
        </Button>
      </main>
    )
  }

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
