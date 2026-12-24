// Stands in for a phone that locks and unlocks, on desktop. Run it BEFORE the app loads (navigate_page initScript), because it wraps
// RTCPeerConnection; every new document needs it again. Idempotent.
//   __fg.hide()        the "lock": closes every RTCPeerConnection and blocks new ones, then fakes document.visibilityState = hidden
//   __fg.silence()     the other kind of lock: connections stay open but every send is dropped (the host still believes we are there)
//   __fg.show(keepSilent)  unblocks (and ends silence unless keepSilent), fakes visible, dispatches visibilitychange; records the time in sessionStorage
//   __fg.state()       { marker, pcs, open, firstSendMs, firstRecvMs }: marker survives only while the page is not reloaded
//   __fg.log()         screen changes since this page load, plus sessionStorage.__fgShowAt (survives a reload)
//   window.__rx        bytes received over every data channel since this page load (used to see who gets replicas, T9)
;(() => {
  if (window.__fg) return
  const rtc = { pcs: [], blocked: false, silent: false, showAt: 0, firstSend: 0, firstRecv: 0 }
  const Native = window.RTCPeerConnection
  window.RTCPeerConnection = class extends Native {
    constructor(...a) {
      if (rtc.blocked) throw new Error('probe: RTCPeerConnection blocked while hidden')
      super(...a)
      rtc.pcs.push(this)
    }
  }
  const send = RTCDataChannel.prototype.send
  RTCDataChannel.prototype.send = function (d) {
    if (rtc.showAt && !rtc.firstSend && !rtc.silent) rtc.firstSend = performance.now()
    if (!rtc.silent) return send.call(this, d)
  }
  const om = Object.getOwnPropertyDescriptor(RTCDataChannel.prototype, 'onmessage')
  Object.defineProperty(RTCDataChannel.prototype, 'onmessage', {
    get: om.get,
    set(fn) {
      om.set.call(this, fn && function (e) {
        if (rtc.showAt && !rtc.firstRecv) rtc.firstRecv = performance.now()
        window.__rx = (window.__rx ?? 0) + (e.data?.byteLength ?? e.data?.length ?? 0)
        return fn.call(this, e)
      })
    },
  })
  const fake = (state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => state === 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  }
  const log = []
  let last = ''
  new MutationObserver(() => {
    const t = (document.querySelector('main')?.innerText ?? '').split('\n').slice(0, 2).join(' | ')
    if (t === last) return
    last = t
    log.push({ t: Date.now(), text: t })
    const saved = JSON.parse(sessionStorage.__fgLog || '[]')
    saved.push({ t: Date.now(), text: t })
    sessionStorage.__fgLog = JSON.stringify(saved.slice(-60))
  }).observe(document, { subtree: true, childList: true, characterData: true })
  window.__fg = {
    hide() {
      rtc.blocked = true
      rtc.pcs.forEach((pc) => pc.close())
      fake('hidden')
      return rtc.pcs.length
    },
    silence() {
      rtc.silent = true
      fake('hidden')
    },
    show(keepSilent = false) {
      rtc.blocked = false
      rtc.silent = keepSilent
      rtc.pcs = rtc.pcs.filter((pc) => pc.connectionState !== 'closed')
      rtc.showAt = performance.now()
      rtc.firstSend = rtc.firstRecv = 0
      sessionStorage.__fgShowAt = String(Date.now())
      fake('visible')
    },
    state: () => ({
      marker: window.__marker ?? null,
      pcs: rtc.pcs.length,
      open: rtc.pcs.filter((pc) => pc.connectionState === 'connected').length,
      firstSendMs: rtc.firstSend ? +(rtc.firstSend - rtc.showAt).toFixed(1) : null,
      firstRecvMs: rtc.firstRecv ? +(rtc.firstRecv - rtc.showAt).toFixed(1) : null,
    }),
    log: () => ({ log, saved: JSON.parse(sessionStorage.__fgLog || '[]'), showAt: Number(sessionStorage.__fgShowAt || 0) }),
  }
})()
