import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { renderSVG } from 'uqr'
import { Button } from '@/components/ui/button'
import { builtinBanks, loadCustomBanks } from '@/games/banks'
import { useWakeLock } from '@/lib/useWakeLock'
import { clearDraft } from './draft'
import { probeHost } from './foreground'
import {
  DEFAULT_SECONDS,
  pageCount,
  pickWords,
  reduce,
  reviewPage,
  seated,
  slotOf,
  startGame,
  startWrite,
  submitted,
  taskFor,
  type Game,
  type GameEvent,
  type Prompt,
} from './game'
import { BEAT_MS, beats, eventReplica, fullReplica, HOST_GRACE_MS, holdersOf, type HostState } from './host'
import type { Net } from './net'
import { addHello, MAX_PLAYERS, MIN_PLAYERS, newRoster, removePeer, type Player, type PlayerId, type Roster } from './player'
import type { Msg, ReplicaMsg } from './protocol'
import type { RoomCode } from './roomCode'
import Offline from './Offline'
import Review from './Review'
import Setup, { type Mode } from './Setup'
import Step from './Step'

/** Starting and starting over are events like any other, so one function applies every change to the game and tells the players. */
type HostEvent = GameEvent | { type: 'start'; game: Game } | { type: 'again' }

const TICK_MS = 250

type Props = {
  net: Net
  self: Player
  code: RoomCode
  online: boolean
  /** What this host starts from: a room it just opened, or the copy of the state it took over. */
  init: HostState
  /** After a takeover, how the players holding the same copy rebuild `init`. Sent once, before any event of this term. */
  resumed: ReplicaMsg | null
  /** A host that beats this one is in the room: become a player. */
  onStepDown: () => void
  /** An older room has this code: move to a fresh one. */
  onRecode: () => void
  onClose: () => void
}

