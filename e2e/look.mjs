// Quick look at the table on one screen size: node e2e/look.mjs <screen> [bots] [seats]
import { launch, Player, SCREENS } from './lib.mjs'
const [name = 'phone', bots = '3', seats = '6'] = process.argv.slice(2)
const b = await launch()
const p = await new Player(b, process.env.BASE ?? 'http://localhost:5181', 'Rugved').open(SCREENS[name], { scale: name.startsWith('s') || name.includes('hone') ? 2 : 1 })
await p.create({ Seats: seats })
await p.page.waitForTimeout(600)
await p.shot(`look-${name}-1lobby`)
for (let i = 0; i < +bots; i++) await p.page.getByRole('button', { name: 'Add computer' }).click(), await p.page.waitForTimeout(250)
await p.page.getByRole('button', { name: 'Deal the cards' }).click()
await p.page.locator('.moves').waitFor({ timeout: 45000 })
await p.page.waitForTimeout(400)
await p.shot(`look-${name}-2turn`)
let shots = 3
for (let i = 0; i < 40 && shots < 7; i++) {
  if (p.you.legal) await p.act('call').catch(() => {})
  await p.page.waitForTimeout(500)
  const h = p.hand
  if (h && ((shots === 3 && h.board.length >= 3 && p.you.legal) || (shots === 4 && h.board.length === 5 && h.status !== 'done') || (shots === 5 && h.status === 'done'))) {
    if (shots === 5) await p.page.waitForTimeout(700)
    await p.shot(`look-${name}-${shots}${['flop', 'river', 'done'][shots - 3]}`)
    shots++
    if (shots === 6) break
  }
}
console.log('errors', p.errors, 'shots', shots)
await b.close()
