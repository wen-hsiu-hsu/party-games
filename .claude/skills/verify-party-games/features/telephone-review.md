# Telephone review

The review of 你畫我猜傳話 (dev builds only) after the last step. Each chain has N + 1 pages in the word bank (N in 自己出題, whose game has N−1 steps): the prompt word (`出題 · <owner>`), then what each player drew or guessed (`<name> 畫` / `<name> 猜`). The host flips with 上一頁 and 下一頁 and every phone shows the same chain up to the current page, earlier pages staying above the newest. After the last page of the last chain the host sees `回顧完了` with 再玩一局, 上一頁 and 關房; players see `回顧完了` and wait. 再玩一局 returns every phone to the lobby roster.

## Sub-features

- `review.page`: header `第 c / N 條` and `p / M 頁` (M = N+1, or N in 自己出題) (`[data-testid=review-chain]`, `[data-testid=review-page-no]`), one `[data-testid=review-page]` per page shown, a word in `[data-testid=review-word]` or a canvas named like its label (`阿明 畫`, not `上一頁`), `空白` over a blank drawing.
- `review.first-page-hint`: while a chain shows only its prompt (page 1), a `[role=status]` fills the empty space: players `等待房主公開下一頁`, host `按「下一頁」公開下一張`. It is gone from page 2 on.
- `review.flip`: host buttons `上一頁` (disabled on chain 1 page 1) and `下一頁`. Next on the last page of a chain starts the next chain at its prompt; previous on a prompt goes to the last page of the chain before. Each flip sends one page (`review`); a flip into another chain, backwards included, sends pages 0…p of that chain.
- `review.end`: after the last page of the last chain, `回顧完了`. Host: `再玩一局`, `上一頁` (back to the last page of the last chain), `關房`. Players: waiting text and `離開`.
- `review.again`: `再玩一局` → host lobby with the same roster (`N / 10 人`, same mode, bank and both seconds checked on the same page), players show `已連上主機` and the same list.
- `review.reload`: a player who reloads mid-review gets pages 0…p of the current chain back (in the end state, the end screen).

## How to get to it (user POV)

- Play a whole word-bank game ([telephone-flow.md](telephone-flow.md)); the review starts by itself when the last step is in.

## Driving it with chrome-devtools MCP

Preconditions: three contexts `t-a` (host), `t-b`, `t-c` in one room, portrait viewport, names preset in localStorage, harness installed on every page, then `scripts/review-probe.js` the same way. Run `__review.watch()` on every page **before the last step is submitted**. Pick short times (`畫 60 秒 猜 30 秒`); all three submitting advances early.

- **Draw distinct shapes**: on every step `__review.drawn(k)` with `k = playerIndex * 3 + step` (3 players), then `take_snapshot` and `click` `送出`. The returned bounding box is what the review must show later. With more than 3 players use another `k`; `shape(k)` is defined for any k but boxes only stay distinct for k in 0…8.
- **Flip**: one `click` per tool call on `下一頁` / `上一頁` from the latest snapshot (the button keeps its uid while the review shows, the end screen has other uids). Keep at least 0.5 s between flips: the probe takes its pixel reading 300 ms after a screen change and skips a screen that changed again before that.
- **Compare**: at the end `__review.log()` on each page, saved with `evaluate_script { filePath: "<main repo>/.claude/verify-runs/<run>/log-host.json" }` (`log-b.json`, `log-c.json`), then `node <run>/analyze.mjs <run folder>` (copy it from an earlier run folder if absent). It prints, per flip, whether the three screens match (label, word, canvas size, inked pixels, bounding box, hash), whether each picture matches the shape drawn at that step, and the click-to-screen latency.
- **Reload mid-review**: save `log-b.json` as `log-b-before-reload.json` first, `navigate_page { type: "reload", initScript }` with a tiny MutationObserver that records `Date.now()` and the number of `[data-testid=review-page]` on every change (gives reload-to-full-chain time), reinstall `review-probe.js` and `__review.watch()`, compare `__review.read()` with the host's.
- **Play again**: `click` `再玩一局`, then read `[role=status]` and `[data-testid=roster-name]` on every page. Check the lobby page still has the chosen bank and both seconds checked.
- **Errors**: `list_console_messages { types: ["error","warn","issue"] }` and `__verify.errors()` on every page.

## Gotchas

- Never read a live canvas with `getImageData` more than once (what `__verify.pixels` does): after two readbacks Chrome rasterises that canvas on the CPU, a later repaint antialiases differently (+2 % inked pixels measured), and a hash comparison against a canvas that was not read fails for no app reason. `review-probe.js` reads a copy.
- The latency measured (click event to DOM commit, one machine clock) is a loopback data channel plus React; it excludes paint and Wi‑Fi.
- A player who reloads is dropped from the roster when the old connection leaves and comes back last (known, T8 keeps places). 再玩一局 shows that order.
- The full-page screenshot of a long review shows the sticky header in the middle of the page; take viewport shots for the host buttons.
- Not covered on desktop: Wake Lock during the review, phones, 10 players (unit tests cover the page maths up to 10).
