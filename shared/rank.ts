import { rankOf, suitOf, type Card } from './cards'

/** Hand categories, weakest to strongest. */
export const enum Cat {
  High = 0,
  Pair = 1,
  TwoPair = 2,
  Trips = 3,
  Straight = 4,
  Flush = 5,
  FullHouse = 6,
  Quads = 7,
  StraightFlush = 8,
}

export interface HandRank {
  /** Higher is better. Equal scores split the pot. */
  score: number
  cat: Cat
  /** Deciding ranks in order of importance. */
  ranks: number[]
  /** The five cards that make the hand, most important first. */
  best: Card[]
}

const pack = (cat: number, r: number[]) => {
  let s = cat
  for (let i = 0; i < 5; i++) s = s * 16 + (r[i] ?? 0)
  return s
}

/** Highest card of a straight inside a bit mask of ranks, or 0. Ace also counts low. */
function straightHigh(mask: number): number {
  const m = mask & (1 << 14) ? mask | 2 : mask
  for (let hi = 14; hi >= 5; hi--) {
    const need = 0b11111 << (hi - 4)
    if ((m & need) === need) return hi
  }
  return 0
}

/** Best five-card hand from five, six or seven cards. */
export function rankHand(cards: readonly Card[]): HandRank {
  if (cards.length < 5 || cards.length > 7) throw new RangeError('need 5 to 7 cards')
  const byRank: Card[][] = Array.from({ length: 15 }, () => [])
  const suitMask = [0, 0, 0, 0]
  const suitCount = [0, 0, 0, 0]
  let mask = 0
  for (const c of cards) {
    const r = rankOf(c)
    const s = suitOf(c)
    byRank[r].push(c)
    suitMask[s] |= 1 << r
    suitCount[s]++
    mask |= 1 << r
  }

  const flushSuit = suitCount.findIndex((n) => n >= 5)
  const make = (cat: Cat, ranks: number[], best: Card[]): HandRank => ({
    score: pack(cat, ranks),
    cat,
    ranks,
    best,
  })
  const run = (hi: number, pick: (r: number) => Card) =>
    [0, 1, 2, 3, 4].map((i) => pick(hi - i === 1 ? 14 : hi - i))

  if (flushSuit >= 0) {
    const hi = straightHigh(suitMask[flushSuit])
    if (hi) {
      return make(Cat.StraightFlush, [hi], run(hi, (r) => byRank[r].find((c) => suitOf(c) === flushSuit)!))
    }
  }

  const quads: number[] = []
  const trips: number[] = []
  const pairs: number[] = []
  const all: number[] = []
  for (let r = 14; r >= 2; r--) {
    const n = byRank[r].length
    if (!n) continue
    all.push(r)
    if (n === 4) quads.push(r)
    else if (n === 3) trips.push(r)
    else if (n === 2) pairs.push(r)
  }
  const kickers = (skip: number[], n: number) => all.filter((r) => !skip.includes(r)).slice(0, n)
  const first = (r: number) => byRank[r][0]

  if (quads.length) {
    const q = quads[0]
    const k = kickers([q], 1)
    return make(Cat.Quads, [q, ...k], [...byRank[q], ...k.map(first)])
  }
  if (trips.length && (trips.length > 1 || pairs.length)) {
    const t = trips[0]
    const p = Math.max(trips[1] ?? 0, pairs[0] ?? 0)
    return make(Cat.FullHouse, [t, p], [...byRank[t], ...byRank[p].slice(0, 2)])
  }
  if (flushSuit >= 0) {
    const f = cards
      .filter((c) => suitOf(c) === flushSuit)
      .sort((a, b) => rankOf(b) - rankOf(a))
      .slice(0, 5)
    return make(Cat.Flush, f.map(rankOf), f)
  }
  const hi = straightHigh(mask)
  if (hi) return make(Cat.Straight, [hi], run(hi, first))
  if (trips.length) {
    const t = trips[0]
    const k = kickers([t], 2)
    return make(Cat.Trips, [t, ...k], [...byRank[t], ...k.map(first)])
  }
  if (pairs.length >= 2) {
    const [a, b] = pairs
    const k = kickers([a, b], 1)
    return make(Cat.TwoPair, [a, b, ...k], [...byRank[a], ...byRank[b], ...k.map(first)])
  }
  if (pairs.length) {
    const p = pairs[0]
    const k = kickers([p], 3)
    return make(Cat.Pair, [p, ...k], [...byRank[p], ...k.map(first)])
  }
  const k = kickers([], 5)
  return make(Cat.High, k, k.map(first))
}

const ONE = ['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace']
const many = (r: number) => (r === 6 ? 'sixes' : ONE[r] + 's')

/** Plain name for a hand, for example "Two pair, kings and nines". */
export function describe(h: Pick<HandRank, 'cat' | 'ranks'>): string {
  const [a, b] = h.ranks
  switch (h.cat) {
    case Cat.StraightFlush:
      return a === 14 ? 'Royal flush' : `Straight flush, ${ONE[a]} high`
    case Cat.Quads:
      return `Four ${many(a)}`
    case Cat.FullHouse:
      return `Full house, ${many(a)} full of ${many(b)}`
    case Cat.Flush:
      return `Flush, ${ONE[a]} high`
    case Cat.Straight:
      return `Straight, ${ONE[a]} high`
    case Cat.Trips:
      return `Three ${many(a)}`
    case Cat.TwoPair:
      return `Two pair, ${many(a)} and ${many(b)}`
    case Cat.Pair:
      return `Pair of ${many(a)}`
    default:
      return `${ONE[a][0].toUpperCase()}${ONE[a].slice(1)} high`
  }
}

/**
 * Name of a winning hand that also says why it won when a beaten hand has the same name,
 * for example "Pair of queens, king kicker".
 */
export function describeWin(win: HandRank, beaten: readonly HandRank[]): string {
  const name = describe(win)
  const rivals = beaten.filter((b) => b.score < win.score && describe(b) === name)
  if (!rivals.length) return name
  const closest = rivals.reduce((a, b) => (b.score > a.score ? b : a))
  const i = win.ranks.findIndex((r, k) => r !== closest.ranks[k])
  return win.cat === Cat.Flush ? `${name}, then ${ONE[win.ranks[i]]}` : `${name}, ${ONE[win.ranks[i]]} kicker`
}

/** Name of what two hole cards make with the board so far, including before the flop. */
export function describeHolding(hole: readonly Card[], board: readonly Card[]): string {
  if (hole.length !== 2) return ''
  if (board.length >= 3) return describe(rankHand([...hole, ...board]))
  const [a, b] = hole.map(rankOf).sort((x, y) => y - x)
  if (a === b) return `Pair of ${many(a)}`
  const suited = suitOf(hole[0]) === suitOf(hole[1])
  return `${ONE[a][0].toUpperCase()}${ONE[a].slice(1)} ${ONE[b]}${suited ? ' suited' : ''}`
}
