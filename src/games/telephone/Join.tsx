import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { joinNet } from './net'
import { pickHost } from './protocol'
import type { RoomCode } from './roomCode'

const SLOW_MS = 15_000

type Props = {
  code: RoomCode
  online: boolean
  onLeave: () => void
}

export default function Join({ code, online, onLeave }: Props) {
  // Peers that announced themselves as host, by peer id. The host to follow is derived, not stored.
  const [hosts, setHosts] = useState<ReadonlyMap<string, number>>(new Map())
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (!online) return
    const net = joinNet(code)
    net.onMessage((msg, from) => setHosts((prev) => new Map(prev).set(from, msg.openedAt)))
    net.onPeer((e) => {
      if (e.kind !== 'leave') return
      setHosts((prev) => {
        const next = new Map(prev)
        next.delete(e.peer)
        return next
      })
    })
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => {
      clearTimeout(timer)
      net.leave()
      setHosts(new Map())
      setSlow(false)
    }
  }, [code, online])

  const connected = pickHost(hosts) !== null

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
        ) : connected ? (
          <p role="status" className="stamp text-2xl">
            已連上主機
          </p>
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
