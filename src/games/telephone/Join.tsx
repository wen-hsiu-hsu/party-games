import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { useWakeLock } from '@/lib/useWakeLock'
import { clearDraft, loadSent } from './draft'
import { probeHost } from './foreground'
import { slotOf, type Task } from './game'
import {
  applyReplica,
  pickHost,
  playersOf,
  QUIET_MS,
  resume,
  resumeReplica,
  shouldTakeOver,
  type Holder,
  type HostState,
  type KnownHost,
  type Seen,
} from './host'
import type { Net } from './net'
import Offline from './Offline'
import type { Player } from './player'
import type { ReplicaMsg } from './protocol'
import Review from './Review'
import { foldReview, type ReviewView } from './reviewView'
import type { RoomCode } from './roomCode'
import Step from './Step'

/**
 * Where the game stands, as the host last told us. `endsAt` is on this phone's clock.
 * `n` counts the tasks that arrived, so each one mounts its own step: a new host's task for a step already handed in shows 已送出.
 */
type Play = { kind: 'step'; task: Task; submitted: number; n: number } | { kind: 'review'; view: ReviewView } | { kind: 'end' }

/** The lobby as the host last listed it, or the host turning us away. Once turned away, a roster must not undo it. */
type Lobby = readonly Player[] | 'full' | 'started'

const SLOW_MS = 15_000
const SYNC_MS = 1000
const CHECK_MS = 500

type Props = {
  net: Net
  self: Player
  code: RoomCode
  online: boolean
  /** This page carries on as host from its copy of the state; `how` tells the other players how to rebuild the same. */
  onTakeOver: (state: HostState, how: ReplicaMsg) => void
  onLeave: () => void
}

