import { useEffect, useState, useSyncExternalStore } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { openRoom, type HostState } from './host'
import Join from './Join'
import Lobby from './Lobby'
import NameForm from './NameForm'
import { createNet } from './net'
import { getPlayerId, loadName, type Player } from './player'
import type { ReplicaMsg } from './protocol'
import { parseRoomCode, randomRoomCode, type RoomCode } from './roomCode'

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

const getOnline = () => navigator.onLine

export default function Telephone() {
  const online = useSyncExternalStore(subscribeOnline, getOnline)
  const [params, setParams] = useSearchParams()
  // True on the page that tapped 開房, until it leaves. A reload forgets it, so a reloaded host comes back as a player.
  const [opened, setOpened] = useState(false)
  const [name, setName] = useState(loadName)
  const [id] = useState(getPlayerId)
  const [editing, setEditing] = useState(false)

  // Everything past this point needs a nickname, a player arriving by QR included. A saved one skips the form, so a reload never asks again.
  if (!name || editing) {
    return (
      <NameForm
        initial={name}
        onDone={(n) => {
          setName(n)
          setEditing(false)
        }}
        onCancel={name ? () => setEditing(false) : undefined}
      />
    )
  }

  const self: Player = { id, name, online: true }

  // The URL is the source of truth for the room, the host's included, so a reload or a scanned QR lands in the same room.
  const room = parseRoomCode(params.get('room') ?? '')
  const enter = (code: RoomCode) => setParams({ room: code }, { replace: true })
  if (room) {
    return (
      <Room
        self={self}
        code={room}
        online={online}
        opened={opened}
        onRecode={() => enter(randomRoomCode())}
        onLeave={() => {
          setOpened(false)
          setParams({}, { replace: true })
        }}
      />
    )
  }

  return (
    <Menu
      online={online}
      name={name}
      onEditName={() => setEditing(true)}
      onHost={() => {
        setOpened(true)
        enter(randomRoomCode())
      }}
      onJoin={enter}
    />
  )
}

/** A host starts from a state; one that took over also has the replica that tells the players how to rebuild it. */
type Role = { kind: 'player' } | { kind: 'host'; state: HostState; resumed: ReplicaMsg | null }

type RoomProps = {
  self: Player
  code: RoomCode
  online: boolean
  /** This page opened the room, so it starts as its host. */
  opened: boolean
  onRecode: () => void
  onLeave: () => void
}

/**
 * One room and one connection, whatever this page's role. The page that opened the room starts as host; any other, a
 * reloaded host included, starts as a player. A player takes over when its host goes quiet and a host that hears a better
 * one steps down, both without leaving the room. `data-role` says which this page is.
 */
function Room({ self, code, online, opened, onRecode, onLeave }: RoomProps) {
  const [net] = useState(createNet)
  const [role, setRole] = useState<Role>(() => (opened ? { kind: 'host', state: openRoom(self, Date.now()), resumed: null } : { kind: 'player' }))
  useEffect(() => {
    if (!online) return
    net.open(code)
    return () => net.close()
  }, [net, code, online])

  return (
    <div className="contents" data-role={role.kind} data-term={role.kind === 'host' ? role.state.term : undefined}>
      {role.kind === 'host' ? (
        <Lobby
          net={net}
          self={self}
          code={code}
          online={online}
          init={role.state}
          resumed={role.resumed}
          onStepDown={() => setRole({ kind: 'player' })}
          onRecode={onRecode}
          onClose={onLeave}
        />
      ) : (
        <Join net={net} self={self} code={code} online={online} onTakeOver={(state, resumed) => setRole({ kind: 'host', state, resumed })} onLeave={onLeave} />
      )}
    </div>
  )
}

type MenuProps = {
  online: boolean
  name: string
  onEditName: () => void
  onHost: () => void
  onJoin: (code: RoomCode) => void
}

function Menu({ online, name, onEditName, onHost, onJoin }: MenuProps) {
  const [input, setInput] = useState('')
  const code = parseRoomCode(input)

  return (
    <main className="flex flex-1 flex-col gap-8 py-2">
      <header className="flex items-center gap-1">
        <Link
          to="/"
          aria-label="回首頁"
          className="flex size-11 items-center justify-center rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ChevronLeft className="size-6" aria-hidden="true" />
        </Link>
        <h1 className="misprint text-4xl font-display font-black">你畫我猜傳話</h1>
      </header>

      <p className="flex items-center gap-2 text-lg">
        <span>暱稱：{name}</span>
        <Button variant="outline" size="sm" onClick={onEditName}>
          改
        </Button>
      </p>

      {!online && (
        <p role="status" className="stamp self-start text-lg text-destructive">
          需要網路連線
        </p>
      )}

      <Button variant="pop" size="lg" className="h-16 w-full text-xl" disabled={!online} onClick={onHost}>
        開房
      </Button>

      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (code) onJoin(code)
        }}
      >
        <label htmlFor="room-code" className="text-lg font-display font-black">
          輸入房號加入
        </label>
        <div className="flex gap-3">
          <input
            id="room-code"
            aria-label="房號"
            inputMode="numeric"
            pattern="[0-9]{4}"
            maxLength={4}
            autoComplete="off"
            placeholder="0000"
            value={input}
            onChange={(e) => setInput(e.target.value.replace(/\D/g, ''))}
            className="h-14 min-w-0 flex-1 rounded-sm border-2 border-foreground bg-card px-4 text-center font-display text-3xl font-black tracking-[0.3em] outline-none placeholder:opacity-30 focus-visible:ring-3 focus-visible:ring-ring"
          />
          <Button type="submit" variant="outline" size="lg" disabled={!code}>
            加入
          </Button>
        </div>
      </form>
    </main>
  )
}
