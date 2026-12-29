import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  RepeatWrapping,
  ShaderMaterial,
  SpotLight,
  SRGBColorSpace,
  TextureLoader,
  TorusGeometry,
  Vector3,
  type Texture,
} from 'three'
import type { Felt } from '../prefs'
import { edge, RAIL, TOP, type TableSize } from './places'

const LAMP_Y = 1.63
const LAMP_R = 0.5
/** Where the picture of the room was taken, in our directions. */
const EYE = new Vector3(0, 1.6, 1.9)
const FELT: Record<Felt, [number, number, number]> = { spruce: [0.0046, 0.0232, 0.0146], midnight: [0.0062, 0.0128, 0.034], plum: [0.031, 0.0058, 0.0115] }

export function textures(loader: TextureLoader, base: string) {
  const get = (name: string, colour: boolean, repeat = true) => {
    const t = loader.load(`${base}/${name}.webp`)
    if (colour) t.colorSpace = SRGBColorSpace
    if (repeat) t.wrapS = t.wrapT = RepeatWrapping
    t.anisotropy = 8
    return t
  }
  return { get }
}
type Get = ReturnType<typeof textures>['get']

/**
 * The card room round the table: a photograph-like picture taken from your chair, put onto walls,
 * floor and ceiling of the right size, so it shifts correctly when the view moves.
 */
export function roomShell(map: Texture): Mesh {
  map.generateMipmaps = true
  const m = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { map: { value: map }, eye: { value: EYE }, gain: { value: 1.0 } },
    vertexShader: `varying vec3 vAt; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform sampler2D map; uniform vec3 eye; uniform float gain; varying vec3 vAt;
      void main(){
        vec3 d = normalize(vAt - eye);
        float lon = degrees(atan(d.x, -d.z)); float lat = degrees(asin(clamp(d.y,-1.0,1.0)));
        vec2 uv = vec2((lon + 80.0) / 160.0, (lat + 45.0) / 85.0);
        // The picture holds the square root of the light, up to four times white.
        vec3 c = texture2D(map, clamp(uv, 0.001, 0.999)).rgb; c = c * c * 4.0;
        // The bar glows, but it never outshines a face.
        float bar = smoothstep(18.6, 17.4, abs(lon)) * smoothstep(-9.0, -6.0, lat);
        c *= mix(0.85, 0.42, bar);
        // Past the edge of the picture the room sinks into the dark.
        c *= smoothstep(-0.02, 0.05, uv.x) * smoothstep(1.02, 0.95, uv.x);
        gl_FragColor = vec4(c * gain, 1.0);
      }`,
  })
  const W = 3.7
  const N = 3.3
  const back = 3.4
  const H = 3.1
  const g = new BoxGeometry(2 * W, H, N + back)
  g.translate(0, H / 2, (back - N) / 2)
  const mesh = new Mesh(g, m)
  mesh.renderOrder = -10
  return mesh
}

/** Follows the edge of the table with an outline and closes it into a surface. */
function sweep(t: TableSize, outline: [number, number][], tile: number, n = 220): BufferGeometry {
  const m = outline.length
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  const across = [0]
  for (let j = 1; j < m; j++) across.push(across[j - 1] + Math.hypot(outline[j][0] - outline[j - 1][0], outline[j][1] - outline[j - 1][1]))
  let d = 0
  let last = edge(t, 0)
  const rows: { p: ReturnType<typeof edge>; d: number }[] = []
  for (let i = 0; i <= n; i++) {
    const p = edge(t, (i / n) * 360)
    d += Math.hypot(p.x - last.x, p.z - last.z)
    rows.push({ p, d })
    last = p
  }
  const k = Math.max(1, Math.round(d * tile)) / d
  for (const { p, d } of rows)
    outline.forEach(([o, y], j) => {
      pos.push(p.x - p.nx * o, y, p.z - p.nz * o)
      uv.push(d * k, across[j] * tile)
    })
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j
      idx.push(a, a + 1, a + m + 1, a, a + m + 1, a + m)
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  // The first and last row are the same line, so they must share their direction too.
  const nn = g.attributes.normal
  for (let j = 0; j < m; j++) {
    const v = new Vector3().fromBufferAttribute(nn as BufferAttribute, j).add(new Vector3().fromBufferAttribute(nn as BufferAttribute, n * m + j)).normalize()
    nn.setXYZ(j, v.x, v.y, v.z)
    nn.setXYZ(n * m + j, v.x, v.y, v.z)
  }
  return g
}

