# Home

The landing page lists every playable game as a numbered row; tapping a row opens that game. In dev builds the list has 比手畫腳 and 你畫我猜傳話; in production builds only 比手畫腳.

## Sub-features

- `home.list`: rows show name and player count (`3 人以上`, `3–10 人`).
- `home.open`: tapping a row navigates to `/<id>`.
- `home.fallback`: unknown paths redirect to `/`.

## How to get to it (user POV)

- Open the app URL (`/`), or the installed PWA icon.
- 回首頁 links on every game page.

## Driving it with chrome-devtools MCP

Preconditions: baseline; portrait viewport.

- **List**: `navigate_page { type: "url", url: "<URL>/" }`, `take_snapshot` → links named `01 比手畫腳 3 人以上 …` and `02 你畫我猜傳話 3–10 人 …`.
- **Open**: `click` the 比手畫腳 link → URL `/charades`, heading `比手畫腳`.
- **Fallback**: navigate to `<URL>/nope` → URL becomes `/`.

## Gotchas

- 你畫我猜傳話 is absent from `pnpm build`/`preview` on purpose (`import.meta.env.DEV`). Its absence there is not a bug.
- First load lazy-loads the game chunk and shows `載入中…`; wait for the heading, not the URL.
