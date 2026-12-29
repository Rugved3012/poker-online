import RedisMock from 'ioredis-mock'
import type { Redis } from 'ioredis'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Hub, type Link, type Store } from '../server/hub'
import { TABLE_EXPIRY_MS } from '../server/room'
import { DEFAULT_CONFIG, PROTOCOL } from '../shared/config'
import type { ClientMsg, ServerMsg } from '../shared/protocol'
import { MemoryStore } from '../vercel/memory'
import { RedisStore } from '../vercel/redis'

type Up = Extract<ServerMsg, { t: 'up' }>

/** A browser that is connected to one of the server copies and can move to another. */
class Page {
  name = ''
  got: ServerMsg[] = []
  token: string | undefined
  link!: Link
  closed: [number, string] | null = null
  errors: unknown[] = []
  constructor(token?: string) {
    this.token = token
  }
  /** Opens a connection. Messages of an older one are ignored from here on, as in src/net.ts. */
  async open(hub: Hub, code: string, take = true) {
    let mine = true
    this.unhook()
    this.unhook = () => (mine = false)
    this.closed = null
    const link = hub.connect(code, {
      send: (text) => {
        if (!mine || text === 'pong') return
        const m = JSON.parse(text) as ServerMsg
        this.got.push(m)
        if (m.t === 'welcome' && m.token) this.token = m.token
      },
      close: (c, why) => {
        if (mine) this.closed = [c, why]
      },
    })
    this.link = link
    this.hub = hub
    await this.say({ t: 'hello', v: PROTOCOL, ...(this.token ? { token: this.token } : {}), take })
    return this
  }
  hub!: Hub
  unhook: () => void = () => {}
  said = 0
  say(m: ClientMsg) {
    this.said = Date.now()
    return this.hub.message(this.link, JSON.stringify(m)).catch((e) => void this.errors.push(e))
  }
  get last(): Up {
    return this.got.filter((m): m is Up => m.t === 'up').at(-1)!
  }
  get log() {
    return this.got.filter((m): m is Up => m.t === 'up').flatMap((m) => m.log.map((l) => l.text))
  }
}

const run = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const order = { cfg: { ...DEFAULT_CONFIG, turnSecs: 15 }, name: 'Asha', avatar: 'violet' as const, solo: null }
/** Waits for something while the pretend clock keeps running. */
async function wait<T>(p: Promise<T>): Promise<T> {
  let done = false
  void p.finally(() => (done = true)).catch(() => {})
  for (let i = 0; i < 4000 && !done; i++) await run(5)
  return p
}

beforeEach(() => void vi.useFakeTimers({ now: 1_800_000_000_000 }))
afterEach(() => void vi.useRealTimers())

