// Looks at the 3D room in a real game: node e2e/room.mjs <screen> [bots] [seats] [moments]
import { launch, Player, SCREENS } from './lib.mjs'
const [name = 'laptop', bots = '5', seats = '6', most = '6'] = process.argv.slice(2)
const b = await launch()
const p = await new Player(b, process.env.BASE ?? 'http://localhost:5181', 'Rugved').open(SCREENS[name], { scale: /hone|side/.test(name) ? 2 : 1 })
const t0 = Date.now()
await p.create({ Seats: seats })
await p.page.waitForFunction(() => !document.querySelector('.room-wait') && document.querySelector('.room canvas'), null, { timeout: 60000 })
console.log('room ready after', Date.now() - t0, 'ms')
for (let i = 0; i < +bots; i++) await p.page.getByRole('button', { name: 'Add computer' }).click(), await p.page.waitForTimeout(200)
await p.page.waitForTimeout(2500)
await p.shot(`room-${name}-1lobby`)
await p.page.getByRole('button', { name: 'Deal the cards' }).click()
await p.page.waitForTimeout(1500)
await p.shot(`room-${name}-2deal`)
await p.page.locator('.moves').waitFor({ timeout: 60000 })
await p.page.waitForTimeout(700)
await p.shot(`room-${name}-3turn`)
let k = 4
let seen = 0
for (let i = 0; i < 90 && k <= +most; i++) {
  if (p.you.legal) await p.act('call').catch(() => {})
  await p.page.waitForTimeout(400)
  const h = p.hand
  if (h && h.board.length > seen) {
    seen = h.board.length
    await p.page.waitForTimeout(650)
    await p.shot(`room-${name}-${k}board${seen}`)
    k++
  }
  if (h?.status === 'done' || h?.status === 'runout') {
    await p.page.waitForTimeout(1200)
    await p.shot(`room-${name}-${k}end`)
    break
  }
}
console.log(await p.page.evaluate(() => window.room?.info), 'errors', p.errors.slice(0, 5))
await b.close()
