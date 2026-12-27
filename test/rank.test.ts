import { describe as group, expect, it } from 'vitest'
import { freshDeck, rankOf, secureRandomInt, shuffle, suitOf, type Card } from '../shared/cards'
import { describe, describeHolding, describeWin, rankHand } from '../shared/rank'
import { seeded } from './helpers'

/** A second, deliberately different way to rank five cards, used to check the real one. */
function plainRank(cards: Card[]): number[] {
  const r = cards.map(rankOf).sort((a, b) => b - a)
  const flush = new Set(cards.map(suitOf)).size === 1
  const groups = [...new Set(r)]
    .map((x) => [r.filter((y) => y === x).length, x])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1])
  const shape = groups.map((g) => g[0]).join('')
  const wheel = r.join() === '14,5,4,3,2'
  const straight = shape === '11111' && (r[0] - r[4] === 4 || wheel)
  const order = wheel ? [5] : straight ? [r[0]] : groups.map((g) => g[1])
  const cat = straight && flush ? 8 : shape === '41' ? 7 : shape === '32' ? 6 : flush ? 5 : straight ? 4 : shape === '311' ? 3 : shape === '221' ? 2 : shape === '2111' ? 1 : 0
  return [cat, ...order]
}
const cmp = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return Math.sign((a[i] ?? 0) - (b[i] ?? 0))
  return 0
}
function plainBest(cards: Card[]): number[] {
  let best: number[] = [-1]
  const n = cards.length
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const r = plainRank([cards[a], cards[b], cards[c], cards[d], cards[e]])
            if (cmp(r, best) > 0) best = r
          }
  return best
}
const name = (s: string) => describe(rankHand(s.split(' ')))

