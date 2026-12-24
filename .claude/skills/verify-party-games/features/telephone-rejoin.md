# Telephone offline seats and rejoining

What happens when a phone drops out of a running 你畫我猜傳話 game (dev builds only) and comes back. Once a game has started, a player whose last connection leaves keeps their seat and is marked offline: the host stops waiting for them (a step moves on as soon as every online player is in, and the offline player's page is blank), and the waiting, review and end screens say `離線：<names>`. The same `PlayerId` that says hello again gets the game as it is now: the step with the time left (`已送出` if the host already has their page), the review pages, or the end screen. Somebody the game does not know is turned away with `遊戲進行中，無法加入`. When a phone returns to the foreground it pings the host and reloads the page if no pong comes within 2 s (`PONG_MS`, assumption A6, still to be settled on a real phone).

## Sub-features

- `rejoin.offline`: `[data-testid=offline]` reads `離線：阿德` on the 已送出 screen (host and players), in the review and on 回顧完了; absent while everyone is online and while a player is drawing.
- `rejoin.advance`: the step moves on when the last online player submits, or when the last missing online player goes offline; the offline holder's page is blank (the next holder sees `空白`, the review shows 0 inked pixels). Late return before that still lets them submit.
- `rejoin.task`: a reloaded or returning player gets the current `第 s / N 步` with the time left; `已送出` instead of a canvas when the host already has the page; a drawing not yet sent comes back from `sessionStorage` (`telephone.draft.<room>`) when the step is the same.
- `rejoin.stranger`: a new `PlayerId` opening `/telephone?room=<code>` mid-game sees `遊戲進行中，無法加入` and is not counted in `x / N`.
- `rejoin.again`: 再玩一局 drops players who are offline; they come back through the lobby like a new player, last in the list.
- `rejoin.foreground`: visible after hidden sends `ping`; `pong` within `PONG_MS` (2 s) keeps the page, no `pong` reloads it (also when no host is known at that moment).

## How to get to it (user POV)

- A phone locks, or its tab is closed, while a game runs; the player unlocks or opens the QR link again. Needs a running game with 3+ players ([telephone-flow.md](telephone-flow.md)).

## Driving it with chrome-devtools MCP

Preconditions: four contexts `t8-a` (host), `t8-b`, `t8-c`, `t8-d` in one room (lobby `4 / 10 人`), names preset in localStorage, portrait viewport, `harness.js` and `review-probe.js` installed. The probe needs to be in place before the app creates its connections, so load the player that will "lock" with `navigate_page { type: "url", url: "<URL>/telephone?room=<code>", initScript: <contents of scripts/rejoin-probe.js> }` (the file is the full version; for repeated lock cycles this short one is enough). An app-triggered reload drops the initScript, so reload with `initScript` again before the next cycle.

```js
(()=>{if(window.__fg)return;const p=[];const N=RTCPeerConnection;let b=0;window.RTCPeerConnection=class extends N{constructor(...a){if(b)throw new Error('blocked');super(...a);p.push(this)}};const f=s=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>s});document.dispatchEvent(new Event('visibilitychange'))};window.__fg={hide(){b=1;p.forEach(x=>x.close());f('hidden');return p.length},show(){b=0;sessionStorage.__fgShowAt=Date.now();f('visible')}}})()
```


- **Lock**: `__fg.hide()` closes every `RTCPeerConnection` of the page, blocks new ones and fakes `document.visibilityState = 'hidden'`. The host sees the leave within milliseconds (a real closed tab takes 8–18 s, ICE timeout).
- **Unlock**: `__fg.show()` fakes visible and dispatches `visibilitychange`. With no host known (connections were closed) the page reloads after 2 s; `sessionStorage.__fgShowAt` keeps the click time across the reload, `performance.timeOrigin` of the new page minus that is the wait (≈ 2002 ms), then the time until the host's `離線` note clears is the unlock-to-back time (≈ 4 s on desktop).
- **Dead but still open**: `__fg.silence()` drops every send while connections stay open (the host still thinks we are there), then `__fg.show(true)`: the ping is lost, the page reloads after 2 s. Draw something first and compare `__verify.pixels()` after the reload: the draft is restored.
- **Alive**: on a player whose connections are untouched, fake hidden by defining `visibilityState`, wait 500 ms, `__fg.show()`; `__fg.state()` gives `firstSendMs` (ping) and `firstRecvMs` (pong), `window.__marker` set before must still be there and `performance.getEntriesByType('navigation')[0].type` must not be `reload`.
- **Host's view**: on the host install a MutationObserver that pushes `[Date.now(), [data-testid=offline] text]` into `window.__off` on every change; the host submits first so it sits on 已送出 (the draw screen has no note).
- **Closed tab**: open a second `about:blank` page in the same isolated context first (the context must stay alive, its localStorage is the player's identity), `close_page` the game page, then `navigate_page` the blank one to the room URL and `emulate` the viewport again. Name and `telephone.playerId` must be unchanged and the current step must show within about 1 s.
- **Stranger**: `new_page` in a new isolated context with `telephone.name` set, `navigate_page` to the room URL mid-game, `wait_for ["遊戲進行中，無法加入"]`.
- **Errors**: `__verify.errors()` and `list_console_messages { types: ["error","warn","issue"] }`. While the probe blocks connections the page logs `Trystero signal error: Error: blocked`: that is the probe.

## Gotchas

- Desktop cannot reproduce an iOS lock: the page keeps running, WebRTC is closed by the probe, not by the OS. The real A6 numbers (does a surviving connection pong within 2 s; unlock to current step within 10 s) need a phone. Say "not covered, needs a real phone".
- On desktop Trystero may re-establish connections in place within a second after `show()` (measured +490 ms once); the page still reloads at 2 s because only a `pong` cancels the reload.
- The host only learns of a closed tab after the ICE timeout, so `離線` lags 8–18 s behind a real close and the step keeps waiting for that player meanwhile. `__fg.hide()` is immediate because it closes the connections itself.
- Reading the 離線 note during a step needs the viewer to be on 已送出; a player who is still drawing never sees it.
- The step-1 draft is only restored in the same room and step; a different step starts blank. It is cleared when the review starts.
