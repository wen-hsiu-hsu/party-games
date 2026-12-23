import { Check, SkipForward } from 'lucide-react'
import { Link } from 'react-router'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { score, type RoundResult } from './round'

type Props = {
  results: RoundResult[]
  onAgain: () => void
  onSetup: () => void
}

export default function Ended({ results, onAgain, onSetup }: Props) {
  return (
    <main className="flex flex-1 flex-col gap-4 pt-4">
      <h1 className="text-center text-4xl font-bold landscape:text-3xl">
        答對 <span className="text-primary tabular-nums">{score(results)}</span> 題
      </h1>

      {results.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">這回合還沒有題目就結束了</p>
      ) : (
        <ol className="flex flex-wrap content-start gap-2" aria-label="這回合的題目">
          {results.map(({ word, outcome }, i) =>
            outcome === 'correct' ? (
              <li
                key={i}
                className="flex items-center gap-1.5 rounded-full bg-success/15 px-3.5 py-1.5 text-lg font-bold text-success ring-1 ring-success/40"
              >
                <Check className="size-4 shrink-0" aria-hidden="true" />
                {word}
                <span className="sr-only">答對</span>
              </li>
            ) : (
              <li
                key={i}
                className="flex items-center gap-1.5 rounded-full bg-secondary px-3.5 py-1.5 text-lg font-medium text-muted-foreground"
              >
                <SkipForward className="size-4 shrink-0" aria-hidden="true" />
                {word}
                <span className="sr-only">跳過</span>
              </li>
            ),
          )}
        </ol>
      )}

      <div className="sticky bottom-0 -mx-4 mt-auto flex flex-col gap-3 bg-background/95 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] landscape:flex-row">
        <Button size="lg" className="landscape:h-11 landscape:flex-1" onClick={onAgain}>
          再玩一回合
        </Button>
        <div className="grid grid-cols-2 gap-3 landscape:flex-1">
          <Button variant="secondary" onClick={onSetup}>
            回設定
          </Button>
          <Link to="/" className={cn(buttonVariants({ variant: 'secondary' }))}>
            回首頁
          </Link>
        </div>
      </div>
    </main>
  )
}
