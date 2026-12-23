import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { games } from '@/games/registry'
import Home from '@/pages/Home'

const gameRoutes = games.map(({ id, load }) => ({ id, Game: lazy(load) }))

export default function App() {
  return (
    <BrowserRouter>
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col landscape:max-w-3xl px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Suspense
          fallback={<p className="py-24 text-center text-muted-foreground">載入中…</p>}
        >
          <Routes>
            <Route path="/" element={<Home />} />
            {gameRoutes.map(({ id, Game }) => (
              <Route key={id} path={`/${id}`} element={<Game />} />
            ))}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </div>
    </BrowserRouter>
  )
}
