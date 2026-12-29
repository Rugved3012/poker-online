// Looks at a published site from outside, without a browser: opens a table and times the answers.
//   node e2e/live.mjs https://poker-online-xi.vercel.app
import WebSocket from 'ws'
const base = process.argv[2]
const order = { name: 'Check', avatar: 'denim', cfg: { sb: 10, bb: 20, buyIn: 2000, turnSecs: 25, seats: 2 }, solo: { bots: 1, level: 'easy' } }
const t = performance.now()
const res = await fetch(`${base}/api/tables`, { method: 'POST', headers: { origin: base, 'content-type': 'application/json' }, body: JSON.stringify(order) })
const data = await res.json()
console.log(`open a table: ${res.status} ${data.code ?? data.error} in ${Math.round(performance.now() - t)} ms`)
if (!data.code) process.exit(1)
const ws = new WebSocket(`${base.replace('http', 'ws')}/api/tables/${data.code}/live`, { origin: base })
const at = performance.now()
let asked = 0
let last
const trips = []
ws.on('unexpected-response', (_, r) => (console.log('connection refused:', r.statusCode), process.exit(1)))
ws.on('open', () => {
  console.log(`connected in ${Math.round(performance.now() - at)} ms`)
  ws.send(JSON.stringify({ t: 'hello', v: 2, token: data.token, take: true }))
})
ws.on('close', (code) => console.log('closed', code))
ws.on('message', (raw) => {
  const m = JSON.parse(String(raw))
  if (m.t !== 'up') return m.t !== 'welcome' && console.log(m)
  if (asked) trips.push(Math.round(performance.now() - asked)), (asked = 0)
  last = m
  if (!m.table.started) return ws.send('{"t":"start"}'), (asked = performance.now())
  if (m.you?.legal) {
    asked = performance.now()
    ws.send(JSON.stringify({ t: 'act', hand: m.table.hand.no, turn: m.table.hand.turn, kind: m.you.legal.canCheck ? 'check' : 'call' }))
  }
})
setTimeout(() => {
  console.log(`hand ${last?.table.hand?.no}, moves answered in ms: ${trips.join(' ')}`)
  ws.send('{"t":"leave"}')
  ws.close()
  setTimeout(() => process.exit(last?.table.hand ? 0 : 1), 300)
}, 45_000)
