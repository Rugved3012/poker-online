import { freshDeck, type Card } from './cards'
import { rankHand } from './rank'

/**
 * Chance of winning for hands that are already face up, as shown on television poker.
 * Uses only cards everyone can see, so it runs in the browser and gives nothing away.
 */
export function odds(hands: readonly (readonly Card[])[], board: readonly Card[], samples = 700): number[] {
  const known = new Set([...hands.flat(), ...board])
  const rest = freshDeck().filter((c) => !known.has(c))
  const need = 5 - board.length
  const win = hands.map(() => 0)
  let runs = 0
  const count = (extra: Card[]) => {
    const full = [...board, ...extra]
    const scores = hands.map((h) => rankHand([...h, ...full]).score)
    const top = Math.max(...scores)
    const n = scores.filter((s) => s === top).length
    scores.forEach((s, i) => s === top && (win[i] += 1 / n))
    runs++
  }
  if (need === 0) count([])
  else if (need === 1) rest.forEach((c) => count([c]))
  else if (need === 2) for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) count([rest[i], rest[j]])
  else
    for (let k = 0; k < samples; k++) {
      for (let i = 0; i < need; i++) {
        const j = i + Math.floor(Math.random() * (rest.length - i))
        ;[rest[i], rest[j]] = [rest[j], rest[i]]
      }
      count(rest.slice(0, need))
    }
  return win.map((w) => w / runs)
}
