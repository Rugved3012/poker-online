/**
 * Where everything on the table goes, for any screen size and any number of seats.
 * Distances on the table use the same units as the 3D model in art/table.py, so the picture and the
 * things placed on it always agree.
 */
export type Shape = 'long' | 'wide' | 'snug' | 'mid' | 'tall'
export type Mode = 'portrait' | 'side' | 'desk'

const TILT = Math.cos((24 * Math.PI) / 180)
const HALF: Record<Shape, [number, number]> = { long: [1.26, 0.475], wide: [0.98, 0.475], snug: [0.57, 0.475], mid: [0.475, 0.63], tall: [0.475, 0.94] }
const RAIL = 0.21
/** Height kept free in the lower corners of a large screen for the chat and the buttons. */
const CORNER = 208

export interface Pt {
  x: number
  y: number
}
export interface Layout {
  mode: Mode
  shape: Shape
  w: number
  h: number
  /** The table picture. */
  img: { x: number; y: number; w: number; h: number }
  centre: Pt
  board: Pt & { cardW: number; gap: number; w: number; h: number }
  pot: Pt
  seats: { pod: Pt; bet: Pt; button: Pt }[]
  pod: { w: number; h: number; avatar: number; cardW: number }
  chip: number
  hero: Pt & { cardW: number }
}

