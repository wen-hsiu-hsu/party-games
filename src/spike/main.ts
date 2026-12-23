// T0 spike: measures Trystero on real phones. Not merged; see docs/PLAN-telephone.md, "假設，先驗證".
import { getRelaySockets, joinRoom, type Room } from 'trystero'

type Attempt = { n: number; firstMs: number | null; allMs: number | null; cand: string }
type Peer = { label: string; userId: string; cand: string; rtt: string; blob: string }

const APP_ID = 'party-games-t0-spike'
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const store = {
  get: <T>(key: string, fallback: T): T => JSON.parse(localStorage.getItem(`t0:${key}`) ?? 'null') ?? fallback,
  set: (key: string, value: unknown) => localStorage.setItem(`t0:${key}`, JSON.stringify(value)),
}

// ---------- log ----------
let log: string[] = store.get('log', [])
function clock() {
  const d = new Date()
  return `${d.toTimeString().slice(0, 8)}.${String(d.getMilliseconds()).padStart(3, '0')}`
}
function note(line: string) {
  log = [...log, `${clock()} ${line}`].slice(-500)
  store.set('log', log)
  $('log').textContent = log.join('\n')
  $('log').scrollTop = $('log').scrollHeight
}
$('log').textContent = log.join('\n')

// ---------- inputs ----------
const params = new URLSearchParams(location.search)
const roomInput = $<HTMLInputElement>('room')
const labelInput = $<HTMLInputElement>('label')
roomInput.value = params.get('room') ?? store.get('room', String(1000 + Math.floor(Math.random() * 9000)))
labelInput.value = store.get('label', '')
$<HTMLInputElement>('anon').checked = params.get('id') === 'none'
const target = () => Math.max(2, Number($<HTMLInputElement>('target').value) || 2)
const label = () => labelInput.value.trim() || navigator.platform

// ---------- attempts ----------
let attempts: Attempt[] = store.get('attempts', [])
function renderAttempts() {
  $('attempts').innerHTML = attempts
    .map((a) => `<tr><td>${a.n}</td><td>${a.firstMs ?? '–'} ms</td><td>${a.allMs ?? '–'} ms</td><td>${a.cand}</td></tr>`)
    .join('')
  const firsts = attempts.flatMap((a) => (a.firstMs === null ? [] : [a.firstMs])).sort((x, y) => x - y)
  $('summary').textContent = attempts.length
    ? `成功 ${firsts.length} / ${attempts.length}，第一人 p50 ${firsts.length ? firsts[Math.floor((firsts.length - 1) / 2)] : '–'} ms`
    : ''
  store.set('attempts', attempts)
}
renderAttempts()

// ---------- ICE diagnostics ----------
// Trystero accepts an RTCPeerConnection class; this one logs what each connection tries, so failed joins show why.
function candidateKinds(lines: string[]): string[] {
  return lines.flatMap((line) => {
    const parts = line.replace(/^a=/, '').split(' ')
    const typ = parts[parts.indexOf('typ') + 1]
    return typ ? [`${typ}${parts[4]?.endsWith('.local') ? '(mDNS)' : ''}`] : []
  })
}
const tally = (kinds: string[]) => {
  const counts = new Map<string, number>()
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1)
  return [...counts].map(([k, n]) => `${k}×${n}`).join(' ') || '無'
}
let pcCount = 0
class LoggedPeerConnection extends RTCPeerConnection {
  readonly local: string[] = []
  readonly remote: string[] = []
  constructor(config?: RTCConfiguration) {
    super(config)
    const id = ++pcCount
    const born = performance.now()
    this.addEventListener('icecandidate', (e) => {
      if (e.candidate?.candidate) this.local.push(...candidateKinds([e.candidate.candidate]))
    })
    this.addEventListener('iceconnectionstatechange', () => {
      const state = this.iceConnectionState
      const ms = Math.round(performance.now() - born)
      if (state === 'checking') return note(`pc${id} ICE checking +${ms} ms`)
      note(`pc${id} ICE ${state} +${ms} ms 本機 ${tally(this.local)}；遠端 ${tally(this.remote)}`)
      if (state === 'failed') void this.notePairs(id)
    })
  }
  override async setRemoteDescription(description: RTCSessionDescriptionInit) {
    this.remote.push(...candidateKinds((description.sdp ?? '').split(/\r?\n/).filter((l) => l.startsWith('a=candidate:'))))
    return super.setRemoteDescription(description)
  }
  override async addIceCandidate(candidate?: RTCIceCandidateInit | null) {
    if (candidate?.candidate) this.remote.push(...candidateKinds([candidate.candidate]))
    return super.addIceCandidate(candidate)
  }
  async notePairs(id: number) {
    const stats = await this.getStats()
    const pairs: string[] = []
    stats.forEach((s) => {
      if (s.type !== 'candidate-pair') return
      const l = stats.get(s.localCandidateId)
      const r = stats.get(s.remoteCandidateId)
      pairs.push(`${l?.candidateType}-${r?.candidateType}:${s.state}`)
    })
    note(`pc${id} 失敗時的配對 ${tally(pairs)}`)
  }
}

