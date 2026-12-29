// The whole way against the computer: node e2e/solo.mjs <screen> [opponents] [level] [hands]
import { launch, Player, SCREENS, OUT } from './lib.mjs'
const [name = 'desktop', bots = '5', level = 'Hard', hands = '2'] = process.argv.slice(2)
const b = await launch()
const p = await new Player(b, process.env.BASE ?? 'http://localhost:5181', 'Rugved').open(SCREENS[name], { scale: /hone|side/.test(name) ? 2 : 1 })
const page = p.page
const ok = (c, t) => { if (!c) throw new Error(`FAILED: ${t}`); console.log('ok ', t) }
await page.goto(p.base)
await page.getByRole('radio', { name: 'With computers' }).check()
await page.getByRole('button', { name: 'Deal me in' }).click()
ok(await page.getByText('Type your name first.').isVisible(), 'asks for a name')
await page.getByLabel('Your name').fill('Rugved')
const now = async () => Number(await page.locator('.count b').innerText())
while ((await now()) < +bots) await page.getByRole('button', { name: 'One opponent more' }).click()
while ((await now()) > +bots) await page.getByRole('button', { name: 'One opponent less' }).click()
await page.getByRole('radio', { name: level }).check()
await page.waitForTimeout(700)
ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'the page fits the screen')
await page.screenshot({ path: `${OUT}/solo-${name}-1home.png`, fullPage: true })
const t = Date.now()
await page.getByRole('button', { name: 'Deal me in' }).click()
await page.waitForURL(/\/t\//)
await p.until(() => p.last, 20000)
ok(p.last.table.seats.length === +bots + 1 && p.last.table.seats.every(Boolean), `${bots} computer players sit down by themselves`)
ok(p.last.table.level === level.toLowerCase(), `they play at the ${level} level`)
ok(!(await page.getByRole('button', { name: 'Deal the cards' }).isVisible()), 'nobody has to press start')
await p.until(() => p.hand, 40000, 'for the first hand')
console.log(`    first cards after ${Date.now() - t} ms`)
ok(!(await page.locator('.room-wait').isVisible()), 'and the room is visible when they are dealt')
await p.until(() => p.you?.legal || p.hand?.no > 1, 60000)
if (p.you.legal) {
  await page.locator('.moves').waitFor()
  await page.waitForTimeout(500)
  ok(p.hand.turnEnds === 0 && (await page.getByText('take your time').isVisible()), 'there is no clock')
  await page.screenshot({ path: `${OUT}/solo-${name}-2turn.png` })
}
let folds = []
const end = Date.now() + 240000
while (Date.now() < end && !(p.hand?.no > +hands)) {
  if (p.you?.legal) {
    const no = p.hand.no
    await p.act('fold').catch(() => {})
    await page.waitForTimeout(150)
    if (await page.getByText('Fold anyway?').isVisible().catch(() => false)) await page.locator('.btn.fold').click().catch(() => {})
    const s = Date.now()
    const next = page.getByRole('button', { name: 'Next hand' })
    if (await next.waitFor({ timeout: 4000 }).then(() => true, () => false)) {
      if (!folds.length) await page.screenshot({ path: `${OUT}/solo-${name}-4folded.png` })
      await next.click().catch(() => {})
    }
    await p.until(() => p.hand?.no > no, 90000, 'for the next hand')
    folds.push(((Date.now() - s) / 1000).toFixed(1))
  }
  await page.waitForTimeout(50)
}
console.log('    seconds from folding to the next hand:', folds.join(', '))
ok(p.hand.no > +hands, `${hands} hands go by without a pause`)
await page.getByRole('button', { name: 'Menu' }).click()
await page.getByRole('button', { name: 'Host controls' }).click()
await page.locator('.sheet').getByRole('radio', { name: 'Easy' }).click()
await p.until(() => p.last.table.level === 'easy')
ok(true, 'the level can be changed during the game')
await page.screenshot({ path: `${OUT}/solo-${name}-3host.png` })
ok(p.errors.length === 0, `no errors ${p.errors.join('; ')}`)
await b.close()
