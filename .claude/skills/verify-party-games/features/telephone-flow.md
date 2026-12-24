# Telephone game flow

One round of 你畫我猜傳話 in word-bank mode (dev builds only). The host picks a bank and the time per step, then every player draws their own word; each later step passes every chain to the next player, alternating guess (written on the canvas) and draw, until each chain has been through everyone, then the host flips through them ([telephone-review.md](telephone-review.md)). The host owns the clock: phones submit on their own when time runs out, and the host fills a blank page for anyone still missing 3 s after the deadline. When everyone has submitted, the next step starts without waiting.

## Sub-features

- `flow.setup`: the host's lobby page (開房) holds the settings under the code, QR and roster (region `設定`): radio 出題方式 (`題庫` default, `自己出題`: see [telephone-own-prompts.md](telephone-own-prompts.md)), radio 題庫 (banks with fewer words than players are disabled), radio 畫的時間 (`60 秒`, `90 秒` default, `120 秒`, input name `draw`) and radio 猜的時間 (`30 秒`, `60 秒` default, `90 秒`, input name `guess`), chosen independently; sticky button `還差 N 人` (disabled) / `N 人開始`, and `關房`.
- `flow.step`: header `第 s / N 步 · 畫|猜`, `role=timer` seconds, a line at the top and the bottom draining over the time left. Step 1 shows `畫出這個` and the word (`[data-testid=prompt-word]`); later steps show the page before as canvas `上一頁` (`空白` over it when blank). In 自己出題 step 1 shows the previous player's handwriting as canvas `題目` instead of the word, and the header says `第 s / N−1 步`.
- `flow.submit`: `送出` → `已送出` stamp and `等其他人… k / N`.
- `flow.timeout`: a player who does nothing submits what is on the canvas (blank) at the deadline.
- `flow.rotation`: on step s player p holds chain (p − s) mod N, so it shows what player p − 1 made on the step before.
- `flow.done`: after N steps (N−1 in 自己出題) every phone goes straight to the review, chain 1 page 1 (`出題 · <owner>` and the word); recipe in [telephone-review.md](telephone-review.md).

## How to get to it (user POV)

- Host opens a room ([telephone-room.md](telephone-room.md)), waits for 3+ players, chooses on the same page → `N 人開始`.

## Driving it with chrome-devtools MCP

Preconditions: three contexts `t-a` (host), `t-b`, `t-c` in one room with the lobby showing `3 / 10 人` (see telephone-room.md; setting `localStorage['telephone.name']` before loading skips the name form when that is not under test). Harness installed on every page after the game starts.

- **Start**: on the host's lobby page keep the default time to prove a 90 s draw countdown, or pick 畫 `60 秒` for a faster run (radios are `sr-only`: click the label in `evaluate_script`, e.g. `[...document.querySelectorAll('input[name=draw]')].find(i => i.parentElement.textContent.trim() === '60 秒').parentElement.click()`); `click` `3 人開始`. Read `[data-testid=prompt-word]` on each page: three different words.
- **Timeline**: on each page install a sampler, `setInterval` 50 ms pushing `[Date.now(), main.innerText.split('\n')[0]]` into `window.__log` on change. It gives the exact time every step began on every phone.
- **Draw and submit**: `__verify.draw(...)` with a distinct shape per player (horizontal, vertical, square…), then `click` `送出` from a fresh snapshot. Expect `等其他人… k / 3`.
- **Timeout**: leave one player untouched. The next step must start at the deadline (host start + draw seconds), not 3 s later; 3 s later would mean the host filled the page, not the phone.
- **Rotation**: on the next step read canvas `上一頁` on every page (`getImageData` bounding box or corner samples) and match each to the shape player p − 1 drew. The untouched player's successor sees 0 inked pixels and `空白`.
- **Early advance**: when everyone submits, the next step starts well before the deadline (compare `__log` times).
- **Done**: after the last step `wait_for ["出題 ·"]` on every page (there is no `全部完成` screen any more).
- **Errors**: `__verify.errors()` → `[]`; console only relay warns and the getImageData readback warn.

## Gotchas

- The chrome-devtools MCP only reads and writes files under the main checkout: from a worktree, load `harness.js` from the main repo path (it is the same file) and save screenshots under the main repo's `.claude/verify-runs/`.
- A guess step has two canvases. `__verify.draw` hits `畫布`; check `復原` enabled to be sure the stroke landed.
- Timings across contexts share one machine clock, so `__log` times compare directly. Real phones do not: the host sends time left, not a deadline.
- A 90 s step needs the wait. `wait_for` with an 80 s+ timeout, not a tight loop.
- Not covered on desktop: Wake Lock during the game, 10-device step latency, phones on real Wi‑Fi.
