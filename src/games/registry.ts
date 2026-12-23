import type { ComponentType } from 'react'

export type GameMeta = {
  id: string
  name: string
  players: string
  load: () => Promise<{ default: ComponentType }>
}

export const games: GameMeta[] = [
  {
    id: 'charades',
    name: '比手畫腳',
    players: '3 人以上',
    load: () => import('./charades'),
  },
]
