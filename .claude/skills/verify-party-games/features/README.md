# Party-games verification map

The maintained source for verifying what players see in the party-games PWA. Read this index, then use the matching feature file as the recipe. Harness details (launch, harness.js, evidence folder, cleanup) are in `../SKILL.md`.

## Baseline preconditions

- `scripts/up.sh` started the dev server and `scripts/doctor.sh` prints `DOCTOR OK <URL>`.
- Every page was opened by this run with `new_page { isolatedContext: "player-<x>" }`, so it starts with empty localStorage.
- Each page has a phone viewport from `emulate` (portrait `390x844x3,mobile,touch`, landscape `844x390x3,mobile,touch,landscape`).
- Never drive a page or server this run did not start.

## Driving conventions

- Find controls by accessible name from `take_snapshot` (button text, `aria-label`), click with `click`.
- Radio choices (題庫, 秒數) are visually hidden inputs inside labels; `click` on their uid times out. Click the label by its text in `evaluate_script` instead (see charades-round.md).
- Canvas input only through `__verify.draw`; everything else is a real click.
- Install `scripts/harness.js` again after any reload.

## Proof and skip reporting

- Screenshot before, during and after; snapshot text or harness JSON for the end state; console list per page.
- Record feature ID, route and pageId with every artifact in `notes.md`.
- Device-only behaviour (tilt, Wake Lock, fullscreen, orientation lock, iOS audio) is reported as not covered, never as verified.
- Do not report an entry point as verified through a different one.

## Feature entry contract

Each file: H1 title, one paragraph, then exactly `Sub-features`, `How to get to it (user POV)`, `Driving it with chrome-devtools MCP` (starting with `Preconditions:`), `Gotchas`.

## Features

- [Home](./home.md): game list and links into each game.
- [Charades round](./charades-round.md): setup, countdown, answer/skip, end screen, play again.
- [Charades custom bank import](./charades-import.md): paste AI JSON, preview, save, select, delete.
- [Telephone canvas](./telephone-canvas.md): draw, colours, sizes, eraser, undo, clear, frame time.
- [Telephone room and lobby](./telephone-room.md): nickname, open a room, join by link or code, roster, start gate, reload.
- [Telephone game flow](./telephone-flow.md): setup, draw/guess steps, timer and auto-submit, blank pages, hand-off to the review.
- [Telephone own-prompt mode](./telephone-own-prompts.md): 出題方式 toggle, write phase, handwritten prompt on step 1 and in the review, bank mode unchanged.
- [Telephone review](./telephone-review.md): host flips pages, players follow, play again, reload mid-review.
- [Telephone offline seats and rejoining](./telephone-rejoin.md): offline players keep their seat, blank pages, 離線 note, rejoin to the current step or review, stranger refused, foreground ping and reload.
- [Telephone host handover](./telephone-handover.md): banner, next player becomes host in the lobby, a step and the review, old host returns as a player, only two players hold the copy, review pages stay in order.