// ---------- room ----------
let room: Room | null = null
let joinedAt = 0
let attempt: Attempt | null = null
let waitTimer = 0
const peers = new Map<string, Peer>()
let actions: ReturnType<typeof makeActions> | null = null

function makeActions(r: Room) {
  const hello = r.makeAction<{ label: string }>('hello')
  const blob = r.makeAction<{ id: number; payload: number[][] }>('blob')
  const ack = r.makeAction<{ id: number; hash: string; ms: number }>('ack')
  return { hello, blob, ack }
}

function renderPeers() {
  $('peers').innerHTML = [...peers.values()]
    .map((p) => `<tr><td>${p.label}</td><td>${p.userId.slice(0, 6)}</td><td>${p.cand}</td><td>${p.rtt}</td><td>${p.blob}</td></tr>`)
    .join('')
  if (room && attempt?.firstMs !== null) $('status').textContent = `已連 ${peers.size} 人（目標 ${target() - 1}）`
}

async function candidateType(pc: RTCPeerConnection | null): Promise<string> {
  if (!pc) return '非直連'
  const stats = await pc.getStats()
  let pairId: string | undefined
  stats.forEach((s) => {
    if (s.type === 'transport' && s.selectedCandidatePairId) pairId = s.selectedCandidatePairId
  })
  if (!pairId) stats.forEach((s) => {
    if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pairId = s.id
  })
  const pair = pairId ? stats.get(pairId) : undefined
  if (!pair) return '尚未選定'
  const local = stats.get(pair.localCandidateId)
  const remote = stats.get(pair.remoteCandidateId)
  const network = local?.networkType && local.networkType !== 'unknown' ? ` ${local.networkType}` : ''
  return `${local?.candidateType}/${remote?.candidateType}${network}`
}

async function refreshCandidates() {
  if (!room) return
  for (const [peerId, info] of Object.entries(room.getPeers())) {
    const p = peers.get(peerId)
    if (p) p.cand = await candidateType(info.connection)
  }
  renderPeers()
}

