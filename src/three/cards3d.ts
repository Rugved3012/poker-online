import { BufferAttribute, BufferGeometry, ExtrudeGeometry, Mesh, MeshPhysicalMaterial, Shape, type Texture } from 'three'
import { RANKS, SUITS, type Card } from '../../shared/cards'

/** Real cards are 63 by 88 mm. */
export const CARD_W = 0.063
export const CARD_H = 0.0882
const THIN = 0.00042
/** Paper is bright but never as bright as a lamp. */
const PAPER = 0xb9b2a4
/** The picture made by art3d/deck.mjs: a grid of 13 columns, one row per suit, then the back. */
const COLS = 13
const ROWS = 5

const cell = (card: Card | null) => (card ? { c: RANKS.indexOf(card[0]), r: SUITS.indexOf(card[1]) } : { c: 0, r: 4 })

let base: BufferGeometry | null = null
function shape(): BufferGeometry {
  if (base) return base
  const r = CARD_W * 0.062
  const w = CARD_W / 2
  const h = CARD_H / 2
  const s = new Shape()
  s.moveTo(-w + r, -h)
  s.lineTo(w - r, -h)
  s.absarc(w - r, -h + r, r, -Math.PI / 2, 0, false)
  s.lineTo(w, h - r)
  s.absarc(w - r, h - r, r, 0, Math.PI / 2, false)
  s.lineTo(-w + r, h)
  s.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false)
  s.lineTo(-w, -h + r)
  s.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5, false)
  const g = new ExtrudeGeometry(s, { depth: THIN, bevelEnabled: false, curveSegments: 6, steps: 1 }).toNonIndexed()
  g.translate(0, 0, -THIN / 2)
  g.computeVertexNormals()
  // Lie flat: the face looks up, the top edge points away from the reader.
  g.rotateX(-Math.PI / 2)
  base = g
  return g
}

const made = new Map<string, BufferGeometry>()
/** One shape per card face, all sharing a single picture. */
function faceOf(card: Card | null): BufferGeometry {
  const key = card ?? '-'
  const old = made.get(key)
  if (old) return old
  const g = shape().clone()
  const p = g.attributes.position
  const n = g.attributes.normal
  const uv = new Float32Array(p.count * 2)
  const front = cell(card)
  const back = cell(null)
  for (let i = 0; i < p.count; i++) {
    const up = n.getY(i)
    const side = Math.abs(up) < 0.5
    const at = up > 0.5 ? front : back
    let u = p.getX(i) / CARD_W + 0.5
    let v = 0.5 - p.getZ(i) / CARD_H
    // The edge of a card is plain paper: a spot in the white margin of the back.
    if (side) {
      u = 0.5
      v = 0.012
    }
    if (up < -0.5) u = 1 - u
    uv[i * 2] = (at.c + 0.004 + u * 0.992) / COLS
    uv[i * 2 + 1] = 1 - (at.r + 1 - (0.003 + v * 0.994)) / ROWS
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2))
  made.set(key, g)
  return g
}

export class Deck {
  readonly paper: MeshPhysicalMaterial
  readonly dim: MeshPhysicalMaterial
  readonly glow: MeshPhysicalMaterial
  constructor(map: Texture) {
    this.paper = new MeshPhysicalMaterial({ map, roughness: 0.62, specularIntensity: 0.4, color: PAPER })
    this.dim = new MeshPhysicalMaterial({ map, roughness: 0.7, specularIntensity: 0.35, color: 0x4a443c })
    this.glow = new MeshPhysicalMaterial({ map, roughness: 0.7, specularIntensity: 0.4, color: PAPER, emissive: 0xffd08a, emissiveMap: map, emissiveIntensity: 0.075 })
  }
  setMap(map: Texture) {
    for (const m of [this.paper, this.dim, this.glow]) {
      m.map = map
      if (m.emissiveMap) m.emissiveMap = map
      m.needsUpdate = true
    }
  }
  /** `null` is a card whose face nobody here may know: it has the back's picture on both sides. */
  make(card: Card | null): Mesh {
    const m = new Mesh(faceOf(card), this.paper)
    m.castShadow = true
    m.receiveShadow = true
    return m
  }
  show(mesh: Mesh, card: Card | null) {
    mesh.geometry = faceOf(card)
  }
}
