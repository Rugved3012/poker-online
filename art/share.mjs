// Takes the picture shown when a table link is shared. Needs the site running: node art/share.mjs [address]
import { chromium } from 'playwright-core'
import sharp from 'sharp'
const b = await chromium.launch({ channel: 'chrome' })
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
await p.goto(process.argv[2] ?? 'http://localhost:5181')
await p.evaluate(() => {
  for (const e of document.querySelectorAll('.home-side > :not(.home-words)')) e.remove()
  document.querySelector('.home-words p').textContent = 'Your chair is ready. Texas Hold’em with friends, play chips only.'
  const s = document.createElement('style')
  s.textContent = '.home{grid-template-columns:1fr 430px}.home-side{align-self:end;padding:0 48px 54px 0}.home h1{font-size:78px;line-height:1}.home-words p{font-size:25px;line-height:1.35;margin-top:18px}.home-scene img{animation:none;object-position:0 38%}'
  document.head.append(s)
})
await p.waitForTimeout(1500)
await sharp(await p.screenshot()).jpeg({ quality: 86, mozjpeg: true }).toFile('public/art/share.jpg')
await b.close()
