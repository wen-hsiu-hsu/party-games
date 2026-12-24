import { useEffect, useMemo, useRef, useState } from 'react'
import { renderSVG } from 'uqr'
import { Button } from '@/components/ui/button'
import { builtinBanks, loadCustomBanks } from '@/games/banks'
import { useWakeLock } from '@/lib/useWakeLock'
import {
  DEFAULT_SECONDS,
  pickWords,
  reduce,
  startGame,
  submitted,
  taskFor,
  type Game,
  type GameEvent,
} from './game'
import { joinNet } from './net'
import { addHello, MAX_PLAYERS, MIN_PLAYERS, newRoster, removePeer, type Player, type PlayerId, type Roster } from './player'
import type { Msg } from './protocol'
import { randomRoomCode } from './roomCode'
import Setup from './Setup'
import Step from './Step'

/** Starting is an event like any other, so one function applies every change to the game and tells the players. */
type HostEvent = GameEvent | { type: 'start'; game: Game }

const TICK_MS = 250

type Props = {
  self: Player
  online: boolean
  onClose: () => void
}

export default function Lobby({ self, online, onClose }: Props) {
  const [code, setCode] = useState(randomRoomCode)
  const [players, setPlayers] = useState<readonly Player[]>([self])
  const [setup, setSetup] = useState(false)
  const [banks] = useState(() => [...builtinBanks, ...loadCustomBanks()])
  const [bankId, setBankId] = useState(banks[0].id)
  const [seconds, setSeconds] = useState(DEFAULT_SECONDS)
  const [game, setGame] = useState<Game | null>(null)
  // The game outlives a reconnect (the effect below runs again when the network comes back), so it lives here.
  const gameRef = useRef<Game | null>(null)
  // Set by the effect while connected. Buttons feed the game through it.
  const applyRef = useRef<((e: HostEvent) => void) | null>(null)
  useWakeLock(game !== null)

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

    const toPlayer = (id: PlayerId, msg: Msg) => {
      for (const [peer, owner] of roster.peers) if (owner === id) net.send(msg, peer)
    }
    const sendTask = (g: Game, id: PlayerId, now: number) => {
      const task = g.phase === 'step' ? taskFor(g, id) : null
      if (!task) return
      const { endsAt, ...rest } = task
      toPlayer(id, { type: 'task', term: 0, ...rest, remainingMs: Math.max(0, endsAt - now) })
    }
    const apply = (e: HostEvent) => {
      const prev = gameRef.current
      const next = e.type === 'start' ? e.game : prev && reduce(prev, e)
      if (!next || next === prev) return
      gameRef.current = next
      setGame(next)
      const now = Date.now()
      if (next.phase === 'done') net.send({ type: 'done', term: 0 })
      else if (prev?.phase !== 'step' || prev.step !== next.step) for (const p of next.players) sendTask(next, p.id, now)
      else net.send({ type: 'progress', term: 0, step: next.step, submitted: submitted(next) })
    }
    applyRef.current = apply
    const ticker = setInterval(() => apply({ type: 'tick', now: Date.now() }), TICK_MS)

    net.onPeer((e) => {
      if (e.kind === 'join') net.send({ type: 'host', term: 0, openedAt }, e.peer)
      else update(removePeer(roster, e.peer))
    })
    net.onMessage((msg, from) => {
      if (msg.type === 'host') {
        // Another host already has this room, or opened it in the same millisecond (neither side can tell who wins
        // without its own peer id, so both move). Take a fresh code; the effect rejoins under it.
        if (msg.openedAt <= openedAt) setCode(randomRoomCode())
      } else if (msg.type === 'submit') {
        const by = roster.peers.get(from)
        if (by) apply({ type: 'submit', by, step: msg.step, drawing: msg.drawing, now: Date.now() })
      } else if (msg.type === 'hello') {
        const g = gameRef.current
        if (g) {
          // Mid-game only the players already in it count: a reload gets its current task back, a newcomer nothing.
          if (!g.players.some((p) => p.id === msg.playerId)) return
          const next = addHello(roster, from, { id: msg.playerId, name: msg.name })
          if (next !== 'full') roster = next
          if (g.phase === 'done') net.send({ type: 'done', term: 0 }, from)
          else sendTask(g, msg.playerId, Date.now())
          return
        }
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
      clearInterval(ticker)
      applyRef.current = null
      net.leave()
      setPlayers([me])
    }
  }, [code, online, self.id, self.name])

  const url = `${location.origin}/telephone?room=${code}`
  const qr = useMemo(() => renderSVG(url, { ecc: 'M', border: 2 }), [url])

  if (game?.phase === 'step') {
    const task = taskFor(game, self.id)!
    return (
      <Step
        key={task.step}
        task={task}
        submitted={submitted(game).length}
        onSubmit={(drawing) => applyRef.current?.({ type: 'submit', by: self.id, step: task.step, drawing, now: Date.now() })}
      />
    )
  }
  if (game?.phase === 'done') {
    return (
      <main className="flex flex-1 flex-col gap-6 py-2">
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <p role="status" className="stamp text-5xl">全部完成</p>
          <p className="text-lg text-muted-foreground">{game.chains.length} 條傳話都回到出題者手上了</p>
        </div>
        <Button variant="outline" size="lg" className="w-full" onClick={onClose}>
          關房
        </Button>
      </main>
    )
  }
  if (setup) {
    return (
      <Setup
        banks={banks}
        bankId={bankId}
        seconds={seconds}
        players={online ? players.length : 0}
        onBank={setBankId}
        onSeconds={setSeconds}
        onBack={() => setSetup(false)}
        onStart={() => {
          const words = banks.find((b) => b.id === bankId)!.words
          applyRef.current?.({ type: 'start', game: startGame([...players], pickWords(words, players.length), seconds, Date.now()) })
        }}
      />
    )
  }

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
        <Button
          variant="pop"
          size="lg"
          className="h-16 w-full text-xl"
          disabled={!online || players.length < MIN_PLAYERS}
          onClick={() => setSetup(true)}
        >
          {players.length < MIN_PLAYERS ? `還差 ${MIN_PLAYERS - players.length} 人` : '開始'}
        </Button>
        <Button variant="outline" size="lg" className="w-full" onClick={onClose}>
          關房
        </Button>
      </div>
    </main>
  )
}
