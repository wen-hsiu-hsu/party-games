import { useState, useSyncExternalStore } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import CanvasSandbox from './CanvasSandbox'
import Join from './Join'
import Lobby from './Lobby'
import NameForm from './NameForm'
import { getPlayerId, loadName, type Player } from './player'
import { parseRoomCode } from './roomCode'

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

const getOnline = () => navigator.onLine

type View = 'menu' | 'host' | 'canvas'

export default function Telephone() {
  const online = useSyncExternalStore(subscribeOnline, getOnline)
  const [params, setParams] = useSearchParams()
  const [view, setView] = useState<View>('menu')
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

  const self: Player = { id, name }

  // The URL is the source of truth for a player, so a reload or a scanned QR lands in the same room.
  const room = parseRoomCode(params.get('room') ?? '')
  if (room) return <Join self={self} code={room} online={online} onLeave={() => setParams({}, { replace: true })} />
  if (view === 'host') return <Lobby self={self} online={online} onClose={() => setView('menu')} />
  if (view === 'canvas') return <CanvasSandbox />

  return (
    <Menu
      online={online}
      name={name}
      onEditName={() => setEditing(true)}
      onHost={() => setView('host')}
      onCanvas={() => setView('canvas')}
      onJoin={(code) => setParams({ room: code }, { replace: true })}
    />
  )
}

type MenuProps = {
  online: boolean
  name: string
  onEditName: () => void
  onHost: () => void
  onCanvas: () => void
  onJoin: (code: string) => void
}

function Menu({ online, name, onEditName, onHost, onCanvas, onJoin }: MenuProps) {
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

      {import.meta.env.DEV && (
        <Button variant="outline" className="mt-auto self-start" onClick={onCanvas}>
          畫布（開發用）
        </Button>
      )}
    </main>
  )
}
