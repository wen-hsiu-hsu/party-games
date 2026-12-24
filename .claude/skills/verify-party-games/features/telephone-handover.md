# Telephone host handover

What happens when the host of a 你畫我猜傳話 room goes quiet (dev builds only), in the lobby and in a running game. The host announces itself every 2 s (`BEAT_MS`). Players that have not heard from it for 4 s (`QUIET_MS`) show `主機離線，換人接手中` (`[data-testid=handover]`). After 10 s (`HOST_GRACE_MS`, assumption A8) the first of the next two players in roster order (`HOLDERS = 2`, they alone hold a copy of the game) becomes host with `term + 1`, 5 s later the second one if the first did not (`RANK_MS`); the step clock stops while this happens. Every page has `data-role="host|player"` and `data-term` on its wrapper. Players re-send a page the dead host never confirmed, and a host that comes back (unlock, reload) sees the higher term and becomes a player in its old seat.

## Sub-features

- `handover.banner`: every other page shows `主機離線，換人接手中` from about 0.1 to 0.5 s after the host leaves cleanly (a closed tab; a silent host needs the 4 s), and it clears when the new host's first message arrives.
- `handover.lobby`: the next player in the roster becomes host in the lobby (the settings, `N 人開始` and `關房` appear), the roster stays the same minus the leaver.
- `handover.step`: mid step, the new host gives every player the task again (a player who had not submitted gets a fresh canvas, one who had sees `已送出`); pages submitted into the void are re-sent and counted; the step ends when everyone is in, not at the old deadline.
- `handover.review`: the new host keeps the review position, every player shows the same page and the same earlier pages of the chain, and the flipping goes on to `回顧完了`. Pages of the leaver stay as they were (blank where it never submitted).
- `handover.return`: the old host returning (reload or `__fg.show()`) is a player in its old seat and shows the current screen; it is never given the host role back.
- `handover.holders`: only the first two players behind the host get the copy of the game; a third player never takes over (the room then waits for a host that is not coming, with the banner on).
- `handover.wake`: a player (holder or not) that was away does not take over: silence counts from the last time the page woke up (joined, came online, became visible, or a check ran 2 s late) and a takeover needs a connected peer besides the old host. A holder whose connections died comes back, finds no `pong` within 2 s and reloads as a player; the real host stays host.
- `handover.tie`: two hosts of one term settle on the smaller `playerId`, the same on every page.
- `handover.order`: review pages arrive in order whatever their size (a page over 16 KB overtakes nothing).

## How to get to it (user POV)

- The host's phone locks, loses Wi‑Fi or closes the tab while the others wait in the lobby, draw, or flip through the review. Needs 4 players in a room ([telephone-room.md](telephone-room.md), [telephone-flow.md](telephone-flow.md), [telephone-review.md](telephone-review.md)).

## Driving it with chrome-devtools MCP

Preconditions: four isolated contexts (`t9-a` host … `t9-d`), names preset, portrait viewport, joined in the order A, B, C, D (the roster order decides who takes over), `harness.js`, `review-probe.js` and `handover-probe.js` installed on every page after each (re)load (the installer is the three files concatenated; the probe log survives a reload in `sessionStorage`). The page that will "lock" needs `rejoin-probe.js` as `initScript` of `navigate_page { type: "url" }` (`type: "reload"` does not apply an initScript); the other pages can use a one-line `__rx` byte counter from it.

- **Sample roles**: `handover-probe.js` logs `[Date.now(), { role, term, banner, screen, cv, rv, roster, vis }]` on every change, sampling every 100 ms (`__ho.log()`: `changes`, `n`, `maxGap`). Never two hosts means no moment with two `role: host` among pages that can talk to each other.
- **Closed tab, timed**: `evaluate_script { function: () => { const leaveAt = Date.now(); setTimeout(() => { location.href = 'about:blank' }, 30); return { leaveAt, ho: __ho.log() } }, filePath: <run>/leave.json, waitForStableDom: false }`. `leaveAt` is the true instant (a `close_page` call adds MCP latency of seconds). The context survives; `navigate_page` the same page back to `/telephone?room=<code>` later and the same `PlayerId` and name return.
- **Lock the host**: in review, `evaluate_script` `() => { const hideAt = Date.now(); return { hideAt, closed: __fg.hide() } }`, wait 60 s, `__fg.show()` (record the time; use `waitForStableDom: false`). The page reloads 2 s later as a player (`PONG_MS`), so install the probes again.
- **Lock a holder (the review finding)**: `__fg.hide()` on B (a player second in the roster) during a step, `setTimeout(__fg.show, 15000)` in the same call. Pass: B stays `data-role=player` for the whole 15 s (a `role: host` entry on B is the bug), A stays host at its term, C and D see no banner and no new canvas, B reloads 2.0 s after `show` (`performance.getEntriesByType('navigation')[0].type === 'reload'`) and is back on the current step. Install the probes again right after the reload, about 17.5 s after the hide.
- **Frozen timers**: in the lobby, host leaves as above and the first holder runs `setTimeout(() => { const e = Date.now() + 4000; while (Date.now() < e); }, 3000)` (its `__ho.log().maxGap` shows about 4000): it does not take over at 10 s, the second holder does at 15 s.
- **Pages**: `await __ho.play(k)` (3 points, a few hundred bytes) or `await __ho.dense(k)` (about 1300 points, 20 to 25 KB, more than one 16 KB frame) after `wait_for` the step text and a `canvas[aria-label="畫布"]` (the step text shows a moment before the canvas). Shapes 0–15 have different boxes, so the review can be compared with what was drawn.
- **Review**: `__review.watch()` on every page, flip with one real click from `take_snapshot` and the rest with `evaluate_script` clicks 700 ms apart. Compare every screen of each page with the host's (`sig` includes how many pages of the chain the page holds, so a missing earlier page shows up as a different `sig`).
- **Who gets the copy**: `window.__rx` (bytes received over data channels) at the start of the review: holders receive several times what the third player and the host do. Use `dense` pages; with 3-point shapes the totals are too small to tell.
- **Lobby handovers**: leave as above; the new host is the page whose `role` turns `host`. Leave two pages at once (host and the first in line) to see the second in line take over 5 s later; leave host and both holders to see the third stay a player with the banner for as long as you watch (40 s).

## Gotchas

- Handover time is measured from the leave to `data-role=host` on the new host: 8.5 to 10.3 s when the next in line takes over, 15.0 to 15.1 s when it is the second (that is `HOST_GRACE_MS + RANK_MS` by design). The plan threshold of 15 s covers one failure at a time.
- A locked host (`__fg.hide()`) still runs: its page says `data-role=host` until it reloads, with every connection closed. The sampler then sees two hosts for about 60 s although they cannot talk. Read the roles with the partition in mind and say so.
- An entry a page logs while it unloads (`vis: hidden` just after a leave) is not a live page: drop entries within 800 ms after the leave when counting hosts.
- Shapes are tiny: a 3-point page does not exercise anything that needs more than one frame. Use `dense` for the review and the replica byte counts.
- Real handwriting measured on the real canvas (one move per frame, thinned): 3 characters 24 strokes 3.5 KB, a 10 character sentence 80 strokes 11.3 KB.
- Desktop cannot reproduce an iOS freeze or Wi‑Fi switch: a page that is hidden or offline on a phone may not run its timers at all. Say "not covered, needs a real phone" for A8.
