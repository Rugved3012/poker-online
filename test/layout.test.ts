import { describe, expect, it } from 'vitest'
import { layoutFor, modeFor, overlap } from '../src/ui/layout'

/** The table area on screen: the window without the bar and the buttons, as set in table.css. */
const SCREENS: [string, number, number][] = [
  ['small phone', 320, 568],
  ['phone with browser bars', 390, 664],
  ['phone', 390, 844],
  ['big phone', 430, 932],
  ['small phone sideways', 568, 320],
  ['phone sideways with bars', 740, 340],
  ['phone sideways', 844, 390],
  ['tablet', 768, 1024],
  ['tablet sideways', 1024, 768],
  ['laptop', 1366, 768],
  ['desktop', 1920, 1080],
]
const stage = (w: number, h: number) => {
  const mode = modeFor(w, h)
  if (mode === 'portrait') return { mode, w, h: h - 48 - (h <= 620 ? 186 : 200) }
  if (mode === 'side') return { mode, w: w - Math.min(232, Math.max(178, w * 0.27)), h }
  return { mode, w, h: h - 56 }
}
const box = (c: { x: number; y: number }, w: number, h: number) => ({ l: c.x - w / 2, r: c.x + w / 2, t: c.y - h / 2, b: c.y + h / 2 })

describe('table layout', () => {
  for (const [name, W, H] of SCREENS)
    it(`fits ${name} with 2 to 9 seats`, () => {
      for (let seats = 2; seats <= 9; seats++)
        for (const hero of [true, false]) {
          const s = stage(W, H)
          const L = layoutFor(s.w, s.h, s.mode, seats, hero)
          const where = `${seats} seats, ${hero ? 'playing' : 'watching'}`
          const pods = L.seats.map((x) => box(x.pod, L.pod.w, L.pod.h))
          const board = box(L.board, L.board.w, L.board.h)
          for (const [i, p] of pods.entries()) {
            expect(p.l, `${where}: seat ${i} left`).toBeGreaterThanOrEqual(0)
            expect(p.r, `${where}: seat ${i} right`).toBeLessThanOrEqual(s.w)
            expect(p.t, `${where}: seat ${i} top`).toBeGreaterThanOrEqual(0)
            expect(p.b, `${where}: seat ${i} bottom`).toBeLessThanOrEqual(s.h)
            expect(overlap(p, board), `${where}: seat ${i} on the board`).toBe(0)
            for (let j = i + 1; j < pods.length; j++) expect(overlap(p, pods[j]), `${where}: seats ${i} and ${j}`).toBeLessThanOrEqual(2)
          }
          if (hero) expect(overlap(box(L.hero, L.hero.cardW * 1.9, L.hero.cardW * 1.4), board), `${where}: own cards on the board`).toBeLessThanOrEqual(1)
          for (const [i, x] of L.seats.entries()) {
            const bet = box(x.bet, L.chip * 1.6, L.chip)
            expect(overlap(bet, board), `${where}: bet ${i} on the board`).toBeLessThanOrEqual(L.chip * 0.3)
            for (const [j, p] of pods.entries()) expect(overlap(bet, p), `${where}: bet ${i} under seat ${j}`).toBeLessThanOrEqual(L.chip * 0.5)
          }
          // Cards must stay big enough to read.
          expect(L.board.cardW, `${where}: card size`).toBeGreaterThanOrEqual(W < 600 && H < 600 ? 26 : 32)
        }
    })
})
