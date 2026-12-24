// In-page probe for telephone host handover. Install after harness.js and review-probe.js, on every page, again after any reload
// (the log survives a reload in sessionStorage). Idempotent.
//   evaluate_script { pageId, sourcePath: "<abs repo>/.claude/skills/verify-party-games/scripts/handover-probe.js", format: "script" }
// Samples every 100 ms and logs only the changes, so a 10 minute run stays small:
//   __ho.log()         { changes: [[Date.now(), reading], …], n, maxGap, load }  reading = { role, term, banner, screen, cv, rv, roster, vis }
//                      role: the page's data-role (host | player | none); banner: 主機離線，換人接手中 shown; cv: id of the
//                      current 畫布 element (a new task mounts a new one); rv: review chain and page; maxGap: longest ms between samples
//   __ho.shape(k)      points of test shape k in 0…15, every k has its own ink bounding box
//   await __ho.play(k, submit = true)   draw shape k on 畫布 through __verify.draw, read its ink box, click 送出 unless submit is false
//   await __ho.dense(k, submit = true) same, but a page of about 1300 points (20 to 25 KB), bigger than one 16 KB frame
//   __ho.sentBytes()   JSON length of every page this tab handed in (sessionStorage telephone.sent.<room>), by slot
;(() => {
  if (window.__ho) return 'handover probe already installed'
  const KEY = '__hoLog'
  const changes = JSON.parse(sessionStorage.getItem(KEY) ?? '[]')
  const canvasIds = new WeakMap()
  let nextId = 1
  let n = 0
  let maxGap = 0
  let prevAt = 0
  let last = ''

  const text = (sel) => document.querySelector(sel)?.textContent ?? ''
  const read = () => {
    const wrap = document.querySelector('[data-role]')
    const cv = document.querySelector('canvas[aria-label="畫布"]')
    if (cv && !canvasIds.has(cv)) canvasIds.set(cv, nextId++)
    const body = document.body.innerText
    return {
      role: wrap?.dataset.role ?? 'none',
      term: wrap?.dataset.term ?? '',
      banner: !!document.querySelector('[data-testid=handover]'),
      screen: (body.match(/第 \d+ \/ \d+ 步|已送出|回顧完了|加入房間|開房|遊戲進行中/) ?? [''])[0],
      cv: cv ? canvasIds.get(cv) : 0,
      rv: text('[data-testid=review-chain]') + '|' + text('[data-testid=review-page-no]'),
      roster: [...document.querySelectorAll('[data-testid=roster-name]')].map((e) => e.textContent).join(','),
      vis: document.visibilityState,
    }
  }

  setInterval(() => {
    const t = Date.now()
    if (prevAt) maxGap = Math.max(maxGap, t - prevAt)
    prevAt = t
    n++
    const r = read()
    const s = JSON.stringify(r)
    if (s === last) return
    last = s
    changes.push([t, r])
    sessionStorage.setItem(KEY, JSON.stringify(changes.slice(-400)))
  }, 100)

  // Shape k: three points whose ink box is unique for every k in 0…15 (x from k % 8, y from k >> 3).
  const shape = (k) => {
    const i = k % 8
    const j = k >> 3
    return [
      [0.08 + 0.05 * i, 0.1 + 0.05 * j],
      [0.92 - 0.03 * i, 0.2 + 0.07 * i + 0.1 * j],
      [0.08 + 0.05 * i, 0.88 - 0.04 * i - 0.06 * j],
    ]
  }

  const play = async (k, submit = true) => {
    await __verify.draw(shape(k))
    const box = __review.ink(document.querySelector('canvas[aria-label="畫布"]'))
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '送出')
    const t = Date.now()
    if (submit) button.click()
    return { k, t, bbox: box.bbox, inked: box.inked }
  }

  // A page far bigger than a frame (about 1300 points, 20 to 25 KB as JSON; a frame holds 16 KB): a random walk inside the box of
  // shape k, pointer events fired at once instead of one a frame, so it takes a moment and not a minute. Same return as play().
  const dense = async (k, submit = true) => {
    __verify.stubCapture()
    const c = document.querySelector('canvas[aria-label="畫布"]')
    const r = c.getBoundingClientRect()
    const fire = (type, x, y) =>
      c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x * r.width, clientY: r.top + y * r.height }))
    let s = k * 7919 + 13
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
    const x0 = 0.05 + 0.02 * (k % 8)
    const y0 = 0.05 + 0.03 * (k >> 3)
    const x1 = 0.95 - 0.02 * (k % 8)
    let x = (x0 + x1) / 2
    let y = 0.5
    fire('pointerdown', x, y)
    for (let i = 0; i < 3000; i++) {
      const nx = Math.min(x1, Math.max(x0, x + (rnd() - 0.5) * 0.12))
      const ny = Math.min(0.92, Math.max(y0, y + (rnd() - 0.5) * 0.12))
      if (Math.hypot(nx - x, ny - y) < 0.008) continue
      x = nx
      y = ny
      fire('pointermove', x, y)
    }
    fire('pointerup', x, y)
    await __verify.frame()
    const box = __review.ink(c)
    const t = Date.now()
    if (submit) [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '送出').click()
    return { k, t, bbox: box.bbox, inked: box.inked }
  }

  const sentBytes = () => {
    const out = {}
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i)
      if (!key.startsWith('telephone.sent.')) continue
      for (const [slot, d] of Object.entries(JSON.parse(sessionStorage.getItem(key)))) out[`${key}#${slot}`] = JSON.stringify(d).length
    }
    return out
  }

  window.__ho = { log: () => ({ changes, n, maxGap, load: performance.timeOrigin }), shape, play, dense, sentBytes }
  return 'handover probe installed'
})()
