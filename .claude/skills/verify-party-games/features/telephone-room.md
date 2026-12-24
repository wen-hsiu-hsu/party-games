# Telephone room and lobby

Opening a room, joining it, and the lobby roster for 你畫我猜傳話 (dev builds only). Each device picks a nickname first. The host opens a room with a 4-digit code and a QR code; players join by scanning (the QR opens `/telephone?room=<code>`) or by typing the code. The host keeps the roster (host first, at most 10) and broadcasts it, so every device shows the same list. Peers find each other over Trystero's public Nostr relays, so this needs internet access even on one machine.

## Sub-features

- `room.nickname`: name form (`你的暱稱`, input `暱稱`, button `確定` disabled when blank); trimmed, at most 12 characters; saved in localStorage `telephone.name`, so a reload never asks again. Menu shows `暱稱：<name>` with button `改`.
- `room.open`: menu `開房` → room code (`[data-testid=room-code]`), QR image `加入房間 <code> 的 QR code`, status `N / 10 人`.
- `room.join-link`: `/telephone?room=<code>` (what the QR encodes) → name form if none saved → `已連上主機`.
- `room.join-code`: menu textbox `房號` + `加入`.
- `room.roster`: names in `[data-testid=roster-name]` (nickname only; `主機` and `（你）` are sibling spans), same order on every device.
- `room.start-gate`: host button reads `還差 N 人` (disabled) under 3 players, `N 人開始` at 3 or more (the settings sit on the same page: [telephone-flow.md](telephone-flow.md)).
- `room.reload`: a reloading player is never listed twice.
- `room.full`: the 11th player sees `房間已滿`.
- `room.offline`: `需要網路連線` when the browser is offline; after 15 s without a host, `連不上嗎？請和主機連同一個 Wi‑Fi`.

## How to get to it (user POV)

- Host: Home (dev) → 你畫我猜傳話 → nickname → 開房.
- Player: scan the host's QR, or 你畫我猜傳話 → nickname → type the code → 加入.

## Driving it with chrome-devtools MCP

Preconditions: one isolated context per device (`t-a` host, `t-b`, `t-c` …), each with the portrait viewport. A fresh context has no saved name, so the name form comes first.

- **Host**: on `t-a` `<URL>/telephone`, `wait_for ["你的暱稱"]`, `fill` 暱稱 (try `"  阿明  "` to check the trim), `click` 確定, `click` 開房. Read the code from the snapshot (`[data-testid=room-code]`). Expect `1 / 10 人` and `還差 2 人` disabled.
- **Join by link**: `new_page` `<URL>/telephone?room=<code>` in `t-b`, name, 確定, `wait_for ["（你）"]` with timeout 20000.
- **Join by code**: `t-c` `<URL>/telephone`, name, `fill` 房號, `click` 加入, `wait_for ["（你）"]`.
- **Roster check** on every page: `evaluate_script` `() => [...document.querySelectorAll('[data-testid=roster-name]')].map(e => e.textContent)` → identical arrays; host status `3 / 10 人`, button `3 人開始` enabled.
- **Reload without duplicates**: on the host, start sampling (`setInterval` 100 ms pushing the roster names joined by `,` into `window.__log`), `navigate_page { type: "reload" }` on a player, `wait_for ["（你）"]` there, wait 3 s, stop sampling. Check that no sample holds a name twice, and that the player saw no name form.
- **Errors**: `list_console_messages { types: ["error","warn","issue"] }` per page.

## Gotchas

- Expected console noise: Trystero relay `WebSocket … failed` warns and `Trystero: relay failure …`. Anything else is a finding.
- During a reload the old connection usually drops before the new one says hello, so the host briefly lists the player as gone (about 2 s, measured once on 2026-12-24) and re-adds them at the end. That is known, not a duplicate. In the lobby a leaving player is still removed; only after a game has started do they keep their seat ([telephone-rejoin.md](telephone-rejoin.md)).
- Joining takes about 1.3–1.6 s on desktop; always `wait_for` with a long timeout instead of reading right away.
- `room.full` needs 11 contexts; unit tests cover it. Say "not driven" unless you open them.
- Two tabs in the same context share `telephone.playerId` and count as one player. Use separate isolated contexts for separate players.
- Desktop Chrome proves nothing about phones on the same Wi‑Fi (NAT hairpin, camera QR scan). Report those as needing a real phone.
