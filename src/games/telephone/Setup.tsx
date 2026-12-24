import { Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { WordBank } from '@/games/banks'
import type { Seconds } from './game'
import { MIN_PLAYERS } from './player'

const CHOICES: Seconds[] = [
  { draw: 60, guess: 30 },
  { draw: 90, guess: 60 },
  { draw: 120, guess: 90 },
]

/** Where the prompts come from: a word bank, or every player writing their own. */
export type Mode = 'bank' | 'own'

const MODES: { mode: Mode; name: string; note: string }[] = [
  { mode: 'bank', name: '題庫', note: '從題庫抽題' },
  { mode: 'own', name: '自己出題', note: '每人手寫一題' },
]

type Props = {
  banks: readonly WordBank[]
  mode: Mode
  bankId: string
  seconds: Seconds
  players: number
  onMode: (mode: Mode) => void
  onBank: (id: string) => void
  onSeconds: (seconds: Seconds) => void
  onBack: () => void
  onStart: () => void
}

const optionClass =
  'cursor-pointer rounded-sm border-2 border-foreground/25 has-checked:border-foreground has-checked:bg-foreground has-checked:text-background has-focus-visible:ring-3 has-focus-visible:ring-ring has-disabled:cursor-not-allowed has-disabled:opacity-40'

/** Host only. Every player gets a different word, so a bank needs at least one word per player. Writing their own needs no bank. */
export default function Setup({ banks, mode, bankId, seconds, players, onMode, onBank, onSeconds, onBack, onStart }: Props) {
  const bank = banks.find((b) => b.id === bankId)
  const ready = players >= MIN_PLAYERS && (mode === 'own' || (bank !== undefined && bank.words.length >= players))

  return (
    <main className="flex flex-1 flex-col gap-6 py-2">
      <h1 className="misprint text-4xl font-display font-black">設定</h1>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-lg font-display font-black">出題方式</legend>
        <div className="grid grid-cols-2 gap-3">
          {MODES.map((m) => (
            <label key={m.mode} className={cn(optionClass, 'flex min-h-16 flex-col justify-center px-4 py-2')}>
              <input
                type="radio"
                name="mode"
                className="sr-only"
                checked={m.mode === mode}
                onChange={() => onMode(m.mode)}
              />
              <span className="font-display font-black">{m.name}</span>
              <span className="text-sm opacity-70">{m.note}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {mode === 'bank' && (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 text-lg font-display font-black">題庫</legend>
          <div className="grid grid-cols-2 gap-3 landscape:grid-cols-4">
            {banks.map((b) => (
              <label key={b.id} className={cn(optionClass, 'flex min-h-16 flex-col justify-center px-4 py-2')}>
                <input
                  type="radio"
                  name="bank"
                  className="sr-only"
                  checked={b.id === bankId}
                  disabled={b.words.length < players}
                  onChange={() => onBank(b.id)}
                />
                <span className="font-display font-black break-words">{b.name}</span>
                <span className="text-sm opacity-70">{b.words.length} 題</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-lg font-display font-black">每一步的時間</legend>
        <div className="grid grid-cols-3 gap-2">
          {CHOICES.map((choice) => (
            <label key={choice.draw} className={cn(optionClass, 'flex min-h-16 flex-col items-center justify-center font-bold')}>
              <input
                type="radio"
                name="seconds"
                className="sr-only"
                checked={choice.draw === seconds.draw}
                onChange={() => onSeconds(choice)}
              />
              <span>畫 {choice.draw} 秒</span>
              <span>猜 {choice.guess} 秒</span>
            </label>
          ))}
        </div>
        {mode === 'own' && <p className="text-sm opacity-70">寫題目的時間和「猜」一樣長</p>}
      </fieldset>

      <div className="mt-auto flex flex-col gap-3">
        <Button variant="pop" size="lg" className="h-16 w-full text-xl" disabled={!ready} onClick={onStart}>
          <Play aria-hidden="true" />
          {players < MIN_PLAYERS ? `還差 ${MIN_PLAYERS - players} 人` : `${players} 人開始`}
        </Button>
        <Button variant="outline" size="lg" className="w-full" onClick={onBack}>
          回大廳
        </Button>
      </div>
    </main>
  )
}
