import { useEffect, useState, type Dispatch } from 'react'
import { goTone, tickTone } from './audio'
import type { RoundAction } from './round'

const START_FROM = 3

type Props = { dispatch: Dispatch<RoundAction> }

export default function Countdown({ dispatch }: Props) {
  const [count, setCount] = useState(START_FROM)

  useEffect(() => {
    if (count === 0) {
      goTone()
      dispatch({ type: 'go', now: Date.now() })
      return
    }
    tickTone()
    const timer = setTimeout(() => setCount(count - 1), 1000)
    return () => clearTimeout(timer)
  }, [count, dispatch])

  return (
    <main className="flex h-full flex-col items-center justify-center gap-2 text-center">
      <p className="text-xl text-muted-foreground">把手機舉到額頭，螢幕朝外</p>
      <p role="timer" className="text-[min(40vw,60vh)] leading-none font-bold text-primary tabular-nums">
        {count}
      </p>
    </main>
  )
}
