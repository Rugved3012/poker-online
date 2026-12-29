// Opens one game and photographs close-ups: node e2e/tune.mjs <screen> <bots> <seats> <out> [script to run in the page] [x,y,w,h crop in 0..1]
import { launch, Player, SCREENS, OUT } from './lib.mjs'
import sharp from 'sharp'
const [name = 'laptop', bots = '5', seats = '6', out = 'tune', js = '', crop = ''] = process.argv.slice(2)
const b = await launch()
const p = await new Player(b, process.env.BASE ?? 'http://localhost:5181', 'Rugved').open(SCREENS[name], { scale: 2 })
p.page.on('console', (m) => /NaN/.test(m.text()) && console.log(m.text().slice(0, 200), JSON.stringify(m.location()).slice(0, 200)))
await p.create({ Seats: seats })
await p.page.waitForFunction(() => window.room && !document.querySelector('.room-wait'), null, { timeout: 60000 })
for (let i = 0; i < +bots; i++) await p.page.getByRole('button', { name: 'Add computer' }).click(), await p.page.waitForTimeout(150)
await p.page.waitForTimeout(3500)
if (js) console.log(await p.page.evaluate(js))
await p.page.waitForTimeout(700)
const f = `${OUT}/${out}.png`
await p.page.screenshot({ path: f })
if (crop) {
  const [x, y, w, h] = crop.split(',').map(Number)
  const m = await sharp(f).metadata()
  await sharp(f).extract({ left: Math.round(x * m.width), top: Math.round(y * m.height), width: Math.round(w * m.width), height: Math.round(h * m.height) }).toFile(`${OUT}/${out}-crop.png`)
}
await b.close()
