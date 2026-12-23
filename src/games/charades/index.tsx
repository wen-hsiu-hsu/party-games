import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router'

export default function Charades() {
  return (
    <main className="flex flex-1 flex-col gap-4 py-4">
      <Link to="/" className="flex h-11 w-fit items-center gap-1 text-muted-foreground">
        <ChevronLeft className="size-5" aria-hidden="true" />
        首頁
      </Link>
      <h1 className="text-2xl font-bold">比手畫腳</h1>
    </main>
  )
}
