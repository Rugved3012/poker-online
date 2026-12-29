// Photographs one movement many times: node e2e/strip.mjs <screen> <deal|flop|turn|bet|end> <out> [step ms] [count] [bots] [seats]
import { launch, Player, SCREENS, OUT } from './lib.mjs'
import sharp from 'sharp'
const [name = 'laptop', what = 'deal', out = 'strip', step = '220', count = '12', bots = '5', seats = '6'] = process.argv.slice(2)
const b = await launch()
const p = await new Player(b, 'http://localhost:5181', 'Rugved').open(SCREENS[name], { scale: 1 })
await p.create({ Seats: seats })
await p.page.waitForFunction(() => window.room && !document.querySelector('.room-wait'), null, { timeout: 60000 })
for (let i = 0; i < +bots; i++) await p.page.getByRole('button', { name: 'Add computer' }).click(), await p.page.waitForTimeout(150)
await p.page.waitForTimeout(2500)
await p.page.getByRole('button', { name: 'Deal the cards' }).click()
const ev = { deal: (e) => e.e === 'deal', flop: (e) => e.e === 'street' && e.street === 'flop', turn: (e) => e.e === 'street' && e.street === 'turn', bet: (e) => e.e === 'act' && e.add > 0, fold: (e) => e.e === 'act' && e.kind === 'fold', check: (e) => e.e === 'act' && e.kind === 'check', collect: (e) => e.e === 'collect', end: (e) => e.e === 'award', show: (e) => e.e === 'reveal' }[what] ?? { mine: (e) => e.e === 'act' && e.seat === p.you?.seat && e.add > 0, myfold: (e) => e.e === 'act' && e.seat === p.you?.seat && e.kind === 'fold' }[what]
for (let i = 0; i < 2500; i++) {
  if (p.frames.some((f) => f.t === 'up' && f.ev.some(ev))) break
  if (p.you?.legal) await p.act(what === 'myfold' ? 'fold' : what === 'mine' ? 'raise' : 'call').catch(() => {})
  await p.page.waitForTimeout(30)
}
// The page's own clock is stepped by hand, so slow photographs do not blur the timing.
const shots = await p.page.evaluate(async ([step, count]) => {
  const r = window.room, out = []
  for (let i = 0; i < count; i++) { out.push(r.shot()); await new Promise((f) => setTimeout(f, step)) }
  return out
}, [+step, +count])
const w = SCREENS[name].width, h = SCREENS[name].height, cw = w > h ? 640 : 300, ch = Math.round((cw * h) / w), cols = w > h ? 3 : 6
await sharp({ create: { width: cw * cols, height: ch * Math.ceil(shots.length / cols), channels: 3, background: '#000' } })
  .composite(await Promise.all(shots.map(async (s, i) => ({ input: await sharp(Buffer.from(s.split(',')[1], 'base64')).resize(cw, ch, { fit: 'fill' }).toBuffer(), left: (i % cols) * cw, top: Math.floor(i / cols) * ch }))))
  .jpeg({ quality: 88 }).toFile(`${OUT}/${out}.jpg`)
console.log('errors', p.errors.slice(0, 3))
await b.close()