function join() {
  const code = roomInput.value.trim()
  store.set('room', code)
  store.set('label', labelInput.value.trim())
  const anon = $<HTMLInputElement>('anon').checked
  joinedAt = performance.now()
  attempt = { n: attempts.length + 1, firstMs: null, allMs: null, cand: '' }
  attempts = [...attempts, attempt]
  renderAttempts()
  note(`按下加入 房號 ${code}（${label()}${anon ? '，identity none' : ''}）`)

  const r = joinRoom(
    { appId: APP_ID, rtcPolyfill: LoggedPeerConnection, ...(anon ? { identity: 'none' as const } : {}) },
    `spike-${code}`,
  )
  room = r
  actions = makeActions(r)
  const { hello, blob, ack } = actions

  void r.getSelf().then((s) => {
    $('self').textContent = `userId ${s.userId.slice(0, 10)} · peerId ${s.peerId.slice(0, 10)}`
    note(`getSelf userId=${s.userId.slice(0, 10)} peerId=${s.peerId.slice(0, 10)} identity=${s.identityPersistence}`)
  })
  void r.ready.then(() => note(`room.ready +${Math.round(performance.now() - joinedAt)} ms`))

  r.onPeerJoin(({ peerId, userId }) => {
    const ms = Math.round(performance.now() - joinedAt)
    peers.set(peerId, { label: peerId.slice(0, 6), userId, cand: '…', rtt: '', blob: '' })
    note(`onPeerJoin ${peerId.slice(0, 6)} +${ms} ms`)
    void hello.send({ label: label() }, { target: peerId })
    const a = attempt
    if (a && a.firstMs === null) a.firstMs = ms
    if (a && a.allMs === null && peers.size >= target() - 1) {
      a.allMs = ms
      note(`到齊 ${peers.size + 1} 人 +${ms} ms`)
    }
    // Save now: "重整再加入" can reload the page before the candidate check below runs.
    renderAttempts()
    renderPeers()
    // The selected pair settles shortly after the connection opens.
    setTimeout(async () => {
      await refreshCandidates()
      const p = peers.get(peerId)
      if (p) note(`candidate ${p.label} ${p.cand}`)
      if (a && !a.cand) a.cand = p?.cand ?? ''
      renderAttempts()
    }, 1500)
  })
  r.onPeerLeave(({ peerId }) => {
    note(`onPeerLeave ${peers.get(peerId)?.label ?? peerId.slice(0, 6)}`)
    peers.delete(peerId)
    renderPeers()
  })
  r.onUserJoin(({ userId }) => note(`onUserJoin ${userId.slice(0, 6)}`))
  r.onUserLeave(({ userId }) => note(`onUserLeave ${userId.slice(0, 6)}`))
  r.onError((e) => note(`onError ${e.code}${'peerId' in e && e.peerId ? ` ${e.peerId.slice(0, 6)}` : ''}`))

  hello.onMessage(({ label: name }, { peerId }) => {
    const p = peers.get(peerId)
    if (p) p.label = name
    note(`hello 來自 ${name}`)
    renderPeers()
  })
  blob.onMessage(async ({ id, payload }, { peerId }) => {
    const hash = await sha256(JSON.stringify(payload))
    note(`收到 57 KB #${id} 來自 ${peers.get(peerId)?.label} hash ${hash.slice(0, 8)}`)
    void ack.send({ id, hash, ms: 0 }, { target: peerId })
  })
  ack.onMessage(({ id, hash }, { peerId }) => {
    const p = peers.get(peerId)
    const sent = blobSent.get(id)
    if (!p || !sent) return
    const ms = Math.round(performance.now() - sent.at)
    p.blob = `${hash === sent.hash ? '一致' : '不一致'} ${ms} ms`
    note(`57 KB #${id} → ${p.label}: ${p.blob}`)
    renderPeers()
  })

  clearInterval(waitTimer)
  waitTimer = window.setInterval(() => {
    if (!room) return clearInterval(waitTimer)
    if (attempt?.firstMs === null) $('status').textContent = `等待中 ${Math.round((performance.now() - joinedAt) / 1000)} 秒…`
  }, 500)
  setButtons(true)
}

async function leave() {
  if (!room) return
  const r = room
  room = null
  actions = null
  peers.clear()
  renderPeers()
  clearInterval(waitTimer)
  await r.leave()
  note('離開房間')
  $('status').textContent = '未加入'
  setButtons(false)
}

function setButtons(inRoom: boolean) {
  $<HTMLButtonElement>('join').disabled = inRoom
  for (const id of ['reload', 'rejoin', 'leave', 'ping', 'blob']) $<HTMLButtonElement>(id).disabled = !inRoom
}

