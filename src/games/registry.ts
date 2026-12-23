import type { ComponentType } from 'react'
import { Drama, type LucideIcon } from 'lucide-react'

export type GameMeta = {
  id: string
  name: string
  players: string
  icon: LucideIcon
  load: () => Promise<{ default: ComponentType }>
}

export const games: GameMeta[] = [
  {
    id: 'charades',
    name: '比手畫腳',
    players: '3 人以上',
    icon: Drama,
    load: () => import('./charades'),
  },
]
