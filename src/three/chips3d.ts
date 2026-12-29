import { CanvasTexture, Group, InstancedMesh, LatheGeometry, Matrix4, MeshStandardMaterial, Quaternion, SRGBColorSpace, Vector2, Vector3, type BufferGeometry } from 'three'
import { chance } from './clock'

export { chipsFor } from './change'

/** Clay chips. Real ones are 39 mm wide and 3.3 mm thick; ours are a little larger so sums can be read. */
export const CHIP = 0.0265
export const THICK = 0.0046

/** Values from small to large: body colour, spots, ink. */
const KINDS: [number, string, string, string][] = [
  [1, '#c9bfa9', '#2f4a74', '#33415c'],
  [5, '#7d1220', '#d9ccb0', '#7a1420'],
  [25, '#0f4a2c', '#d9ccb0', '#154a30'],
  [100, '#141318', '#c9b98f', '#1c1a20'],
  [500, '#3d1c58', '#d2b878', '#432159'],
  [1000, '#b0741a', '#2c1409', '#7a4a10'],
  [5000, '#b8532a', '#20303f', '#7d3214'],
  [25000, '#2d6f8f', '#f0e2c4', '#1a4b63'],
  [100000, '#d8d3cc', '#8a1f2f', '#5f1220'],
]
const label = (v: number) => (v >= 1000 ? `${v / 1000}K` : String(v))

function paint(body: string, spot: string, ink: string, text: string, dealer = false) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 640
  const g = c.getContext('2d')!
  // Top half: the face. Bottom strip: the edge.
  const mid = 256
  const disc = (r: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill
    g.beginPath()
    g.arc(mid, mid, r, 0, 7)
    g.fill()
  }
  g.fillStyle = body
  g.fillRect(0, 0, 512, 640)
  if (dealer) {
    disc(256, '#f4efe4')
    g.strokeStyle = '#b8ab92'
    g.lineWidth = 5
    g.beginPath()
    g.arc(mid, mid, 205, 0, 7)
    g.stroke()
    g.fillStyle = '#1d1a1c'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '700 82px "Besley Variable", Georgia, serif'
    g.fillText('DEALER', mid, mid + 6)
    g.fillStyle = '#ece5d6'
    g.fillRect(0, 520, 512, 120)
  } else {
    g.fillStyle = spot
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      g.save()
      g.translate(mid, mid)
      g.rotate(a)
      if (i % 2 === 0) g.fillRect(176, -30, 82, 60)
      g.restore()
    }
    disc(166, body)
    // Pressed ring and paper inlay.
    g.strokeStyle = 'rgba(0,0,0,.28)'
    g.lineWidth = 6
    g.beginPath()
    g.arc(mid, mid, 168, 0, 7)
    g.stroke()
    disc(134, '#ddd0b4')
    g.strokeStyle = ink
    g.lineWidth = 5
    g.beginPath()
    g.arc(mid, mid, 121, 0, 7)
    g.stroke()
    g.lineWidth = 2
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2
      g.beginPath()
      g.moveTo(mid + Math.cos(a) * 106, mid + Math.sin(a) * 106)
      g.lineTo(mid + Math.cos(a) * 117, mid + Math.sin(a) * 117)
      g.stroke()
    }
    g.fillStyle = ink
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `800 ${text.length > 3 ? 74 : 98}px "Archivo Variable", Arial, sans-serif`
    g.fillText(text, mid, mid + 8)
    // Edge: the spots run round the side as well.
    g.fillStyle = body
    g.fillRect(0, 512, 512, 128)
    g.fillStyle = spot
    for (let i = 0; i < 8; i++) {
      const x = (i / 8) * 512
      if (i % 2 === 0) {
        g.fillRect(x - 11, 512, 22, 128)
        if (!i) g.fillRect(512 - 11, 512, 11, 128)
      }
    }
  }
  // Handling marks: clay is never perfectly clean.
  const wear = g.getImageData(0, 0, 512, 640)
  for (let i = 0; i < wear.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 14
    wear.data[i] += n
    wear.data[i + 1] += n
    wear.data[i + 2] += n
  }
  g.putImageData(wear, 0, 0)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** A flat disc with rounded edges. The face uses the square part of the picture, the side the strip below it. */
function chipShape(): BufferGeometry {
  const r = CHIP
  const h = THICK / 2
  const e = 0.0008
  const pts = [new Vector2(0.00001, -h), new Vector2(r - e, -h), new Vector2(r - e * 0.3, -h + e * 0.3), new Vector2(r, -h + e), new Vector2(r, h - e), new Vector2(r - e * 0.3, h - e * 0.3), new Vector2(r - e, h), new Vector2(0.00001, h)]
  const g = new LatheGeometry(pts, 40)
  g.computeVertexNormals()
  const p = g.attributes.position
  const uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const z = p.getZ(i)
    const ring = i % pts.length
    if (ring >= 3 && ring <= 4) uv.setXY(i, uv.getX(i), ((ring === 3 ? 0.06 : 0.14) * 640) / 640)
    else uv.setXY(i, 0.5 + (x / r) * 0.497, 1 - (256 / 640) * (1 + (z / r) * 0.994))
  }
  return g
}

