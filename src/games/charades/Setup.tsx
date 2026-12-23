import { Check, ChevronLeft, Play, Plus, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { WordBank } from './banks'

const SECONDS_CHOICES = [30, 60, 90, 120]

type Props = {
  banks: WordBank[]
  bankId: string
  seconds: number
  onBank: (id: string) => void
  onSeconds: (seconds: number) => void
  onDeleteBank: (bank: WordBank) => void
  onImport: () => void
  onStart: () => void
}

const optionClass =
  'cursor-pointer rounded-xl bg-card ring-1 ring-foreground/10 has-checked:bg-primary has-checked:text-primary-foreground has-checked:ring-primary has-focus-visible:ring-3 has-focus-visible:ring-ring'

export default function Setup({
  banks,
  bankId,
  seconds,
  onBank,
  onSeconds,
  onDeleteBank,
  onImport,
  onStart,
}: Props) {
  return (
    <main className="flex flex-1 flex-col gap-6 py-2">
      <header className="flex items-center gap-1">
        <Link
          to="/"
          aria-label="回首頁"
          className="flex size-11 items-center justify-center rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ChevronLeft className="size-6" aria-hidden="true" />
        </Link>
        <h1 className="text-2xl font-bold">比手畫腳</h1>
      </header>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-lg font-bold">選擇題庫</legend>
        <div className="grid grid-cols-2 gap-3 landscape:grid-cols-5">
          {banks.map((bank) => (
            <div key={bank.id} className="relative">
              <label className={cn(optionClass, 'flex min-h-16 flex-col justify-center px-4 py-2')}>
                <input
                  type="radio"
                  name="bank"
                  className="sr-only"
                  checked={bank.id === bankId}
                  onChange={() => onBank(bank.id)}
                />
                <span className={cn('font-bold break-words', bank.custom && 'pr-9')}>{bank.name}</span>
                <span className="text-sm opacity-70">{bank.words.length} 題</span>
                {bank.id === bankId && (
                  <Check className="absolute right-3 bottom-3 size-5" aria-hidden="true" />
                )}
              </label>
              {bank.custom && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute top-0 right-0 size-10"
                  aria-label={`刪除題庫「${bank.name}」`}
                  onClick={() => onDeleteBank(bank)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              )}
            </div>
          ))}
        </div>
        <Button variant="outline" onClick={onImport}>
          <Plus aria-hidden="true" />
          匯入自訂題庫
        </Button>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-lg font-bold">每回合時間</legend>
        <div className="grid grid-cols-4 gap-2">
          {SECONDS_CHOICES.map((choice) => (
            <label
              key={choice}
              className={cn(optionClass, 'flex min-h-14 items-center justify-center font-bold')}
            >
              <input
                type="radio"
                name="seconds"
                className="sr-only"
                checked={choice === seconds}
                onChange={() => onSeconds(choice)}
              />
              {choice} 秒
            </label>
          ))}
        </div>
      </fieldset>

      <div className="sticky bottom-0 -mx-4 mt-auto bg-background/95 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button size="lg" className="h-16 w-full text-xl font-bold" onClick={onStart}>
          <Play aria-hidden="true" />
          開始
        </Button>
      </div>
    </main>
  )
}
