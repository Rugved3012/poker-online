import { Bone, BufferAttribute, DoubleSide, Group, MathUtils, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Quaternion, ShaderChunk, SkinnedMesh, Vector3 } from 'three'
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mixIn, type Clip, type Motion } from './motion'
import { TOP } from './places'

export type Side = 'L' | 'R'
const UP = new Vector3(0, 1, 0)
const v1 = new Vector3()
const v2 = new Vector3()
const v3 = new Vector3()
const S = new Vector3()
const E = new Vector3()
const W = new Vector3()
const T = new Vector3()
const dir = new Vector3()
const bend = new Vector3()
const q1 = new Quaternion()
const q2 = new Quaternion()
const q3 = new Quaternion()
const m1 = new Matrix4()

/** Turns a joint by an amount given in room directions. */
function turn(bone: Object3D, by: Quaternion) {
  bone.parent!.getWorldQuaternion(q3)
  // local' = parent^-1 * by * parent * local
  bone.quaternion.premultiply(q3).premultiply(by).premultiply(q3.invert())
  bone.updateMatrixWorld(true)
}
const spot = (o: Object3D, to: Vector3) => to.setFromMatrixPosition(o.matrixWorld)

/** Where a hand should be. `at` is the middle of the palm, `to` the way the fingers point. */
export interface Reach {
  at: Vector3
  /** Direction of the fingers on the table, as an angle round the vertical. */
  yaw: number
  /** 0 is flat on the table, positive lifts the wrist so the fingertips touch first. */
  pitch: number
  /** Turns the palm: 0 faces down, 180 faces up. */
  roll: number
  /** 0 leaves the arm to the recorded movement, 1 takes it over. */
  weight: number
  /** 0 flat, 1 closed fingers. */
  grip: number
}
const reach = (): Reach => ({ at: new Vector3(), yaw: 0, pitch: 0, roll: 0, weight: 0, grip: 0 })

interface Flat {
  /** Hand turned flat with the fingers pointing forwards. */
  hand: Quaternion
  fingers: Quaternion[]
}

export class Person {
  /** Stands on the floor and faces +z. */
  readonly root = new Group()
  readonly bones = new Map<string, Bone>()
  readonly hands: Record<Side, Reach> = { L: reach(), R: reach() }
  /** Someone or something to look at, in the room. */
  look: Vector3 | null = null
  /** How far the upper body leans over the table, in radians, and sideways. */
  lean = 0
  leanTo = 0
  twist = 0
  mood = { smile: 0, frown: 0, brow: 0, talk: 0 }
  private feel = { smile: 0, frown: 0, brow: 0, talk: 0, look: 0 }
  private lookAt = new Vector3(0, 1, 0)
  private joints: (Bone | undefined)[]
  private turns: Quaternion[]
  private hips = new Vector3()
  private now: { clip: Clip; at: number; share: number; speed: number }[] = []
  private faces: { mesh: SkinnedMesh; at: Record<string, number> }[] = []
  private blink = 0
  private nextBlink = 1 + Math.random() * 3
  private headForward = new Vector3()
  private fingers: Record<Side, number[]>
  private spine: number[]
  private flat: Record<Side, Flat>
  private seed = Math.random() * 100
  private eyes: { bone: Bone; rest: Quaternion; front: Vector3 }[] = []
  private glance = new Vector3()
  private nextGlance = 0
  /** Shoulders sink when a hand is lost. */
  slump = 0
  /** 1 sits straight whatever the recorded movement does. */
  upright = 0
  private straight: Quaternion[] = []
  /** How far the elbows point outwards when reaching. */
  elbows = 0.75
  private sink = 0
  onEnd: (() => string) | null = null

