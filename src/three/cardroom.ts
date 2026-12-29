import {
  BoxGeometry,
  EquirectangularReflectionMapping,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  NoToneMapping,
  PCFShadowMap,
  InstancedMesh,
  Matrix4,
  PerspectiveCamera,
  PMREMGenerator,
  Quaternion,
  Scene as World,
  ShaderChunk,
  TextureLoader,
  Vector3,
  WebGLRenderer,
  type Texture,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { Card } from '../../shared/cards'
import type { Avatar } from '../../shared/config'
import { PACE } from '../../shared/pace'
import type { SeatView } from '../../shared/protocol'
import type { Felt } from '../prefs'
import type { Scene } from '../scene'
import { CARD_H, CARD_W, Deck } from './cards3d'
import { BODY, DEALER } from './cast'
import { CHIP, Chips, chipsFor, type Pile } from './chips3d'
import { chance, Clock, inOut, linear, out, smooth } from './clock'
import { readMotion, type Motion } from './motion'
import { armsOnly, loadPerson, Person, type Side } from './person'
import { places, RAIL, TOP, viewFor, type Place, type View } from './places'
import { Lens } from './lens'
import { Drinks, Tray } from './props'
import { lamp, roomShell, Table, textures } from './room'

const BASE = '/3d'

// The lamp is as wide as a wheel, so its shadows are soft. Three.js looks at five points; this looks at more.
ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment.replace(
  /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \)[\s\S]*?\) \* 0\.2;/,
  `float sum = 0.0;
  for (int i = 0; i < SOFT_TAPS; i++) sum += texture(shadowMap, vec3(shadowCoord.xy + vogelDiskSample(i, SOFT_TAPS, phi) * radius, shadowCoord.z));
  shadow = sum / float(SOFT_TAPS);`,
)
ShaderChunk.shadowmap_pars_fragment = `#ifndef SOFT_TAPS\n#define SOFT_TAPS 14\n#endif\n${ShaderChunk.shadowmap_pars_fragment}`

const ON = TOP + 0.0004
const aim = new Vector3()
const lift = new Vector3(0, 0.215, 0)
const back = new Vector3()

interface Guest {
  pid: string
  file: string
  kind: 'm' | 'f'
  spot: Place
  body: Person | null
  /** Rises with every gesture, so an older one knows it has been overtaken. */
  turn: number
  hole: Mesh[]
  stack: Pile
  bet: Pile
  worth: number
  /** Just above the head. Follows slowly, so a name does not nod along. */
  crown: Vector3
}
type Q = 'high' | 'low'

/** The living picture of the card room. It is told what is true and works out how people get there. */
export class CardRoom {
  readonly clock = new Clock()
  readonly camera = new PerspectiveCamera(50, 1, 0.08, 14)
  private world = new World()
  private gl: WebGLRenderer
  private lens: Lens
  private drinks = new Drinks()
  private tray: Tray
  exposure = 1
  private loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  private motion!: Motion
  private table: Table
  private deck: Deck
  private chips: Chips
  private lampLight: Group
  private seats: InstancedMesh | null = null
  private picture: (name: string) => Texture
  private dealer: Person | null = null
  private pack: Mesh
  private guests = new Map<string, Guest>()
  private bodies = new Map<string, Promise<Person>>()
  private view: View = viewFor(1.6, 5)
  private spots: Place[] = []
  private boardCards: { card: Card; mesh: Mesh }[] = []
  private pots: Pile[] = []
  private button: Pile
  private hand = -1
  private last: Scene | null = null
  private size = { w: 1, h: 1 }
  private raf = 0
  private before = 0
  private slow = 0
  private scale = 1
  private quality: Q
  private pointer = { x: 0, y: 0 }
  private sway = { x: 0, y: 0 }
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches
  private tags = new Map<string, { el: HTMLElement; at: () => Vector3 | null; shift?: string }>()
  private gone = false
  private dealing = 0
  private dealHand = 0
  progress = 0
  onProgress: (k: number) => void = () => {}
  /** The device took the 3D picture away, for example because its memory ran out. */
  onLost: () => void = () => {}

