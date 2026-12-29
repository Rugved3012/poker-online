import { chooseAction } from '../server/bot'
import { freshDeck } from '../shared/cards'
import { DEFAULT_CONFIG, type Level } from '../shared/config'
import { applyAction, legalFor, startHand, stepRunout, type HandState } from '../shared/hand'
import type { SeatView, TableView, You } from '../shared/protocol'
import { seeded } from './helpers'

const SB = 10
const BB = 20
const STACK = 2000

/** What a player in this seat sees, built from the engine's own state. Hidden cards are left out, as in the game. */
function look(h: HandState, seats: number, seat: number, said: (SeatView['said'] | null)[]): { table: TableView; you: You } {
  const at = (n: number) => h.players.find((p) => p.seat === n)!
  const view = (n: number) => {
    const p = at(n)
    return { seat: n, pid: `p${n}`, stack: p.stack, bet: p.bet, inHand: true, folded: p.folded, allIn: p.stack === 0 && !p.folded, said: said[n], cards: null } as unknown as SeatView
  }
  const table = {
    cfg: { ...DEFAULT_CONFIG, sb: SB, bb: BB, buyIn: STACK, seats },
    seats: Array.from({ length: seats }, (_, n) => view(n)),
    hand: { street: h.street, board: [...h.board], button: h.button, bbSeat: h.bbSeat, sbSeat: h.sbSeat, currentBet: h.currentBet, total: h.players.reduce((n, p) => n + p.total + p.dead, 0) },
  } as unknown as TableView
  const p = at(seat)
  return { table, you: { pid: `p${seat}`, seat, cards: [p.cards[0], p.cards[1]], legal: legalFor(h, seat), stack: p.stack } as unknown as You }
}

/**
 * Compares players without the luck of the cards: every shuffled deck is played once for each way the
 * players can sit, so everybody holds every hand. Returns big blinds won per hundred hands for each
 * player, and for player 0 how far that number can be off by chance (one standard error).
 */
export function match(levels: Level[], decks: number, seed = 1): { won: number[]; error: number; times: number[] } {
  const n = levels.length
  const won = levels.map(() => 0)
  const first: number[] = []
  const times: number[] = []
  const sb = n === 2 ? 0 : 1
  const bb = n === 2 ? 1 : 2
  for (let d = 0; d < decks; d++) {
    const shuffle = seeded(seed * 100_003 + d)
    const deck = freshDeck()
    for (let i = deck.length - 1; i > 0; i--) {
      const j = shuffle(i + 1)
      ;[deck[i], deck[j]] = [deck[j], deck[i]]
    }
    let mine = 0
    for (let k = 0; k < n; k++) {
      const rnd = seeded(seed * 7919 + d * 31 + k)
      const who = (seat: number) => (((seat - k) % n) + n) % n
      const { hand: h } = startHand({ no: 1, sb: SB, bb: BB, button: 0, sbSeat: sb, bbSeat: bb, rnd, deck: [...deck], players: Array.from({ length: n }, (_, seat) => ({ seat, stack: STACK, ...(seat === sb ? { post: SB } : seat === bb ? { post: BB } : {}) })) })
      let said: (SeatView['said'] | null)[] = levels.map((_, i) => (i === sb ? 'sb' : i === bb ? 'bb' : null))
      for (let guard = 0; h.status !== 'done' && guard < 400; guard++) {
        if (h.status === 'runout') {
          stepRunout(h)
          continue
        }
        const seat = h.toAct!
        const { table, you } = look(h, n, seat, said)
        const t = performance.now()
        const a = chooseAction(table, you, rnd, levels[who(seat)])
        times.push(performance.now() - t)
        const street = h.street
        const act = applyAction(h, seat, a).find((e) => e.e === 'act')
        if (act?.e === 'act') said[seat] = act.kind === 'fold' ? 'fold' : act.allIn ? 'allin' : act.opening ? 'bet' : act.kind
        if (h.street !== street) said = said.map((s) => (s === 'fold' || s === 'allin' ? s : null))
      }
      for (const p of h.players) {
        const net = (p.stack - STACK) / BB
        won[who(p.seat)] += net
        if (who(p.seat) === 0) mine += net
      }
    }
    first.push((mine / n) * 100)
  }
  const mean = first.reduce((x, y) => x + y, 0) / decks
  const error = Math.sqrt(first.reduce((x, y) => x + (y - mean) ** 2, 0) / Math.max(1, decks - 1) / decks)
  return { won: won.map((w) => (w / n / decks) * 100), error, times: times.sort((x, y) => x - y) }
}