group('hand ranking', () => {
  it('counts every category correctly over all 2,598,960 five-card hands', () => {
    const deck = freshDeck()
    const count = Array(9).fill(0)
    for (let a = 0; a < 52; a++)
      for (let b = a + 1; b < 52; b++)
        for (let c = b + 1; c < 52; c++)
          for (let d = c + 1; d < 52; d++)
            for (let e = d + 1; e < 52; e++) count[rankHand([deck[a], deck[b], deck[c], deck[d], deck[e]]).cat]++
    expect(count).toEqual([1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40])
  })

  it('agrees with checking all 21 five-card choices, for 30,000 random seven-card pairs', () => {
    const rnd = seeded(7)
    for (let i = 0; i < 30_000; i++) {
      const d = shuffle(freshDeck(), rnd)
      const a = d.slice(0, 7)
      const b = [...d.slice(0, 5), ...d.slice(7, 9)]
      const real = Math.sign(rankHand(a).score - rankHand(b).score)
      expect(real).toBe(cmp(plainBest(a), plainBest(b)))
      expect(rankHand(a).cat).toBe(plainBest(a)[0])
    }
  })

  it('names five real cards that make the hand', () => {
    const rnd = seeded(11)
    for (let i = 0; i < 20_000; i++) {
      const seven = shuffle(freshDeck(), rnd).slice(0, 7)
      const h = rankHand(seven)
      expect(new Set(h.best).size).toBe(5)
      expect(h.best.every((c) => seven.includes(c))).toBe(true)
      expect(rankHand(h.best).score).toBe(h.score)
    }
  })

  it('does not care about the order of the cards', () => {
    const rnd = seeded(3)
    for (let i = 0; i < 2000; i++) {
      const seven = shuffle(freshDeck(), rnd).slice(0, 7)
      expect(rankHand(shuffle(seven, rnd)).score).toBe(rankHand(seven).score)
    }
  })

  it('handles the awkward cases', () => {
    expect(name('As 2d 3c 4h 5s 9d Kd')).toBe('Straight, five high')
    expect(name('As Ks Qs Js Ts 2d 2c')).toBe('Royal flush')
    expect(name('As 2s 3s 4s 5s 6d 7d')).toBe('Straight flush, five high')
    // Queen, king, ace, two, three does not wrap round.
    expect(name('Qs Kd Ac 2h 3s 9d 8d')).toBe('Ace high')
    // Two sets of three make a full house.
    expect(name('9s 9d 9c 4h 4s 4d Kd')).toBe('Full house, nines full of fours')
    // Three pairs: the best two count and the last card may come from the third pair.
    expect(name('Ks Kd 9c 9h 6s 6d 5d')).toBe('Two pair, kings and nines')
    expect(rankHand('Ks Kd 9c 9h 6s 6d 5d'.split(' ')).ranks).toEqual([13, 9, 6])
    expect(name('6s 6d 6c 6h 2s 2d 2h')).toBe('Four sixes')
    // Six cards of a suit: only the best five count.
    expect(rankHand('Ks Js 9s 6s 4s 2s 5d'.split(' ')).ranks).toEqual([13, 11, 9, 6, 4])
    // A straight and a flush that are not the same cards are only a flush.
    expect(name('9s 8s 7d 6s 5s 2s Kd')).toBe('Flush, nine high')
  })

  it('says which card decided it when two hands have the same name', () => {
    const board = 'Qs Qh Jd 9s 4h'
    const win = (a: string, ...rest: string[]) => describeWin(rankHand(`${a} ${board}`.split(' ')), rest.map((r) => rankHand(`${r} ${board}`.split(' '))))
    expect(win('Kh 2s', '8c 7h')).toBe('Pair of queens, king kicker')
    expect(win('Jc 2s', '8c 7h')).toBe('Two pair, queens and jacks')
    expect(win('Kh 2s', 'Kc 3d')).toBe('Pair of queens')
    const flush = (a: string, b: string) => describeWin(rankHand(`${a} As 9s 4s 2s 7d`.split(' ')), [rankHand(`${b} As 9s 4s 2s 7d`.split(' '))])
    expect(flush('Ts 3h', '8s 3c')).toBe('Flush, ace high, then ten')
    expect(flush('Ks 3h', 'Qs 3c')).toBe('Flush, ace high, then king')
  })

  it('describes the hole cards before the flop', () => {
    expect(describeHolding(['As', 'Ks'], [])).toBe('Ace king suited')
    expect(describeHolding(['7d', 'Tc'], [])).toBe('Ten seven')
    expect(describeHolding(['6d', '6c'], [])).toBe('Pair of sixes')
    expect(describeHolding(['6d', '6c'], ['6h', '2s', '2d'])).toBe('Full house, sixes full of twos')
  })
})

group('shuffle', () => {
  it('keeps all 52 cards', () => {
    for (let i = 0; i < 200; i++) expect([...shuffle(freshDeck())].sort()).toEqual([...freshDeck()].sort())
  })

  it('puts every card in every position equally often', () => {
    const rounds = 52_000
    const seen = Array.from({ length: 52 }, () => Array(52).fill(0))
    const ids = freshDeck().map((_, i) => i)
    for (let i = 0; i < rounds; i++) shuffle(ids).forEach((card, pos) => seen[pos][card]++)
    const expected = rounds / 52
    const chi = seen.flat().reduce((sum, c) => sum + (c - expected) ** 2 / expected, 0)
    // 51 x 51 degrees of freedom: mean 2601, standard deviation about 72. Allow six of them.
    expect(chi).toBeGreaterThan(2601 - 6 * 72.1)
    expect(chi).toBeLessThan(2601 + 6 * 72.1)
  })

  it('draws whole numbers evenly and refuses bad ranges', () => {
    const c = Array(7).fill(0)
    for (let i = 0; i < 70_000; i++) c[secureRandomInt(7)]++
    for (const x of c) expect(Math.abs(x - 10_000)).toBeLessThan(600)
    expect(() => secureRandomInt(0)).toThrow()
    expect(() => secureRandomInt(1.5)).toThrow()
  })
})
