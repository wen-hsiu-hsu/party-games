import type { Player } from './player'

/** Who is not connected right now. Shown mid-game where players wait, so nobody wonders why a step does not move. */
export default function Offline({ players }: { players: readonly Player[] }) {
  const away = players.filter((p) => !p.online)
  if (away.length === 0) return null
  return (
    <p role="status" data-testid="offline" className="text-center text-muted-foreground">
      離線：{away.map((p) => p.name).join('、')}
    </p>
  )
}