// ---------- A5: a payload the size of the measured 90-second doodle ----------
const blobSent = new Map<number, { at: number; hash: string }>()
function doodle(): number[][] {
  let seed = 7
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
  const strokes: number[][] = []
  while (JSON.stringify(strokes).length < 57 * 1024) {
    strokes.push(Array.from({ length: 300 }, () => Math.floor(rnd() * 1001)))
  }
  return strokes
}
async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// ---------- buttons ----------
$('join').onclick = join
$('leave').onclick = () => void leave()
// A reload gives a fresh peerId, like a new player; joining again in the same page keeps the old one.
$('reload').onclick = async () => {
  store.set('autojoin', true)
  await leave()
  location.reload()
}
$('rejoin').onclick = async () => {
  await leave()
  join()
}
$('ping').onclick = async () => {
  if (!room) return
  await Promise.all(
    [...peers.entries()].map(async ([peerId, p]) => {
      try {
        p.rtt = `${Math.round(await room!.ping(peerId))} ms`
      } catch {
        p.rtt = '失敗'
      }
    }),
  )
  note(`ping ${[...peers.values()].map((p) => `${p.label} ${p.rtt}`).join('，')}`)
  renderPeers()
  void refreshCandidates()
}
$('blob').onclick = async () => {
  if (!actions) return
  const payload = doodle()
  const text = JSON.stringify(payload)
  const id = Date.now() % 100000
  blobSent.set(id, { at: performance.now(), hash: await sha256(text) })
  note(`送出 57 KB #${id}（${(text.length / 1024).toFixed(1)} KB）給 ${peers.size} 人`)
  for (const p of peers.values()) p.blob = '傳送中…'
  renderPeers()
  await actions.blob.send({ id, payload })
}
$('copy').onclick = async () => {
  const rows = attempts.map((a) => `加入 #${a.n} 第一人 ${a.firstMs ?? '–'} ms 到齊 ${a.allMs ?? '–'} ms ${a.cand}`)
  const text = [`房號 ${roomInput.value} ${label()} ${navigator.userAgent}`, $('summary').textContent, ...rows, ...log].join('\n')
  try {
    await navigator.clipboard.writeText(text)
    note('已複製紀錄')
  } catch {
    note('複製失敗，請長按紀錄區自行選取')
  }
}
$('clearLog').onclick = () => {
  log = []
  store.set('log', log)
  $('log').textContent = ''
}
$('clearAttempts').onclick = () => {
  attempts = []
  renderAttempts()
}

// ---------- page lifecycle (A6, A8) ----------
document.addEventListener('visibilitychange', () => {
  const sockets = Object.values(getRelaySockets())
  const open = sockets.filter((s) => s.readyState === WebSocket.OPEN).length
  note(`visibility ${document.visibilityState}（房內 ${peers.size} 人，relay ${open}/${sockets.length}）`)
})
window.addEventListener('pagehide', (e) => note(`pagehide persisted=${e.persisted}`))
window.addEventListener('pageshow', (e) => note(`pageshow persisted=${e.persisted}`))
window.addEventListener('online', () => note('online'))
window.addEventListener('offline', () => note('offline'))
note(`載入頁面 ${navigator.userAgent.match(/(iPhone|Android|Macintosh|Windows)[^;)]*/)?.[0] ?? ''}`)

// ---------- relays and main-thread lag (A3, A4) ----------
let lags: { at: number; lag: number }[] = []
let last = performance.now()
setInterval(() => {
  const now = performance.now()
  lags = [...lags.filter((l) => now - l.at < 10_000), { at: now, lag: Math.max(0, now - last - 200) }]
  last = now
  $('lag').textContent = `${Math.round(Math.max(...lags.map((l) => l.lag)))} ms`
  const sockets = Object.values(getRelaySockets())
  $('relays').textContent = `${sockets.filter((s) => s.readyState === WebSocket.OPEN).length} / ${sockets.length} 已連線`
}, 200)

if (store.get('autojoin', false)) {
  store.set('autojoin', false)
  join()
}
