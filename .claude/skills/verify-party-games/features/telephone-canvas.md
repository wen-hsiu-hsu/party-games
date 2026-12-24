# Telephone canvas

The drawing canvas for 你畫我猜傳話 (dev builds only, currently a sandbox page titled 畫布). A player draws with a finger in 8 colours and 3 sizes, can erase, undo the last stroke and clear; a counter shows strokes and payload size. The picture is stored as strokes in 0–1000 units so every phone redraws it identically.

## Sub-features

- `canvas.draw`: a stroke appears under the finger; counter `N 筆 · x KB` increments on lift.
- `canvas.color`: 藍 粉紅 黑 紅 橘 黃 綠 棕 (`aria-pressed` on the active one).
- `canvas.size`: 細 中 粗.
- `canvas.erase`: 橡皮擦 toggles destination-out strokes.
- `canvas.undo`: 復原 removes the last stroke and repaints; disabled when empty.
- `canvas.clear`: 清空 removes all strokes.
- `canvas.resize`: rotation/resize redraws from strokes.
- `canvas.perf`: drawing keeps frames under 33 ms.

## How to get to it (user POV)

- Home (dev) → 你畫我猜傳話, or `<URL>/telephone`.

## Driving it with chrome-devtools MCP

Preconditions: baseline page on `<URL>/telephone`, portrait viewport, harness installed, the page selected and in front (`select_page { pageId, bringToFront: true }`): hidden tabs throttle `requestAnimationFrame` and `draw` stalls.

- **Before**: `evaluate_script` `() => ({ p: __verify.pixels(), stats: document.querySelector('[data-testid=stats]').textContent })` → `inked: 0, hash: 0`, `0 筆 · 0.0 KB`.
- **Draw**: `evaluate_script` `async () => __verify.draw([[0.1,0.1],[0.9,0.5],[0.2,0.9]], { steps: 30 })` → frame stats; then `__verify.pixels({ samples: [[0.5,0.3]] })` → `inked > 0`, top colour `#2b4596` (blue, default), sample on the line opaque; stats `1 筆 · 0.5 KB`; screenshot.
- **Undo**: snapshot, `click` button `復原` → `pixels()` back to `inked: 0, hash: 0` (or the pre-stroke hash when earlier strokes exist), stats `0 筆 · 0.0 KB`, `復原` disabled; screenshot.
- **Colour/size/erase**: `click` `粉紅`, `粗`, draw → top colour `#ff48b0`, wider line (higher `inked`); `click` `橡皮擦`, draw over it → `inked` drops.
- **Perf**: `draw` stats `p95` and `over33ms`; for a heavy case draw 50 strokes in `__verify.measure(async () => { for (…) await __verify.draw(…) })` then measure `復原` the same way. Add `emulate { cpuThrottlingRate: 4 }` (with the viewport in the same call) to approximate a mid-range phone, and say so in the report.
- **Errors**: `__verify.errors()` → `[]`; `list_console_messages` → only the getImageData readback warn.

## Gotchas

- Without `stubCapture` a synthetic `pointerdown` throws `NotFoundError: … setPointerCapture … No active pointer` and no stroke starts (observed: `0 筆`). `draw` stubs it; any hand-written dispatch must call `__verify.stubCapture()` first.
- Synthetic events have no coalesced events; `Canvas.tsx` falls back to the event itself, so point density = `steps`, not the browser's input rate.
- Points closer than 4 units are dropped (`MIN_STEP`), so tiny `steps` on a short segment can leave a stroke with one point (a dot).
- Frame stats reflect the desktop GPU (8.3 ms p50 at 120 Hz on this Mac). They catch regressions such as a full repaint per move, not phone performance.
- The `getImageData` readback warn comes from the harness; ignore that one message only.
- Route is missing in production builds; only verify on `pnpm dev`.
