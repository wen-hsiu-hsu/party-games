# Telephone own-prompt mode (自己出題)

The second way to start 你畫我猜傳話 (dev builds only): instead of a bank word, every player writes their own prompt on the canvas before step 1. The host picks 出題方式 on the lobby page (題庫 default, 自己出題). In 自己出題 the bank list is hidden and a bank with too few words no longer blocks the start. The write phase (`寫題目`) lasts as long as the chosen guess time; when everyone has submitted it ends early, and anyone missing gets a blank prompt (the host fills it 3 s after the deadline; a phone normally submits first). Writing counts as the writer's turn on their own chain, so the chain then visits the other N−1 players: N−1 steps, and the prompt is drawn by the next player (D7, 2026-12-25). Step 1 shows the previous player's handwriting as the small picture above the canvas. Each chain has N review pages (the prompt, then N−1 steps).

## Sub-features

- `own.mode`: lobby radio 出題方式 `題庫 從題庫抽題` (default) / `自己出題 每人手寫一題`. With 自己出題 the 題庫 fieldset is gone and the hint `寫題目的時間和「猜」一樣長` shows under 猜的時間. Mode and seconds survive 再玩一局.
- `own.write`: header `寫題目` (no `第 s / N 步`), timer, text `寫一個字或一句話，讓下一個人畫出來`, nothing above the canvas, `送出` → `已送出` and `等其他人… k / N`. Reload mid-write gets the write screen back with the time left.
- `own.step1`: header `第 1 / N−1 步 · 畫` (`第 1 / 2 步` with 3 players), the previous roster player's handwriting as the small canvas named `題目` (not `上一頁`) and the text `把左邊寫的題目畫出來`; a blank prompt shows `空白` over the picture and `題目是空白，想畫什麼都可以`. Player i sees what player i−1 wrote (the first player sees the last one's), never their own. The waiting line still counts all N players (`等其他人… k / N`).
- `own.review`: review page 1 of each chain is `出題 · <writer>` with a canvas named like the label (no `[data-testid=review-word]`); a blank prompt shows `空白`. The header says `p / N 頁` (N−1 steps plus the prompt), and step s of chain c is made by player c + s (1-based steps), so the writer is not on their own chain again.
- `own.bank`: with 題庫 selected step 1 still shows `畫出這個` and a word in `[data-testid=prompt-word]`.

## How to get to it (user POV)

- Host opens a room with 3+ players ([telephone-room.md](telephone-room.md)), 自己出題 on the lobby page → `N 人開始`.

## Driving it with chrome-devtools MCP

Preconditions: three contexts `t-a` (host), `t-b`, `t-c` in one room (lobby shows `3 / 10 人`), names preset in localStorage, portrait viewport, `harness.js` then `review-probe.js` installed on every page and `__review.watch()` running. Pick `畫 60 秒 猜 30 秒` so the write phase is 30 s: `__review.drawn(k)` and the `送出` click have to fit in it.

- **Select**: on the lobby page click the label of the radio by text in `evaluate_script` (`[...document.querySelectorAll('label')].find(l => l.textContent.includes('自己出題')).click()`, the radios are hidden), then `take_snapshot`: no 題庫 heading, hint visible, button `3 人開始`.
- **Write**: every player writes a distinct mark, shapes 2, 5 and 8 (`__review.drawn(player * 3 + 2)`: `t-a` 2, `t-b` 5, `t-c` 8; steps only use shapes `player * 3 + step` with step 0 and 1, so these never collide), `take_snapshot`, `click` `送出`. With all three in, step 1 starts at once, well before the 30 s deadline. To see a silent player, leave one alone: they submit blank at the deadline and the next player's step 1 picture is blank.
- **Step 1**: on every page `__review.picture()` returns the ink box of canvas `題目`: it must equal the shape the previous roster player wrote (`t-a` sees `t-c`'s shape 8 [0.489,0.112,0.67,0.938], `t-b` sees `t-a`'s shape 2 [0.19,0.112,0.85,0.808], `t-c` sees `t-b`'s shape 5 [0.34,0.112,0.761,0.668]). Save the three readings as `step1.json` (`{ "host": bbox, "b": bbox, "c": bbox }`) for the analysis.
- **Play on** as in [telephone-review.md](telephone-review.md) (`__review.drawn(player * 3 + step)`, one real `送出` click per page, 2 steps) and flip through every chain; `__review.log()` per page, then `node .claude/skills/verify-party-games/scripts/own-prompts-analyze.mjs <run folder>` with the three logs saved as `log-host.json`, `log-b.json`, `log-c.json` and `step1.json` (it expects shapes 2, 5, 8 as the prompts of 阿明, 小美, 大雄). Page 0 of each chain must match what its writer wrote; every chain shows 3 pages.
- **Reload mid-write**: start another 自己出題 round (再玩一局 keeps the mode), `navigate_page { type: "reload", initScript }` on `t-b` with a MutationObserver logging `Date.now()` and `main.innerText`; the write screen must reappear within about 2 s with the time left, not a fresh 30.
- **Bank**: 再玩一局 → on the lobby page click the label `從題庫抽題`: 題庫 fieldset is back; start and read `[data-testid=prompt-word]` on all three pages.
- **Errors**: `__verify.errors()` and `list_console_messages { types: ["error","warn","issue"] }` on every page.

## Gotchas

- Until 2026-12-25 the writer drew their own prompt on step 1 (plan rule from bank mode). D7 changed it: the prompt goes to the next player and the game has N−1 steps. A recipe or log from before that date (step 1 showing your own handwriting, `p / N+1 頁`) is out of date.
- The write phase is only 30 s with `畫 60 秒 猜 30 秒`, and every tool call costs several seconds. Draw first, take the snapshot after, and click quickly; the 30 s deadline does not wait for you.
- A phone that is silent submits blank at its own deadline, so the host's +3 s fill (`GRACE_MS`) cannot be seen with live pages; the unit tests cover it.
- A player who reloads comes back last in the lobby roster; the running game keeps its own player order.
- Not covered on desktop: handwriting with a finger, Wake Lock, phones, 10 players.
