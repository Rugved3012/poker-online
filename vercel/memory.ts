import type { Hear, Saved, Store } from '../server/hub'

/** A store in this computer's memory, for tests and rehearsals. `delay` imitates a network. */
export class MemoryStore implements Store {
  tables = new Map<string, Saved>()
  held = 0
  /** How often somebody was still busy here after the last one had let go. */
  late = 0
  private ears = new Map<string, Set<Hear>>()
  private tries = new Map<string, number>()
  private gaps: (() => void)[] = []

  constructor(private delay: () => number = () => 0) {}

  private async wait(): Promise<void> {
    const ms = this.delay()
    if (ms > 0) await new Promise((r) => setTimeout(r, ms))
    if (this.held <= 0) this.late++
  }
  async load(code: string): Promise<Saved | null> {
    await this.wait()
    return this.tables.get(code) ?? null
  }
  async commit(code: string, from: number, d: string, news: string): Promise<true | Saved | null> {
    await this.wait()
    const now = this.tables.get(code) ?? null
    if ((now?.v ?? 0) !== from) return now
    this.tables.set(code, { v: from + 1, d })
    for (const hear of this.ears.get(code) ?? []) queueMicrotask(() => this.ears.get(code)?.has(hear) && hear(news))
    await this.wait()
    return true
  }
  async remove(code: string): Promise<void> {
    this.tables.delete(code)
  }
  async listen(code: string, hear: Hear): Promise<void> {
    const set = this.ears.get(code) ?? new Set()
    this.ears.set(code, set.add(hear))
    await this.wait()
  }
  async leave(code: string, hear: Hear): Promise<void> {
    this.ears.get(code)?.delete(hear)
  }
  async allow(key: string, limit: number): Promise<boolean> {
    const n = (this.tries.get(key) ?? 0) + 1
    this.tries.set(key, n)
    return n <= limit
  }
  onGap(again: () => void): void {
    this.gaps.push(again)
  }
  /** As if the line to the store had been cut for a moment. */
  gap(): void {
    for (const again of this.gaps) again()
  }
  hold(): void {
    this.held++
  }
  async release(): Promise<void> {
    this.held--
  }
}