export default function Lobby({ net, self, code, online, init, resumed, onStepDown, onRecode, onClose }: Props) {
  const [players, setPlayers] = useState<readonly Player[]>([self])
  const [setup, setSetup] = useState(false)
  const [banks] = useState(() => [...builtinBanks, ...loadCustomBanks()])
  const [mode, setMode] = useState<Mode>('bank')
  const [bankId, setBankId] = useState(banks[0].id)
  const [seconds, setSeconds] = useState(DEFAULT_SECONDS)
  const [game, setGame] = useState<Game | null>(init.game)
  // The game outlives a reconnect (the effect below runs again when the network comes back), so it lives here.
  const gameRef = useRef<Game | null>(init.game)
  // Numbers this term's replica events. It also outlives a reconnect, so the players' copies stay in step.
  const seqRef = useRef(0)
  // Numbers this term's `review` messages in send order (it outlives a reconnect too). A big page is sent in parts and a
  // smaller message sent after it can arrive first; players put the pages back by this number.
  const reviewSeqRef = useRef(0)
  const resumedRef = useRef(resumed)
  // Set by the effect while connected. Buttons feed the game through it.
  const applyRef = useRef<((e: HostEvent) => void) | null>(null)
  const stepDown = useEffectEvent(onStepDown)
  const recode = useEffectEvent(onRecode)
  useWakeLock(game !== null)

  // Drafts and handed-in pages only matter while a step runs; the next game must not find them.
  useEffect(() => {
    if (game?.phase !== 'write' && game?.phase !== 'step') clearDraft(code)
  }, [game, code])

  useEffect(() => {
    if (!online) return
    const { term, lineage, openedAt } = init
    const me: Player = { id: self.id, name: self.name, online: true }
    // The effect owns the roster and changes it only in the callbacks below. React state just mirrors it for the screen.
    // Once a game has started it only tracks who is connected (the lobby list is rebuilt from the game by 再玩一局),
    // and the seats, with who is online, are the game's `players`.
    let roster = newRoster(me)
    const rosterMsg = (): Msg => ({ type: 'roster', term, players: [...(gameRef.current?.players ?? roster.players)] })
    const announce = (to?: string) => net.send({ type: 'host', term, lineage, openedAt, playerId: me.id, at: Date.now() }, to)
    const state = (): HostState => ({ lineage, openedAt, term, host: me.id, lobby: [...roster.players], game: gameRef.current })
    // Replicas go only to the players in line to take over (HOLDERS), and by the list as it is now. One that is just
    // becoming a holder has no copy yet; it sees a gap and asks for the whole state.
    const holders = () => holdersOf(gameRef.current?.players ?? roster.players, me.id)
    const toHolders = (msg: Msg) => {
      const ids = holders()
      for (const [peer, owner] of roster.peers) if (ids.includes(owner)) net.send(msg, peer)
    }
    // The whole state, to one peer or to the holders. It does not move the event count: a player's copy then takes the next event.
    const sendState = (to?: string) => {
      const msg = fullReplica(state(), seqRef.current, Date.now())
      if (to) net.send(msg, to)
      else toHolders(msg)
    }

    // Takes the roster the callback computed. Tells the screen and everyone in the room when the list itself changed.
    const update = (next: Roster): boolean => {
      const changed = next.players !== roster.players
      roster = next
      if (changed) {
        setPlayers(next.players)
        net.send(rosterMsg())
        sendState()
      }
      return changed
    }

    const toPlayer = (id: PlayerId, msg: Msg) => {
      for (const [peer, owner] of roster.peers) if (owner === id) net.send(msg, peer)
    }
    const sendTask = (g: Game, id: PlayerId, now: number) => {
      const task = g.phase === 'step' || g.phase === 'write' ? taskFor(g, id) : null
      if (!task) return
      const { endsAt, ...rest } = task
      toPlayer(id, { type: 'task', term, ...rest, remainingMs: Math.max(0, endsAt - now) })
    }
    // Pages `from`…`g.page` of the chain on screen, one message each, to everyone or to one peer.
    const sendReview = (g: Extract<Game, { phase: 'review' }>, from: number, to?: string) => {
      for (let page = from; page <= g.page; page++) {
        const content = reviewPage(g, g.chain, page)
        net.send(
          { type: 'review', term, seq: reviewSeqRef.current++, chain: g.chain, page, total: g.players.length, pageCount: pageCount(g), content },
          to,
        )
      }
    }
    const apply = (e: HostEvent) => {
      const prev = gameRef.current
      if (e.type === 'again') {
        if (prev?.phase !== 'end') return
        // Only who is still connected comes along, host first; the others can join the new lobby like anyone else.
        const connected = new Set(roster.peers.values())
        roster = { players: [me, ...prev.players.filter((p) => connected.has(p.id) && p.id !== me.id)], peers: roster.peers }
        setPlayers(roster.players)
        gameRef.current = null
        setGame(null)
        setSetup(false)
        net.send({ type: 'lobby', term })
        net.send(rosterMsg())
        sendState()
        return
      }
      const next = e.type === 'start' ? e.game : prev && reduce(prev, e)
      if (!next || next === prev) return
      gameRef.current = next
      setGame(next)
      const now = Date.now()
      // Players copy the game through the same reducer: an event is enough, and a submit carries just its page.
      if (e.type === 'start') sendState()
      else toHolders(eventReplica(term, ++seqRef.current, e, now))
      const was = prev?.phase === 'write' || prev?.phase === 'step' ? slotOf(prev) : null
      if (e.type === 'presence') {
        net.send(rosterMsg())
        // Only a step that moved on because of it needs anything more sent.
        if (next.phase === prev?.phase && (next.phase === 'review' || next.phase === 'end' || was === slotOf(next))) return
      }
      if (next.phase === 'end') net.send({ type: 'end', term })
      // Within a chain only the new page is news. A different chain, backwards included, has to be shown from its prompt.
      else if (next.phase === 'review') sendReview(next, prev?.phase === 'review' && prev.chain === next.chain ? next.page : 0)
      else if (was !== slotOf(next)) for (const p of next.players) sendTask(next, p.id, now)
      else net.send({ type: 'progress', term, step: slotOf(next), submitted: submitted(next) })
    }
    applyRef.current = apply
    const ticker = setInterval(() => apply({ type: 'tick', now: Date.now() }), TICK_MS)
    // Silence is how players tell that a host is gone, so say something at least every BEAT_MS.
    announce()
    // To everyone, because the new holders are not known until they say hello; only a holder of the old copy can use it.
    if (resumedRef.current) net.send(resumedRef.current)
    resumedRef.current = null
    const beat = setInterval(announce, BEAT_MS)
    // A game that outlives a reconnect, or that this page took over, starts with nobody connected but the host. Each player
    // is back on their next `hello`; whoever has not said it within HOST_GRACE_MS is offline, and the game stops waiting.
    const roll = setTimeout(() => {
      const connected = new Set(roster.peers.values())
      for (const p of gameRef.current?.players ?? []) {
        if (p.id !== me.id && !connected.has(p.id)) apply({ type: 'presence', id: p.id, online: false, now: Date.now() })
      }
    }, HOST_GRACE_MS)

    const offPeer = net.onPeer((e) => {
      if (e.kind === 'join') announce(e.peer)
      else if (!gameRef.current) update(removePeer(roster, e.peer))
      else {
        // Mid-game a player whose last connection left keeps the seat; the game just stops waiting for them.
        const next = removePeer(roster, e.peer)
        for (const p of roster.players) {
          if (!next.players.includes(p)) apply({ type: 'presence', id: p.id, online: false, now: Date.now() })
        }
        roster = next
      }
    })
    let probing: (() => void) | null = null
    const offMessage = net.onMessage((msg, from) => {
      if (msg.type === 'host') {
        // Another host. Of this room (a handover this page missed, or a second candidate), the better one stays host;
        // of another room that drew the same code, the newer room moves to a fresh code.
        const order = (gameRef.current?.players ?? roster.players).map((p) => p.id)
        if (beats({ ...msg, peer: from }, { term, lineage, openedAt, playerId: me.id, peer: '' }, order)) {
          if (msg.lineage === lineage) stepDown()
          else recode()
        }
      } else if (msg.type === 'submit') {
        const by = roster.peers.get(from)
        if (by) apply({ type: 'submit', by, step: msg.step, drawing: msg.drawing, now: Date.now() })
      } else if (msg.type === 'ping') {
        net.send({ type: 'pong' }, from)
      } else if (msg.type === 'pong') {
        probing?.()
        probing = null
      } else if (msg.type === 'sync') {
        const owner = roster.peers.get(from)
        if (owner && holders().includes(owner)) sendState(from)
      } else if (msg.type === 'hello') {
        const g = gameRef.current
        if (g) {
          // Mid-game only a player who has a seat counts: they get the game as it is now. Anyone else is turned away.
          if (!seated(g, msg.playerId)) {
            net.send({ type: 'started', term }, from)
            return
          }
          const next = addHello(roster, from, { id: msg.playerId, name: msg.name, online: true })
          if (next !== 'full') {
            const back = next.players !== roster.players
            roster = next
            if (back) apply({ type: 'presence', id: msg.playerId, online: true, now: Date.now() })
          }
          // Marking them online cannot move the game on, so what they get is the game as `g` was.
          // A page without a copy of the state asks for it (`sync`); a host that took over must not send all of it to everyone.
          net.send(rosterMsg(), from)
          if (g.phase === 'end') net.send({ type: 'end', term }, from)
          else if (g.phase === 'review') sendReview(g, 0, from)
          else {
            sendTask(g, msg.playerId, Date.now())
            net.send({ type: 'progress', term, step: slotOf(g), submitted: submitted(g) }, from)
          }
          return
        }
        const next = addHello(roster, from, { id: msg.playerId, name: msg.name, online: true })
        if (next === 'full') {
          net.send({ type: 'full', term }, from)
          return
        }
        // A reload leaves the list as it was, but the new connection still needs to see it.
        if (!update(next)) net.send(rosterMsg(), from)
      }
    })

    // A host back in the foreground with dead connections must not go on as host: no `pong` from anyone and it reloads,
    // which brings it back as a player. With nobody connected there is nobody to ask, and nothing to lose by staying.
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || roster.peers.size === 0) return
      probing?.()
      probing = probeHost({
        ping: () => net.send({ type: 'ping' }),
        after: (fn, ms) => {
          const timer = setTimeout(fn, ms)
          return () => clearTimeout(timer)
        },
        reload: () => location.reload(),
      })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(ticker)
      clearInterval(beat)
      clearTimeout(roll)
      offPeer()
      offMessage()
      document.removeEventListener('visibilitychange', onVisible)
      probing?.()
      applyRef.current = null
      setPlayers([me])
    }
  }, [net, code, online, init, self.id, self.name])

  // 自己出題 starts with everyone writing; the bank starts with every player holding a word.
  const begin = (now: number): Game => {
    const list = [...players]
    if (mode === 'own') return startWrite(list, seconds, now)
    const words = pickWords(banks.find((b) => b.id === bankId)!.words, list.length)
    return startGame(list, words.map((word): Prompt => ({ kind: 'word', word })), seconds, now)
  }

  const url = `${location.origin}/telephone?room=${code}`
  const qr = useMemo(() => renderSVG(url, { ecc: 'M', border: 2 }), [url])

  if (game?.phase === 'write' || game?.phase === 'step') {
    const task = taskFor(game, self.id)!
    return (
      <Step
        key={slotOf(task)}
        task={task}
        submitted={submitted(game).length}
        players={game.players}
        room={code}
        onSubmit={(drawing) => applyRef.current?.({ type: 'submit', by: self.id, step: slotOf(task), drawing, now: Date.now() })}
      />
    )
  }
  if (game?.phase === 'review') {
    const pages = Array.from({ length: game.page + 1 }, (_, page) => reviewPage(game, game.chain, page))
    return (
      <Review
        chain={game.chain}
        total={game.players.length}
        pageCount={pageCount(game)}
        page={game.page}
        pages={pages}
        players={game.players}
        actions={
          <>
            <Button
              variant="outline"
              size="lg"
              className="h-14 flex-1 text-xl"
              disabled={game.chain === 0 && game.page === 0}
              onClick={() => applyRef.current?.({ type: 'prev' })}
            >
              上一頁
            </Button>
            <Button variant="pop" size="lg" className="h-14 flex-1 text-xl" onClick={() => applyRef.current?.({ type: 'next' })}>
              下一頁
            </Button>
          </>
        }
      />
    )
  }
  if (game?.phase === 'end') {
    return (
      <main className="flex flex-1 flex-col gap-3 py-2">
        <div className="flex flex-1 flex-col items-center justify-center gap-4">
          <p role="status" className="stamp text-5xl">回顧完了</p>
          <p className="text-lg text-muted-foreground">{game.chains.length} 條傳話都看完了</p>
          <Offline players={game.players} />
        </div>
        <Button variant="pop" size="lg" className="h-16 w-full text-xl" onClick={() => applyRef.current?.({ type: 'again' })}>
          再玩一局
        </Button>
        <Button variant="outline" size="lg" className="w-full" onClick={() => applyRef.current?.({ type: 'prev' })}>
          上一頁
        </Button>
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
        mode={mode}
        bankId={bankId}
        seconds={seconds}
        players={online ? players.length : 0}
        onMode={setMode}
        onBank={setBankId}
        onSeconds={setSeconds}
        onBack={() => setSetup(false)}
        onStart={() => applyRef.current?.({ type: 'start', game: begin(Date.now()) })}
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
