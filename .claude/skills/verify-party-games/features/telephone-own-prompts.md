# Telephone own-prompt mode (自己出題)

The second way to start 你畫我猜傳話 (dev builds only): instead of a bank word, every player writes their own prompt on the canvas before step 1. The host picks 出題方式 on 設定 (題庫 default, 自己出題). In 自己出題 the bank list is hidden and a bank with too few words no longer blocks the start. The write phase (`寫題目`) lasts as long as the chosen guess time; when everyone has submitted it ends early, and anyone missing gets a blank prompt (the host fills it 3 s after the deadline; a phone normally submits first). After it, steps 1…N are the word-bank steps, only step 1 shows the owner's handwriting as the small picture above the canvas.

## Sub-features

- `own.mode`: 設定 radio 出題方式 `題庫 從題庫抽題` (default) / `自己出題 每人手寫一題`. With 自己出題 the 題庫 fieldset is gone and the hint `寫題目的時間和「猜」一樣長` shows under 每一步的時間. Mode and seconds survive 再玩一局.
- `own.write`: header `寫題目` (no `第 s / N 步`), timer, text `寫一個字或一句話，讓下一個人畫出來`, nothing above the canvas, `送出` → `已送出` and `等其他人… k / N`. Reload mid-write gets the write screen back with the time left.
- `own.step1`: header `第 1 / N 步 · 畫`, the owner's handwriting as the small canvas named `題目` (not `上一頁`) and the text `把左邊寫的題目畫出來`; a blank prompt shows `空白` over the picture and `題目是空白，想畫什麼都可以`. The owner holds their own chain on step 1, so each phone sees what it wrote itself.
- `own.review`: review page 1 of each chain is `出題 · <owner>` with a canvas named like the label (no `[data-testid=review-word]`); a blank prompt shows `空白`.
- `own.bank`: with 題庫 selected step 1 still shows `畫出這個` and a word in `[data-testid=prompt-word]`.

## How to get to it (user POV)

- Host opens a room with 3+ players ([telephone-room.md](telephone-room.md)), `開始` → 設定 → 自己出題 → `N 人開始`.

## Driving it with chrome-devtools MCP

Preconditions: three contexts `t-a` (host), `t-b`, `t-c` in one room (lobby shows `3 / 10 人`), names preset in localStorage, portrait viewport, `harness.js` then `review-probe.js` installed on every page and `__review.watch()` running. Pick `畫 60 秒 猜 30 秒` so the write phase is 30 s: `__review.drawn(k)` and the `送出` click have to fit in it.

- **Select**: on 設定 click the label of the radio by text in `evaluate_script` (`[...document.querySelectorAll('label')].find(l => l.textContent.includes('自己出題')).click()`, the radios are hidden), then `take_snapshot`: no 題庫 heading, hint visible, button `3 人開始`.
- **Write**: on `t-a` `await __review.drawn(0)`, on `t-b` `__review.drawn(1)`, `take_snapshot`, `click` `送出`. Leave `t-c` alone. Expect `等其他人… 2 / 3` on `t-b`. `t-c` submits blank at the deadline: step 1 starts 30 s after the write began on all three.
- **Step 1**: on every page `__review.picture()` returns the ink box of canvas `題目`: it must equal the shape its owner wrote (`t-a` [0.09,0.112,0.91,0.909] for shape 0, `t-b` [0.139,0.112,0.88,0.858] for shape 1) and `inked: 0` with the 空白 text for `t-c`.
- **Play on** as in [telephone-review.md](telephone-review.md) (`__review.drawn(player * 3 + step)`, one real `送出` click per page) and flip through every chain; `__review.log()` per page, then `node .claude/skills/verify-party-games/scripts/own-prompts-analyze.mjs <run folder>` with the three logs saved as `log-host.json`, `log-b.json`, `log-c.json` (it expects the shapes above and a silent 大雄). Page 0 of each chain must match what its owner wrote and `t-c`'s chain page 0 must be blank.
- **Reload mid-write**: start another 自己出題 round (再玩一局 keeps the mode), `navigate_page { type: "reload", initScript }` on `t-b` with a MutationObserver logging `Date.now()` and `main.innerText`; the write screen must reappear within about 2 s with the time left, not a fresh 30.
- **Bank**: 再玩一局 → `開始` → click the label `從題庫抽題`: 題庫 fieldset is back; start and read `[data-testid=prompt-word]` on all three pages.
- **Errors**: `__verify.errors()` and `list_console_messages { types: ["error","warn","issue"] }` on every page.

## Gotchas

- The owner draws their own handwritten prompt on step 1 (chain i is held by player i at step 0): plan rule, same as bank mode. A tester may expect someone else to get it.
- The write phase is only 30 s with `畫 60 秒 猜 30 秒`, and every tool call costs several seconds. Draw first, take the snapshot after, and click quickly; the 30 s deadline does not wait for you.
- A phone that is silent submits blank at its own deadline, so the host's +3 s fill (`GRACE_MS`) cannot be seen with live pages; the unit tests cover it.
- A player who reloads comes back last in the lobby roster; the running game keeps its own player order.
- Not covered on desktop: handwriting with a finger, Wake Lock, phones, 10 players.
