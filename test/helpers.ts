import type { Card, RandomInt } from '../shared/cards'
import { freshDeck } from '../shared/cards'
import { applyAction, startHand, type HandEvent, type HandState, type StartHand } from '../shared/hand'

/** Repeatable random numbers, so a failing random game can be replayed from its seed. */
export function seeded(seed: number): RandomInt {
  let a = seed >>> 0
  return (max) => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * max)
  }
}

/**
 * Builds a deck so the given players get the given cards and the board comes out as written.
 * `holes` is in deal order: the first player left of the button comes first.
 */
export function stack(holes: string[], board = ''): Card[] {
  const hole = holes.map((h) => h.split(' '))
  const b = board ? board.split(' ') : []
  const used = new Set([...hole.flat(), ...b])
  const rest = freshDeck().filter((c) => !used.has(c))
  const out: Card[] = [...hole.map((h) => h[0]), ...hole.map((h) => h[1])]
  if (b.length) {
    out.push(rest.pop()!, b[0], b[1], b[2])
    if (b[3]) out.push(rest.pop()!, b[3])
    if (b[4]) out.push(rest.pop()!, b[4])
  }
  return [...out, ...rest]
}

export class Game {
  hand: HandState
  log: HandEvent[]
  constructor(o: Partial<StartHand> & Pick<StartHand, 'players'>) {
    const r = startHand({ no: 1, sb: 50, bb: 100, button: 0, sbSeat: 1, bbSeat: 2, ...o })
    this.hand = r.hand
    this.log = r.events
  }
  /** `do(3, 'raise', 300)` checks it is seat 3's turn and acts. */
  do(seat: number, kind: 'fold' | 'check' | 'call' | 'raise', to?: number) {
    if (this.hand.toAct !== seat) throw new Error(`seat ${this.hand.toAct} is to act, not ${seat}`)
    const ev = applyAction(this.hand, seat, { kind, to })
    this.log.push(...ev)
    return ev
  }
  p(seat: number) {
    return this.hand.players.find((p) => p.seat === seat)!
  }
  stacks() {
    return Object.fromEntries(this.hand.players.map((p) => [p.seat, p.stack]))
  }
}
