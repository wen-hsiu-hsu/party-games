import { Link } from 'react-router'
import { Card } from '@/components/ui/card'
import { games } from '@/games/registry'

export default function Home() {
  return (
    <main className="flex flex-1 flex-col gap-6 py-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold">派對遊戲</h1>
        <p className="text-muted-foreground">選一款遊戲開始</p>
      </header>
      <ul className="flex flex-col gap-3">
        {games.map(({ id, name, players, icon: Icon }) => (
          <li key={id}>
            <Link
              to={`/${id}`}
              className="block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Card className="flex-row items-center gap-4 px-4 active:bg-secondary">
                <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                  <Icon className="size-8" aria-hidden="true" />
                </span>
                <span className="flex flex-col">
                  <span className="text-xl font-bold">{name}</span>
                  <span className="text-muted-foreground">{players}</span>
                </span>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
