/** Small tools for things that move. Every movement runs on the picture's own clock. */
export type Ease = (k: number) => number
export const linear: Ease = (k) => k
export const smooth: Ease = (k) => k * k * (3 - 2 * k)
export const out: Ease = (k) => 1 - (1 - k) ** 3
export const inOut: Ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2)

interface Move {
  from: number
  ms: number
  ease: Ease
  step: (k: number) => void
  done: () => void
}

export class Clock {
  now = 0
  private moves = new Set<Move>()
  /** Runs `step` from 0 to 1. The promise settles when it has arrived, also after `finish`. */
  move(ms: number, step: (k: number) => void, ease: Ease = smooth, wait = 0): Promise<void> {
    return new Promise((done) => this.moves.add({ from: this.now + wait, ms: Math.max(1, ms), ease, step, done }))
  }
  sleep(ms: number) {
    return this.move(ms, () => {})
  }
  tick(ms: number) {
    this.now += ms
    for (const m of [...this.moves]) {
      const k = (this.now - m.from) / m.ms
      if (k < 0) continue
      m.step(m.ease(Math.min(1, k)))
      if (k >= 1) {
        this.moves.delete(m)
        m.done()
      }
    }
  }
  get busy() {
    return this.moves.size > 0
  }
  /** Puts everything at its end point at once, for example after the page was hidden for a while. */
  finish() {
    for (let guard = 0; this.moves.size && guard < 40; guard++)
      for (const m of [...this.moves]) {
        m.step(m.ease(1))
        this.moves.delete(m)
        m.done()
      }
  }
}

/** The same "random" number for the same words every time, so chips and cards do not jump about. */
export function chance(...parts: (string | number)[]): number {
  let h = 2166136261
  for (const c of parts.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489909)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
