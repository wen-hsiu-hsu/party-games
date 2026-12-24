# Charades round

One phone is held to the guesser's forehead in landscape. After a 3-second countdown it shows one word at a time; the team taps 答對 or 跳過 (or tilts the phone), with 3 skips per round and a timer bar. When time runs out or 結束 is tapped, the end screen shows the score and every word with its outcome.

## Sub-features

- `charades.setup`: choose a bank (8 built-in, each 300+ words) and seconds (30/60/90/120); 開始.
- `charades.rotate`: in portrait the round shows 請把手機轉橫 with 取消/結束.
- `charades.countdown`: 3, 2, 1 with ticks, then the first word.
- `charades.answer`: 答對 advances with a stamp animation; 跳過 advances and decrements 跳過剩 N; at 0 skips 跳過 is refused.
- `charades.timer`: number and top/bottom bars drain; last 15 s turn pink; beeps in last 5 s.
- `charades.end`: 結束 or time-up → `N 題 答對`, list of words with 答對/跳過.
- `charades.again`: 再玩一回合 starts a new countdown; 回設定 returns to setup; 回首頁.
- `charades.tilt`: tilt down = 答對, up = 跳過 (device only).

## How to get to it (user POV)

- Home → 比手畫腳 → 開始.
- End screen → 再玩一回合.

## Driving it with chrome-devtools MCP

Preconditions: baseline page on `<URL>/charades`, **landscape** viewport `844x390x3,mobile,touch,landscape` set before 開始.

- **Pick options**: radios are hidden inputs, so `evaluate_script`:
  `() => { [...document.querySelectorAll('label')].find(l => l.textContent.trim() === '30 秒').click(); [...document.querySelectorAll('label')].find(l => l.textContent.includes('食物')).click(); return [...document.querySelectorAll('input[type=radio]:checked')].map(i => i.closest('label').textContent.trim()) }` → `["食物426 題","30 秒"]`.
- **Start**: `take_snapshot`, `click` button `開始`; screenshot during countdown if needed.
- **Countdown → playing**: `wait_for { text: ["跳過剩"], timeout: 8000 }` → snapshot has buttons `← 答對`, `跳過 →`, `結束`, the timer, `跳過剩 3` and the word.
- **Answer**: `click` `← 答對`; wait 700 ms (`evaluate_script` `async () => { await new Promise(r => setTimeout(r, 700)) }`); word changed.
- **Skip**: `click` `跳過 →`; wait 700 ms; `跳過剩 2`.
- **End**: `click` `結束` → snapshot heading `1 題 答對`, list items `<word1> 答對`, `<word2> 跳過`, buttons `再玩一回合`, `回設定`, link `回首頁`.
- **Console**: `list_console_messages { types: ["error","warn","issue"] }` → none.

## Gotchas

- Portrait viewport → RotatePrompt instead of the countdown, and taps are ignored (`active` false). Emulate landscape first.
- Answers within 600 ms of the previous one are ignored by design (exit animation). Clicking faster looks like a bug and is not.
- `click` on a radio uid times out ("did not become interactive"): the input is `sr-only`.
- Shortest round is 30 s; use 結束 to finish instead of waiting.
- Fullscreen, orientation lock, Wake Lock and motion permission fail silently on desktop Chrome; tilt cannot be driven here. Open items o7/o8 track real-phone checks.
- Word order is random per round; assert on structure (score, outcomes) and on the words you saw, not on fixed words.