export interface Pile {
  /** Values from the bottom up, split into columns. */
  cols: number[][]
  at: Vector3
  /** Way the columns are lined up, as an angle. */
  yaw: number
  seed: string
  size: number
  /** 0 is a neat stack, 1 a loose heap as thrown or pushed. */
  loose: number
  hidden: boolean
  dealer?: boolean
}

const LINE: [number, number][][] = [
  [[0, 0]],
  [[-0.54, 0], [0.54, 0]],
  [[-0.54, 0.3], [0.54, 0.3], [0, -0.64]],
  [[-0.54, 0.54], [0.54, 0.54], [-0.54, -0.54], [0.54, -0.54]],
  [[-1.08, 0.5], [0, 0.5], [1.08, 0.5], [-0.54, -0.44], [0.54, -0.44]],
  [[-1.08, 0.54], [0, 0.54], [1.08, 0.54], [-1.08, -0.54], [0, -0.54], [1.08, -0.54]],
]

export class Chips extends Group {
  private kinds = new Map<number, InstancedMesh>()
  private piles = new Set<Pile>()
  dirty = true
  /** Chips that never move, such as those in the dealer's tray. */
  fixed: { value: number; at: Matrix4 }[] = []

  constructor(shadows: boolean) {
    super()
    const shape = chipShape()
    const make = (v: number, body: string, spot: string, ink: string, text: string, max: number, dealer = false) => {
      const map = paint(body, spot, ink, text, dealer)
      const m = new InstancedMesh(shape, new MeshStandardMaterial({ map, roughness: dealer ? 0.35 : 0.5, metalness: 0 }), max)
      m.castShadow = shadows
      m.receiveShadow = true
      m.frustumCulled = false
      m.count = 0
      this.kinds.set(v, m)
      this.add(m)
    }
    for (const [v, body, spot, ink] of KINDS) make(v, body, spot, ink, label(v), 320)
    make(0, '#f4efe4', '#f4efe4', '#222', 'D', 1, true)
  }

  pile(seed: string, x: number, z: number, y: number, yaw = 0, size = 1): Pile {
    const p: Pile = { cols: [], at: new Vector3(x, y, z), yaw, seed, size, loose: 0, hidden: false }
    this.piles.add(p)
    return p
  }
  drop(p: Pile) {
    this.piles.delete(p)
    this.dirty = true
  }
  /** Shares chips out over columns of one colour each, the way players sort them. */
  fill(p: Pile, list: number[], tall: number, most = 6) {
    const cols: number[][] = []
    for (const v of list) {
      const col = cols.findLast((c) => c[0] === v && c.length < tall)
      if (col) col.push(v)
      else cols.push([v])
    }
    // Too many small columns look untidy, so the shortest ones are put on top of others.
    while (cols.length > most) {
      cols.sort((a, b) => b.length - a.length)
      const last = cols.pop()!
      cols.sort((a, b) => a.length - b.length)[0].push(...last)
    }
    cols.sort((a, b) => b.length - a.length)
    p.cols = cols
    this.dirty = true
  }
  height(p: Pile) {
    return Math.max(0, ...p.cols.map((c) => c.length)) * THICK * p.size
  }

  redraw() {
    if (!this.dirty) return
    this.dirty = false
    const used = new Map<number, number>()
    const m = new Matrix4()
    const q = new Quaternion()
    const tilt = new Quaternion()
    const at = new Vector3()
    const size = new Vector3()
    const X = new Vector3(1, 0, 0)
    const Y = new Vector3(0, 1, 0)
    for (const f of this.fixed) {
      const mesh = this.kinds.get(f.value)!
      const n = used.get(f.value) ?? 0
      mesh.setMatrixAt(n, f.at)
      used.set(f.value, n + 1)
    }
    for (const p of this.piles) {
      if (p.hidden) continue
      const spots = LINE[Math.min(LINE.length, Math.max(1, p.cols.length)) - 1]
      const gap = CHIP * 2.06 * p.size
      p.cols.forEach((col, c) => {
        const [lx, lz] = spots[c % spots.length]
        const cs = Math.cos(p.yaw)
        const sn = Math.sin(p.yaw)
        col.forEach((v, i) => {
          const r = (k: string) => chance(p.seed, c, i, k) - 0.5
          const wob = CHIP * (0.05 + p.loose * 0.5)
          const x = lx * gap + r('x') * wob * 2
          const z = lz * gap + r('z') * wob * 2
          at.set(p.at.x + x * cs + z * sn, p.at.y + (i + 0.5) * THICK * p.size, p.at.z - x * sn + z * cs)
          q.setFromAxisAngle(Y, r('t') * 6.28)
          if (p.loose) q.premultiply(tilt.setFromAxisAngle(X, r('l') * p.loose * 0.16))
          size.setScalar(p.size)
          const kind = p.dealer ? 0 : v
          const mesh = this.kinds.get(kind)
          const n = used.get(kind) ?? 0
          if (!mesh || n >= mesh.instanceMatrix.count) return
          mesh.setMatrixAt(n, m.compose(at, q, size))
          used.set(kind, n + 1)
        })
      })
    }
    for (const [v, mesh] of this.kinds) {
      mesh.count = used.get(v) ?? 0
      mesh.instanceMatrix.needsUpdate = true
    }
  }
}