export class Table extends Group {
  private cloth: MeshStandardMaterial
  private print: MeshStandardMaterial
  private parts: Mesh[] = []
  private leather: MeshPhysicalMaterial
  private wood: MeshStandardMaterial
  private thread = new MeshStandardMaterial({ color: 0x6b4526, roughness: 0.75 })
  private line = new MeshBasicMaterial({ color: 0xb89a5a, transparent: true, opacity: 0.05, depthWrite: false })

  constructor(get: Get) {
    super()
    this.leather = new MeshPhysicalMaterial({ map: get('leather', true), normalMap: get('leather-n', false), roughnessMap: get('leather-r', false), color: new Color(0.17, 0.10, 0.075), roughness: 0.82, clearcoat: 0.3, clearcoatRoughness: 0.36 })
    this.leather.normalScale.set(1.25, 1.25)
    this.wood = new MeshStandardMaterial({ map: get('wood', true), color: new Color(0.3, 0.22, 0.18), roughness: 0.34 })
    this.cloth = new MeshStandardMaterial({ map: get('cloth', false), normalMap: get('cloth-n', false), roughness: 0.96 })
    this.cloth.normalScale.set(0.9, 0.9)
    this.cloth.onBeforeCompile = (s) => {
      // Woven cloth is never one flat colour: broad patches of wear, short fibres, and a soft sheen at an angle.
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCloth;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = position.xz;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec2 vCloth;
          float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float value2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `
          float weave = texture2D(map, vMapUv).g; float weave2 = texture2D(map, vMapUv * 3.7 + 0.31).g;
          float wear = value2(vCloth * 3.0) * 0.6 + value2(vCloth * 9.0) * 0.4;
          diffuseColor.rgb *= (0.62 + 0.76 * weave) * (0.74 + 0.52 * weave2) * (0.90 + 0.20 * wear);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float graze = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 4.0);
          reflectedLight.directDiffuse *= 1.0 + graze * 0.55;`)
    }
    this.print = new MeshStandardMaterial({ alphaMap: get('emblem', false, false), transparent: true, opacity: 0.55, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
  }

  setFelt(f: Felt) {
    this.cloth.color.setRGB(...FELT[f])
    this.print.color.setRGB(...FELT[f]).lerp(new Color(0.5, 0.36, 0.16), 0.14)
  }

  build(t: TableSize, middle: number) {
    for (const p of this.parts) {
      this.remove(p)
      p.geometry.dispose()
    }
    this.parts = []
    const add = (g: BufferGeometry, m: Mesh['material'], cast = true) => {
      const x = new Mesh(g, m)
      x.castShadow = cast
      x.receiveShadow = true
      this.parts.push(x)
      this.add(x)
      return x
    }
    const rail: [number, number][] = [
      [0.004, TOP - 0.075],
      [0.007, TOP - 0.04],
    ]
    for (let k = 0; k <= 26; k++) {
      const a = (Math.PI * k) / 26
      rail.push([-RAIL / 2 + (RAIL / 2) * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.75, TOP - 0.012 + 0.036 * Math.max(0, Math.sin(a)) ** 0.55])
    }
    rail.push([-RAIL - 0.002, TOP - 0.03])
    add(sweep(t, rail, 2.2), this.leather)
    add(
      sweep(
        t,
        [
          [-0.012, TOP - 0.07],
          [0, TOP - 0.078],
          [0, TOP - 0.17],
          [-0.03, TOP - 0.19],
          [-0.1, TOP - 0.19],
        ].reverse() as [number, number][],
        2,
      ),
      this.wood,
    ).material = this.wood

    const n = 180
    const pos = [0, TOP, 0]
    const uv = [0, 0]
    const idx: number[] = []
    for (let i = 0; i < n; i++) {
      const p = edge(t, (i / n) * 360)
      const x = p.x + p.nx * RAIL
      const z = p.z + p.nz * RAIL
      pos.push(x, TOP, z)
      uv.push(x * 3.2, z * 3.2)
      idx.push(0, 1 + ((i + 1) % n), 1 + i)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    add(g, this.cloth, false)

    // The emblem printed round the shared cards.
    const wide = Math.min(1.16, (t.a - RAIL) * 1.42)
    const print = add(new PlaneGeometry(wide, wide * (t.a > t.b ? 0.5 : 0.62)).rotateX(-Math.PI / 2).translate(0, TOP + 0.0004, middle), this.print, false)
    print.renderOrder = 1

    // The betting line woven into the cloth.
    add(sweep(t, [[-RAIL - 0.205, TOP + 0.0006], [-RAIL - 0.209, TOP + 0.0006]], 1), this.line, false).receiveShadow = false

    // Stitches along both seams of the rail.
    const round = 330
    const stitch = new InstancedMesh(new BoxGeometry(0.0095, 0.0016, 0.0022), this.thread, round * 2)
    const m4 = new Matrix4()
    const q = new Quaternion()
    const up = new Vector3(0, 1, 0)
    const one = new Vector3(1, 1, 1)
    for (let i = 0; i < round; i++) {
      const p = edge(t, (i / round) * 360)
      q.setFromAxisAngle(up, Math.atan2(p.nx, p.nz))
      ;[0.024, RAIL - 0.022].forEach((o, k) => stitch.setMatrixAt(i * 2 + k, m4.compose(new Vector3(p.x + p.nx * o, TOP + 0.0208, p.z + p.nz * o), q, one)))
    }
    stitch.frustumCulled = false
    this.parts.push(stitch)
    this.add(stitch)
    add(new CylinderGeometry(0.22, 0.26, 0.56, 40).translate(0, 0.28, 0), this.wood)
  }
}

export function lamp(shadow: number): Group {
  const g = new Group()
  const fabric = new ShaderMaterial({
    side: DoubleSide,
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vP; void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(position,1.0); vP = p.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vP;
      void main(){
        float pleat = 0.5 + 0.5 * cos(vUv.x * 6.28318 * 130.0);
        float glow = exp(-pow((vUv.y - 0.18) * 2.1, 2.0));
        float edge = abs(dot(normalize(vN), normalize(vP)));
        vec3 c = mix(vec3(0.10, 0.045, 0.016), vec3(1.05, 0.60, 0.25), glow) * (0.72 + 0.28 * pleat) * (0.55 + 0.45 * edge);
        gl_FragColor = vec4(gl_FrontFacing ? c : c * 1.9, 1.0);
      }`,
  })
  const shade = new Mesh(new CylinderGeometry(LAMP_R * 0.94, LAMP_R, 0.3, 120, 1, true), fabric)
  shade.position.y = LAMP_Y + 0.15
  g.add(shade)
  const brass = new MeshStandardMaterial({ color: 0xa87432, metalness: 1, roughness: 0.28 })
  for (const [y, r] of [
    [0, LAMP_R],
    [0.3, LAMP_R * 0.94],
  ]) {
    const ring = new Mesh(new TorusGeometry(r, 0.0065, 10, 140).rotateX(Math.PI / 2), brass)
    ring.position.y = LAMP_Y + y
    g.add(ring)
  }
  const under = new Mesh(new CylinderGeometry(LAMP_R * 0.95, LAMP_R * 0.95, 0.004, 80), new MeshBasicMaterial({ color: new Color(2.6, 1.75, 0.95) }))
  under.position.y = LAMP_Y + 0.05
  g.add(under)

  // The light starts above the shade: a narrower cone gives finer shadows and falls more softly on faces.
  const light = new SpotLight(0xffdcb8, 13, 9, 0.95, 0.75, 1.75)
  light.position.set(0, 2.55, 0.1)
  light.target.position.set(0, 0, 0)
  if (shadow) {
    light.castShadow = true
    light.shadow.mapSize.set(shadow, shadow)
    light.shadow.camera.near = 0.9
    light.shadow.camera.far = 3.3
    light.shadow.bias = -0.0012
    light.shadow.normalBias = shadow > 1500 ? 0.016 : 0.032
    light.shadow.radius = shadow > 1500 ? 13 : 6.5
  }
  g.add(light, light.target)
  // Light that comes back from the cloth, the bar behind the dealer and the room behind you.
  const add = (hex: number, power: number, far: number, x: number, y: number, z: number) => {
    const p = new PointLight(hex, power, far, 1.7)
    p.position.set(x, y, z)
    g.add(p)
  }
  add(0xffe0c2, 0.95, 5, 0, 1.42, 1.75)
  add(0xffb068, 1.3, 4, -1.15, 1.75, -2.15)
  add(0xffb068, 1.3, 4, 1.15, 1.75, -2.15)
  add(0xd9b98a, 0.10, 1.8, 0, TOP + 0.28, 0)
  return g
}
