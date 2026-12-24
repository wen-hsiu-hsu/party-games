import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { cleanName, MAX_NAME, saveName } from './player'

type Props = {
  initial: string | null
  onDone: (name: string) => void
  /** Only when there is a name to go back to. */
  onCancel?: () => void
}

export default function NameForm({ initial, onDone, onCancel }: Props) {
  const [value, setValue] = useState(initial ?? '')
  const name = cleanName(value)

  return (
    <main className="flex flex-1 flex-col gap-6 py-2">
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name) return
          saveName(name)
          onDone(name)
        }}
      >
        <h1 className="misprint text-4xl font-display font-black">你的暱稱</h1>
        <input
          id="nickname"
          name="nickname"
          aria-label="暱稱"
          maxLength={MAX_NAME}
          autoFocus
          autoComplete="off"
          placeholder="大家怎麼叫你"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-14 w-full rounded-sm border-2 border-foreground bg-card px-4 font-display text-2xl font-black outline-none placeholder:opacity-30 focus-visible:ring-3 focus-visible:ring-ring"
        />
        <Button type="submit" variant="pop" size="lg" className="h-16 w-full text-xl" disabled={!name}>
          確定
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" size="lg" className="w-full" onClick={onCancel}>
            取消
          </Button>
        )}
      </form>
    </main>
  )
}