describe('a table shared by several server copies', () => {
  it('plays whole games in order, keeps every chip and never shows a hidden card', async () => {
    const store = new MemoryStore(() => Math.random() * 40)
    const hubs = [new Hub(store), new Hub(store), new Hub(store)]
    const { code, token } = (await wait(hubs[0].open(order)))!
    const pages = [await wait(new Page(token).open(hubs[0], code))]
    pages[0].name = 'Asha'
    for (const [i, name] of ['Ravi', 'Mina', 'Joel'].entries()) {
      const p = await wait(new Page().open(hubs[(i + 1) % 3], code))
      await wait(p.say({ t: 'sit', name, avatar: 'denim' }))
      p.name = name
      pages.push(p)
    }
    await wait(pages[0].say({ t: 'start' }))
    const acted = new Set<string>()
    let moves = 0
    for (let i = 0; i < 60_000 && (pages[0].last.table.hand?.no ?? 0) < 60; i++) {
      await run(60)
      for (const [k, p] of pages.entries()) {
        // Now and then somebody's connection is renewed through another copy, in the middle of everything.
        if (Math.random() < 0.004) {
          const old = p.link
          const from = p.hub
          // As in src/net.ts, never right after the player pressed something.
          if (Date.now() - p.said < 1000) continue
          void p.open(hubs[Math.floor(Math.random() * 3)], code)
          setTimeout(() => void from.lost(old), 3000)
          continue
        }
        const { you, table } = p.last
        if (!you?.legal || !table.hand) continue
        const turn = `${k}.${table.hand.no}.${table.hand.turn}`
        // Everybody presses once. A move that gets lost is never repeated and shows up as "out of time" below.
        if (acted.has(turn)) continue
        acted.add(turn)
        moves++
        const r = Math.random()
        void p.say({ t: 'act', hand: table.hand.no, turn: table.hand.turn, kind: r < 0.12 && !you.legal.canCheck ? 'fold' : r < 0.2 && you.legal.canRaise ? 'raise' : you.legal.canCheck ? 'check' : 'call', ...(r < 0.2 && you.legal.canRaise ? { to: you.legal.minTo } : {}) } as ClientMsg)
        if (you.canAdd && Math.random() < 0.2) void p.say({ t: 'chips' })
      }
    }
    await run(20_000)
    expect(moves).toBeGreaterThan(200)
    for (const p of pages) {
      expect(p.errors).toEqual([])
      expect(p.closed).toBeNull()
      expect(p.last.table.hand!.no).toBeGreaterThanOrEqual(60)
      const ups = p.got.filter((m): m is Up => m.t === 'up')
      let before = 0
      let line = 0
      for (const m of ups) {
        const at = (m.table.hand?.no ?? 0) * 1000 + (m.table.hand?.turn ?? 0)
        expect(at).toBeGreaterThanOrEqual(before)
        before = at
        // Log lines are numbered, so a lost, doubled or late message would show here.
        if (!m.all) for (const l of m.log) expect(l.id).toBe(++line)
        else line = m.log.at(-1)?.id ?? line
        // What a view may contain is tested in room.test.ts. Here: it only ever reaches the person it was made for.
        if (m.you) expect(m.you.name).toBe(p.name)
        if (!m.table.hand || m.table.hand.status === 'done') expect(m.table.scores.reduce((n, s) => n + s.chips, 0)).toBe(m.table.scores.reduce((n, s) => n + s.bought, 0))
      }
    }
    // Nobody was reported missing just because a connection was renewed.
    expect(pages.flatMap((p) => p.log).filter((t) => /lost connection|is back/.test(t))).toEqual([])
    expect(pages.flatMap((p) => p.log).filter((t) => /out of time|sitting out/.test(t))).toEqual([])
  })

  it('delivers every message once, in the same order, when everybody talks at the same moment', async () => {
    const store = new MemoryStore(() => Math.random() * 30)
    const hubs = [new Hub(store), new Hub(store)]
    const { code, token } = (await wait(hubs[0].open(order)))!
    const pages = [await wait(new Page(token).open(hubs[0], code))]
    for (const name of ['Ravi', 'Mina', 'Joel', 'Tara']) {
      const p = await wait(new Page().open(hubs[pages.length % 2], code))
      await wait(p.say({ t: 'sit', name, avatar: 'denim' }))
      pages.push(p)
    }
    for (const p of pages) p.got = []
    for (let round = 0; round < 6; round++) {
      for (const [k, p] of pages.entries()) void p.say({ t: 'say', text: `${k}-${round}` })
      await run(1500)
    }
    const heard = pages.map((p) => p.log.filter((t) => /^\d-\d$/.test(t)))
    expect(heard[0]).toHaveLength(30)
    expect(new Set(heard[0]).size).toBe(30)
    for (const h of heard) expect(h).toEqual(heard[0])
  })

  it('clears away the connections of a copy that died without a word', async () => {
    const store = new MemoryStore()
    const [a, b] = [new Hub(store), new Hub(store)]
    const { code, token } = (await wait(a.open(order)))!
    const asha = await wait(new Page(token).open(a, code))
    const ravi = await wait(new Page().open(b, code))
    await wait(ravi.say({ t: 'sit', name: 'Ravi', avatar: 'denim' }))
    // Copy a freezes: nothing in it runs any more.
    ;(a as unknown as { beat: () => void }).beat = () => {}
    const keep = setInterval(() => void ravi.hub.message(ravi.link, 'ping'), 20_000)
    await run(60_000)
    expect(ravi.last.table.seats.find((s) => s?.name === 'Asha')!.online).toBe(true)
    await run(60_000)
    expect(ravi.last.table.seats.find((s) => s?.name === 'Asha')!.online).toBe(false)
    // When Asha comes back the seat is still hers.
    await wait(asha.open(b, code))
    expect(asha.last.you).toMatchObject({ name: 'Asha', host: true })
    expect(ravi.last.table.seats.find((s) => s?.name === 'Asha')!.online).toBe(true)
    clearInterval(keep)
  })

  it('shows everybody the whole picture again after news may have been missed', async () => {
    const store = new MemoryStore()
    const hub = new Hub(store)
    const { code, token } = (await wait(hub.open(order)))!
    const asha = await wait(new Page(token).open(hub, code))
    asha.got = []
    store.gap()
    await run(50)
    expect(asha.got).toHaveLength(1)
    expect(asha.last.all).toBe(true)
  })

  it('plays on against computers and stops working once the page is closed', async () => {
    const store = new MemoryStore(() => 3)
    const hub = new Hub(store)
    const { code, token } = (await wait(hub.open({ ...order, cfg: { ...order.cfg, seats: 4 }, solo: { bots: 3, level: 'normal' } })))!
    const asha = await wait(new Page(token).open(hub, code))
    await wait(asha.say({ t: 'start' }))
    for (let i = 0; i < 4000 && (asha.last.table.hand?.no ?? 0) < 6; i++) {
      await run(200)
      if (i % 50 === 0) void hub.message(asha.link, 'ping')
      const { you, table } = asha.last
      if (you?.canSkip) await wait(asha.say({ t: 'skip' }))
      else if (you?.legal) await wait(asha.say({ t: 'act', hand: table.hand!.no, turn: table.hand!.turn, kind: you.legal.canCheck ? 'check' : 'fold' }))
    }
    expect(asha.last.table.hand!.no).toBeGreaterThanOrEqual(6)
    await wait(hub.lost(asha.link))
    expect(hub.size).toBe(0)
    expect(store.held).toBe(0)
    const at = store.tables.get(code)!.v
    await run(120_000)
    expect(store.tables.get(code)!.v).toBe(at)
    // The game waits, and goes on where it was.
    await wait(asha.open(new Hub(store), code))
    expect(asha.last.you?.name).toBe('Asha')
  })

  it('finishes what it is saving before it lets go of the store', async () => {
    const store = new MemoryStore(() => 5 + Math.random() * 30)
    const hub = new Hub(store)
    store.hold()
    const { code, token } = (await wait(hub.open({ ...order, cfg: { ...order.cfg, seats: 6 }, solo: { bots: 5, level: 'easy' } })))!
    const asha = await wait(new Page(token).open(hub, code))
    await wait(asha.say({ t: 'start' }))
    await store.release()
    // People leave at any moment, also while a computer player is making its move.
    for (let i = 0; i < 60; i++) {
      await run(Math.random() * 2500)
      const { you, table } = asha.last
      if (you?.legal) await wait(asha.say({ t: 'act', hand: table.hand!.no, turn: table.hand!.turn, kind: you.legal.canCheck ? 'check' : 'call' }))
      await wait(hub.lost(asha.link))
      await run(200)
      expect(store.held).toBe(0)
      await wait(asha.open(hub, code))
    }
    expect(store.late).toBe(0)
  })

  it('answers unknown, forgotten and crowded tables, and asks before moving a seat', async () => {
    const store = new MemoryStore()
    const hub = new Hub(store)
    const why = (p: Page) => p.got.filter((m) => m.t === 'gone').map((m) => (m as { why: string }).why)
    const lost = await wait(new Page().open(hub, 'K7W2QD'))
    expect(why(lost)).toEqual(['notfound'])
    expect(lost.closed?.[0]).toBe(4004)

    const { code, token } = (await wait(hub.open(order)))!
    const first = await wait(new Page(token).open(hub, code))
    const second = await wait(new Page(token).open(new Hub(store), code, false))
    expect(second.got.some((m) => m.t === 'busy')).toBe(true)
    expect(second.last.you).toBeNull()
    await wait(second.say({ t: 'hello', v: PROTOCOL, token, take: true }))
    expect(why(first)).toEqual(['replaced'])
    expect(second.last.you?.name).toBe('Asha')

    for (let i = 0; i < 39; i++) await wait(new Page().open(hub, code))
    expect(why(await wait(new Page().open(hub, code)))).toEqual(['full'])

    const old = (await wait(hub.open(order)))!
    vi.setSystemTime(Date.now() + TABLE_EXPIRY_MS + 1000)
    expect(why(await wait(new Page(old.token).open(hub, old.code)))).toEqual(['notfound'])
  })
})

