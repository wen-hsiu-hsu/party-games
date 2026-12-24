// Usage: node own-prompts-analyze.mjs <run folder>. Reads log-host.json, log-b.json, log-c.json written by __review.log() for a
// 3-player 自己出題 game (host 阿明, 小美, 大雄; they wrote shapes 2, 5 and 8) and step1.json with the ink box each phone saw on
// step 1. The prompt goes to the next player and the game has n - 1 steps, so every chain has n pages. Checks every review
// position from chain 1 page 1 to the end: same screen on all three, every page against what was drawn (page 0 against the
// prompt its writer wrote), step 1 against the previous player's prompt, screen timeline.
import { readFileSync } from 'node:fs'
const dir = process.argv[2].replace(/\/?$/, '/')
const load = (f) => { const t = readFileSync(dir + f, 'utf8'); return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)) }
const logs = { host: load('log-host.json'), b: load('log-b.json'), c: load('log-c.json') }
const n = 3, shift = 1, per = n - shift + 1, end = n * per
const names = ['阿明', '小美', '大雄']
const sigOf = (p) => (p === end ? '回顧完了' : `第 ${Math.floor(p / per) + 1} / ${n} 條|${(p % per) + 1} / ${per} 頁|${(p % per) + 1}`)
// Shape k = player * 3 + step as drawn by __review.drawn(k); the prompts are shapes 2 (阿明), 5 (小美) and 8 (大雄).
const shapes = { 0: [0.09, 0.112, 0.91, 0.907], 1: [0.139, 0.112, 0.88, 0.858], 2: [0.19, 0.112, 0.85, 0.808], 3: [0.24, 0.112, 0.82, 0.758], 4: [0.289, 0.112, 0.79, 0.708], 5: [0.34, 0.112, 0.761, 0.668], 6: [0.389, 0.112, 0.73, 0.758], 7: [0.439, 0.112, 0.7, 0.849], 8: [0.489, 0.112, 0.67, 0.938] }
const prompts = [shapes[2], shapes[5], shapes[8]]
const near = (a, b) => (a === null ? b === null : b !== null && a.every((v, j) => Math.abs(v - b[j]) <= 0.01))

console.log('screen timeline, host (ms since first change):')
const t0 = logs.host.changes[0].t
for (const ch of logs.host.changes) console.log(' ', ch.t - t0, JSON.stringify(ch.sig))

const flips = logs.host.clicks.filter((k) => k.text === '下一頁' || k.text === '上一頁')
const rows = (log) => [0, ...flips.map((_, i) => i + 1)].map((pos) => {
  const sig = sigOf(pos)
  const idx = log.changes.findIndex((ch) => ch.sig === sig)
  return { pos, read: idx >= 0 ? log.changes[idx].read ?? null : null, t: idx >= 0 ? log.changes[idx].t : null }
})
const R = Object.fromEntries(Object.entries(logs).map(([k, v]) => [k, rows(v)]))
let compared = 0, same = 0
const problems = []
for (let pos = 0; pos < end; pos++) for (const who of ['b', 'c']) {
  const h = R.host[pos].read, r = R[who][pos].read
  if (!h || !r) { problems.push([pos, who, 'no reading']); continue }
  compared++
  if (JSON.stringify(h) === JSON.stringify(r)) same++
  else problems.push([pos, who, 'differs'])
}
console.log('positions flipped', flips.length, '(chain 1 page 1 up to 回顧完了 is', end, ')')
console.log('screens compared (position x player vs host)', compared, 'identical incl. canvas hashes', same, 'problems', JSON.stringify(problems))
const ends = Object.fromEntries(Object.entries(logs).map(([k, v]) => [k, v.changes.some((ch) => ch.sig === '回顧完了')]))
console.log('end screen reached', JSON.stringify(ends))

let checks = 0, promptChecks = 0
const bad = []
for (const who of ['host', 'b', 'c']) for (const r of R[who]) {
  if (!r.read || r.pos >= end) continue
  const chain = Math.floor(r.pos / per), page = r.pos % per
  if (r.read.pages.length !== page + 1) bad.push([who, r.pos, 'page count'])
  r.read.pages.forEach((pg, idx) => {
    checks++
    if (idx === 0) {
      promptChecks++
      if (pg.label !== `出題 · ${names[chain]}` || pg.word !== null || !near(prompts[chain], pg.bbox)) bad.push([who, r.pos, 'prompt', pg.label, pg.bbox, prompts[chain]])
      return
    }
    const step = idx - 1, maker = (chain + step + shift) % n, want = shapes[maker * 3 + step]
    const label = `${names[maker]} ${step % 2 === 0 ? '畫' : '猜'}`
    if (pg.label !== label || !near(want, pg.bbox)) bad.push([who, r.pos, idx, pg.label, label, pg.bbox, want])
  })
}
const step1 = load('step1.json')
const seen = [step1.host, step1.b, step1.c]
const wrongStep1 = seen.flatMap((bbox, p) => (near(prompts[(p - 1 + n) % n], bbox) ? [] : [[p, bbox, prompts[(p - 1 + n) % n]]]))
console.log('step 1 picture of each player against the previous player\'s prompt (within 0.01), wrong', JSON.stringify(wrongStep1))
console.log('pages checked against what was written or drawn (label, bounding box within 0.01)', checks, 'of which page 0 prompts', promptChecks, 'bad', JSON.stringify(bad))
