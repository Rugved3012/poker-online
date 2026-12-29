import { BoxGeometry, CylinderGeometry, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, Vector2, Vector3 } from 'three'
import { CHIP, THICK, type Chips } from './chips3d'
import { RAIL, TOP, type V2, type View } from './places'

/** Whisky glasses on coasters. One drawing per material for the whole table. */
export class Drinks extends Group {
  private parts: InstancedMesh[]
  constructor() {
    super()
    const turn = (pts: [number, number][]) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), 28)
    const glass = new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 3.2, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0.02, side: 2 })
    const whisky = new MeshPhysicalMaterial({ color: 0xb8620c, roughness: 0.04, transparent: true, opacity: 0.88, emissive: 0x8a3c02, emissiveIntensity: 0.2, envMapIntensity: 1.6 })
    const ice = new MeshPhysicalMaterial({ color: 0xffe9cf, roughness: 0.12, transparent: true, opacity: 0.34, envMapIntensity: 2.6, depthWrite: false })
    const mat = new MeshStandardMaterial({ color: 0x1b0f0a, roughness: 0.7 })
    const make = (g: LatheGeometry | BoxGeometry | CylinderGeometry, m: MeshStandardMaterial, order: number, cast = false) => {
      const x = new InstancedMesh(g, m, 9)
      x.frustumCulled = false
      x.renderOrder = order
      x.castShadow = cast
      x.receiveShadow = true
      this.add(x)
      return x
    }
    this.parts = [
      make(new CylinderGeometry(0.047, 0.047, 0.004, 36).translate(0, 0.002, 0), mat, 0, true),
      make(turn([[0.0001, 0.012], [0.0305, 0.012], [0.0325, 0.02], [0.0338, 0.041], [0.0001, 0.041]]), whisky, 3, true),
      make(new BoxGeometry(0.026, 0.024, 0.026).rotateY(0.5).rotateX(0.35).translate(0.006, 0.041, -0.004), ice, 4),
      make(turn([[0.0001, 0.005], [0.032, 0.005], [0.0345, 0.009], [0.0385, 0.092], [0.0372, 0.0935], [0.0358, 0.092], [0.0318, 0.014], [0.0001, 0.012]]), glass, 5),
    ]
  }
  place(at: V2[]) {
    const m = new Matrix4()
    const q = new Quaternion()
    const one = new Vector3(1.12, 1.12, 1.12)
    const up = new Vector3(0, 1, 0)
    for (const p of this.parts) {
      p.count = at.length
      at.forEach((v, i) => p.setMatrixAt(i, m.compose(new Vector3(v.x, TOP, v.z), q.setFromAxisAngle(up, i * 1.7), one)))
      p.instanceMatrix.needsUpdate = true
    }
  }
}

/** The rack of chips in front of the dealer. */
export class Tray extends Group {
  private box: Mesh
  constructor(private chips: Chips) {
    super()
    this.box = new Mesh(new BoxGeometry(0.47, 0.016, 0.088), new MeshPhysicalMaterial({ color: 0x0b0807, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.12 }))
    this.box.castShadow = this.box.receiveShadow = true
    this.add(this.box)
  }
  place(v: View) {
    const z = -v.b + RAIL + 0.056
    this.box.position.set(0, TOP + 0.008, z)
    const lie = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2)
    const one = new Vector3(0.9, 1, 0.9)
    this.chips.fixed = [5, 5, 25, 25, 100, 100, 500, 1000].flatMap((value, c) =>
      Array.from({ length: 15 - ((c * 5) % 4) }, (_, i) => ({ value, at: new Matrix4().compose(new Vector3((c - 3.5) * CHIP * 2.06, TOP + 0.017, z - 0.034 + i * THICK * 1.01), lie, one) })),
    )
    this.chips.dirty = true
  }
}
