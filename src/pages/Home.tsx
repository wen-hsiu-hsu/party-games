import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { games } from '@/games/registry'

export default function Home() {
  return (
    <main className="relative flex flex-1 flex-col gap-8 py-6">
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 -inset-x-4 overflow-hidden">
        <div className="halftone absolute -top-4 -right-12 size-60 rounded-full" />
      </div>
      <header className="relative flex flex-col gap-4 pt-12">
        <p className="text-sm font-bold tracking-wider">NO.01 · 手機派對遊戲</p>
        <h1 className="misprint text-7xl leading-[1.05] font-display font-black">
          派對
          <br />
          遊戲
        </h1>
      </header>
      <ul className="relative border-t-2 border-foreground">
        {games.map(({ id, name, players }, i) => (
          <li key={id} className="border-b-2 border-foreground">
            <Link
              to={`/${id}`}
              className="flex items-center gap-4 py-5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted"
            >
              <span className="text-lg font-display font-black text-[var(--pop)] tabular-nums">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="flex flex-1 flex-col">
                <span className="text-3xl font-display font-black">{name}</span>
                <span className="text-muted-foreground">{players}</span>
              </span>
              <ArrowRight className="size-7" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
