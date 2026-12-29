// Takes the 3D picture away in the middle of a hand, as a phone short of memory does. The room must come back.
import { launch, Player, SCREENS } from './lib.mjs'
const b = await launch()
const p = await new Player(b, process.env.BASE ?? 'http://localhost:5181', 'Rugved').open(SCREENS.phone, { scale: 2 })
const ready = () => p.page.waitForFunction(() => document.querySelector('.room canvas') && !document.querySelector('.room-wait'), null, { timeout: 60000 })
await p.create({ Seats: '4' })
await ready()
for (let i = 0; i < 2; i++) await p.page.getByRole('button', { name: 'Add computer' }).click(), await p.page.waitForTimeout(150)
await p.page.getByRole('button', { name: 'Deal the cards' }).click()
await p.page.locator('.moves').waitFor({ timeout: 40000 })
for (const time of ['first', 'second', 'third']) {
  const t = Date.now()
  await p.page.evaluate(() => document.querySelector('.room canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
  await p.page.waitForTimeout(300)
  if (time === 'third') {
    await p.page.locator('.table-pic').waitFor({ timeout: 20000 })
    console.log('ok  after the third loss the flat table takes over')
  } else {
    await ready()
    console.log(`ok  the room is back after the ${time} loss (${Date.now() - t} ms)`)
  }
}
await p.act('call')
console.log('ok  and the hand goes on')
await b.close()
