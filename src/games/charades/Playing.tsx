import { useEffect, useState, type Dispatch } from 'react'
import { cn } from '@/lib/utils'
import { beep, correctTone, deniedTone, endTone, skipTone } from './audio'
import type { RoundAction, RoundState } from './round'
import { useTilt } from './useTilt'

const ANSWER_MS = 600
const LATE_SECONDS = 15

type Answer = 'correct' | 'skip'
type Leaving = { word: string; kind: Answer; index: number }

type Props = {
  round: Extract<RoundState, { phase: 'playing' }>
  dispatch: Dispatch<RoundAction>
  active: boolean
}

const wordClass =
  'text-[clamp(3rem,min(14vw,30vh),9rem)] leading-tight font-display font-black break-words text-balance misprint'

export default function Playing({ round, dispatch, active }: Props) {
  const [now, setNow] = useState(() => Date.now())
  const [remainingAtMount] = useState(() => round.endsAt - Date.now())
  const [leaving, setLeaving] = useState<Leaving | null>(null)
  const remaining = Math.max(0, Math.ceil((round.endsAt - now) / 1000))
  const late = remaining <= LATE_SECONDS

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (remaining === 0) {
      endTone()
      dispatch({ type: 'timeUp' })
    } else if (remaining <= 5) {
      beep()
    }
  }, [remaining, dispatch])

  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(() => setLeaving(null), ANSWER_MS)
    return () => clearTimeout(timer)
  }, [leaving])

  function answer(kind: Answer) {
    if (leaving || !active) return
    if (kind === 'skip' && round.skipsLeft === 0) {
      deniedTone()
      return
    }
    dispatch({ type: kind })
    if (kind === 'correct') correctTone()
    else skipTone()
    setLeaving({ word: round.deck[round.index], kind, index: round.index })
  }

  useTilt((tilt) => answer(tilt === 'down' ? 'correct' : 'skip'))

  const barStyle = {
    animation: `drain ${round.seconds}s linear ${remainingAtMount - round.seconds * 1000}ms forwards`,
  }
  const entering = leaving?.index === round.index - 1 ? leaving.kind : null

  return (
    <main data-still-paper className="relative h-full overflow-hidden select-none">
      <button
        type="button"
        onClick={() => answer('correct')}
        className="absolute inset-y-0 left-0 flex w-1/2 items-end justify-start pb-[max(2.25rem,calc(env(safe-area-inset-bottom)+1.5rem))] pl-[max(2.5rem,calc(env(safe-area-inset-left)+1rem))] text-xl font-display font-black text-[var(--pop)]"
      >
        ← 答對
      </button>
      <button
        type="button"
        onClick={() => answer('skip')}
        className="absolute inset-y-0 right-0 flex w-1/2 items-end justify-end pr-[max(2.5rem,calc(env(safe-area-inset-right)+1rem))] pb-[max(2.25rem,calc(env(safe-area-inset-bottom)+1.5rem))] text-xl font-display font-black"
      >
        跳過 →
      </button>

      {(['top', 'bottom'] as const).map((edge) => (
        <div
          key={edge}
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-x-[max(2.5rem,calc(env(safe-area-inset-left)+1rem),calc(env(safe-area-inset-right)+1rem))] h-1 bg-foreground/12',
            edge === 'top'
              ? 'top-[max(0.75rem,env(safe-area-inset-top))]'
              : 'bottom-[max(0.75rem,env(safe-area-inset-bottom))]',
          )}
        >
          <div
            className={cn('h-full transition-colors duration-300', late ? 'bg-[var(--pop)]' : 'bg-foreground')}
            style={barStyle}
          />
        </div>
      ))}

      <div className="pointer-events-none relative flex h-full flex-col px-[max(2.5rem,calc(env(safe-area-inset-left)+1rem),calc(env(safe-area-inset-right)+1rem))] pt-[max(1.5rem,calc(env(safe-area-inset-top)+0.75rem))] pb-16">
        <header className="flex items-start justify-between gap-3">
          <p
            role="timer"
            className={cn('text-5xl font-display font-black tabular-nums tracking-tight', late && 'text-[var(--pop)]')}
          >
            {remaining}
            <span className="sr-only">秒</span>
          </p>
          <p className="pt-2 text-lg font-bold">跳過剩 {round.skipsLeft}</p>
          <button
            type="button"
            className="pointer-events-auto h-9 rounded-sm border-2 border-foreground px-3 font-bold"
            onClick={() => dispatch({ type: 'timeUp' })}
          >
            結束
          </button>
        </header>

        <div className="relative flex-1 text-center">
          {leaving && (
            <div
              key={`out-${leaving.index}`}
              className="absolute inset-0 flex items-center justify-center"
              aria-hidden="true"
            >
              {leaving.kind === 'correct' ? (
                <p
                  data-motion
                  className={cn(wordClass, 'relative')}
                  style={{ animation: `push-out ${ANSWER_MS}ms both` }}
                >
                  <span
                    data-motion
                    className="inline-block"
                    style={{ animation: `word-squash ${ANSWER_MS}ms both` }}
                  >
                    {leaving.word}
                  </span>
                  <span
                    data-motion
                    className="stamp absolute right-[-0.3em] bottom-[-0.25em] text-[0.45em] text-[var(--ink)] mix-blend-multiply [text-shadow:none]"
                    style={{ animation: `ghost-settle ${ANSWER_MS}ms both` }}
                  >
                    答對
                  </span>
                  <span
                    data-motion
                    className="stamp absolute right-[-0.3em] bottom-[-0.25em] bg-[color-mix(in_srgb,var(--paper)_94%,transparent)] text-[0.45em] text-[var(--pop)] [text-shadow:none]"
                    style={{ animation: `stamp-drop ${ANSWER_MS}ms both` }}
                  >
                    答對
                  </span>
                </p>
              ) : (
                <div className="relative">
                  <p
                    data-motion
                    className={cn(wordClass, 'absolute inset-0 text-[var(--pop)] [text-shadow:none]')}
                    style={{ animation: `fling-trail ${ANSWER_MS}ms both` }}
                  >
                    {leaving.word}
                  </p>
                  <p
                    data-motion
                    className={cn(wordClass, 'relative')}
                    style={{ animation: `fling-right ${ANSWER_MS}ms both` }}
                  >
                    {leaving.word}
                  </p>
                </div>
              )}
            </div>
          )}
          <div key={round.index} className="absolute inset-0 flex items-center justify-center">
            <p
              data-motion={entering ? '' : undefined}
              className={wordClass}
              style={
                entering
                  ? {
                      animation: `${entering === 'correct' ? 'slide-in-right' : 'slide-in-left'} ${ANSWER_MS}ms both`,
                    }
                  : undefined
              }
            >
              {round.deck[round.index]}
            </p>
          </div>
        </div>
      </div>

      <p role="status" className="sr-only">
        {leaving ? (leaving.kind === 'correct' ? '答對' : '跳過') : ''}
      </p>
    </main>
  )
}
