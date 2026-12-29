/**
 * Where everything stands in the card room, in metres. The middle of the table is the origin, y is up
 * and z grows towards you. Angles start at the dealer, on the far side, and grow clockwise seen from
 * above, so 180 is your own chair.
 */
export interface V2 {
  x: number
  z: number
}
export interface TableSize {
  /** Half width and half depth to the outer edge of the rail. */
  a: number
  b: number
}
export const RAIL = 0.125
/** Height of the cloth. */
export const TOP = 0.752
const POWER = 2.35

export interface View extends TableSize {
  eye: [number, number, number]
  aim: [number, number, number]
  /** Vertical field of view in degrees. */
  fov: number
  /** How much further from the table people sit, so no arm lies over the shared cards. */
  back: number
  /** How much higher than usual the lamp hangs. */
  lamp: number
  /** How much larger than life the cards are, so they can be read. */
  board: number
  seatCard: number
  boardZ: number
  /** Opponents sit between these two angles on each side of the dealer. */
  near: number
  far: number
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** Wide screens get a wide table. Upright phones get a deeper one, so everybody stays in the picture. */
export function viewFor(aspect: number, others: number): View {
  const k = clamp((aspect - 0.62) / (1.45 - 0.62), 0, 1)
  const crowd = clamp((others - 5) / 3, 0, 1)
  return {
    a: mix(0.68, 1.16 + crowd * 0.1, k),
    b: mix(0.94 + crowd * 0.16, 0.7 + crowd * 0.08, k),
    eye: [0, mix(1.72, 1.43 + crowd * 0.08, k), mix(1.72 + crowd * 0.2, 1.42 + crowd * 0.14, k)],
    aim: [0, mix(0.8, 0.91, k), mix(-0.14, -0.3, k)],
    fov: aspect >= 1.45 ? clamp((2 * Math.atan(Math.tan((76 * Math.PI) / 360) / aspect) * 180) / Math.PI, 36, 49) : mix(62, 49, k),
    lamp: mix(0.34, 0, k),
    board: mix(2.35, 2.2, k),
    seatCard: mix(1.35, 1.25, k),
    back: mix(0.075, 0, k),
    boardZ: mix(0.11, -0.035, k),
    near: mix(26, 25, k),
    far: mix(108 + crowd * 14, 88 + crowd * 28, k),
  }
}

const curve = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / POWER)

/** A point on the outer edge of the rail with the direction that points in towards the middle. */
export function edge({ a, b }: TableSize, deg: number): V2 & { nx: number; nz: number } {
  const at = (r: number) => ({ x: a * curve(Math.sin(r)), z: -b * curve(Math.cos(r)) })
  const r = (deg * Math.PI) / 180
  const p = at(r)
  const q = at(r + 1e-3)
  const o = at(r - 1e-3)
  const tx = q.x - o.x
  const tz = q.z - o.z
  const l = Math.hypot(tx, tz) || 1
  return { ...p, nx: -tz / l, nz: tx / l }
}

/** Turns "this share of the way round the edge" into an angle, so chairs are evenly spaced. */
function evenly(t: TableSize, from: number, to: number, parts: number): number[] {
  const n = 160
  const len = [0]
  let last = edge(t, from)
  for (let i = 1; i <= n; i++) {
    const p = edge(t, from + ((to - from) * i) / n)
    len.push(len[i - 1] + Math.hypot(p.x - last.x, p.z - last.z))
    last = p
  }
  return Array.from({ length: parts }, (_, j) => {
    const want = parts === 1 ? 0.42 : j / (parts - 1)
    const i = len.findIndex((d) => d >= want * len[n] - 1e-9)
    return from + ((to - from) * i) / n
  })
}

/** Angles for every chair but yours, clockwise from the one on your left. */
export function chairs(v: View, others: number): number[] {
  const left = Math.ceil(others / 2)
  const right = others - left
  const side = (n: number) => {
    if (!n) return []
    // Few players sit close to the dealer and in full view; more of them spread along the edge.
    const far = mix(Math.min(v.far, 66), v.far, clamp((n - 1) / 2, 0, 1))
    return evenly(v, v.near + (n < 4 ? 9 : 0), far, n)
  }
  return [...side(left).reverse().map((d) => -d), ...side(right)]
}

export interface Place {
  deg: number
  /** On the rail's outer edge. */
  x: number
  z: number
  /** Points at the middle of the table. */
  nx: number
  nz: number
  stack: V2
  bet: V2
  cards: V2
  button: V2
}

export function placeAt(v: TableSize, deg: number, me = false): Place {
  const e = edge(v, deg)
  // To the person's right hand when facing the table.
  const rx = -e.nz
  const rz = e.nx
  const p = (inwards: number, right: number): V2 => ({ x: e.x + e.nx * inwards + rx * right, z: e.z + e.nz * inwards + rz * right })
  // Your own chips lie to the left, as far out as the table allows.
  const out = Math.min(0.4, (v.a - RAIL) * 0.6)
  return me
    ? { deg, x: e.x, z: e.z, nx: e.nx, nz: e.nz, stack: p(0.275, -out), bet: p(0.39, -out * 0.62), cards: p(0.19, 0), button: p(0.36, 0.24) }
    : { deg, x: e.x, z: e.z, nx: e.nx, nz: e.nz, stack: p(0.3, 0.16), bet: p(0.47, 0.02), cards: p(0.315, -0.07), button: p(0.4, -0.2) }
}

/** All places in seat order as seen by one player. The first is their own when they have a seat. */
export function places(v: View, seats: number, seated: boolean): Place[] {
  const others = chairs(v, seated ? seats - 1 : seats).map((d) => placeAt(v, d))
  return seated ? [placeAt(v, 180, true), ...others] : others
}