  constructor(
    readonly scene: Object3D,
    readonly motion: Motion,
    readonly kind: 'm' | 'f',
  ) {
    this.root.add(scene)
    scene.traverse((o) => {
      if ((o as Bone).isBone) this.bones.set(o.name, o as Bone)
      const mesh = o as SkinnedMesh
      if (mesh.isMesh) {
        mesh.frustumCulled = false
        // Loose strands would only throw hard black patches onto the hair below them.
        const solid = !/opacity|glasses/.test((mesh.material as MeshStandardMaterial).name)
        mesh.castShadow = solid
        mesh.receiveShadow = solid
        if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) this.faces.push({ mesh, at: mesh.morphTargetDictionary })
      }
    })
    const name = (j: string) => j.replaceAll(' ', '_')
    this.joints = motion.joints.map((j) => this.bones.get(name(j)))
    this.turns = this.joints.map((b) => b?.quaternion.clone() ?? new Quaternion())
    this.root.updateMatrixWorld(true)
    this.headForward.set(0, 0, 1).applyQuaternion(this.head.getWorldQuaternion(q1).invert())
    const list = (s: Side) => motion.joints.flatMap((j, i) => (j.startsWith(`Bip01 ${s} Finger`) ? [i] : []))
    this.fingers = { L: list('L'), R: list('R') }
    for (const n of ['LEye', 'REye']) {
      const bone = this.bone(n)
      if (bone) this.eyes.push({ bone, rest: bone.quaternion.clone(), front: new Vector3(0, 0, 1).applyQuaternion(bone.getWorldQuaternion(q1).invert()) })
    }
    this.spine = motion.joints.flatMap((j, i) => (/Pelvis|Spine|Neck|Clavicle/.test(j) ? [i] : []))
    this.flat = this.learnFlatHands()
    this.straight = this.spine.map((i) => this.turns[i].clone())
  }

  bone(name: string) {
    return this.bones.get(`Bip01_${name}`)!
  }
  get head() {
    return this.bone('Head')
  }
  headSpot(to: Vector3) {
    return spot(this.head, to)
  }
  palm(side: Side, to: Vector3) {
    spot(this.bone(`${side}_Hand`), to)
    return to.lerp(spot(this.bone(`${side}_Finger2`), v1), 0.9)
  }

  /** Reads what a relaxed hand on a table looks like out of the recordings. */
  private learnFlatHands(): Record<Side, Flat> {
    const c = this.motion.clips.get('m_neutral2')!
    mixIn(this.motion, c, 150 / this.motion.fps, this.turns, this.hips, 1)
    this.write()
    const get = (s: Side): Flat => {
      const hand = this.bone(`${s}_Hand`)
      const q = hand.getWorldQuaternion(new Quaternion())
      // Level the hand, then point its fingers forwards. What is left is "flat on the table".
      const along = spot(this.bone(`${s}_Finger2`), new Vector3()).sub(spot(hand, v1)).normalize()
      const across = spot(this.bone(`${s}_Finger4`), new Vector3()).sub(spot(this.bone(`${s}_Finger1`), v1)).normalize()
      const up = new Vector3().crossVectors(along, across).normalize()
      if (up.y < 0) up.negate()
      const side = new Vector3().crossVectors(up, along).normalize()
      m1.makeBasis(side, up, along)
      q.premultiply(new Quaternion().setFromRotationMatrix(m1).invert())
      return { hand: q, fingers: this.fingers[s].map((i) => this.turns[i].clone()) }
    }
    return { L: get('L'), R: get('R') }
  }

  /** Starts a recorded movement and blends over to it. */
  play(name: string, fade = 0.8, from = 0, speed = 1) {
    const clip = this.motion.clips.get(name)
    if (!clip) return
    this.now.push({ clip, at: from * clip.secs, share: this.now.length ? 0 : 1, speed })
    this.fade = Math.max(0.05, fade)
    if (this.now.length > 3) this.now.shift()
  }
  private fade = 0.8
  get playing() {
    return this.now.at(-1)?.clip.name.slice(2) ?? ''
  }

  private write() {
    this.joints.forEach((b, i) => b?.quaternion.copy(this.turns[i]))
    this.joints[0]?.position.copy(this.hips)
    this.root.updateMatrixWorld(true)
  }

  update(dt: number) {
    const top = this.now.at(-1)
    if (!top) return
    for (const c of this.now) c.at += dt * c.speed
    top.share = Math.min(1, top.share + dt / this.fade)
    if (top.share >= 1) this.now = [top]
    this.now.forEach((c, i) => mixIn(this.motion, c.clip, c.at, this.turns, this.hips, i ? MathUtils.smoothstep(c.share, 0, 1) : 1))
    if (top.share >= 1 && top.at > top.clip.secs - this.fade - 0.1) {
      const next = this.onEnd?.()
      if (next) this.play(next, 0.9)
      else top.at = 0
    }
    if (this.upright > 0.001) {
      const k = MathUtils.smoothstep(this.upright, 0, 1) * 0.92
      this.spine.forEach((i, n) => this.turns[i].slerp(this.straight[n], k))
    }
    for (const s of ['L', 'R'] as const) {
      const r = this.hands[s]
      if (r.weight > 0) this.fingers[s].forEach((i, k) => this.turns[i].slerp(this.flat[s].fingers[k], r.weight))
    }
    this.write()

    // Lean over the table from the hips up.
    this.sink += (this.slump - this.sink) * Math.min(1, dt * 1.6)
    const lean = this.lean + this.sink * 0.16
    if (lean || this.leanTo || this.twist) {
      this.root.getWorldQuaternion(q2)
      const right = v1.set(1, 0, 0).applyQuaternion(q2).clone()
      const fwd = v2.set(0, 0, 1).applyQuaternion(q2).clone()
      for (const [b, k] of [
        ['Spine', 0.45],
        ['Spine1', 0.35],
        ['Spine2', 0.2],
      ] as const) {
        const bone = this.bone(b)
        if (!bone) continue
        turn(bone, q1.setFromAxisAngle(right, lean * k))
        if (this.leanTo) turn(bone, q1.setFromAxisAngle(fwd, -this.leanTo * k))
        if (this.twist) turn(bone, q1.setFromAxisAngle(UP, this.twist * k))
      }
    }
    this.turnHead(dt)
    const hub = this.scene.userData.hub as Vector3
    spot(this.head, hub)
    hub.y += 0.07
    this.turnEyes(dt)
    for (const s of ['L', 'R'] as const) {
      this.clear(s)
      if (this.hands[s].weight > 0.001) this.place(s)
    }
    this.face(dt)
  }

  private turnHead(dt: number) {
    this.feel.look += ((this.look ? 1 : 0) - this.feel.look) * Math.min(1, dt * 3)
    if (this.look) this.lookAt.lerp(this.look, Math.min(1, dt * 4.5))
    if (this.feel.look < 0.02) return
    const head = this.head
    spot(head, v1)
    dir.copy(this.lookAt).sub(v1)
    dir.y -= 0.05
    dir.normalize()
    const now = v2.copy(this.headForward).applyQuaternion(head.getWorldQuaternion(q1)).normalize()
    // Nobody turns their head further than is comfortable; the eyes would do the rest.
    const body = v3.set(0, 0, 1).applyQuaternion(this.root.getWorldQuaternion(q1))
    const most = 1.05
    const angle = body.angleTo(dir)
    if (angle > most) dir.copy(body).lerp(dir, most / angle).normalize()
    q2.setFromUnitVectors(now, dir)
    const part = this.feel.look * 0.86
    const half = new Quaternion().slerp(q2, part * 0.45)
    turn(this.bone('Neck'), half)
    now.copy(this.headForward).applyQuaternion(head.getWorldQuaternion(q1)).normalize()
    q2.setFromUnitVectors(now, dir)
    turn(head, new Quaternion().slerp(q2, part * 0.8))
  }

  /** Eyes move first and never rest: small jumps round whatever holds the attention. */
  private turnEyes(dt: number) {
    this.nextGlance -= dt
    if (this.nextGlance < 0) {
      this.nextGlance = 0.35 + Math.random() * 1.7
      const wide = Math.random() < 0.2 ? 0.34 : 0.06
      this.glance.set((Math.random() - 0.5) * wide, (Math.random() - 0.5) * wide * 0.6, 0)
    }
    this.root.getWorldQuaternion(q2)
    const ahead = v3.copy(this.headForward).applyQuaternion(this.head.getWorldQuaternion(q1)).normalize()
    for (const e of this.eyes) {
      e.bone.quaternion.copy(e.rest)
      e.bone.updateMatrixWorld(true)
      spot(e.bone, v1)
      if (this.look) dir.copy(this.look).add(this.glance)
      else dir.copy(v1).addScaledVector(ahead, 1.4).add(bend.copy(this.glance).applyQuaternion(q2).multiplyScalar(2.2))
      dir.sub(v1).normalize()
      const angle = ahead.angleTo(dir)
      if (angle > 0.42) dir.lerpVectors(ahead, bend.copy(dir), 0.42 / angle).normalize()
      const now = v2.copy(e.front).applyQuaternion(e.bone.getWorldQuaternion(q1)).normalize()
      turn(e.bone, new Quaternion().setFromUnitVectors(now, dir))
    }
  }

  /** Keeps a resting hand on top of the table and not inside it. */
  private clear(s: Side) {
    const r = this.hands[s]
    if (r.weight > 0.5) return
    const low = TOP + 0.012
    const y = this.palm(s, v1).y
    if (y > low || y < low - 0.16) return
    const hand = this.bone(`${s}_Hand`)
    hand.getWorldQuaternion(q3)
    const keep = q3.clone()
    spot(this.bone(`${s}_UpperArm`), S)
    spot(this.bone(`${s}_Forearm`), E)
    spot(hand, W)
    T.copy(W)
    T.y += low - y
    turn(this.bone(`${s}_Forearm`), q1.setFromUnitVectors(v1.copy(W).sub(E).normalize(), v2.copy(T).sub(E).normalize()))
    hand.getWorldQuaternion(q1)
    turn(hand, keep.multiply(q1.invert()))
  }

  /** Bends one arm so the palm arrives where it should, in the direction it should. */
  private place(s: Side) {
    const r = this.hands[s]
    const w = r.weight
    const upper = this.bone(`${s}_UpperArm`)
    const fore = this.bone(`${s}_Forearm`)
    const hand = this.bone(`${s}_Hand`)
    // Wanted turn of the hand in the room.
    const want = new Quaternion().setFromAxisAngle(UP, r.yaw)
    want.multiply(q1.setFromAxisAngle(v1.set(1, 0, 0), r.pitch))
    want.multiply(q1.setFromAxisAngle(v1.set(0, 0, 1), s === 'R' ? r.roll : -r.roll))
    const back = v1.set(0, 0.028, -0.092).applyQuaternion(want)
    want.multiply(this.flat[s].hand)

    spot(upper, S)
    spot(fore, E)
    spot(hand, W)
    const l1 = S.distanceTo(E)
    const l2 = E.distanceTo(W)
    T.copy(r.at).add(back)
    T.lerpVectors(W, T, w)
    dir.copy(T).sub(S)
    const d = MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.995)
    dir.normalize()
    // Elbows hang down and a little outwards.
    this.root.getWorldQuaternion(q1)
    bend.set((s === 'R' ? -1 : 1) * this.elbows, -0.75, -0.35).applyQuaternion(q1)
    v2.copy(E).sub(S).normalize().multiplyScalar(1 - w).addScaledVector(bend, w)
    v2.addScaledVector(dir, -v2.dot(dir)).normalize()
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a))
    const elbow = v3.copy(S).addScaledVector(dir, a).addScaledVector(v2, h)
    turn(upper, q1.setFromUnitVectors(v1.copy(E).sub(S).normalize(), elbow.clone().sub(S).normalize()))
    spot(fore, E)
    spot(hand, W)
    T.copy(S).addScaledVector(dir, d)
    turn(fore, q1.setFromUnitVectors(v1.copy(W).sub(E).normalize(), v2.copy(T).sub(E).normalize()))
    hand.getWorldQuaternion(q1)
    q2.copy(q1).slerp(want, w)
    // Share the twist with the forearm, as real arms do, so the wrist does not look wrung out.
    turn(hand, q2.multiply(q1.invert()))
    if (r.grip) this.close(s, r.grip * w)
  }

  /** Curls the fingers round something. */
  private close(s: Side, k: number) {
    for (let f = 1; f <= 4; f++)
      for (const part of ['', '1', '2']) {
        const b = this.bone(`${s}_Finger${f}${part}`)
        if (b) {
          b.quaternion.multiply(q1.setFromAxisAngle(v1.set(0, 0, 1), -k * (part ? 0.75 : 0.5)))
          b.updateMatrixWorld(true)
        }
      }
  }

  private face(dt: number) {
    const f = this.feel
    const k = Math.min(1, dt * 5)
    f.smile += (this.mood.smile - f.smile) * k
    f.frown += (this.mood.frown - f.frown) * k
    f.brow += (this.mood.brow - f.brow) * k
    f.talk += (this.mood.talk - f.talk) * k
    this.seed += dt
    this.nextBlink -= dt
    if (this.nextBlink < 0) {
      this.nextBlink = Math.random() < 0.15 ? 0.25 : 1.8 + Math.random() * 4
      this.blink = 1
    }
    this.blink = Math.max(0, this.blink - dt * 6.5)
    const lid = Math.sin(Math.min(1, this.blink) * Math.PI)
    const t = this.seed
    const mouth = f.talk * Math.max(0, 0.32 + 0.34 * Math.sin(t * 17) + 0.22 * Math.sin(t * 29.3))
    const idle = 0.27 + 0.12 * Math.sin(t * 0.31)
    const v: Record<string, number> = {
      eyeBlinkLeft: lid,
      eyeBlinkRight: lid,
      jawOpen: mouth * 0.5,
      mouthFunnel: f.talk * 0.25 * Math.max(0, Math.sin(t * 11)),
      mouthSmileLeft: Math.min(1, f.smile * 0.85 + idle),
      mouthSmileRight: Math.min(1, f.smile * 0.8 + idle),
      mouthFrownLeft: f.frown * 0.6,
      mouthFrownRight: f.frown * 0.6,
      mouthPressLeft: f.frown * 0.35,
      mouthPressRight: f.frown * 0.35,
      browInnerUp: Math.max(0, f.brow) + f.frown * 0.25,
      browDownLeft: Math.max(0, -f.brow),
      browDownRight: Math.max(0, -f.brow),
      eyeSquintLeft: f.smile * 0.35,
      eyeSquintRight: f.smile * 0.35,
    }
    for (const { mesh, at } of this.faces) for (const n in v) if (n in at) mesh.morphTargetInfluences![at[n]] = v[n]
  }
}