  constructor(canvas: HTMLCanvasElement, opt: { phone: boolean; felt: Felt; four: boolean }) {
    this.quality = opt.phone ? 'low' : 'high'
    const gl = (this.gl = new WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance', stencil: false }))
    gl.toneMapping = NoToneMapping
    this.lens = new Lens(gl, { samples: 4, ao: true, blur: true })
    canvas.addEventListener('webglcontextlost', () => this.gone || this.onLost())
    gl.shadowMap.enabled = true
    gl.shadowMap.type = PCFShadowMap
    const pics = new TextureLoader()
    const { get } = textures(pics, BASE)
    this.table = new Table(get)
    this.table.setFelt(opt.felt)
    this.picture = (name) => get(name, true, false)
    this.four = opt.four
    this.deck = new Deck(this.picture(opt.four ? 'deck4' : 'deck'))
    this.chips = new Chips(true)
    this.lampLight = lamp(opt.phone ? 1024 : 2048)
    this.tray = new Tray(this.chips)
    this.world.add(this.table, this.chips, this.drinks, this.tray, this.lampLight, roomShell(get(opt.phone ? 'room-s' : 'room', false, false)))
    this.button = this.chips.pile('button', 0, 0, ON)
    this.button.cols = [[0]]
    this.button.dealer = true
    this.button.size = 1.15
    this.button.hidden = true
    // The pack the dealer holds.
    const back = this.deck.make(null)
    const s = 1.25
    this.pack = new Mesh(new BoxGeometry(CARD_W * s, 0.0155, CARD_H * s), new MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.7 }))
    back.scale.setScalar(s)
    back.position.y = 0.0081
    this.pack.add(back)
    this.pack.castShadow = true
    this.pack.visible = false
    this.world.add(this.pack)
  }

  /* ---------- Loading ---------- */

  async load() {
    let done = 0
    const step = <T,>(p: Promise<T>) => p.then((v) => (this.onProgress((this.progress = ++done / 4)), v))
    const env = new HDRLoader().loadAsync(`${BASE}/light.hdr`).then((t) => {
      t.mapping = EquirectangularReflectionMapping
      const pm = new PMREMGenerator(this.gl)
      this.world.environment = pm.fromEquirectangular(t).texture
      this.world.environmentIntensity = 0.72
      this.world.environmentRotation.y = Math.PI / 2
      t.dispose()
      pm.dispose()
    })
    const motion = fetch(`${BASE}/motion.bin`)
      .then((r) => r.arrayBuffer())
      .then((b) => void (this.motion = readMotion(b)))
    void this.loader.loadAsync(`${BASE}/chair.glb`).then((g) => {
      const one = g.scene.getObjectByProperty('isMesh', true) as Mesh
      if (!one || this.gone) return
      one.updateWorldMatrix(true, false)
      const shape = one.geometry.clone().applyMatrix4(one.matrixWorld)
      this.seats = new InstancedMesh(shape, one.material, 10)
      this.seats.castShadow = false
      this.seats.receiveShadow = true
      this.seats.frustumCulled = false
      this.world.add(this.seats)
      this.placeChairs()
    }, () => {})
    await Promise.all([step(env), step(motion)])
    this.dealer = await step(this.body(DEALER, 'm'))
    if (this.gone) return
    this.world.add(this.dealer.root)
    this.dealer.onEnd = () => (Math.random() < 0.5 ? 'm_neutral' : 'm_neutral2')
    this.dealer.play('m_neutral')
    Object.assign(this.dealer.mood, { smile: 0.42, brow: 0.22 })
    this.pack.visible = true
    this.seatDealer()
    this.holdPack(true)
    if (!this.still) this.shot_.rise = 1
    step(Promise.resolve())
    if (this.last) this.update(this.last)
    await this.lens.prepare(this.world, this.camera, this.world)
    this.awake = true
  }
  /** Nothing is drawn until everything needed for the first picture is there. */
  private awake = false
  private body(file: string, kind: 'm' | 'f') {
    let p = this.bodies.get(file)
    if (!p) {
      p = loadPerson(this.loader, `${BASE}/people${this.quality === 'high' ? '-hq' : ''}/${file}.glb`, this.motion, kind)
      this.bodies.set(file, p)
    }
    return p
  }

  /* ---------- Picture ---------- */

  resize(w: number, h: number) {
    if (!w || !h) return
    this.size = { w, h }
    // Sharp enough for any screen, but never more dots than a graphics card can fill smoothly.
    const most = Math.sqrt((this.quality === 'high' ? 2.5e6 : 1.3e6) / (w * h))
    this.gl.setPixelRatio(Math.min(devicePixelRatio, 2, most) * this.scale)
    this.gl.setSize(w, h, false)
    this.lens.resize(this.gl.domElement.width, this.gl.domElement.height)
    this.arrange()
  }
  setFelt(f: Felt) {
    this.table.setFelt(f)
  }
  private four = false
  /** Blue diamonds and green clubs, or the usual two colours. */
  setColours(four: boolean) {
    if (four === this.four) return
    this.four = four
    this.deck.setMap(this.picture(four ? 'deck4' : 'deck'))
  }
  point(x: number, y: number) {
    if (!this.still) this.pointer = { x, y }
  }
  start() {
    this.before = performance.now()
    const frame = (t: number) => {
      this.raf = requestAnimationFrame(frame)
      this.rest = this.quality === 'low' && !this.clock.busy
      if (this.rest && !this.skipped++) return
      this.skipped = 0
      const ms = Math.min(100, t - this.before)
      if (t - this.before > 1500) this.clock.finish()
      this.before = t
      this.watchSpeed(ms)
      this.frame(ms)
    }
    this.raf = requestAnimationFrame(frame)
  }
  /** Draws fewer pixels when a device cannot keep up, and gives up shadows last. */
  private watchSpeed(ms: number) {
    const long = this.rest ? 45 : 30
    this.slow = this.slow * 0.97 + (ms > long ? 1 : 0) * 0.03
    this.quick = ms < long * 0.62 ? this.quick + ms : Math.max(0, this.quick - ms * 6)
    if (this.quick > 7000 && this.scale < this.ceiling) {
      // It was only a short hiccup: get the sharpness back.
      this.quick = 0
      this.scale = Math.min(this.ceiling, this.scale / 0.85)
      this.resize(this.size.w, this.size.h)
      return
    }
    if (this.slow < 0.6 || this.clock.now < 4000) return
    this.slow = this.quick = 0
    // Too much twice at the same sharpness means it really is too much.
    if (this.scale === this.tried) this.ceiling = this.scale * 0.85
    this.tried = this.scale
    if (this.lens.use.blur && this.quality === 'low') this.lens.use.blur = false
    else if (this.scale > 0.7) {
      this.scale *= 0.85
      this.resize(this.size.w, this.size.h)
    } else if (this.lens.use.ao || this.lens.use.blur) this.lens.use = { ao: false, blur: false }
    else if (this.scale > 0.5) {
      this.scale *= 0.82
      this.resize(this.size.w, this.size.h)
    } else if (this.gl.shadowMap.autoUpdate) {
      // The last shadows stay where they are, which still looks better than none.
      this.gl.shadowMap.autoUpdate = false
      this.gl.shadowMap.needsUpdate = true
    }
  }
  /** On phones every second picture is left out while nothing but breathing is going on. It saves battery. */
  private rest = false
  private quick = 0
  private ceiling = 1
  private tried = 0
  private skipped = 0
  frame(ms: number) {
    const dt = ms / 1000
    this.clock.tick(ms)
    this.dealer?.update(dt)
    for (const g of this.guests.values()) {
      if (!g.body) continue
      g.body.update(dt)
      g.body.headSpot(aim).add(lift)
      g.crown.lerp(aim, Math.min(1, dt * 2.2))
    }
    this.keepApart(dt)
    this.carryPack()
    this.chips.redraw()
    this.moveCamera(dt)
    if (this.awake) this.lens.draw(this.world, this.camera, this.exposure, this.clock.now / 1000)
    this.placeTags()
  }

  /** Whoever leans into a neighbour sits up again until there is a hand's breadth between them. */
  private keepApart(dt: number) {
    const all = [...this.guests.values()].filter((g) => g.body && !this.isMe(g))
    const heads = all.map((g) => g.body!.headSpot(new Vector3()))
    const want = all.map(() => 0)
    for (let i = 0; i < all.length; i++)
      for (let k = i + 1; k < all.length; k++) {
        const gap = Math.hypot(heads[i].x - heads[k].x, heads[i].z - heads[k].z)
        const seats = Math.hypot(all[i].spot.x - all[k].spot.x, all[i].spot.z - all[k].spot.z)
        const need = Math.min(0.44, seats * 0.92)
        if (gap >= need) continue
        const off = (n: number) => Math.hypot(heads[n].x - all[n].spot.x, heads[n].z - all[n].spot.z)
        const push = Math.min(1, (need - gap) / 0.1)
        if (off(i) > off(k)) want[i] = Math.max(want[i], push)
        else want[k] = Math.max(want[k], push)
      }
    all.forEach((g, i) => {
      const b = g.body!
      b.upright = MathUtils.clamp(b.upright + (want[i] > 0 ? want[i] * dt * 2.4 : -dt * 0.22), 0, 1)
    })
  }

  /* ---------- The camera ---------- */

  /** Where the camera wants to be: `push` moves in on `at`, `rise` lifts it, `turn` looks towards it. */
  private wish = { push: 0, rise: 0, turn: 0, at: new Vector3(0, TOP, 0) }
  private shot_ = { push: 0, rise: 0, turn: 0, at: new Vector3(0, TOP, 0) }
  private moveCamera(dt: number) {
    const v = this.view
    const w = this.wish
    const n = this.shot_
    const k = 1 - Math.exp(-dt * (this.still ? 30 : 1.5))
    n.push += (w.push - n.push) * k
    n.rise += (w.rise - n.rise) * k
    n.turn += (w.turn - n.turn) * k
    n.at.lerp(w.at, k)
    this.sway.x += (this.pointer.x - this.sway.x) * Math.min(1, dt * 2.5)
    this.sway.y += (this.pointer.y - this.sway.y) * Math.min(1, dt * 2.5)
    const t = this.still ? 0 : this.clock.now / 1000
    const eye = this.camera.position.set(v.eye[0] + this.sway.x * 0.045 + Math.sin(t * 0.37) * 0.004, v.eye[1] - this.sway.y * 0.02 + Math.sin(t * 0.53) * 0.003 + n.rise * 0.5, v.eye[2] + n.rise * 0.55)
    aim.set(v.aim[0] + this.sway.x * 0.09, v.aim[1] - this.sway.y * 0.03, v.aim[2])
    eye.lerp(back.copy(n.at).setY(Math.max(n.at.y, eye.y - 0.45)), n.push)
    aim.lerp(n.at, n.turn)
    this.camera.lookAt(aim)
    const far = eye.z + v.b
    this.lens.focus = { from: far + 0.42, to: far + 2.1 }
  }
  /** Chooses the shot for this moment of the hand. */
  private direct() {
    const s = this.last
    const h = s?.table?.hand
    const w = this.wish
    w.rise = 0
    const won = s?.focus && (s.payouts.length || h?.status === 'done') ? this.guest(s.table!.seats[s.focus.winners[0]?.seat]?.pid) : null
    if (this.still || !h) Object.assign(w, { push: 0, turn: 0 })
    else if (won && !this.isMe(won)) {
      w.push = 0.06
      w.turn = 0.26
      w.at.set(won.spot.x * 0.85, TOP + 0.3, won.spot.z * 0.85)
    } else if (h.status === 'runout' || won) {
      w.push = won ? 0.06 : 0.12
      w.turn = 0.3
      w.at.set(0, TOP, this.view.boardZ - 0.06)
    } else Object.assign(w, { push: 0, turn: 0 })
  }
  dispose() {
    this.gone = true
    cancelAnimationFrame(this.raf)
    this.world.traverse((o) => {
      const m = o as Mesh
      if (m.isMesh) m.geometry.dispose()
    })
    this.lens.dispose()
    this.gl.dispose()
  }
  shot() {
    this.lens.resize(this.gl.domElement.width, this.gl.domElement.height)
    this.lens.draw(this.world, this.camera, this.exposure, 0)
    return this.gl.domElement.toDataURL('image/png')
  }
  get info() {
    return { ...this.gl.info.render, scale: this.scale }
  }

  /* ---------- Labels that follow things in the room ---------- */

  tag(key: string, el: HTMLElement | null, at: () => Vector3 | null, shift?: string) {
    if (el) this.tags.set(key, { el, at, shift })
    else this.tags.delete(key)
  }
  private placeTags() {
    const { w, h } = this.size
    const plates: { el: HTMLElement; x: number; y: number; w: number; h: number; shift: string; key: string }[] = []
    for (const [key, { el, at, shift = 'translate(-50%, -50%)' }] of this.tags) {
      const p = at()
      const s = p?.project(this.camera)
      if (!s || s.z > 1) {
        el.style.visibility = 'hidden'
        continue
      }
      el.style.visibility = 'visible'
      const half = el.offsetWidth / 2 + 4
      const x = MathUtils.clamp((s.x * 0.5 + 0.5) * w, half, w - half)
      const y = (0.5 - s.y * 0.5) * h
      if (key.startsWith('seat:') && shift.endsWith('-100%)')) plates.push({ el, x, y, w: el.offsetWidth, h: el.offsetHeight, shift, key })
      else el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${shift}`
    }
    // Plates that would cover each other move apart: the one further back goes up, or aside at the top.
    const top = h < 480 ? 44 : 54
    const faces: { x: number; y: number; r: number }[] = []
    for (const g of this.guests.values()) {
      if (!g.body || this.isMe(g)) continue
      const at = g.body.headSpot(new Vector3())
      at.y += 0.08
      const far = at.distanceTo(this.camera.position)
      at.project(this.camera)
      faces.push({ x: (at.x * 0.5 + 0.5) * w, y: (0.5 - at.y * 0.5) * h, r: ((0.115 / far) * h) / (2 * Math.tan((this.camera.fov * Math.PI) / 360)) })
    }
    const hits = (p: (typeof plates)[0], o: (typeof plates)[0]) => Math.abs(p.x - o.x) < (p.w + o.w) / 2 + 3 && p.y > o.y - o.h - 3 && p.y - p.h < o.y + 3
    plates.sort((a, b) => (Math.abs(b.y - a.y) > 14 ? b.y - a.y : a.x - b.x))
    plates.forEach((p, i) => {
      const before = plates.slice(0, i)
      for (const f of faces) if (Math.abs(p.x - f.x) < p.w / 2 + f.r * 0.8 && p.y > f.y - f.r && p.y - p.h < f.y + f.r) p.y = Math.max(top + p.h, f.y - f.r - 4)
      const y0 = p.y
      for (let round = 0; round < 4; round++) for (const o of before) if (hits(p, o)) p.y = o.y - o.h - 3
      if (p.y - p.h < top) {
        p.y = Math.max(y0, top + p.h)
        const way = p.x < w / 2 ? 1 : -1
        for (let round = 0; round < 4; round++) for (const o of before) if (hits(p, o)) p.x = o.x + way * ((p.w + o.w) / 2 + 4)
      }
      const was = this.risen.get(p.key) ?? { x: p.x, y: p.y }
      was.x += (p.x - was.x) * 0.14
      was.y += (p.y - was.y) * 0.14
      this.risen.set(p.key, was)
      p.el.style.transform = `translate(${was.x.toFixed(1)}px, ${was.y.toFixed(1)}px) ${p.shift}`
    })
  }
  private risen = new Map<string, { x: number; y: number }>()
  /** Spots the labels ask for. */
  where(what: 'seat' | 'bet' | 'pot' | 'middle' | 'board' | 'stack' | 'head' | 'hole', id: string | number): Vector3 | null {
    if (what === 'pot') return new Vector3(this.potAt(Number(id)).x, TOP + 0.02, this.potAt(Number(id)).z)
    if (what === 'middle') return new Vector3(0, TOP, this.view.boardZ)
    if (what === 'board') return new Vector3(0, TOP, this.view.boardZ + CARD_H * this.view.board * 0.5)
    const seat = typeof id === 'number' ? this.spots[id] : this.guests.get(id)?.spot
    if (!seat) return null
    if (what === 'seat') return new Vector3(seat.x - seat.nx * 0.02, TOP + 0.17, seat.z - seat.nz * 0.02)
    if (what === 'bet') return new Vector3(seat.bet.x, TOP + 0.004, seat.bet.z + CHIP * 1.3)
    if (what === 'stack') return new Vector3(seat.stack.x, TOP, seat.stack.z + CHIP * 2)
    if (what === 'hole') return new Vector3(seat.cards.x, TOP + 0.05, seat.cards.z)
    const g = typeof id === 'string' ? this.guests.get(id) : null
    if (g?.body) return g.crown.clone()
    // A free chair.
    return new Vector3(seat.x - seat.nx * 0.3, TOP + 0.16, seat.z - seat.nz * 0.3)
  }

  /* ---------- Who sits where ---------- */

  private arrange() {
    const s = this.last
    const n = s?.table?.cfg.seats ?? 6
    const seated = s?.you?.seat != null
    const others = seated ? n - 1 : n
    const v = (this.view = viewFor(this.size.w / this.size.h, others))
    this.camera.fov = v.fov
    this.camera.aspect = this.size.w / this.size.h
    this.camera.updateProjectionMatrix()
    this.table.build(v, v.boardZ)
    this.tray.place(v)
    this.lampLight.position.y = v.lamp
    this.spots = places(v, n, seated)
    this.seatDealer()
    this.placeChairs()
    this.drinks.place(this.spots.filter((p, i) => !(seated && !i) && chance('drink', p.deg) > 0.34).map((p) => ({ x: p.x + p.nx * 0.185 + p.nz * 0.235, z: p.z + p.nz * 0.185 - p.nx * 0.235 })))
    for (const g of this.guests.values()) this.settleGuest(g)
    this.layBoard()
    this.layPots()
    this.moveButton(true)
  }
  private placeChairs() {
    const c = this.seats
    if (!c) return
    const m = new Matrix4()
    const q = new Quaternion()
    const up = new Vector3(0, 1, 0)
    const one = new Vector3(1, 1, 1)
    const mine = this.last?.you?.seat != null ? this.spots[0] : null
    const all = [...this.spots.filter((p) => p !== mine).map((p) => ({ x: p.x - p.nx * 0.2, z: p.z - p.nz * 0.2, yaw: Math.atan2(p.nx, p.nz) })), { x: 0, z: -this.view.b - 0.2, yaw: 0 }]
    c.count = all.length
    all.forEach((p, i) => c.setMatrixAt(i, m.compose(new Vector3(p.x, 0, p.z), q.setFromAxisAngle(up, p.yaw), one)))
    c.instanceMatrix.needsUpdate = true
  }
  private spotOf(seat: number): Place {
    const n = this.last?.table?.cfg.seats ?? 6
    return this.spots[(seat - (this.last?.you?.seat ?? 0) + n) % n]
  }
  private seatDealer() {
    if (!this.dealer) return
    this.dealer.root.position.set(0, 0.07, -this.view.b - 0.04)
    this.dealer.look = this.calmLook()
  }
  /** Puts someone's chair, chips and cards where they belong now. */
  private settleGuest(g: Guest) {
    const seat = this.last?.table?.seats.find((x) => x?.pid === g.pid)
    if (seat) g.spot = this.spotOf(seat.seat)
    const p = g.spot
    if (g.body) {
      const back = (g.kind === 'm' ? 0.12 : -0.01) + this.view.back * Math.min(1, Math.abs(p.nx) * 1.4)
      // You sit a little further back than the others, so only your forearms reach into the picture.
      const me = this.isMe(g)
      g.body.root.position.set(p.x - p.nx * (me ? back + 0.24 : back), me ? -0.09 : -0.014, p.z - p.nz * (me ? back + 0.24 : back))
      g.body.root.rotation.y = Math.atan2(p.nx, p.nz)
    }
    const yaw = Math.atan2(p.nx, p.nz)
    g.stack.at.set(p.stack.x, ON, p.stack.z)
    g.stack.yaw = yaw
    g.bet.at.set(p.bet.x, ON, p.bet.z)
    g.bet.yaw = yaw
    g.hole.forEach((m, i) => this.restCard(g, m, i))
    this.chips.dirty = true
  }
  private restCard(g: Guest, m: Mesh, i: number) {
    const me = this.isMe(g)
    const open = !!(m.userData.card && !me)
    const h = this.holePose(g, i, open)
    m.position.copy(h.at)
    m.rotation.copy(h.rot)
    m.scale.setScalar(h.size)
  }
  private isMe(g: Guest) {
    return g.pid === this.last?.you?.pid && this.last?.you?.seat != null
  }
  private holePose(g: Guest, i: number, open: boolean) {
    const p = g.spot
    const o = new Mesh()
    o.rotation.order = 'YXZ'
    if (this.isMe(g)) {
      // Your own cards: close, fanned like cards in a hand, both corners easy to read.
      const size = this.view.board * 1.12
      o.rotation.order = 'YXZ'
      o.position.set(p.cards.x + (i ? 0.052 : -0.034), TOP + 0.05 + i * 0.006, p.cards.z + 0.03 + i * 0.008)
      o.rotation.set(MathUtils.degToRad(52), 0, 0)
      const fan = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), MathUtils.degToRad(i ? -11 : 7))
      o.quaternion.multiply(fan)
      return { at: o.position, rot: o.rotation, size }
    }
    const yaw = Math.atan2(p.nx, p.nz) + Math.PI
    const size = this.view.seatCard * (open ? 1.18 : 1)
    const rx = -p.nz
    const rz = p.nx
    const side = (i ? 1 : -1) * CARD_W * size * (open ? 0.54 : 0.3)
    if (open) {
      // Shown cards turn towards you and lie side by side.
      const y = MathUtils.lerp(MathUtils.euclideanModulo(yaw + Math.PI, Math.PI * 2) - Math.PI, 0, 0.82)
      o.position.set(p.cards.x + p.nx * 0.07 + Math.cos(y) * side, ON + 0.001 + i * 0.0006, p.cards.z + p.nz * 0.07 - Math.sin(y) * side)
      o.rotation.set(0, y, 0)
      return { at: o.position, rot: o.rotation, size }
    }
    o.position.set(p.cards.x + rx * side, ON + 0.0006 + i * 0.0007, p.cards.z + rz * side)
    o.rotation.set(0, yaw + (chance(g.pid, i, this.hand) - 0.5) * 0.26 + (i ? -0.07 : 0.07), 0)
    return { at: o.position, rot: o.rotation, size }
  }

  private seatPeople(seats: (SeatView | null)[]) {
    const here = new Set(seats.flatMap((s) => (s ? [s.pid] : [])))
    for (const [pid, g] of this.guests)
      if (!here.has(pid)) {
        if (g.body) this.world.remove(g.body.root)
        g.hole.forEach((m) => this.world.remove(m))
        this.chips.drop(g.stack)
        this.chips.drop(g.bet)
        this.guests.delete(pid)
      }
    const used = new Set([...this.guests.values()].map((g) => g.file))
    for (const s of seats) {
      if (!s || this.guests.has(s.pid)) continue
      const all = Object.values(BODY)
      let b = BODY[s.avatar as Avatar] ?? all[0]
      if (used.has(b.file)) b = all.find((x) => !used.has(x.file)) ?? b
      used.add(b.file)
      const spot = this.spotOf(s.seat)
      const g: Guest = {
        pid: s.pid,
        file: b.file,
        kind: b.kind,
        spot,
        body: null,
        turn: 0,
        hole: [],
        stack: this.chips.pile(`${s.pid}s`, spot.stack.x, spot.stack.z, ON),
        bet: this.chips.pile(`${s.pid}b`, spot.bet.x, spot.bet.z, ON),
        worth: -1,
        crown: new Vector3(spot.x, 1.45, spot.z),
      }
      g.bet.loose = 0.25
      g.stack.size = s.pid === this.last?.you?.pid ? 1.5 : 1.18
      g.bet.size = 1.18
      this.guests.set(s.pid, g)
      this.settleGuest(g)
      if (this.motion) void this.bring(g)
    }
  }
  private async bring(g: Guest) {
    const body = await this.body(g.file, g.kind).catch(() => null)
    if (!body || this.gone || this.guests.get(g.pid) !== g || g.body) return
    g.body = body
    const k = g.kind
    if (this.isMe(g)) {
      armsOnly(body)
      body.elbows = 0.3
      body.onEnd = () => `${k}_neutral`
      body.play(`${k}_neutral`, 0.01)
      for (const side of ['L', 'R'] as const) Object.assign(body.hands[side], this.restPose(g, side), { weight: 1 })
    } else {
      // At a full table nobody sprawls, or elbows would end up in the neighbour.
      const full = this.guests.size > 5
      const calm = full ? ['neutral', 'neutral2', 'neutral', 'neutral2', 'think'] : ['neutral', 'neutral2', 'relaxed', 'neutral', 'think', 'wait']
      const small = ['look', 'face', 'roll', 'look']
      body.onEnd = () => `${k}_${Math.random() < 0.26 ? small[Math.floor(Math.random() * small.length)] : calm[Math.floor(Math.random() * calm.length)]}`
      body.play(`${k}_${calm[Math.floor(chance(g.pid, 'a') * calm.length)]}`, 0.01, chance(g.pid, 'b') * 0.6)
    }
    this.settleGuest(g)
    await this.lens.prepare(body.root, this.camera, this.world).catch(() => {})
    if (this.gone || this.guests.get(g.pid) !== g) return
    this.settleGuest(g)
    this.world.add(body.root)
    this.lookRound()
  }

  /** Where your own hands lie when they have nothing to do: one by the chips, one by the cards. */
  private restPose(g: Guest, side: Side) {
    const p = g.spot
    const x = side === 'L' ? -0.21 : 0.235
    return { at: new Vector3(p.x + x, TOP + 0.02, p.z - 0.165), yaw: Math.PI + (side === 'L' ? -0.42 : 0.42), pitch: 0, roll: 0, grip: 0.12 }
  }
  /** After a gesture other people go back to their own movement and your hands return to the table. */
  private settle(g: Guest, side: Side, ms: number): Promise<void> {
    if (!g.body) return Promise.resolve()
    if (!this.isMe(g)) return this.letGo(g.body, side, ms)
    // Both of your hands go home, also one that an overtaken gesture left behind.
    const body = g.body
    return Promise.all(
      (['L', 'R'] as const).map((k) => {
        const r = this.restPose(g, k)
        return k === side || body.hands[k].at.distanceTo(r.at) > 0.02 ? this.hand_(body, k, r.at, ms, { yaw: r.yaw, grip: r.grip, lift: 0.04 }) : null
      }),
    ).then(() => {})
  }

  /* ---------- What is true now ---------- */

  update(s: Scene) {
    const old = this.last
    this.last = s
    const t = s.table
    if (!t) return
    if (!old?.table || old.table.cfg.seats !== t.cfg.seats || old.you?.seat !== s.you?.seat || !this.spots.length) this.arrange()
    this.seatPeople(t.seats)
    if (this.motion) for (const g of this.guests.values()) if (!g.body) void this.bring(g)

    const h = t.hand
    if ((h?.no ?? -1) !== this.hand) {
      this.clearTable()
      this.hand = h?.no ?? -1
      this.moveButton(false)
    }
    this.syncCards(s, old)
    this.syncChips(s, old)
    this.syncBoard(s)
    this.syncPots(s, old)
    this.lookRound()
    this.moods(s)
    this.direct()
  }

  private guest(pid: string | undefined) {
    return pid ? this.guests.get(pid) : undefined
  }

  private syncCards(s: Scene, old: Scene | null) {
    const t = s.table!
    if (!t.hand || !s.dealt) return
    const fresh = this.dealHand !== t.hand.no
    if (fresh) {
      this.dealHand = t.hand.no
      const order = s.dealing ?? t.seats.flatMap((x) => (x?.inHand ? [x.seat] : []))
      for (const seat of order) {
        const g = this.guest(t.seats[seat]?.pid)
        if (!g) continue
        const mine = this.isMe(g) ? s.you?.cards : null
        const cards = t.seats[seat]!.cards ?? mine
        for (const i of [0, 1]) {
          const m = this.deck.make(cards?.[i] ?? null)
          m.userData.card = cards?.[i] ?? null
          this.world.add(m)
          g.hole.push(m)
          this.restCard(g, m, i)
        }
        if (!s.dealing && (t.seats[seat]!.folded || t.seats[seat]!.mucked)) this.dropCards(g)
      }
      if (s.dealing) void this.dealRound(order)
      return
    }
    for (const x of t.seats) {
      const g = this.guest(x?.pid)
      if (!x || !g) continue
      const was = old?.table?.seats[x.seat]
      const gone = x.folded || (x.mucked && !x.cards)
      if (gone && g.hole.length && !(this.isMe(g) && x.mucked)) void this.foldCards(g, !!was && !was.folded)
      // Your own cards may arrive a moment later than the deal.
      const known = x.cards ?? (this.isMe(g) ? s.you?.cards : null)
      if (known && g.hole.length && g.hole[0].userData.card !== known[0]) {
        if (this.isMe(g)) g.hole.forEach((m, i) => this.setCard(m, known[i]))
        else void this.showCards(g, known)
      }
    }
  }
  private setCard(m: Mesh, c: Card) {
    m.userData.card = c
    this.deck.show(m, c)
  }

  private syncChips(s: Scene, old: Scene | null) {
    const t = s.table!
    for (const x of t.seats) {
      const g = this.guest(x?.pid)
      if (!x || !g) continue
      const was = old?.table?.seats[x.seat]
      const same = was?.pid === x.pid
      if (g.worth !== x.stack) {
        g.worth = x.stack
        this.chips.fill(g.stack, chipsFor(x.stack, x.stack >= t.cfg.bb * 20 ? 26 : 14, t.cfg.sb >= 25 ? 25 : t.cfg.sb >= 5 ? 5 : 1), 12, 6)
      }
      const before = same ? was.bet : 0
      if (x.bet !== before || (!old && x.bet)) {
        if (x.bet > before) {
          this.chips.fill(g.bet, chipsFor(x.bet, Math.min(9, 3 + Math.round(x.bet / t.cfg.bb)), 1), 8, 4)
          if (old && same) void this.pushChips(g, x.allIn)
        } else if (!s.payouts.length && !x.bet) this.chips.fill(g.bet, [], 8)
        else this.chips.fill(g.bet, chipsFor(x.bet, 5), 8, 4)
      }
      if (same && x.said === 'check' && was.said !== 'check') void this.knock(g)
    }
    if (s.gathering && !old?.gathering) void this.gather()
  }

  /* ---------- Hands ---------- */

  /** Moves a palm to a place in the room, lifting it a little on the way. */
  private async hand_(p: Person, side: Side, to: Vector3, ms: number, o: { yaw?: number; pitch?: number; roll?: number; grip?: number; lift?: number; ease?: (k: number) => number } = {}) {
    const r = p.hands[side]
    if (r.weight < 0.02) {
      p.palm(side, r.at)
      r.yaw = o.yaw ?? p.root.rotation.y
    }
    const from = r.at.clone()
    const f = { yaw: r.yaw, pitch: r.pitch, roll: r.roll, grip: r.grip, w: r.weight }
    // Always turn the short way round.
    const yaw = nearest(o.yaw ?? r.yaw, r.yaw)
    await this.clock.move(
      ms,
      (k) => {
        r.at.lerpVectors(from, to, k)
        r.at.y += Math.sin(Math.PI * k) * (o.lift ?? 0.05)
        r.yaw = f.yaw + (yaw - f.yaw) * k
        r.pitch = MathUtils.lerp(f.pitch, o.pitch ?? 0, k)
        r.roll = MathUtils.lerp(f.roll, o.roll ?? 0, k)
        r.grip = MathUtils.lerp(f.grip, o.grip ?? 0, k)
        r.weight = MathUtils.lerp(f.w, 1, Math.min(1, k * 1.6))
      },
      o.ease ?? smooth,
    )
  }
  private letGo(p: Person, side: Side, ms: number) {
    const r = p.hands[side]
    const w = r.weight
    return this.clock.move(ms, (k) => (r.weight = w * (1 - k)))
  }
  private leanTo(p: Person, lean: number, ms: number, twist = 0) {
    const a = p.lean
    const b = p.twist
    return this.clock.move(ms, (k) => {
      p.lean = MathUtils.lerp(a, lean, k)
      p.twist = MathUtils.lerp(b, twist, k)
    })
  }

  private async pushChips(g: Guest, all: boolean) {
    const p = g.spot
    const me = ++g.turn
    const from = new Vector3(p.stack.x, ON, p.stack.z)
    const to = new Vector3(p.bet.x, ON, p.bet.z)
    g.bet.at.copy(from).lerp(to, 0.12)
    g.bet.loose = 0.12
    this.chips.dirty = true
    const yaw = Math.atan2(p.nx, p.nz)
    const b = g.body
    const go = (ms: number, wait: number) =>
      this.clock.move(
        ms,
        (k) => {
          g.bet.at.lerpVectors(from, to, 0.12 + 0.88 * k)
          g.bet.loose = 0.12 + 0.35 * k
          this.chips.dirty = true
        },
        out,
        wait,
      )
    if (!b) return void (await go(360, 0))
    const behind = (v: Vector3) => v.clone().add(new Vector3(-p.nx * 0.075, 0.034, -p.nz * 0.075))
    // Your own chips are on your left, everybody else's on their right.
    const sides: Side[] = all ? (this.isMe(g) ? ['L', 'R'] : ['R', 'L']) : [this.isMe(g) ? 'L' : 'R']
    void this.leanTo(b, all ? 0.24 : 0.13, 260)
    const chips = go(330, 230)
    await Promise.all(sides.map((s, i) => this.hand_(b, s, behind(from).add(new Vector3((i ? 1 : 0) * p.nz * 0.12, 0, (i ? -1 : 0) * p.nx * 0.12)), 230, { yaw, pitch: 0.35, lift: 0.05 })))
    await Promise.all([chips, ...sides.map((s, i) => this.hand_(b, s, behind(to).add(new Vector3((i ? 1 : 0) * p.nz * 0.1, 0, (i ? -1 : 0) * p.nx * 0.1)), 330, { yaw, pitch: 0.3, lift: 0, ease: out }))])
    if (g.turn !== me) return
    void this.leanTo(b, 0, 620)
    await Promise.all(sides.map((s) => this.settle(g, s, 620)))
  }

  private async knock(g: Guest) {
    const b = g.body
    if (!b) return
    const p = g.spot
    const me = ++g.turn
    const yaw = Math.atan2(p.nx, p.nz)
    const mine = this.isMe(g)
    const at = (y: number) => (mine ? new Vector3(p.x + 0.23, TOP + y, p.z - 0.26) : new Vector3(p.x + p.nx * 0.27 + p.nz * 0.04, TOP + y, p.z + p.nz * 0.27 - p.nx * 0.04))
    await this.hand_(b, 'R', at(0.07), 190, { yaw, grip: 0.7, pitch: 0.25, lift: 0.03 })
    for (let i = 0; i < 2; i++) {
      await this.hand_(b, 'R', at(0.03), 75, { yaw, grip: 0.7, pitch: 0.3, lift: 0, ease: linear })
      await this.hand_(b, 'R', at(0.062), 85, { yaw, grip: 0.7, pitch: 0.2, lift: 0, ease: linear })
    }
    if (g.turn === me) await this.settle(g, 'R', 480)
  }

  private async foldCards(g: Guest, moving: boolean) {
    const cards = g.hole.splice(0)
    if (!moving) return cards.forEach((m) => this.world.remove(m))
    const p = g.spot
    const me = ++g.turn
    const yaw = Math.atan2(p.nx, p.nz)
    const mid = new Vector3(p.cards.x + p.nx * 0.2, ON, p.cards.z + p.nz * 0.2)
    const muck = new Vector3(-0.3, ON + 0.002, -this.view.b + RAIL + 0.13)
    const start = cards.map((m) => ({ at: m.position.clone(), turn: m.rotation.clone(), size: m.scale.x }))
    const slide = (a: number, b: number, ms: number, wait: number, ease = smooth) =>
      this.clock.move(
        ms,
        (k) =>
          cards.forEach((m, i) => {
            const u = a + (b - a) * k
            const off = new Vector3((i ? 1 : -1) * 0.014, i * 0.0008, i * 0.006)
            if (u <= 1) m.position.lerpVectors(start[i].at, mid.clone().add(off), u)
            else m.position.lerpVectors(mid.clone().add(off), muck.clone().add(off), u - 1)
            m.rotation.x = start[i].turn.x * Math.max(0, 1 - u * 1.4)
            m.rotation.z = this.isMe(g) ? Math.PI * Math.min(1, u * 1.2) : 0
            m.rotation.y = start[i].turn.y + u * (0.5 + i * 0.35)
            m.scale.setScalar(MathUtils.lerp(start[i].size, this.view.seatCard, Math.min(1, u)))
            if (u < 1 && this.isMe(g)) m.position.y += Math.sin(Math.PI * u) * 0.05
          }),
        ease,
        wait,
      )
    const b = g.body
    if (b) {
      void this.hand_(b, 'R', new Vector3(p.cards.x - p.nx * 0.02, TOP + 0.034, p.cards.z - p.nz * 0.02), 200, { yaw, pitch: 0.12 }).then(() => this.hand_(b, 'R', new Vector3(p.cards.x + p.nx * 0.17, TOP + 0.034, p.cards.z + p.nz * 0.17), 260, { yaw, pitch: 0.12, lift: 0, ease: out }))
    }
    await slide(0, 1, 270, b ? 200 : 0, out)
    if (b && g.turn === me) void this.settle(g, 'R', 520)
    await slide(1, 2, 420, 0, inOut)
    cards.forEach((m) => this.world.remove(m))
  }
  private dropCards(g: Guest) {
    g.hole.splice(0).forEach((m) => this.world.remove(m))
  }

  private async showCards(g: Guest, cards: readonly Card[]) {
    const b = g.body
    const p = g.spot
    const yaw = Math.atan2(p.nx, p.nz)
    const me = ++g.turn
    if (b) await this.hand_(b, 'R', new Vector3(p.cards.x, TOP + 0.036, p.cards.z), 170, { yaw, grip: 0.25 })
    g.hole.forEach((m, i) => {
      this.setCard(m, cards[i])
      const from = { at: m.position.clone(), y: m.rotation.y, size: m.scale.x }
      const to = this.holePose(g, i, true)
      void this.clock.move(
        380,
        (k) => {
          m.position.lerpVectors(from.at, to.at, k)
          m.position.y += Math.sin(Math.PI * k) * 0.055
          m.rotation.y = from.y + (nearest(to.rot.y, from.y) - from.y) * k
          m.rotation.z = Math.PI * (1 - k)
          m.scale.setScalar(MathUtils.lerp(from.size, to.size, k))
        },
        smooth,
        i * 60,
      )
    })
    if (b) {
      await this.hand_(b, 'R', new Vector3(p.cards.x + p.nx * 0.05, TOP + 0.09, p.cards.z + p.nz * 0.05), 260, { yaw, grip: 0.1 })
      if (g.turn === me) await this.settle(g, 'R', 500)
    }
  }

  /* ---------- The dealer ---------- */

  private packAt() {
    return new Vector3(0.17, TOP + 0.1, -this.view.b + RAIL + 0.12)
  }
  private holdPack(now = false) {
    const d = this.dealer
    if (!d) return
    const l = d.hands.L
    const to = this.packAt()
    if (now) {
      l.at.copy(to)
      l.yaw = -0.85
      l.roll = 2.35
      l.pitch = -0.1
      l.grip = 0.42
      l.weight = 1
      const r = d.hands.R
      r.at.set(-0.27, TOP + 0.02, -this.view.b + RAIL + 0.21)
      r.yaw = 0.62
      r.weight = 1
      d.lean = 0.21
    }
  }
  /** When nothing needs his hands the dealer looks up at the players. */
  private calmLook() {
    const h = this.last?.table?.hand
    const act = h?.toAct != null ? this.guest(this.last!.table!.seats[h.toAct]?.pid) : null
    if (act && !this.isMe(act)) return act.body?.headSpot(new Vector3()) ?? new Vector3(act.spot.x, 1.2, act.spot.z)
    return new Vector3(0, 1.2, this.view.b + 0.5)
  }
  private restRight(ms: number) {
    const d = this.dealer!
    d.look = this.calmLook()
    void this.leanTo(d, 0.21, ms)
    return this.hand_(d, 'R', new Vector3(-0.27, TOP + 0.02, -this.view.b + RAIL + 0.21), ms, { yaw: 0.62 })
  }
  private carryPack() {
    const d = this.dealer
    if (!d) return
    d.palm('L', this.pack.position)
    this.pack.position.y += 0.022
    this.pack.rotation.set(0.1, d.hands.L.yaw + Math.PI / 2 - 0.3, 0.05)
  }

  private async dealRound(order: number[]) {
    const id = ++this.dealing
    const d = this.dealer
    const gap = PACE.dealCard
    const n = order.length
    const start = this.packAt()
    start.y += 0.018
    const seats = this.last!.table!.seats
    for (let k = 0; k < 2; k++)
      order.forEach((seat, i) => {
        const g = this.guest(seats[seat]?.pid)
        const m = g?.hole[k]
        if (!g || !m) return
        const wait = (k * n + i) * gap
        const to = this.holePose(g, k, false)
        const mine = this.isMe(g)
        const flat = new Vector3(g.spot.cards.x + (k ? 0.03 : -0.03), ON + 0.001 + k * 0.001, g.spot.cards.z + g.spot.nz * 0.1)
        const end = mine ? flat : to.at
        m.visible = false
        const spin = to.rot.y - (0.9 + chance(seat, k, this.hand) * 0.5)
        const face = m.userData.card as Card | null
        if (mine) m.rotation.set(0, 0, Math.PI)
        void this.clock
          .move(
            330,
            (q) => {
              m.visible = true
              m.position.lerpVectors(start, end, q)
              m.position.y = MathUtils.lerp(start.y, end.y, Math.min(1, q * 1.5)) + Math.sin(Math.PI * q) * 0.012
              m.scale.setScalar(MathUtils.lerp(1.25, to.size, q))
              m.rotation.set(0, mine ? MathUtils.lerp(-1.1, 0, q) : MathUtils.lerp(spin, to.rot.y, q), mine ? Math.PI : 0)
            },
            out,
            wait + gap * 0.4,
          )
          .then(() => {
            if (!mine || this.dealing !== id) return
            // Pick your card up and turn it over.
            const at = m.position.clone()
            void this.clock.move(430, (q) => {
              m.position.lerpVectors(at, to.at, q)
              m.position.y += Math.sin(Math.PI * q) * 0.05
              m.rotation.set(to.rot.x * q, to.rot.y * q, Math.PI * (1 - q))
            }, smooth, 60)
          })
        void face
        if (!d) return
        const way = new Vector3(g.spot.cards.x - start.x, 0, g.spot.cards.z - start.z).normalize()
        const yaw = Math.atan2(way.x, way.z)
        void this.clock.move(1, () => {
          if (this.dealing !== id) return
          d.look = new Vector3(g.spot.x, TOP + 0.3, g.spot.z)
          const tip = start.clone().addScaledVector(way, 0.24)
          tip.y = TOP + 0.062
          void this.hand_(d, 'R', tip, gap * 0.52, { yaw: yaw * 0.7, pitch: 0.2, lift: 0.01, ease: out }).then(() => {
            if (this.dealing === id) void this.hand_(d, 'R', start.clone().add(new Vector3(-0.03, 0.03, 0.03)), gap * 0.44, { yaw: -0.2, pitch: 0.25, lift: 0.012 })
          })
        }, linear, wait)
      })
    if (d) {
      void this.leanTo(d, 0.19, 260)
      await this.clock.sleep(n * 2 * gap + 60)
      if (this.dealing !== id) return
      d.look = this.calmLook()
      await this.restRight(420)
    }
  }

  private boardPose(i: number) {
    const size = this.view.board
    const step = CARD_W * size * 1.075
    return { x: (i - 2) * step, z: this.view.boardZ, size }
  }
  private layBoard() {
    this.boardCards.forEach(({ mesh }, i) => {
      const p = this.boardPose(i)
      mesh.position.set(p.x, ON + 0.0006, p.z)
      mesh.rotation.set(0, (chance(this.hand, i) - 0.5) * 0.05, 0)
      mesh.scale.setScalar(p.size)
    })
  }
  private syncBoard(s: Scene) {
    const board = s.table?.hand?.board ?? []
    const have = this.boardCards.length
    if (board.length > have) {
      const live = this.last?.table?.hand?.status !== undefined && s.seen < board.length
      const add = board.slice(have).map((card) => ({ card, mesh: this.deck.make(card) }))
      this.boardCards.push(...add)
      add.forEach((x) => this.world.add(x.mesh))
      this.layBoard()
      if (live) void this.dealBoard(add.map((x) => x.mesh), have)
    }
    // The five cards of the winning hand stay bright and rise a little.
    const done = s.table?.hand?.status === 'done' || s.payouts.length > 0
    const best = done ? (s.focus?.best ?? null) : null
    const mark = (m: Mesh, c: Card | null) => {
      m.material = !best || !c ? this.deck.paper : best.includes(c) ? this.deck.glow : this.deck.dim
    }
    for (const { card, mesh } of this.boardCards) {
      mark(mesh, card)
      const up = best?.includes(card) ? 0.012 : 0
      if (this.clock.busy === false || up) mesh.position.z = this.view.boardZ - up
    }
    for (const g of this.guests.values()) {
      const won = s.focus?.winners.some((w) => this.guest(s.table!.seats[w.seat]?.pid) === g)
      g.hole.forEach((m) => mark(m, won ? (m.userData.card as Card | null) : null))
    }
  }
  private async dealBoard(meshes: Mesh[], first: number) {
    const id = ++this.dealing
    const d = this.dealer
    const start = this.packAt()
    start.y += 0.018
    const gap = meshes.length > 1 ? 190 : 0
    if (d) {
      d.look = new Vector3(0, TOP, this.view.boardZ)
      void this.leanTo(d, 0.42, 320)
    }
    meshes.forEach((m, i) => {
      const p = this.boardPose(first + i)
      const yaw = m.rotation.y
      const end = new Vector3(p.x, ON + 0.0006, p.z)
      m.visible = false
      m.rotation.z = Math.PI
      void this.clock
        .move(
          380,
          (k) => {
            m.visible = true
            m.position.lerpVectors(start, end, k)
            m.position.y = MathUtils.lerp(start.y, end.y + 0.01, k) + Math.sin(Math.PI * k) * 0.03
            m.rotation.set(0, MathUtils.lerp(-0.9, yaw, k), Math.PI)
            m.scale.setScalar(MathUtils.lerp(1.25, p.size, k))
          },
          inOut,
          180 + i * gap,
        )
        .then(() =>
          this.clock.move(330, (k) => {
            m.position.set(end.x, end.y + Math.sin(Math.PI * k) * CARD_W * p.size * 0.52, end.z)
            m.rotation.z = Math.PI * (1 - k)
          }),
        )
      if (!d) return
      // The hand travels with the card as far as an arm can reach; the card glides on from there.
      const near = end.clone()
      near.z = Math.min(end.z - 0.02, -this.view.b + 0.7)
      near.y = TOP + 0.05
      void this.clock.move(1, () => {
        if (this.dealing !== id) return
        void this.hand_(d, 'R', near, 360, { yaw: 0.1 + end.x * 0.4, pitch: 0.16, lift: 0.03, ease: inOut })
      }, linear, 180 + i * gap)
    })
    if (!d) return
    await this.clock.sleep(180 + gap * (meshes.length - 1) + 760)
    if (this.dealing !== id) return
    await this.restRight(460)
  }

  /* ---------- The middle ---------- */

  private potAt(i: number) {
    const n = Math.max(1, this.pots.length)
    return { x: (i - (n - 1) / 2) * 0.24, z: this.view.boardZ - CARD_H * this.view.board * 0.5 - 0.1 }
  }
  private layPots() {
    this.pots.forEach((p, i) => {
      const at = this.potAt(i)
      p.at.set(at.x, ON, at.z)
    })
    this.chips.dirty = true
  }
  private syncPots(s: Scene, old: Scene | null) {
    const t = s.table!
    const pots = (t.hand?.pots ?? []).filter((p) => p.amount > 0)
    if (s.payouts.length && s.payouts !== old?.payouts) this.pay(s)
    if (s.payouts.length) return
    while (this.pots.length > pots.length) this.chips.drop(this.pots.pop()!)
    while (this.pots.length < pots.length) {
      const p = this.chips.pile(`pot${this.pots.length}`, 0, 0, ON, 0.2)
      p.loose = 0.35
      this.pots.push(p)
    }
    this.layPots()
    pots.forEach((p, i) => {
      const pile = this.pots[i]
      const key = `${p.amount}`
      if (pile.seed.endsWith(key)) return
      pile.seed = `pot${i}:${key}`
      this.chips.fill(pile, chipsFor(p.amount, Math.min(24, 5 + Math.round(p.amount / t.cfg.bb / 1.5))), 7, 6)
    })
  }
  private async gather() {
    const mid = this.potAt(0)
    const d = this.dealer
    const going = [...this.guests.values()].filter((g) => g.bet.cols.length)
    const from = going.map((g) => g.bet.at.clone())
    if (d && going.length) {
      const near = new Vector3(mid.x - 0.12, TOP + 0.04, Math.min(mid.z, -this.view.b + 0.55))
      void this.leanTo(d, 0.34, 300)
      void this.hand_(d, 'R', near, 320, { yaw: 0.5, pitch: 0.1, lift: 0.05 }).then(() => this.restRight(480))
    }
    await this.clock.move(
      PACE.collect * 0.8,
      (k) => {
        going.forEach((g, i) => g.bet.at.lerpVectors(from[i], new Vector3(mid.x + (from[i].x > mid.x ? 0.05 : -0.05), ON, mid.z), k))
        this.chips.dirty = true
      },
      inOut,
    )
    for (const g of going) {
      this.chips.fill(g.bet, [], 1)
      g.bet.at.set(g.spot.bet.x, ON, g.spot.bet.z)
    }
  }
  private pay(s: Scene) {
    const t = s.table!
    const out_ = s.payouts
    const pot = this.potAt(0)
    const d = this.dealer
    out_.forEach((x) => {
      const g = this.guest(t.seats[x.seat]?.pid)
      if (!g) return
      const start = x.from === 'bet' ? new Vector3(g.spot.bet.x, ON, g.spot.bet.z) : new Vector3(pot.x, ON, pot.z)
      const pile = this.chips.pile(`pay${x.id}`, start.x, start.z, ON, 0.2)
      this.chips.fill(pile, chipsFor(x.amount, Math.min(24, 6 + Math.round(x.amount / t.cfg.bb / 1.5))), 7, 6)
      pile.loose = 0.4
      const end = new Vector3(g.spot.stack.x + g.spot.nx * 0.09, ON, g.spot.stack.z + g.spot.nz * 0.09)
      void this.clock
        .move(
          620,
          (k) => {
            pile.at.lerpVectors(start, end, k)
            this.chips.dirty = true
          },
          inOut,
          x.from === 'pot' ? 160 : 0,
        )
        .then(() => this.clock.sleep(260))
        .then(() => this.chips.drop(pile))
      if (d && x.from === 'pot' && x === out_[0]) {
        const way = end.clone().sub(start).normalize()
        const push = start.clone().addScaledVector(way, -0.09)
        push.y = TOP + 0.04
        push.z = Math.min(push.z, -this.view.b + 0.6)
        void this.leanTo(d, 0.34, 240)
        d.look = new Vector3(g.spot.x, TOP + 0.35, g.spot.z)
        void this.hand_(d, 'R', push, 180, { yaw: Math.atan2(way.x, way.z) * 0.6, lift: 0.04 })
          .then(() => this.hand_(d, 'R', push.clone().addScaledVector(way, 0.2), 340, { yaw: Math.atan2(way.x, way.z) * 0.6, lift: 0, ease: out }))
          .then(() => this.restRight(520))
      }
    })
    for (const p of this.pots.splice(0)) this.chips.drop(p)
  }

  private moveButton(now: boolean) {
    const h = this.last?.table?.hand
    if (!h) {
      this.button.hidden = true
      this.chips.dirty = true
      return
    }
    const to = this.spotOf(h.button).button
    const end = new Vector3(to.x, ON, to.z)
    const start = this.button.at.clone()
    const first = this.button.hidden
    this.button.hidden = false
    this.button.yaw = 0
    if (now || first) {
      this.button.at.copy(end)
      this.chips.dirty = true
      return
    }
    void this.clock.move(620, (k) => {
      this.button.at.lerpVectors(start, end, k)
      this.chips.dirty = true
    }, inOut)
  }

  /** Between hands the old cards go back to the dealer. */
  private clearTable() {
    const old = [...this.boardCards.splice(0).map((x) => x.mesh), ...[...this.guests.values()].flatMap((g) => g.hole.splice(0))]
    this.dealing++
    const to = this.packAt()
    old.forEach((m, i) => {
      const from = m.position.clone()
      const r = m.rotation.clone()
      void this.clock
        .move(
          360,
          (k) => {
            m.position.lerpVectors(from, to, k)
            m.position.y += Math.sin(Math.PI * k) * 0.03
            m.rotation.set(r.x * (1 - k), r.y, r.z + (Math.PI - r.z) * Math.min(1, k * 1.6))
          },
          inOut,
          i * 14,
        )
        .then(() => this.world.remove(m))
    })
    for (const p of this.pots.splice(0)) this.chips.drop(p)
    for (const g of this.guests.values()) {
      this.chips.fill(g.bet, [], 1)
      g.bet.at.set(g.spot.bet.x, ON, g.spot.bet.z)
    }
  }

  /* ---------- Faces ---------- */

  private lookRound() {
    const s = this.last
    const h = s?.table?.hand
    const act = h?.toAct != null ? s!.table!.seats[h.toAct] : null
    if (this.dealer && !this.clock.busy) this.dealer.look = this.calmLook()
    const eye = new Vector3(0, this.view.eye[1] - 0.12, this.view.eye[2] - 0.1)
    for (const g of this.guests.values()) {
      const b = g.body
      if (!b) continue
      if (act && act.pid === g.pid) b.look = h!.board.length && chance(g.pid, h!.turn) > 0.45 ? new Vector3(0, TOP, this.view.boardZ) : new Vector3(g.spot.cards.x, TOP, g.spot.cards.z)
      else if (act) {
        const o = this.guest(act.pid)
        b.look = !o || this.isMe(o) ? eye : o.body ? o.body.headSpot(new Vector3()) : new Vector3(o.spot.x, 1.2, o.spot.z)
        if (chance(g.pid, h!.turn, 'x') > 0.72) b.look = null
      } else if (s?.focus && (s.payouts.length || h?.status === 'done') && s.focus.winners.length) {
        // Everyone wants to see what won.
        const w = this.guest(s.table!.seats[s.focus.winners[0].seat]?.pid)
        b.look = w === g ? new Vector3(0, TOP, this.view.boardZ) : w ? new Vector3(w.spot.cards.x, TOP + 0.03, w.spot.cards.z) : null
      } else if (s?.payouts.length || h?.status === 'runout') b.look = new Vector3(0, TOP, this.view.boardZ)
      else b.look = null
    }
  }
  private moods(s: Scene) {
    const t = s.table!
    const win = t.hand?.status === 'done' || s.payouts.length ? new Set(t.hand?.awards.flatMap((a) => a.winners.map((w) => t.seats[w.seat]?.pid)) ?? []) : null
    for (const x of t.seats) {
      const g = this.guest(x?.pid)
      if (!x || !g?.body) continue
      const m = g.body.mood
      const acting = t.hand?.toAct === x.seat
      m.smile = win?.has(x.pid) ? 1 : 0
      m.frown = win && !win.has(x.pid) && x.inHand && !x.folded ? 0.8 : 0
      g.body.slump = win && !win.has(x.pid) && x.inHand && !x.folded ? 1 : 0
      m.brow = acting ? -0.35 : x.allIn && !win ? 0.5 : 0
      m.talk = s.talk[x.pid] ? 1 : 0
    }
  }
}

/** The same direction written so that turning towards it takes the short way round. */
function nearest(a: number, from: number) {
  const t = Math.PI * 2
  return a + Math.round((from - a) / t) * t
}