export default function Join({ net, self, code, online, onTakeOver, onLeave }: Props) {
  // The host this page follows, by peer id. Only its messages count.
  const [host, setHost] = useState<string | null>(null)
  const [lobby, setLobby] = useState<Lobby | null>(null)
  const [play, setPlay] = useState<Play | null>(null)
  // True from the moment the host has been quiet for QUIET_MS, or left, until a host is followed again.
  const [away, setAway] = useState(false)
  const [slow, setSlow] = useState(false)
  const hostRef = useRef<string | null>(null)
  // The copy of the host's state, the term already followed, and when the last host followed was last heard (this phone's
  // clock) with its own clock then. They outlast a reconnect.
  const holderRef = useRef<Holder | null>(null)
  // The newest list the host sent. Who is in line to take over is read from it, not from the copy.
  const playersRef = useRef<readonly Player[] | null>(null)
  const seenRef = useRef<Seen | null>(null)
  const lastRef = useRef<{ heard: number; at: number } | null>(null)
  const tasksRef = useRef(0)
  // Cancels the reload of a `ping` that waits for its `pong`. Set by the visibility listener, cleared by the host's answer.
  const pending = useRef<(() => void) | null>(null)
  const takeOver = useEffectEvent(onTakeOver)

  useEffect(() => {
    if (!online) return
    const hosts = new Map<string, KnownHost>()
    // Coming back online, give the host a whole grace to be heard again before anyone counts its silence.
    if (lastRef.current) lastRef.current = { ...lastRef.current, heard: Date.now() }
    const hello = (to: string) => net.send({ type: 'hello', playerId: self.id, name: self.name }, to)
    // A page with no copy, or one that fell behind, asks its host for the whole state. Only a holder is answered, so one
    // that is not yet may ask again once it is.
    let askedAt = 0
    const sync = (to: string) => {
      const now = Date.now()
      if (now - askedAt < SYNC_MS) return
      askedAt = now
      net.send({ type: 'sync' }, to)
    }
    // Follows the best host in earshot. A new one gets a hello, which brings back its roster, its state and our task.
    const follow = (now: number) => {
      const order = holderRef.current ? playersOf(holderRef.current.state).map((p) => p.id) : []
      const next = pickHost(hosts, now, order, seenRef.current)
      // The same peer in a new term (it stepped down and took over again) is a new host too.
      if (next === hostRef.current && (next === null || hosts.get(next)!.term === seenRef.current?.term)) return
      hostRef.current = next
      setHost(next)
      if (next === null) return
      const { lineage, term } = hosts.get(next)!
      seenRef.current = { lineage, term }
      setLobby((l) => (typeof l === 'string' ? null : l))
      hello(next)
      if (!holderRef.current) sync(next)
    }
    const offMessage = net.onMessage((msg, from) => {
      const now = Date.now()
      if (msg.type === 'ping') return net.send({ type: 'pong' }, from)
      const known = hosts.get(from)
      if (msg.type === 'host') {
        const { term, lineage, openedAt, playerId } = msg
        hosts.set(from, { term, lineage, openedAt, playerId, heard: now })
        follow(now)
      } else if (known) {
        hosts.set(from, { ...known, heard: now })
      }
      // Anyone else's host messages, a host of an older term included, are ignored.
      if (from !== hostRef.current) return
      const at = msg.type === 'host' || msg.type === 'replica' ? msg.at : (lastRef.current?.at ?? 0)
      lastRef.current = { heard: now, at }
      switch (msg.type) {
        case 'roster':
          playersRef.current = msg.players
          setLobby((l) => (typeof l === 'string' ? l : msg.players))
          break
        case 'full':
        case 'started':
          setLobby(msg.type)
          break
        case 'pong':
          pending.current?.()
          pending.current = null
          break
        case 'task': {
          const slot = msg.kind === 'write' ? 'write' : msg.step
          // A page handed in to a host that dropped before passing it on goes in again.
          const again = msg.sent ? null : loadSent(code, slot)
          if (again) net.send({ type: 'submit', step: slot, drawing: again }, from)
          const sent = msg.sent || again !== null
          const endsAt = now + msg.remainingMs
          const task: Task =
            msg.kind === 'write'
              ? { kind: 'write', players: msg.players, sent, endsAt }
              : { kind: msg.kind, step: msg.step, total: msg.total, players: msg.players, show: msg.show, sent, endsAt }
          setPlay({ kind: 'step', task, submitted: 0, n: ++tasksRef.current })
          break
        }
        case 'progress':
          setPlay((p) => (p?.kind === 'step' && slotOf(p.task) === msg.step ? { ...p, submitted: msg.submitted.length } : p))
          break
        case 'review':
          clearDraft(code)
          setPlay((p) => ({ kind: 'review', view: foldReview(p?.kind === 'review' ? p.view : null, msg) }))
          break
        case 'end':
          clearDraft(code)
          setPlay({ kind: 'end' })
          break
        case 'lobby':
          clearDraft(code)
          setPlay(null)
          // A phone turned away (game running, or full) gets another chance in the new lobby.
          setLobby((l) => (typeof l === 'string' ? null : l))
          hello(from)
          break
        case 'replica': {
          holderRef.current = applyReplica(holderRef.current, msg)
          if (!holderRef.current) sync(from)
          // A lobby has no step to come back to, so whatever this tab kept from the last game goes.
          if (msg.kind === 'full' && msg.state.game === null) clearDraft(code)
          break
        }
      }
    })
    const offPeer = net.onPeer((e) => {
      if (e.kind === 'leave' && hosts.delete(e.peer)) follow(Date.now())
    })
    // A host that went quiet stops being followed after HOST_GRACE_MS. With none left, the candidates take over in turn.
    const check = setInterval(() => {
      const now = Date.now()
      follow(now)
      const followed = hostRef.current
      const last = lastRef.current
      setAway(last !== null && (followed === null || now - hosts.get(followed)!.heard >= QUIET_MS))
      const holder = holderRef.current
      if (followed !== null || !last || !holder || !shouldTakeOver(holder, playersRef.current ?? playersOf(holder.state), self.id, now - last.heard)) return
      const me: Player = { id: self.id, name: self.name, online: true }
      const g = holder.state.game
      const page = g?.phase === 'step' || g?.phase === 'write' ? loadSent(code, slotOf(g)) : null
      takeOver(resume(holder.state, me, last.at, now, page), resumeReplica(holder, me, last.at, now, page))
    }, CHECK_MS)
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => {
      clearInterval(check)
      clearTimeout(timer)
      offMessage()
      offPeer()
      hostRef.current = null
      setHost(null)
      setLobby(null)
      setPlay(null)
      setAway(false)
      setSlow(false)
    }
  }, [net, online, code, self.id, self.name])

  // Everyone in the game as the host last listed them, with who is offline.
  const roster = Array.isArray(lobby) ? lobby : []
  useWakeLock(play !== null)

  // Coming back to the foreground, ask the host whether we are still connected. A phone that was locked has usually lost
  // its connection (T0), so no answer within PONG_MS means reload: the new page rejoins with the same PlayerId and the host
  // sends the step it is on. 假設，待真機驗證（A6）: see PONG_MS. With no host yet there is nothing to ask.
  useEffect(() => {
    if (!online) return
    const onVisible = () => {
      const to = hostRef.current
      if (document.visibilityState !== 'visible' || to === null) return
      pending.current?.()
      pending.current = probeHost({
        ping: () => net.send({ type: 'ping' }, to),
        after: (fn, ms) => {
          const timer = setTimeout(fn, ms)
          return () => clearTimeout(timer)
        },
        reload: () => location.reload(),
      })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      pending.current?.()
      pending.current = null
    }
  }, [net, online])

  // Over whatever is on screen, without moving it: the canvas must not jump under a finger.
  const banner: ReactNode = away && (
    <p
      role="status"
      data-testid="handover"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 bg-foreground px-4 py-2 text-center text-lg font-display font-black text-background"
    >
      主機離線，換人接手中
    </p>
  )

  if (play?.kind === 'step') {
    return (
      <>
        {banner}
        <Step
          key={play.n}
          task={play.task}
          submitted={play.submitted}
          players={roster}
          room={code}
          onSubmit={(drawing) => {
            // With no host right now the page is kept (Step saved it) and goes to whoever takes over.
            const to = hostRef.current
            if (to !== null) net.send({ type: 'submit', step: slotOf(play.task), drawing }, to)
          }}
        />
      </>
    )
  }
  if (play?.kind === 'review') {
    const { chain, total, pageCount, page, pages } = play.view
    return (
      <>
        {banner}
        <Review chain={chain} total={total} pageCount={pageCount} page={page} pages={[...pages.values()]} players={roster} />
      </>
    )
  }
  if (play?.kind === 'end') {
    return (
      <main className="flex flex-1 flex-col gap-6 py-2">
        {banner}
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <p role="status" className="stamp text-5xl">回顧完了</p>
          <p className="text-lg text-muted-foreground">等主機再玩一局或關房</p>
          <Offline players={roster} />
        </div>
        <Button variant="outline" size="lg" className="w-full" onClick={onLeave}>
          離開
        </Button>
      </main>
    )
  }

  return (
    <main className="flex flex-1 flex-col gap-6 py-2">
      {banner}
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
        ) : lobby === 'full' || lobby === 'started' ? (
          <p role="status" className="stamp text-2xl text-destructive">
            {lobby === 'full' ? '房間已滿' : '遊戲進行中，無法加入'}
          </p>
        ) : host !== null || away ? (
          <>
            {host !== null && (
              <p role="status" className="stamp text-2xl">
                已連上主機
              </p>
            )}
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