/** Notes for every point of a head whether it belongs to an eyeball. */
function markEyes(mesh: SkinnedMesh) {
  const g = mesh.geometry
  const bones = mesh.skeleton.bones.map((b) => /_[LR]Eye$/.test(b.name))
  const i4 = g.attributes.skinIndex
  const w4 = g.attributes.skinWeight
  const eye = new Float32Array(i4.count)
  for (let i = 0; i < i4.count; i++) for (let k = 0; k < 4; k++) if (bones[i4.getComponent(i, k)]) eye[i] += w4.getComponent(i, k)
  g.setAttribute('eye', new BufferAttribute(eye, 1))
}

/** Skin, cloth and hair react to light in their own way. */
function dress(o: Object3D) {
  const hub = { value: new Vector3(0, 1.6, 0) }
  const extra: [Object3D, Object3D][] = []
  o.userData.hub = hub.value
  o.traverse((x) => {
    const mesh = x as Mesh
    if (!mesh.isMesh) return
    const m = mesh.material as MeshStandardMaterial
    m.metalness = 0
    m.envMapIntensity = 1
    if (m.map) m.map.anisotropy = 4
    if (m.name === 'head') {
      m.roughness = 1
      m.normalScale.set(1.05, 1.05)
      markEyes(mesh as SkinnedMesh)
      m.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float eye; varying float vEye;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEye = eye;')
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vEye;\nfloat skin = 1.0;')
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            float wet = smoothstep(0.4, 0.8, vEye);
            skin = 1.0 - wet;
            roughnessFactor = mix(clamp(roughnessFactor * 0.92, 0.36, 1.0), 0.07, wet);
            diffuseColor.rgb = mix(mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.84) * vec3(0.97, 1.0, 1.0), diffuseColor.rgb * 0.78, wet);`,
          )
          // Light seeps through skin: red travels furthest, so it wraps round the edge of every shadow.
          .replace(
            '#include <lights_physical_pars_fragment>',
            ShaderChunk.lights_physical_pars_fragment.replace(
              'vec3 irradiance = dotNL * directLight.color;',
              `vec3 irradiance = dotNL * directLight.color;
              vec3 seep = vec3(0.27, 0.12, 0.08) * skin;
              vec3 under = clamp((vec3(dot(geometryNormal, directLight.direction)) + seep) / ((1.0 + seep) * (1.0 + seep)), 0.0, 1.0) * directLight.color;`,
            ).replace('reflectedLight.directDiffuse += irradiance *', 'reflectedLight.directDiffuse += under *'),
          )
          .replace(
            '#include <lights_fragment_begin>',
            ShaderChunk.lights_fragment_begin.replace(
              /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( spotShadowMap[^;]*\)) : 1\.0;/,
              'if (directLight.visible && receiveShadow) { float lit = $1; directLight.color *= mix(1.0, 0.56, skin) * mix(vec3(lit), vec3(pow(lit, 0.78), pow(lit, 0.95), lit), skin); }',
            ),
          )
      }
    } else if (m.name === 'glasses') {
      m.roughness = 0.2
      m.transparent = true
      m.depthWrite = false
    } else if (m.name === 'opacity') {
      // Hair is made of thin sheets that face every way. Lit one by one they would look like black and
      // white scraps, so the whole head of hair is lit as one round volume. The firm parts are drawn
      // first and the soft tips over them.
      const hair = (soft: boolean) => {
        const h = new MeshPhysicalMaterial({ name: 'opacity', map: m.map, roughness: 0.6, specularIntensity: 0.3, alphaTest: soft ? 0.03 : 0.62, transparent: soft, depthWrite: !soft, side: DoubleSide })
        h.onBeforeCompile = (s) => {
          s.uniforms.hub = hub
          s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform vec3 hub;\nvoid main() {').replace(
            '#include <normal_fragment_begin>',
            `#include <normal_fragment_begin>
            normal = normalize(normalize(-vViewPosition - (viewMatrix * vec4(hub, 1.0)).xyz) + normal * 0.35);
            nonPerturbedNormal = normal;`,
          )
        }
        return h
      }
      const tips = new SkinnedMesh(mesh.geometry, hair(true))
      tips.bind((mesh as SkinnedMesh).skeleton, (mesh as SkinnedMesh).bindMatrix)
      tips.morphTargetInfluences = mesh.morphTargetInfluences
      tips.morphTargetDictionary = undefined
      tips.renderOrder = 2
      mesh.material = hair(false)
      extra.push([mesh, tips])
      m.dispose()
    } else m.roughness = m.roughnessMap ? 1 : 0.82
  })
  for (const [by, tips] of extra) by.parent!.add(tips)
}

/** For your own body: everything but the arms is taken away, so you look out over your own sleeves. */
export function armsOnly(p: Person) {
  p.scene.traverse((o) => {
    const mesh = o as SkinnedMesh
    if (!mesh.isMesh) return
    if ((mesh.material as MeshStandardMaterial).name !== 'body') {
      mesh.visible = false
      return
    }
    const g = mesh.geometry
    const arm = mesh.skeleton.bones.map((b) => (/_(Forearm|Hand|Finger)/.test(b.name) ? 1 : /_(UpperArm|Clavicle)/.test(b.name) ? 0.9 : 0))
    const i4 = g.attributes.skinIndex
    const w4 = g.attributes.skinWeight
    const part = (i: number) => [0, 1, 2, 3].reduce((n, k) => n + arm[i4.getComponent(i, k)] * w4.getComponent(i, k), 0)
    const idx = g.index!
    const keep: number[] = []
    for (let i = 0; i < idx.count; i += 3) {
      const t = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)]
      if (t.every((v) => part(v) > 0.55)) keep.push(...t)
    }
    g.setIndex(keep)
    const m = mesh.material as MeshStandardMaterial
    m.side = DoubleSide
    // They lie right in front of the eye, so they are kept a little darker than the rest.
    m.color.setScalar(0.62)
  })
}

export async function loadPerson(loader: GLTFLoader, url: string, motion: Motion, kind: 'm' | 'f'): Promise<Person> {
  const g = await loader.loadAsync(url)
  dress(g.scene)
  return new Person(g.scene, motion, kind)
}
