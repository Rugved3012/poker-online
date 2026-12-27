/** Cards are two-character strings: rank then suit, for example "As", "Td", "7h". */
export type Card = string

export const RANKS = '23456789TJQKA'
export const SUITS = 'cdhs'

/** 2 to 14, where 14 is the ace. */
export const rankOf = (c: Card): number => RANKS.indexOf(c[0]) + 2
export const suitOf = (c: Card): number => SUITS.indexOf(c[1])

export const isCard = (c: unknown): c is Card =>
  typeof c === 'string' && c.length === 2 && RANKS.includes(c[0]) && SUITS.includes(c[1])

export function freshDeck(): Card[] {
  const deck: Card[] = []
  for (const s of SUITS) for (const r of RANKS) deck.push(r + s)
  return deck
}

/** Returns a whole number from 0 up to, but not including, `max`. */
export type RandomInt = (max: number) => number

/**
 * Unbiased random whole number from the platform's cryptographic generator.
 * Values that would favour small results are thrown away and drawn again.
 */
export const secureRandomInt: RandomInt = (max) => {
  if (!Number.isInteger(max) || max < 1 || max > 0x1_0000_0000) throw new RangeError('bad range')
  const limit = Math.floor(0x1_0000_0000 / max) * max
  const buf = new Uint32Array(1)
  do crypto.getRandomValues(buf)
  while (buf[0] >= limit)
  return buf[0] % max
}

/** Fisher-Yates: every order of the deck is equally likely. */
export function shuffle<T>(items: readonly T[], rnd: RandomInt = secureRandomInt): T[] {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1)
    const t = a[i]
    a[i] = a[j]
    a[j] = t
  }
  return a
}