interface Box {
  l: number
  r: number
  t: number
  b: number
}
const box = (c: Pt, w: number, h: number): Box => ({ l: c.x - w / 2, r: c.x + w / 2, t: c.y - h / 2, b: c.y + h / 2 })
/** How deep two boxes run into each other, in pixels. */
export const overlap = (a: Box, b: Box) => {
  const x = Math.min(a.r, b.r) - Math.max(a.l, b.l)
  const y = Math.min(a.b, b.b) - Math.max(a.t, b.t)
  return x > 0 && y > 0 ? Math.min(x, y) : 0
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export const modeFor = (w: number, h: number): Mode => (w / h < 0.95 ? 'portrait' : h < 560 || w < 860 ? 'side' : 'desk')

/** A point on the stadium outline `out` units outside the cloth, `s` of the way round from the near middle, clockwise on screen. */
function around([ax, ay]: [number, number], s: number, out: number): { x: number; y: number; nx: number; ny: number } {
  const r = Math.min(ax, ay)
  const flat = ax > ay
  const straight = 2 * (Math.max(ax, ay) - r)
  // Measured along the middle of the rail so seats look evenly spaced.
  const rr = r + 0.12
  const arc = Math.PI * rr
  const total = 2 * straight + 2 * arc
  let d = (((s % 1) + 1) % 1) * total
  const line = (x: number, y: number, nx: number, ny: number) => ({ x: x + nx * (r + out), y: y + ny * (r + out), nx, ny })
  if (flat) {
    const half = straight / 2
    // Near edge going left, left end, far edge going right, right end, near edge again.
    if (d <= half) return line(-d, 0, 0, 1)
    d -= half
    if (d <= arc) {
      const a = Math.PI / 2 + d / rr
      return line(-half, 0, Math.cos(a), Math.sin(a))
    }
    d -= arc
    if (d <= straight) return line(-half + d, 0, 0, -1)
    d -= straight
    if (d <= arc) {
      const a = -Math.PI / 2 + d / rr
      return line(half, 0, Math.cos(a), Math.sin(a))
    }
    return line(half - (d - arc), 0, 0, 1)
  }
  const half = straight / 2
  if (d <= arc / 2) {
    const a = Math.PI / 2 + d / rr
    return line(0, half, Math.cos(a), Math.sin(a))
  }
  d -= arc / 2
  if (d <= straight) return line(0, half - d, -1, 0)
  d -= straight
  if (d <= arc) {
    const a = Math.PI + d / rr
    return line(0, -half, Math.cos(a), Math.sin(a))
  }
  d -= arc
  if (d <= straight) return line(0, -half + d, 1, 0)
  d -= straight
  const a = d / rr
  return line(0, half, Math.cos(a), Math.sin(a))
}

export function layoutFor(w: number, h: number, mode: Mode, seats: number, hasHero: boolean): Layout {
  // Seats hang over the rail, so the table keeps clear of the edges by part of a seat.
  const small = mode !== 'desk'
  const podW = mode === 'desk' ? clamp(w * 0.115, 132, 172) : w > 600 && mode === 'portrait' ? clamp(w * 0.18, 112, 156) : clamp(Math.min(w, 640) * 0.245, 78, 112) * (seats > 7 && w < 400 ? 0.92 : 1)
  const podH = podW * (mode === 'desk' ? 0.36 : 0.4)
  const seatCardW = podW * (mode === 'desk' ? 0.31 : 0.35)
  const heroCardW = mode === 'desk' ? clamp(h * 0.125, 72, 104) : mode === 'portrait' ? clamp(Math.min(w * 0.17, h * 0.13), 50, 92) : clamp(h * 0.17, 40, 72)
  const heroH = heroCardW * 1.4

  const padX = mode === 'desk' ? podW * 0.62 : mode === 'portrait' ? podW * 0.3 : podW * 0.42
  const padTop = seatCardW * 0.75 + podH * (small ? 0.45 : 0.6)
  const padBottom =
    mode === 'desk'
      ? // The corners belong to the chat and the buttons, so the lower seats stay above them.
        clamp(h * 0.3, 214, 240)
      : !hasHero
        ? podH * 0.9
        : mode === 'side'
          ? heroH * 0.42 + podH * 0.4
          : heroH * 0.52 + podH * 0.5
  const roomW = w - padX * 2
  const roomH = h - padTop - padBottom

  // Pick the table whose shape needs the least stretching, then stretch it at most a little.
  const want = roomW / roomH
  let shape: Shape = 'wide'
  let best = Infinity
  for (const s of Object.keys(HALF) as Shape[]) {
    const [ax, ay] = HALF[s]
    const off = Math.abs(Math.log(want / ((ax + RAIL) / ((ay + RAIL) * TILT))))
    if (off < best) {
      best = off
      shape = s
    }
  }
  const [ax, ay] = HALF[shape]
  const outW = 2 * (ax + RAIL)
  const outH = 2 * (ay + RAIL) * TILT
  let ux = roomW / outW
  let uy = roomH / outH
  const limit = 1.14
  if (ux / uy > limit) ux = uy * limit
  if (uy / ux > limit) uy = ux * limit
  const cap = mode === 'desk' ? 560 : 420
  ux = Math.min(ux, cap)
  uy = Math.min(uy, cap)

  const cx = w / 2
  const cy = padTop + roomH / 2
  const viewW = outW + 0.16
  const viewH = outH + 0.3
  const img = { w: viewW * ux, h: viewH * uy, x: cx - (viewW * ux) / 2, y: cy - (0.5 - 0.05 / viewH) * viewH * uy }
  const px = (x: number, y: number): Pt => ({ x: cx + x * ux, y: cy + y * TILT * uy })

  const clothW = 2 * ax * ux
  const clothH = 2 * ay * TILT * uy
  const gapK = 0.09
  // A long table leaves room beside the shared cards; on a rounder one they reach nearly across.
  const across = shape === 'long' || shape === 'wide' ? (small ? 0.6 : 0.46) : shape === 'snug' ? 0.84 : 0.93
  const cardMax = Math.min(
    (clothW * across) / (5 + 4 * gapK),
    (clothH * (shape === 'snug' ? 0.36 : ax > ay ? (small ? 0.44 : 0.37) : 0.25)) / 1.4,
    mode === 'desk' ? 92 : 78,
  )
  const heroSeat = { x: cx, y: h - podH / 2 - (mode === 'side' ? 4 : 6) }
  const heroCards = { x: cx, y: heroSeat.y - podH * 0.36 - heroH * 0.5 }

  const pods = Array.from({ length: seats }, (_, i): Pt => {
    if (i === 0 && hasHero) return heroSeat
    const p = around([ax, ay], i / seats, 0.125)
    const pod = px(p.x, p.y)
    const y = clamp(pod.y, podH / 2 + seatCardW * 0.95 + 3, h - podH / 2 - 4)
    // The two neighbours move out from behind your own cards.
    const clear = heroCardW + podW / 2 + 2
    if (hasHero && y + podH / 2 > heroCards.y - heroH / 2 && Math.abs(pod.x - cx) < clear) pod.x = cx + Math.sign(pod.x - cx) * clear
    const x = clamp(pod.x, podW / 2 + 6, w - podW / 2 - 4)
    const inCorner = mode === 'desk' && (x - podW / 2 < 344 || x + podW / 2 > w - 452)
    return { x, y: inCorner ? Math.min(y, h - CORNER - podH / 2 - 14) : y }
  })

  // The shared cards take the place nearest the middle where no seat reaches over them. If there is
  // none, they get a little smaller.
  const label = mode === 'desk' ? 25 : 21
  const middle = cy + clothH * 0.03
  const people = pods.map((p, i) => (i === 0 && hasHero ? box(heroCards, heroCardW * 1.98, heroH + 8) : { ...box(p, podW, podH), t: p.y - podH / 2 - seatCardW * 0.4, b: p.y + podH / 2 + 8 }))
  const sizes = (cw: number) => {
    const chip = clamp(cw * 0.46, 17, 34)
    return { cardW: cw, chip, bw: cw * (5 + 4 * gapK), bh: cw * 1.4, potH: chip * 1.05 }
  }
  let pick = { ...sizes(cardMax), y: middle }
  let least = Infinity
  for (const k of [1, 0.95, 0.9, 0.85, 0.8, 0.75])
    for (let step = -30; step <= 30; step++) {
      const z = sizes(cardMax * k)
      const y = middle + step * clothH * 0.01
      const cards = box({ x: cx, y }, z.bw + 4, z.bh + 4)
      const above = { l: cx - 42, r: cx + 42, t: y - z.bh / 2 - z.potH - label - 2, b: y - z.bh / 2 }
      let cost = Math.abs(step) * 0.6 + (1 - k) * 120
      for (const p of people) cost += overlap(cards, p) * 14 + overlap(above, p) * 5
      if (cost < least - 1e-9) {
        least = cost
        pick = { ...z, y }
      }
    }
  const { cardW, chip, bw: boardW, bh: boardH, potH } = pick
  const board = { x: cx, y: pick.y, cardW, gap: cardW * gapK, w: boardW, h: boardH }
  /** The pot sits directly on top of the shared cards. */
  const pot = { x: cx, y: board.y - boardH / 2 - 5 - potH / 2 }

  // Bets and the dealer button look for the nearest free spot in front of their seat.
  const taken: Box[] = [
    box(board, boardW + 6, boardH + 4),
    // Room for the pot and the line above it.
    { l: cx - Math.max(38, chip * 2.2), r: cx + Math.max(38, chip * 2.2), t: pot.y - potH / 2 - label, b: pot.y + potH / 2 },
    ...pods.map((p, i) => podBox(p, i === 0 && hasHero)),
    ...(hasHero ? [box(heroCards, heroCardW * 1.98, heroH + 6)] : []),
  ]
  function podBox(p: Pt, hero: boolean): Box {
    // The seat, the cards standing behind it and the word below it.
    return { l: p.x - podW / 2 - 4, r: p.x + podW / 2 + 4, t: p.y - podH / 2 - (hero ? 0 : seatCardW * 0.55), b: p.y + podH / 2 + (hero ? 0 : 10) }
  }
  const settle = (i: number, out: number, side: number, bw: number, bh: number, dy: number): Pt => {
    const size = chip * 1.5
    const s = i / seats
    let best: { p: Pt; b: Box; cost: number } | null = null
    for (const more of [0, -0.05, 0.05, -0.1, 0.1, 0.14, -0.15, -0.2, -0.26, -0.32]) {
      for (const turn of [0, 0.02, -0.02, 0.04, -0.04, 0.065, -0.065, 0.09, -0.09, 0.12, -0.12, 0.15, -0.15, 0.18, -0.18]) {
        const a = around([ax, ay], s + side + turn, clamp(out + more, -0.46, -0.05))
        const p = px(a.x, a.y)
        const b = box({ x: p.x, y: p.y + dy }, bw, bh)
        let cost = Math.abs(more) * 260 + Math.abs(turn) * 900
        const c = box(p, size, chip)
        for (const [k, t] of taken.entries()) cost += overlap(c, t) * (k === 0 ? 130 : 60) + overlap(b, t) * 30
        if (b.l < 2 || b.r > w - 2 || b.t < 2 || b.b > h - 2) cost += 4000
        if (!best || cost < best.cost - 1e-9) best = { p, b, cost }
      }
    }
    taken.push(best!.b)
    return best!.p
  }
  const bets = pods.map((_, i) => settle(i, -0.2, 0, Math.max(chip * 2.1, 42), chip * 1.2 + label, label * 0.55))
  const buttons = pods.map((_, i) => {
    const p = settle(i, -0.07, 0.05, chip * 1.25, chip * 1.05, 0)
    // Only one button is ever on the table, so the spots need not avoid each other.
    taken.pop()
    return p
  })
  const places = pods.map((pod, i) => ({ pod, bet: bets[i], button: buttons[i] }))

  return {
    mode,
    shape,
    w,
    h,
    img,
    centre: { x: cx, y: cy },
    board,
    pot,
    seats: places,
    pod: { w: podW, h: podH, avatar: podH * (small ? 1.02 : 1.06), cardW: seatCardW },
    chip,
    hero: { ...heroCards, cardW: heroCardW },
  }
}
