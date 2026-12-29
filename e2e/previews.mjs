// Takes the pictures in previews/. Needs the site running: BASE=http://localhost:5181 node e2e/previews.mjs
import { mkdirSync } from 'node:fs'
import sharp from 'sharp'
import { launch, Player, SCREENS } from './lib.mjs'
mkdirSync('previews', { recursive: true })
const base = process.env.BASE ?? 'http://localhost:5181'
const b = await launch()
const save = async (p, name) => sharp(await p.page.screenshot()).jpeg({ quality: 86, mozjpeg: true }).toFile(`previews/${name}.jpg`)
const table = async (size, scale, seats, avatar) => {
  const p = await new Player(b, base, 'Rugved').open(size, { scale })
  await p.ctx.addInitScript((a) => localStorage.setItem('poker.prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('poker.prefs') ?? '{}'), avatar: a, sound: false })), avatar)
  await p.create({ Seats: String(seats) })
  await p.page.waitForFunction(() => document.querySelector('.room canvas') && !document.querySelector('.room-wait'), null, { timeout: 90000 })
  for (let i = 1; i < seats; i++) {
    await p.page.getByRole('button', { name: 'Add computer' }).click()
    await p.until(() => p.last.table.seats.filter(Boolean).length > i)
  }
  await p.page.getByRole('button', { name: 'Deal the cards' }).click()
  return p
}
/** Plays along until a moment worth a picture. */
const untilGood = async (p, good, tries = 400) => {
  for (let i = 0; i < tries; i++) {
    if (p.you.legal) {
      await p.page.locator('.moves').waitFor()
      if (good(p.hand, p.you, p.last.table)) return true
      await p.act(p.you.legal.toCall > 500 ? 'fold' : p.you.legal.canCheck ? 'check' : 'call').catch(() => {})
    } else if (good(p.hand, p.you, p.last.table)) return true
    if (p.you.stack === 0 && p.you.canAdd && !p.you.adding && p.hand?.status !== 'betting') await p.page.getByRole('button', { name: /more chips/ }).click({ timeout: 800 }).catch(() => {})
    await p.page.waitForTimeout(120)
  }
  return false
}
const rich = (h, you, t) => h && you.legal && h.board.length >= 4 && h.total >= 240 && t.seats.filter((s) => s?.inHand && !s.folded).length >= 3
const home = await new Player(b, base, 'x').open(SCREENS.desktop)
await home.page.goto(base)
await home.page.getByLabel('Your name').fill('Rugved')
await home.page.waitForTimeout(1500)
await save(home, 'desktop-home')
const jobs = [
  table(SCREENS.desktop, 1, 6, 'hoodie').then(async (p) => ((await untilGood(p, rich)), await p.page.waitForTimeout(900), save(p, 'desktop-turn'))),
  table(SCREENS.phone, 2, 6, 'denim').then(async (p) => ((await untilGood(p, rich)), await p.page.waitForTimeout(900), save(p, 'phone-turn'))),
  table(SCREENS.sideways, 2, 6, 'pinstripe').then(async (p) => ((await untilGood(p, rich)), await p.page.waitForTimeout(900), save(p, 'phone-sideways'))),
  table(SCREENS.tablet, 1.5, 7, 'violet').then(async (p) => ((await untilGood(p, rich)), await p.page.waitForTimeout(900), save(p, 'tablet'))),
]
await Promise.all(jobs)
await b.close()
