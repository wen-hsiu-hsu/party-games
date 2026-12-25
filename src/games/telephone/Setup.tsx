import { cn } from '@/lib/utils'
import type { WordBank } from '@/games/banks'
import type { StepKind } from './chain'
import type { Seconds } from './game'

const CHOICES: Record<StepKind, number[]> = { draw: [60, 90, 120], guess: [30, 60, 90] }
const KIND_NAMES: Record<StepKind, string> = { draw: '畫', guess: '猜' }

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
}

const optionClass =
  'cursor-pointer rounded-sm border-2 border-foreground/25 has-checked:border-foreground has-checked:bg-foreground has-checked:text-background has-focus-visible:ring-3 has-focus-visible:ring-ring has-disabled:cursor-not-allowed has-disabled:opacity-40'

/** The host's choices for the next game, on the lobby page under the room code. */
export default function Setup({ banks, mode, bankId, seconds, players, onMode, onBank, onSeconds }: Props) {
  return (
    <section aria-label="設定" className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-lg font-display font-black">出題方式</legend>
        <div className="grid grid-cols-2 gap-3">
          {MODES.map((m) => (
            <label key={m.mode} className={cn(optionClass, 'flex min-h-14 flex-col justify-center px-4 py-2')}>
              <input type="radio" name="mode" className="sr-only" checked={m.mode === mode} onChange={() => onMode(m.mode)} />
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
              <label key={b.id} className={cn(optionClass, 'flex min-h-14 flex-col justify-center px-4 py-2')}>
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

      {(['draw', 'guess'] as const).map((kind) => (
        <fieldset key={kind} className="flex flex-col gap-3">
          <legend className="mb-3 text-lg font-display font-black">{KIND_NAMES[kind]}的時間</legend>
          <div className="grid grid-cols-3 gap-2">
            {CHOICES[kind].map((s) => (
              <label key={s} className={cn(optionClass, 'flex min-h-12 items-center justify-center font-bold')}>
                <input
                  type="radio"
                  name={kind}
                  className="sr-only"
                  checked={seconds[kind] === s}
                  onChange={() => onSeconds({ ...seconds, [kind]: s })}
                />
                {s} 秒
              </label>
            ))}
          </div>
          {kind === 'guess' && mode === 'own' && <p className="text-sm opacity-70">寫題目的時間和「猜」一樣長</p>}
        </fieldset>
      ))}
    </section>
  )
}
