// In-page probe for the telephone review screen. Install after harness.js, on every page, again after any reload:
//   evaluate_script { pageId, sourcePath: "<abs repo>/.claude/skills/verify-party-games/scripts/review-probe.js", format: "script" }
// Then, inside evaluate_script:
//   __review.shape(k)          points of test shape k (0, 1, 2…): every k has its own bounding box
//   await __review.drawn(k)    draw shape k on the 畫布 canvas through __verify.draw, return its ink bounding box
//   __review.ink(canvas)       ink fingerprint of any canvas (size, inked pixels, bounding box, hash), read from a copy
//   __review.picture()         the small picture above the canvas on a step (canvas 題目 on step 1, 上一頁 later): ink fingerprint, or null
//   __review.read()            what the review screen shows now: position, and per page its label, word or canvas fingerprint
//   __review.watch()           from now on log every change of the screen and every button click, with Date.now()
//   __review.log()             { clicks, changes } collected by watch(); each change has `read` once the screen settled
;(() => {
  if (window.__review) return 'review probe already installed'

  // Reading the live canvas with getImageData twice makes Chrome move it from GPU to CPU rasterising, and the next
  // repaint then antialiases differently (measured: the same stroke inks 23496 pixels, then 23935). Read a copy instead,
  // so the canvases under test keep rendering the way a player's phone would.
  const scratch = document.createElement('canvas')
  const scratchCtx = scratch.getContext('2d', { willReadFrequently: true })
  const ink = (c) => {
    scratch.width = c.width
    scratch.height = c.height
    scratchCtx.drawImage(c, 0, 0)
    const px = new Uint32Array(scratchCtx.getImageData(0, 0, c.width, c.height).data.buffer)
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1, inked = 0, hash = 2166136261
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        const v = px[y * c.width + x]
        hash = Math.imul(hash ^ v, 16777619)
        if (v >>> 24 === 0) continue
        inked++
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
    const f = (v, n) => +(v / n).toFixed(3)
    // Bounding box as fractions of the canvas, so canvases of different pixel size compare.
    const bbox = inked ? [f(x0, c.width), f(y0, c.height), f(x1 + 1, c.width), f(y1 + 1, c.height)] : null
    return { size: [c.width, c.height], inked, bbox, hash: hash >>> 0 }
  }

  const text = (sel, root = document) => root.querySelector(sel)?.textContent ?? null

  // The screen's identity: review chain, page number and how many pages are stacked, or the first line of the page.
  const sig = () => {
    const chain = text('[data-testid=review-chain]')
    if (!chain) return (document.querySelector('main')?.innerText ?? '').split('\n')[0]
    const count = document.querySelectorAll('[data-testid=review-page]').length
    return `${chain}|${text('[data-testid=review-page-no]')}|${count}`
  }

  const read = () => ({
    sig: sig(),
    pages: [...document.querySelectorAll('[data-testid=review-page]')].map((li) => {
      const c = li.querySelector('canvas')
      return { label: text('p', li), word: text('[data-testid=review-word]', li), ...(c ? ink(c) : {}) }
    }),
  })

  // Shape k: a polyline A → B → C whose bounding box differs for every k in 0…8.
  const shape = (k) => [
    [0.1 + 0.05 * k, 0.12],
    [0.9 - 0.03 * k, 0.12 + 0.09 * (k + 1)],
    [0.1 + 0.05 * k, 0.9 - 0.05 * k],
  ]

  const drawn = async (k) => {
    await __verify.draw(shape(k))
    return ink(document.querySelector('canvas[aria-label="畫布"]'))
  }

  const picture = () => {
    const c = document.querySelector('canvas[aria-label="題目"], canvas[aria-label="上一頁"]')
    return c ? ink(c) : null
  }

  const clicks = []
  const changes = []
  let watching = false
  const watch = () => {
    if (watching) return 'already watching'
    watching = true
    document.addEventListener('click', (e) => {
      const b = e.target instanceof Element ? e.target.closest('button') : null
      if (b) clicks.push({ t: Date.now(), text: b.textContent.trim() })
    }, true)
    let last = null
    new MutationObserver(() => {
      const s = sig()
      if (s === last) return
      last = s
      const entry = { t: Date.now(), sig: s }
      changes.push(entry)
      // The canvases are painted a frame after the DOM changes, so read the screen once it has settled.
      setTimeout(() => { if (sig() === entry.sig) entry.read = read() }, 300)
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true })
    return 'watching'
  }

  window.__review = { shape, drawn, ink, picture, read, watch, log: () => ({ clicks, changes }) }
  return 'review probe installed'
})()
