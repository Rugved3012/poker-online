// A device without 3D must still get a playable table: node e2e/flat.mjs
import { chromium } from 'playwright-core'
import { Player, SCREENS } from './lib.mjs'
const b = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu', '--disable-3d-apis'] })
const p = await new Player(b, process.env.BASE ?? 'http://localhost:5181', 'Rugved').open(SCREENS.phone, { scale: 2 })
await p.create({ Seats: '4' })
await p.page.locator('.table-pic').waitFor({ timeout: 20000 })
for (let i = 0; i < 2; i++) await p.page.getByRole('button', { name: 'Add computer' }).click(), await p.page.waitForTimeout(200)
await p.page.getByRole('button', { name: 'Deal the cards' }).click()
await p.act('call')
await p.shot('flat')
console.log('flat table works', p.errors)
await b.close()
