// Goes all in and photographs the showdown: node e2e/win.mjs <screen> [bots] [seats]
import { launch, Player, SCREENS } from './lib.mjs'
const [name = 'desktop', bots = '4', seats = '6'] = process.argv.slice(2)
const b = await launch()
const p = await new Player(b, process.env.BASE ?? 'http://localhost:5181', 'Rugved').open(SCREENS[name], { scale: /hone|side/.test(name) ? 2 : 1 })
await p.create({ Seats: seats })
await p.page.waitForFunction(() => document.querySelector('.room canvas') && !document.querySelector('.room-wait'), null, { timeout: 60000 })
for (let i = 0; i < +bots; i++) await p.page.getByRole('button', { name: 'Add computer' }).click(), await p.page.waitForTimeout(150)
await p.page.getByRole('button', { name: 'Deal the cards' }).click()
const has = (f) => p.frames.some((x) => x.t === 'up' && x.ev.some(f))
for (let i = 0; i < 6000 && !has((e) => e.e === 'reveal'); i++) {
  if (p.you?.legal) await p.act(p.you.legal.canRaise ? 'raise' : 'call', 'all').catch(() => {})
  await p.page.waitForTimeout(40)
}
await p.page.waitForTimeout(1500)
await p.shot(`win-${name}-1shown`)
for (let i = 0; i < 1500 && !has((e) => e.e === 'award' && e.award.hand); i++) await p.page.waitForTimeout(20)
await p.page.waitForTimeout(350)
await p.shot(`win-${name}-2paying`)
await p.page.waitForTimeout(900)
await p.shot(`win-${name}-3paid`)
console.log('errors', p.errors)
await b.close()
