import { useEffect, useRef, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import Canvas from './Canvas'
import type { Drawing } from './drawing'
import type { ReviewPage } from './game'
import Offline from './Offline'
import type { Player } from './player'

type Props = {
  chain: number
  /** Number of chains. */
  total: number
  /** Pages in every chain: the prompt, then one per step. */
  pageCount: number
  page: number
  /** Page 0 up to `page` of the chain, oldest first. Earlier pages stay on screen above the newest. */
  pages: readonly ReviewPage[]
  /** Everyone in the game, to say who is offline. */
  players: readonly Player[]
  /** The host's buttons. Players leave it out. */
  actions?: ReactNode
}

const label = (p: ReviewPage) => (p.kind === 'prompt' ? `出題 · ${p.by}` : `${p.by} ${p.kind === 'draw' ? '畫' : '猜'}`)

function Picture({ drawing, label }: { drawing: Drawing; label: string }) {
  return (
    <div className="relative">
      <Canvas drawing={drawing} label={label} className="max-w-[calc(50dvh*3/4)]" />
      {drawing.length === 0 && <p className="absolute inset-0 flex items-center justify-center text-muted-foreground">空白</p>}
    </div>
  )
}

/** One chain, from its prompt to the page the host is on. The same view on the host and on every player. */
export default function Review({ chain, total, pageCount, page, pages, players, actions }: Props) {
  const newest = useRef<HTMLLIElement>(null)
  useEffect(() => {
    newest.current?.scrollIntoView({ block: 'nearest' })
  }, [chain, pages.length])

  return (
    <main className="flex flex-1 flex-col gap-3 py-2">
      <header className="sticky top-0 z-10 flex items-baseline justify-between gap-3 bg-background py-1">
        <p data-testid="review-chain" className="text-lg font-display font-black">
          第 {chain + 1} / {total} 條
        </p>
        <p data-testid="review-page-no" className="text-lg font-display font-black tabular-nums">
          {page + 1} / {pageCount} 頁
        </p>
      </header>
      <Offline players={players} />

      <ol aria-label="這條傳話" className={cn('flex flex-col gap-6', page > 0 && 'flex-1')}>
        {pages.map((p, i) => (
          <li
            key={i}
            ref={i === pages.length - 1 ? newest : undefined}
            data-testid="review-page"
            className="flex scroll-mb-28 flex-col gap-2"
          >
            <p className="text-lg font-display font-black">{label(p)}</p>
            {p.kind !== 'prompt' ? (
              <Picture drawing={p.drawing} label={label(p)} />
            ) : p.prompt.kind === 'word' ? (
              <p data-testid="review-word" className="misprint text-5xl font-display font-black break-words">
                {p.prompt.word}
              </p>
            ) : (
              <Picture drawing={p.prompt.drawing} label={label(p)} />
            )}
          </li>
        ))}
      </ol>
      {/* A chain's first page is only its prompt; without this the rest of the screen looks like something failed to load. */}
      {page === 0 && (
        <p role="status" className="flex flex-1 items-center justify-center text-center text-xl font-display font-black text-muted-foreground">
          {actions ? '按「下一頁」公開下一張' : '等待房主公開下一頁'}
        </p>
      )}

      {actions && <div className="sticky bottom-0 z-10 flex gap-3 bg-background py-2">{actions}</div>}
    </main>
  )
}
