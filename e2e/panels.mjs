// Opens every page and panel at every screen size and checks that nothing is cut off or out of reach.
import { launch, OUT, Player, SCREENS } from './lib.mjs'
const base = process.env.BASE ?? 'http://localhost:5181'
const b = await launch()
const faults = []
/** Runs in the page. Finds sideways overflow, and buttons that cannot be brought into view and pressed. */
const inspect = async (page, where) => {
  const bad = await page.evaluate(async () => {
    const out = []
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page is ${document.documentElement.scrollWidth - innerWidth}px too wide`)
    const root = document.querySelector('dialog[open]') ?? document
    for (const el of root.querySelectorAll('button, input:not([type=radio]):not([type=checkbox]), a')) {
      if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
      el.scrollIntoView({ block: 'center', inline: 'center' })
      await new Promise((r) => requestAnimationFrame(r))
      const q = el.getBoundingClientRect()
      const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30) || el.className
      if (q.left < -1 || q.right > innerWidth + 1 || q.top < -1 || q.bottom > innerHeight + 1) out.push(`"${name}" is off screen`)
      else {
        const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)
        if (!el.disabled && hit && !el.contains(hit) && !hit.contains(el)) out.push(`"${name}" is covered by ${hit.className || hit.tagName}`)
      }
      if (el.tagName === 'BUTTON' && (q.height < 26 || q.width < 26)) out.push(`"${name}" is too small to touch (${Math.round(q.width)} x ${Math.round(q.height)})`)
      if (el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 2) out.push(`text of "${name}" does not fit`)
    }
    for (const el of root.querySelectorAll('.guard, .opts span, .card')) {
      const box = el.closest('.paper, .sheet-body')
      if (!box || !el.checkVisibility()) continue
      if (el.getBoundingClientRect().right > box.getBoundingClientRect().right - 4) out.push(`${el.className} sticks out of its panel`)
    }
    for (const el of root.querySelectorAll('h1, h2, h3, p, .pod-stack, .ctl-text')) if (el.checkVisibility() && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).display !== 'inline' && !el.closest('.sr') && !el.matches('.sr')) out.push(`text cut: "${el.textContent.trim().slice(0, 40)}"`)
    return out
  })
  for (const x of new Set(bad)) faults.push(`${where}: ${x}`)
}

const p = await new Player(b, base, 'Rugved').open(SCREENS.phone, { scale: 1 })
for (const [name, size] of Object.entries(SCREENS)) {
  await p.page.setViewportSize(size)
  await p.page.goto(base)
  await p.page.waitForTimeout(900)
  await inspect(p.page, `home, ${name}`)
  await p.page.evaluate(() => scrollTo(0, 0))
  await p.shot(`p-${name}-home`)
  for (const [btn, label] of [['Change', 'options'], ['How to play', 'help']]) {
    await p.page.getByRole('button', { name: btn }).click()
    await p.page.waitForTimeout(280)
    await inspect(p.page, `${label}, ${name}`)
    if (label === 'options') await p.shot(`p-${name}-${label}`)
    await p.page.keyboard.press('Escape')
  }
}
await p.page.setViewportSize(SCREENS.phone)
await p.create({ Seats: '6' })
for (let i = 0; i < 3; i++) await p.page.getByRole('button', { name: 'Add computer' }).click()
const guest = await new Player(b, base, 'Guest').open(SCREENS.phone, { scale: 1 })
await guest.page.goto(`${base}/t/${p.code}`)
for (const [name, size] of Object.entries(SCREENS)) {
  await guest.size(size)
  await inspect(guest.page, `watching, ${name}`)
  await guest.page.getByRole('button', { name: 'Take a seat' }).click()
  await guest.page.waitForTimeout(280)
  await inspect(guest.page, `sit down, ${name}`)
  await guest.shot(`p-${name}-sit`)
  await guest.page.keyboard.press('Escape')
  await p.size(size)
  await inspect(p.page, `lobby, ${name}`)
  await p.shot(`p-${name}-lobby`)
}
await p.page.getByRole('button', { name: 'Deal the cards' }).click()
await p.page.locator('.moves').waitFor({ timeout: 60000 })
for (const [name, size] of Object.entries(SCREENS)) {
  if (!p.you.legal) await p.page.locator('.moves').waitFor({ timeout: 60000 })
  await p.size(size)
  await inspect(p.page, `your turn, ${name}`)
}
const panel = async (name, open, label) => {
  await p.page.getByRole('button', { name: 'Menu' }).click()
  await p.page.waitForTimeout(120)
  if (open) await p.page.locator('.sheet').getByRole('button', { name: open }).click()
  await p.page.waitForTimeout(300)
  await inspect(p.page, `${label}, ${name}`)
  await p.page.evaluate(() => document.querySelector('.sheet-body')?.scrollTo(0, 0))
  await p.shot(`p-${name}-${label}`)
  await p.page.keyboard.press('Escape')
  await p.page.waitForTimeout(80)
}
for (const [name, size] of Object.entries(SCREENS)) {
  await p.size(size)
  await panel(name, null, 'menu')
  await panel(name, 'Invite friends', 'invite')
  await panel(name, 'Results', 'results')
  await panel(name, 'Host controls', 'host')
  await panel(name, 'Sound and look', 'settings')
  await panel(name, 'Leave the table', 'leave')
  if (size.width < 860 || size.height < 560 || size.width / size.height < 0.95) {
    await p.page.getByRole('button', { name: /Chat and log/ }).click()
    await p.page.waitForTimeout(300)
    await inspect(p.page, `chat, ${name}`)
    await p.shot(`p-${name}-chat`)
    await p.page.keyboard.press('Escape')
  }
}
console.log(faults.length ? faults.join('\n') : 'No faults found.')
console.log('browser errors:', [...p.errors, ...guest.errors])
console.log(`pictures in ${OUT}`)
await b.close()
process.exitCode = faults.length ? 1 : 0
