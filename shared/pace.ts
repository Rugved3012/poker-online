import type { HandEvent } from './hand'

/**
 * How long each moment takes on screen, in milliseconds. The browser uses these for its animations
 * and the server uses the same numbers so nobody's thinking time runs while cards are still moving.
 */
export const PACE = {
  post: 260,
  dealCard: 150,
  dealSettle: 760,
  act: 640,
  refund: 520,
  collect: 800,
  flop: 1500,
  card: 1050,
  reveal: 720,
  muck: 460,
  award: 2300,
  /** Pause before each street when players are all in. */
  suspense: { flop: 900, turn: 1300, river: 1900, showdown: 1300 },
  /** Rest between the last chip moving and the next hand. */
  betweenHands: 2600,
} as const

export function eventMs(ev: HandEvent): number {
  switch (ev.e) {
    case 'post':
      return PACE.post
    case 'deal':
      return ev.seats.length * 2 * PACE.dealCard + PACE.dealSettle
    case 'act':
      return PACE.act
    case 'refund':
      return PACE.refund
    case 'collect':
      return PACE.collect
    case 'street':
      return ev.street === 'flop' ? PACE.flop : PACE.card
    case 'reveal':
      return PACE.reveal
    case 'muck':
      return PACE.muck
    case 'award':
      return PACE.award
    default:
      return 0
  }
}

export const eventsMs = (list: readonly HandEvent[]) => list.reduce((n, e) => n + eventMs(e), 0)
