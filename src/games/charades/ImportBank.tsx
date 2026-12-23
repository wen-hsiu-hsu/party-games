import { useEffect, useState } from 'react'
import { Check, ChevronLeft, Copy } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { aiPrompt, parseBank, type ParseResult } from '@/games/banks'

type Props = {
  onSave: (bank: { name: string; words: string[] }) => void
  onCancel: () => void
}

export default function ImportBank({ onSave, onCancel }: Props) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [text, setText] = useState('')
  const [result, setResult] = useState<ParseResult | null>(null)

  useEffect(() => {
    if (copyState === 'idle') return
    const timer = setTimeout(() => setCopyState('idle'), 2500)
    return () => clearTimeout(timer)
  }, [copyState])

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(aiPrompt)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }

  return (
    <main className="flex flex-1 flex-col gap-5 py-2">
      <header className="flex items-center gap-1">
        <Button variant="ghost" size="icon" onClick={onCancel} aria-label="返回設定">
          <ChevronLeft className="size-6" aria-hidden="true" />
        </Button>
        <h1 className="misprint text-3xl font-display font-black">匯入自訂題庫</h1>
      </header>

      <section className="flex flex-col gap-3" aria-labelledby="step-prompt">
        <h2 id="step-prompt" className="text-lg font-bold">
          1. 複製提示詞給 AI
        </h2>
        <p className="text-muted-foreground">
          貼到任何 AI 對話框，並把「＿＿＿」改成你想要的主題。
        </p>
        <pre className="rounded-xl bg-card p-3 text-sm font-sans leading-relaxed break-words whitespace-pre-wrap select-text ring-1 ring-foreground/10">
          {aiPrompt}
        </pre>
        <div className="flex items-center gap-3">
          <Button variant="secondary" onClick={copyPrompt}>
            {copyState === 'copied' ? (
              <Check aria-hidden="true" />
            ) : (
              <Copy aria-hidden="true" />
            )}
            複製
          </Button>
          <span role="status" className="text-sm text-muted-foreground">
            {copyState === 'copied' && '已複製'}
            {copyState === 'failed' && '複製失敗，請長按上方文字手動複製'}
          </span>
        </div>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="step-paste">
        <h2 id="step-paste" className="text-lg font-bold">
          2. 貼上 AI 的回覆
        </h2>
        <Textarea
          className="min-h-32"
          rows={6}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setResult(null)
          }}
          placeholder='{"name":"分類名","words":["…"]}'
          aria-label="AI 產生的題庫 JSON"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />
        <Button size="lg" onClick={() => setResult(parseBank(text))} disabled={!text.trim()}>
          檢查
        </Button>
        {result && !result.ok && (
          <p role="alert" className="rounded-xl bg-destructive/15 p-3 text-destructive">
            {result.error}
          </p>
        )}
        {result?.ok && (
          <Card className="gap-3 px-4" aria-label="題庫預覽">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-xl font-bold break-words">{result.bank.name}</h3>
              <span className="shrink-0 text-muted-foreground">共 {result.bank.words.length} 題</span>
            </div>
            <ul className="flex max-h-60 flex-wrap gap-2 overflow-y-auto">
              {result.bank.words.map((word) => (
                <li key={word}>
                  <Badge variant="secondary" className="h-7 px-3 text-sm whitespace-normal">
                    {word}
                  </Badge>
                </li>
              ))}
            </ul>
            <Button size="lg" onClick={() => onSave(result.bank)}>
              儲存
            </Button>
          </Card>
        )}
      </section>
    </main>
  )
}
