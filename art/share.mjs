// Takes the picture shown when a table link is shared. Needs the site running: node art/share.mjs [address]
import { chromium } from 'playwright-core'
import sharp from 'sharp'
const b = await chromium.launch({ channel: 'chrome' })
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
await p.goto(process.argv[2] ?? 'http://localhost:5181')
await p.evaluate(() => {
  document.querySelector('.home-forms').remove()
  const s = document.createElement('style')
  s.textContent = '.home{grid-template:"words" auto "table" 1fr / 1fr;padding:44px 64px;min-height:630px}.home-table{--u:.98px}.home h1{font-size:92px}.home-words p{font-size:27px;max-width:30em}.home-table>img{left:-80px;top:-6px}.home-cards{left:330px;top:228px}.home-chips{left:830px;top:300px}.home-hole{left:425px;top:370px}'
  document.head.append(s)
})
await p.waitForTimeout(1500)
await sharp(await p.screenshot()).jpeg({ quality: 86, mozjpeg: true }).toFile('public/art/share.jpg')
await b.close()
