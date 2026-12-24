---
name: verify-party-games
description: Launch and drive the party-games PWA (Vite + React, routes /charades and /telephone) in real Chrome through the chrome-devtools MCP, one isolated browser context per player, to prove a change works. Covers pnpm dev on a private port, synthetic pointer drawing on the telephone canvas, canvas pixel checks, frame timing and console errors. Use before claiming any UI change in this repo works.
---

# Verify party-games

Mobile party-game PWA. Surface: web UI only, phone-sized. Routes: `/` (home), `/charades` (比手畫腳), `/telephone` (你畫我猜傳話, **dev builds only**: `src/games/registry.ts` drops it from production, so never verify it with `pnpm preview`). No backend, no auth; stored state is `localStorage['party-games:custom-banks']` plus telephone's `telephone.playerId` and `telephone.name`; telephone rooms connect peers over public Nostr relays (Trystero), so they need internet access.

Paths below are relative to the repo root. `SK=.claude/skills/verify-party-games`.

## Launch

```bash
.claude/skills/verify-party-games/scripts/up.sh
```

- Runs `pnpm dev --port <P> --strictPort` from the repo root, starting at port 5300 and taking the first free one (5173/5199/4173 are often the user's own servers, sometimes from other repos: never reuse or kill them).
- Ready = `/` serves `id="root"` **and** Vite transforms `/src/main.tsx`. The last line printed is the URL. It installs deps if `node_modules` is missing.
- State: `.claude/verify-runs/state/{pid,port,dev.log}`. Running it again while alive just prints the URL.

## Doctor

```bash
.claude/skills/verify-party-games/scripts/doctor.sh
```

Read-only. Prints branch, HEAD and whether the tree is dirty (a proof is about what is on disk, so say "working tree" in the report if dirty), checks the recorded pid is alive, that the listener on the port runs **in this repo** (cwd check), and that the entry transforms. Ends with `DOCTOR OK <url>` or exits 1. Run it first whenever anything looks off.

## Drive

Load the chrome-devtools tools in one ToolSearch call: `select:mcp__chrome-devtools__new_page,mcp__chrome-devtools__list_pages,mcp__chrome-devtools__select_page,mcp__chrome-devtools__navigate_page,mcp__chrome-devtools__evaluate_script,mcp__chrome-devtools__take_screenshot,mcp__chrome-devtools__take_snapshot,mcp__chrome-devtools__click,mcp__chrome-devtools__list_console_messages,mcp__chrome-devtools__close_page,mcp__chrome-devtools__emulate,mcp__chrome-devtools__wait_for`.

### One isolated context per player

```
new_page { url: "<URL>/telephone", isolatedContext: "player-a" }
new_page { url: "<URL>/telephone", isolatedContext: "player-b" }   # ... player-n
```

Each `isolatedContext` name is a separate browser context (own localStorage, cookies, service worker). Note every pageId `new_page` returns: those are the only pages this run may touch or close. `list_pages` also shows the user's own tabs (e.g. `localhost:4173`): leave them alone. Pass `pageId` explicitly on every call.

Then give each page a phone viewport (one `emulate` call carries all settings):

- portrait phone: `emulate { pageId, viewport: "390x844x3,mobile,touch" }`
- landscape phone (charades round): `emulate { pageId, viewport: "844x390x3,mobile,touch,landscape" }`

For a networked room (one host, several players), follow [`features/telephone-room.md`](features/telephone-room.md): it joins every context to one room.

### In-page harness (canvas, pixels, frame time, errors)

Install after every navigation/reload, it lives on `window`:

```
evaluate_script { pageId, sourcePath: "<abs repo>/.claude/skills/verify-party-games/scripts/harness.js", format: "script" }
→ "harness installed"
```

Then call (all inside `evaluate_script { pageId, function: "async () => …" }`):

| Call | Does |
|---|---|
| `__verify.stubCapture()` | Replaces `setPointerCapture`/`releasePointerCapture` with no-ops. `draw` calls it for you. Required: a synthetic `pointerId` has no active pointer, so the real one throws `NotFoundError` and `Canvas.tsx` never starts the stroke (proven: 0 筆 and that error without the stub). |
| `await __verify.draw([[fx,fy],…], {steps, pointerId, pointerType})` | One stroke through points given as 0–1 fractions of the canvas box: `pointerdown`, `steps` `pointermove`s per segment **one per animation frame**, `pointerup`. Returns frame stats `{frames,p50,p95,max,over33ms}` (ms) for the stroke. |
| `await __verify.measure(async () => …)` | Frame stats while any async action runs (several strokes, undo of a big drawing). |
| `__verify.pixels({samples:[[fx,fy]]})` | Reads the canvas backing store: `inked` pixel count, `inkedPct`, top opaque colours, rgba at samples, and a `hash` fingerprint. A blank canvas is `inked: 0, hash: 0`. Compare hashes to prove "undo restored the previous picture". |
| `__verify.errors()` | Uncaught errors, rejections and `console.error` since install. |

Real UI clicks (toolbar buttons, 開始, 答對…) go through `take_snapshot` uids and `click`, not through `element.click()`, so they are real input.

### Console errors

`list_console_messages { pageId, types: ["error","warn","issue"] }` per page, at the end of each journey. Expected noise: one `Canvas2D: Multiple readback operations using getImageData…` warn, caused by `__verify.pixels`, not the app. Anything else is a finding.

## Evidence

Write to `.claude/verify-runs/<YYYY-MM-DD>-<branch-or-topic>/` (gitignored with the rest of `.claude/`, survives `down.sh`). Per journey:

- a screenshot **before**, **during** and **after** the action (`take_screenshot { pageId, filePath }`), numbered `<feature>-NN-<state>.png`;
- the JSON returned by the harness calls and the snapshot text that shows the end state (paste into `notes.md` in the same folder, with branch, HEAD, URL and pageIds);
- the console list for every page used.

Proof standards: drive the user path (real clicks on real buttons; synthetic pointers only on the canvas, where the browser offers nothing better); show the action and the resulting state, not just a final screen; check the side effect (`復原` enabled, pixels, `localStorage` for imports) alongside the screenshot. Desktop Chrome cannot prove device behaviour: tilt (devicemotion), Wake Lock, fullscreen/orientation lock, audio on iOS, real-finger feel. Say "not covered, needs a real phone" for those, never "verified".

## Cleanup

1. `close_page` every pageId this run created (not page 1 or anything else from `list_pages`).
2. `.claude/skills/verify-party-games/scripts/down.sh` kills the recorded pnpm process tree only, then checks the port is free.
3. `ls .claude/verify-runs/<run>/`: the evidence must still be there.

Run cleanup after a failed attempt too, so ports and processes do not pile up.

## Helpers

| Script | Run |
|---|---|
| `scripts/up.sh` | `.claude/skills/verify-party-games/scripts/up.sh` (env `PORT=5400` to pick a start port) |
| `scripts/doctor.sh` | `.claude/skills/verify-party-games/scripts/doctor.sh` |
| `scripts/down.sh` | `.claude/skills/verify-party-games/scripts/down.sh` |
| `scripts/harness.js` | `evaluate_script` with `sourcePath` (absolute) and `format: "script"` |
| `scripts/review-probe.js` | same way, after `harness.js`: reads the telephone review screen (labels, canvas fingerprints), logs every screen change with `Date.now()`; see `features/telephone-review.md` |
| `scripts/rejoin-probe.js` | `navigate_page` with `initScript` set to its contents, before the app loads: fakes a phone lock and unlock (`__fg.hide/silence/show/state/log`); see `features/telephone-rejoin.md` |
| `scripts/handover-probe.js` | same way, after `harness.js` and `review-probe.js`: samples the role, term and banner of every page every 100 ms and logs the changes (`__ho.log`), plays test pages (`__ho.play`, `__ho.dense`); see `features/telephone-handover.md` |
| `scripts/own-prompts-analyze.mjs` | `node` on a run folder with the three review logs of a 自己出題 game; see `features/telephone-own-prompts.md` |

## Feature map

[`features/README.md`](features/README.md) lists every user-facing feature with its recipe. A proof that drives one entry point is incomplete when the map lists others. Keep the map current with `/pstack:maintain-verification-skill`.
