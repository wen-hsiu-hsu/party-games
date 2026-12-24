import { useEffect, useMemo, useState } from 'react'
import { renderSVG } from 'uqr'
import { Button } from '@/components/ui/button'
import { joinNet } from './net'
import { applyPeer, countUsers } from './protocol'
import { randomRoomCode } from './roomCode'

type Props = {
  online: boolean
  onClose: () => void
}

export default function Lobby({ online, onClose }: Props) {
  const [code, setCode] = useState(randomRoomCode)
  const [peers, setPeers] = useState<ReadonlyMap<string, string>>(new Map())

  useEffect(() => {
    if (!online) return
    const openedAt = Date.now()
    const net = joinNet(code)
    net.onPeer((e) => {
      setPeers((prev) => applyPeer(prev, e))
      if (e.kind === 'join') net.send({ type: 'host', term: 0, openedAt }, e.peer)
    })
    net.onMessage((msg) => {
      // Another host already has this room, or opened it in the same millisecond (neither side can tell who wins
      // without its own peer id, so both move). Take a fresh code; the effect rejoins under it.
      if (msg.openedAt <= openedAt) setCode(randomRoomCode())
    })
    return () => {
      net.leave()
      setPeers(new Map())
    }
  }, [code, online])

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
              {`已連線 ${countUsers(peers)} 人`}
            </p>
          ) : (
            <p role="status" className="stamp text-lg text-destructive">
              需要網路連線
            </p>
          )}
        </div>
        <div
          role="img"
          aria-label={`加入房間 ${code} 的 QR code`}
          className="size-64 shrink-0 rounded-sm bg-white p-1 [&>svg]:size-full"
          style={{ shapeRendering: 'crispEdges' }}
          dangerouslySetInnerHTML={{ __html: qr }}
        />
      </div>

      <Button variant="outline" size="lg" className="w-full" onClick={onClose}>
        關房
      </Button>
    </main>
  )
}
