// Drives several real, separate browsers at one table.
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

export const OUT = 'e2e/out'
mkdirSync(OUT, { recursive: true })

export const SCREENS = {
  smallPhone: { width: 320, height: 568 },
  phone: { width: 390, height: 844 },
  phoneBars: { width: 390, height: 664 },
  bigPhone: { width: 430, height: 932 },
  sideways: { width: 844, height: 390 },
  sidewaysSmall: { width: 568, height: 320 },
  sidewaysBars: { width: 740, height: 340 },
  tablet: { width: 768, height: 1024 },
  tabletSide: { width: 1024, height: 768 },
  laptop: { width: 1366, height: 768 },
  desktop: { width: 1440, height: 900 },
  wide: { width: 1920, height: 1080 },
}

export const launch = () => chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })

export class Player {
  frames = []
  errors = []
  constructor(browser, base, name) {
    this.browser = browser
    this.base = base
    this.name = name
  }
  async open(size = SCREENS.phone, opts = {}) {
    this.ctx = await this.browser.newContext({ viewport: size, deviceScaleFactor: opts.scale ?? 1, hasTouch: size.width < 1000, isMobile: size.width < 1000, reducedMotion: opts.reducedMotion })
    if (opts.quiet !== false) await this.ctx.addInitScript(() => localStorage.setItem('poker.prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('poker.prefs') ?? '{}'), sound: false })))
    await this.newPage()
    return this
  }
  async newPage() {
    // Older messages are kept for the secrecy check but no longer say how things stand.
    this.since = this.frames.length
    this.page = await this.ctx.newPage()
    this.page.setDefaultTimeout(15000)
    this.page.on('pageerror', (e) => this.errors.push(`${this.name}: ${e.message}`))
    this.page.on('console', (m) => m.type() === 'error' && !/WebSocket connection|ERR_INTERNET_DISCONNECTED|net::ERR/.test(m.text()) && this.errors.push(`${this.name}: ${m.text()}`))
    this.page.on('websocket', (ws) => ws.on('framereceived', (f) => typeof f.payload === 'string' && f.payload[0] === '{' && this.frames.push(JSON.parse(f.payload))))
    return this.page
  }
  get last() {
    for (let i = this.frames.length - 1; i >= this.since; i--) if (this.frames[i].t === 'up') return this.frames[i]
  }
  get hand() {
    return this.last?.table.hand
  }
  get you() {
    return this.last?.you
  }
  async create(options = {}) {
    await this.page.goto(this.base)
    await this.page.getByLabel('Your name').fill(this.name)
    if (Object.keys(options).length) {
      await this.page.getByRole('button', { name: 'Change' }).click()
      for (const [group, pick] of Object.entries(options)) await this.page.getByRole('group', { name: group }).getByRole('radio', { name: pick, exact: true }).check()
      await this.page.getByRole('button', { name: 'Done' }).click()
    }
    await this.page.getByRole('button', { name: 'Start a table' }).click()
    await this.page.waitForURL(/\/t\//)
    await this.until(() => this.you)
    this.code = this.page.url().split('/').pop()
    return this.code
  }
  async join(code) {
    await this.page.goto(`${this.base}/t/${code}`)
    await this.page.getByRole('button', { name: 'Take a seat' }).click()
    await this.page.getByLabel('Your name').fill(this.name)
    await this.page.getByRole('button', { name: 'Sit down' }).click()
    await this.until(() => this.you?.seat != null)
    this.code = code
    return this
  }
  async until(what, ms = 30000, label = '') {
    const end = Date.now() + ms
    while (!what()) {
      if (Date.now() > end) throw new Error(`${this.name} waited too long ${label}`)
      await new Promise((r) => setTimeout(r, 40))
    }
  }
  /** Waits for this player's own buttons to appear, then presses one of them. */
  async act(kind, amount) {
    const p = this.page
    await p.locator('.moves').waitFor({ timeout: 45000 })
    const turn = `${this.hand.no}.${this.hand.turn}`
    if (kind === 'fold') await p.locator('.btn.fold').click()
    else if (kind === 'check' || kind === 'call') await p.locator('.btn.call').click()
    else {
      if (amount === 'all') await p.getByRole('button', { name: 'All in', exact: true }).first().click()
      else if (amount) {
        const box = p.locator('.sum input')
        await box.fill(String(amount))
        await box.blur()
      }
      await p.locator('.btn.raise').click()
    }
    await this.until(() => !this.you?.legal || `${this.hand.no}.${this.hand.turn}` !== turn, 10000, `after ${kind}`)
  }
  async shot(name) {
    await this.page.screenshot({ path: `${OUT}/${name}.png` })
  }
  async size(s) {
    await this.page.setViewportSize(s)
    await this.page.waitForTimeout(350)
  }
}

export const actor = (players) => players.find((p) => p.you?.legal)
export async function nextActor(players, ms = 45000) {
  const end = Date.now() + ms
  for (;;) {
    const a = actor(players)
    if (a) return a
    if (Date.now() > end) throw new Error('nobody was asked to act')
    await new Promise((r) => setTimeout(r, 50))
  }
}
