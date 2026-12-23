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
  const correct = score(results)

  return (
    <main className="flex flex-1 flex-col gap-4 pt-4">
      <header className="flex items-end gap-3 border-b-2 border-foreground pb-3">
        <h1 className="flex items-end gap-2">
          <span className="misprint text-8xl leading-[0.85] font-display font-black tracking-tighter tabular-nums landscape:text-7xl">
            {correct}
          </span>
          <span className="flex flex-col pb-1 text-xl leading-tight font-display font-black">
            <span>題</span>
            <span>答對</span>
          </span>
        </h1>
        {correct > 0 && (
          <span
            aria-hidden="true"
            className="stamp mb-2 ml-auto -rotate-12 text-3xl text-[var(--pop)]"
          >
            讚
          </span>
        )}
      </header>

      {results.length === 0 ? (
        <p className="py-8 text-center text-muted-foreground">這回合還沒有題目就結束了</p>
      ) : (
        <ol className="flex flex-wrap content-start gap-2" aria-label="這回合的題目">
          {results.map(({ word, outcome }, i) =>
            outcome === 'correct' ? (
              <li
                key={i}
                className="rounded-sm border-2 border-foreground bg-foreground px-3 py-1 text-lg font-display font-black text-background"
              >
                {word}
                <span className="sr-only">答對</span>
              </li>
            ) : (
              <li
                key={i}
                className="rounded-sm border-2 border-dashed border-foreground/50 px-3 py-1 text-lg font-medium text-muted-foreground"
              >
                {word}
                <span className="sr-only">跳過</span>
              </li>
            ),
          )}
        </ol>
      )}

      <div className="sticky bottom-0 -mx-4 mt-auto flex bg-background flex-col gap-3 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] landscape:flex-row">
        <Button
          variant="pop"
          size="lg"
          className="text-xl landscape:h-11 landscape:flex-1"
          onClick={onAgain}
        >
          再玩一回合
        </Button>
        <div className="grid grid-cols-2 gap-3 landscape:flex-1">
          <Button variant="outline" onClick={onSetup}>
            回設定
          </Button>
          <Link to="/" className={cn(buttonVariants({ variant: 'outline' }))}>
            回首頁
          </Link>
        </div>
      </div>
    </main>
  )
}
