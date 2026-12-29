import { Redis } from 'ioredis'
import type { Hear, Saved, Store } from '../server/hub'
import { TABLE_EXPIRY_MS } from '../server/room'

/** Saving and announcing happen in one step, so the news always arrives in the order of the changes. */
const COMMIT = `
local v = redis.call('HGET', KEYS[1], 'v') or '0'
if v ~= ARGV[1] then return { v, redis.call('HGET', KEYS[1], 'd') or '' } end
redis.call('HSET', KEYS[1], 'v', ARGV[2], 'd', ARGV[3])
redis.call('PEXPIRE', KEYS[1], ARGV[4])
redis.call('PUBLISH', KEYS[2], ARGV[5])
return 1`
const COUNT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], 60000) end
return n`

const table = (code: string) => `poker:table:${code}`
const channel = (code: string) => `poker:news:${code}`
/** A little longer than the table itself lasts, so that the table decides when it is over. */
const KEEP_MS = TABLE_EXPIRY_MS + 3600_000

interface Lines {
  main: Redis
  ears: Redis
}

/** The shared store on Vercel: any Redis with publish and subscribe, for example Upstash. */
export class RedisStore implements Store {
  private lines: Lines | null = null
  private held = 0
  private hears = new Map<string, Set<Hear>>()
  private gaps: (() => void)[] = []

  constructor(private make: () => Redis) {}

  static at(url: string): RedisStore {
    return new RedisStore(() => new Redis(url, { enableReadyCheck: false, maxRetriesPerRequest: 3, connectTimeout: 8000, retryStrategy: (n) => Math.min(1500, 100 * n) }))
  }

  private get on(): Lines {
    if (this.lines) return this.lines
    const main = this.make()
    const ears = this.make()
    const lines = { main, ears }
    main.on('error', (e: Error) => console.error('store:', e.message))
    ears.on('error', (e: Error) => console.error('store news:', e.message))
    ears.on('message', (ch: string, text: string) => {
      for (const hear of [...(this.hears.get(ch) ?? [])]) hear(text)
    })
    // After a cut the subscriptions come back by themselves, but news from in between is lost.
    let before = false
    ears.on('ready', () => {
      if (before) for (const again of this.gaps) again()
      before = true
    })
    return (this.lines = lines)
  }

  async load(code: string): Promise<Saved | null> {
    const [v, d] = await this.on.main.hmget(table(code), 'v', 'd')
    return v && d ? { v: Number(v), d } : null
  }
  async commit(code: string, from: number, d: string, news: string): Promise<true | Saved | null> {
    const r = (await this.on.main.eval(COMMIT, 2, table(code), channel(code), String(from), String(from + 1), d, String(KEEP_MS), news)) as 1 | [string, string]
    if (!Array.isArray(r)) return true
    return r[1] ? { v: Number(r[0]), d: r[1] } : null
  }
  async remove(code: string): Promise<void> {
    await this.on.main.del(table(code))
  }
  async listen(code: string, hear: Hear): Promise<void> {
    const ch = channel(code)
    const set = this.hears.get(ch)
    if (set) set.add(hear)
    else this.hears.set(ch, new Set([hear]))
    // Repeating this is harmless and makes sure that it is in force before anybody goes on.
    await this.on.ears.subscribe(ch)
  }
  async leave(code: string, hear: Hear): Promise<void> {
    const ch = channel(code)
    const set = this.hears.get(ch)
    if (!set?.delete(hear) || set.size) return
    this.hears.delete(ch)
    await this.on.ears.unsubscribe(ch)
  }
  async allow(key: string, limit: number): Promise<boolean> {
    return ((await this.on.main.eval(COUNT, 1, `poker:tries:${key}`)) as number) <= limit
  }
  onGap(again: () => void): void {
    this.gaps.push(again)
  }

  hold(): void {
    this.held++
  }
  async release(): Promise<void> {
    if (--this.held > 0 || !this.lines) return
    const { main, ears } = this.lines
    this.lines = null
    main.disconnect()
    ears.disconnect()
  }
}
