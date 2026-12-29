import { describe, expect, it } from 'vitest'
import { standing } from '../server/bot'
import { LEVELS } from '../shared/config'
import { match } from './arena'

describe('computer players', () => {
  it('puts starting hands in a sensible order', () => {
    const s = (h: string) => standing(h.slice(0, 2), h.slice(2))
    expect(s('AsAh')).toBeLessThan(0.01)
    expect(s('KsKh')).toBeLessThan(s('AsKs'))
    expect(s('AsKs')).toBeLessThan(s('AsKh'))
    expect(s('9s8s')).toBeLessThan(s('9s4h'))
    expect(s('7s2h')).toBeGreaterThan(0.9)
  })

  // The same decks are dealt again with the seats changed, so this measures skill and not luck.
  it('makes "hard" better than "normal" and "normal" better than "easy"', () => {
    const a = match(['hard', 'normal'], 1300, 3)
    expect(a.won[0], `± ${a.error}`).toBeGreaterThan(2.5 * a.error)
    const b = match(['normal', 'easy'], 600, 3)
    expect(b.won[0], `± ${b.error}`).toBeGreaterThan(2.5 * b.error)
  }, 120_000)

  it('always makes a move the rules allow, at every table size, and no chip is lost', () => {
    for (let n = 2; n <= 9; n++) {
      const r = match(Array.from({ length: n }, (_, i) => LEVELS[(i + n) % 3]), 14, n)
      expect(Math.abs(r.won.reduce((x, y) => x + y, 0))).toBeLessThan(1e-6)
    }
  }, 120_000)
})