describe('the Redis store', () => {
  const make = (): Store & RedisStore => new RedisStore(() => new RedisMock({ port: 7777 }) as unknown as Redis)

  it('saves only over the version it was told, and announces only what was saved', async () => {
    vi.useRealTimers()
    const [a, b] = [make(), make()]
    a.hold()
    b.hold()
    const heard: string[] = []
    await b.listen('AAAAAA', (n) => heard.push(n))
    expect(await a.load('AAAAAA')).toBeNull()
    expect(await a.commit('AAAAAA', 3, 'x', 'no')).toBeNull()
    expect(await a.commit('AAAAAA', 0, 'one', 'n1')).toBe(true)
    expect(await b.commit('AAAAAA', 0, 'other', 'no')).toEqual({ v: 1, d: 'one' })
    expect(await b.commit('AAAAAA', 1, 'two', 'n2')).toBe(true)
    expect(await a.load('AAAAAA')).toEqual({ v: 2, d: 'two' })
    await new Promise((r) => setTimeout(r, 50))
    expect(heard).toEqual(['n1', 'n2'])
    await a.remove('AAAAAA')
    expect(await b.load('AAAAAA')).toBeNull()
    expect([await a.allow('k', 2), await b.allow('k', 2), await a.allow('k', 2)]).toEqual([true, true, false])
    await a.release()
    await b.release()
  })
})

it('sends the same security headers from Vercel as from Cloudflare', () => {
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] }
  const text = vercel.headers.map((h) => [h.source.replace('(.*)', '*'), ...h.headers.map((x) => `  ${x.key}: ${x.value}`)].join('\n')).join('\n\n')
  expect(text).toBe(readFileSync('public/_headers', 'utf8').replaceAll('\r\n', '\n').trim())
})
