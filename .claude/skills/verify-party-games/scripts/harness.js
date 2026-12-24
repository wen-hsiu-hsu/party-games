// In-page verification helpers. Install with chrome-devtools evaluate_script:
//   { pageId, sourcePath: "<repo>/.claude/skills/verify-party-games/scripts/harness.js", format: "script" }
// Re-install after every navigation or reload (it lives on window). Idempotent.
// Then call e.g.  () => __verify.draw([[0.2,0.2],[0.8,0.8]])
;(() => {
  if (window.__verify) return 'harness already installed'
  // Collect uncaught errors and console.error from install time on (list_console_messages covers earlier ones).
  const errors = []
  window.addEventListener('error', (e) => errors.push(String(e.message)))
  window.addEventListener('unhandledrejection', (e) => errors.push('unhandled: ' + String(e.reason)))
  const origError = console.error
  console.error = (...args) => {
    errors.push(args.map(String).join(' '))
    origError.apply(console, args)
  }

  const frame = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())))

  function canvas(selector = 'canvas[aria-label="畫布"]') {
    const c = document.querySelector(selector)
    if (!c) throw new Error('canvas not found: ' + selector)
    return c
  }

  // Synthetic pointers have no real active pointer, so setPointerCapture throws NotFoundError
  // and Canvas.tsx's onPointerDown aborts before starting the stroke. Neutralise it.
  function stubCapture() {
    Element.prototype.setPointerCapture = () => {}
    Element.prototype.releasePointerCapture = () => {}
    Element.prototype.hasPointerCapture = () => false
    return 'pointer capture stubbed'
  }

  // Draw one stroke through points given as fractions (0–1) of the canvas box.
  // steps = pointermoves interpolated per segment; one move per animation frame, like a real finger.
  // Returns frame timing measured over the whole stroke.
  async function draw(points, { steps = 12, pointerId = 7, pointerType = 'touch', selector } = {}) {
    stubCapture()
    const c = canvas(selector)
    const r = c.getBoundingClientRect()
    const at = ([fx, fy]) => ({ clientX: r.left + fx * r.width, clientY: r.top + fy * r.height })
    const fire = (type, p) =>
      c.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true, cancelable: true, composed: true,
          pointerId, pointerType, isPrimary: true, button: type === 'pointermove' ? -1 : 0,
          buttons: type === 'pointerup' ? 0 : 1, pressure: type === 'pointerup' ? 0 : 0.5, ...at(p),
        }),
      )
    const times = [await frame()]
    fire('pointerdown', points[0])
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1]
      const [bx, by] = points[i]
      for (let s = 1; s <= steps; s++) {
        fire('pointermove', [ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps])
        times.push(await frame())
      }
    }
    fire('pointerup', points.at(-1))
    times.push(await frame())
    return frameStats(times)
  }

  function frameStats(times) {
    const d = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b)
    const pct = (p) => +d[Math.min(d.length - 1, Math.floor(p * d.length))].toFixed(1)
    return { frames: d.length, p50: pct(0.5), p95: pct(0.95), max: +d.at(-1).toFixed(1), over33ms: d.filter((x) => x > 33.4).length }
  }

  // Measure frame times while fn runs (async ok). Use for anything that is not a single stroke.
  async function measure(fn) {
    let on = true
    const times = []
    const loop = (t) => { times.push(t); if (on) requestAnimationFrame(loop) }
    requestAnimationFrame(loop)
    await fn()
    await frame(); on = false
    return frameStats(times)
  }

  // Pixel summary of the canvas backing store. Blank canvas = all alpha 0 (Canvas.tsx clearRect's).
  // samples: fractions [[fx,fy],...] -> rgba at those spots.
  function pixels({ samples = [], selector } = {}) {
    const c = canvas(selector)
    const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
    let inked = 0
    const colors = {}
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] === 0) continue
      inked++
      if (data[i] === 255) {
        const hex = '#' + [data[i - 3], data[i - 2], data[i - 1]].map((v) => v.toString(16).padStart(2, '0')).join('')
        colors[hex] = (colors[hex] || 0) + 1
      }
    }
    const top = Object.entries(colors).sort((a, b) => b[1] - a[1]).slice(0, 3)
    const at = samples.map(([fx, fy]) => {
      const p = c.getContext('2d').getImageData(Math.floor(fx * (c.width - 1)), Math.floor(fy * (c.height - 1)), 1, 1).data
      return [...p]
    })
    // Cheap fingerprint so two states can be compared for equality (e.g. after undo == before stroke).
    let hash = 0
    for (let i = 0; i < data.length; i += 97) hash = (hash * 31 + data[i]) | 0
    return { size: [c.width, c.height], inked, inkedPct: +((100 * inked) / (c.width * c.height)).toFixed(2), topOpaqueColors: top, samples: at, hash }
  }

  window.__verify = { stubCapture, draw, measure, pixels, frame, errors: () => [...errors] }
  return 'harness installed'
})()
