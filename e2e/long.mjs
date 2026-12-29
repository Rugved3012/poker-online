// Three people play for a long time on a published site. Vercel cuts every connection after five minutes,
// and nobody may notice: no lost connection, no lost move.
//   node e2e/long.mjs https://poker-online-xi.vercel.app 9
import { actor, launch, Player, SCREENS } from './lib.mjs'

const base = process.argv[2]
const minutes = Number(process.argv[3] ?? 9)
const browser = await launch()
const t0 = Date.now()
const people = []
for (const [name, size] of [['Asha', SCREENS.phone], ['Ravi', SCREENS.laptop], ['Joel', SCREENS.phone]]) {
  const p = await new Player(browser, base, name).open(size)
  p.lines = []
  p.page.on('websocket', (ws) => {
    const line = { from: Date.now(), to: null }
    p.lines.push(line)
    ws.on('close', () => (line.to = Date.now()))
  })
  people.push(p)
}
const [asha, ...others] = people
const code = await asha.create({ 'Seconds to act': '40' })
for (const p of others) await p.join(code)
await asha.page.getByRole('button', { name: 'Deal the cards' }).click()
let moves = 0
let slowest = 0
while (Date.now() - t0 < minutes * 60_000) {
  const p = actor(people)
  if (p) {
    await p.page.locator('.moves').waitFor()
    const at = Date.now()
    await p.act(p.you.legal.canCheck ? 'check' : 'call')
    slowest = Math.max(slowest, Date.now() - at)
    moves++
  }
  await new Promise((r) => setTimeout(r, 80))
}
const log = new Map(people.flatMap((p) => p.frames.filter((f) => f.t === 'up').flatMap((f) => f.log.map((l) => [l.id, l.text]))))
const bad = [...log.values()].filter((t) => /lost connection|is back|out of time|sitting out/.test(t))
const age = (l) => Math.round(((l.to ?? Date.now()) - l.from) / 1000)
console.log(`${minutes} minutes, ${asha.hand.no} hands, ${moves} moves, slowest ${slowest} ms`)
for (const p of people) console.log(`${p.name}: connections of ${p.lines.map(age).join(', ')} seconds, errors ${p.errors.length}`)
console.log(bad.length ? `NOT FINE: ${bad.join('; ')}` : 'Nobody lost a connection or a move')
const renewed = people.every((p) => p.lines.length > 1)
if (!renewed && minutes > 4) console.log('NOT FINE: a connection was never renewed')
await browser.close()
process.exit(bad.length || (minutes > 4 && !renewed) || people.some((p) => p.errors.length) ? 1 : 0)
