import { prefs } from './prefs'

/**
 * Every sound is made from scratch in the browser: no files to load and nothing to license.
 * Chips are short groups of ringing tones, cards are shaped noise, the check is a knock on the table.
 */
export type Sound = 'card' | 'flip' | 'chip' | 'chips' | 'allin' | 'sweep' | 'check' | 'fold' | 'turn' | 'tick' | 'win' | 'say'

let ctx: AudioContext | null = null
let out: GainNode | null = null
const made = new Map<string, AudioBuffer>()
const VARIANTS = 4

const rand = (a: number, b: number) => a + Math.random() * (b - a)

function buffer(seconds: number, fill: (d: Float32Array, rate: number) => void): AudioBuffer {
  const rate = ctx!.sampleRate
  const b = ctx!.createBuffer(1, Math.ceil(seconds * rate), rate)
  fill(b.getChannelData(0), rate)
  return b
}

/** One clay chip touching another. */
function addChip(d: Float32Array, rate: number, at: number, loud: number) {
  const pitch = rand(0.9, 1.12)
  const from = Math.floor(at * rate)
  const parts = [1720, 2680, 3910, 5230, 7100].map((f, i) => ({ f: f * pitch * rand(0.98, 1.02), a: [0.9, 1, 0.7, 0.45, 0.25][i], t: [0.016, 0.012, 0.009, 0.007, 0.004][i] * rand(0.8, 1.3), p: rand(0, 6) }))
  for (let i = 0; i < rate * 0.07 && from + i < d.length; i++) {
    const t = i / rate
    let v = Math.random() * 2 - 1
    v *= Math.exp(-t / 0.0012) * 0.8
    for (const p of parts) v += Math.sin(2 * Math.PI * p.f * t + p.p) * p.a * Math.exp(-t / p.t)
    d[from + i] += v * loud * 0.26
  }
}

/** Noise shaped by two simple filters, for card and cloth sounds. */
function addNoise(d: Float32Array, rate: number, at: number, len: number, low: number, high: number, loud: number, shape: (x: number) => number) {
  const from = Math.floor(at * rate)
  const a = 1 - Math.exp((-2 * Math.PI * high) / rate)
  const b = 1 - Math.exp((-2 * Math.PI * low) / rate)
  let l = 0
  let h = 0
  for (let i = 0; i < len * rate && from + i < d.length; i++) {
    l += a * (Math.random() * 2 - 1 - l)
    h += b * (l - h)
    d[from + i] += (l - h) * loud * shape(i / (len * rate))
  }
}

/** A soft wooden bar, like a small marimba. */
function addNote(d: Float32Array, rate: number, at: number, freq: number, loud: number, ring = 0.32) {
  const from = Math.floor(at * rate)
  for (let i = 0; from + i < d.length; i++) {
    const t = i / rate
    const attack = Math.min(1, t / 0.004)
    d[from + i] +=
      attack * loud * (Math.sin(2 * Math.PI * freq * t) * Math.exp(-t / ring) + 0.22 * Math.sin(2 * Math.PI * freq * 3.93 * t) * Math.exp(-t / (ring * 0.22)))
  }
}

function addKnock(d: Float32Array, rate: number, at: number, loud: number) {
  const from = Math.floor(at * rate)
  for (let i = 0; i < rate * 0.16 && from + i < d.length; i++) {
    const t = i / rate
    const f = 105 + 70 * Math.exp(-t / 0.012)
    d[from + i] += loud * (Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.034) + (Math.random() * 2 - 1) * 0.25 * Math.exp(-t / 0.004))
  }
}

const bump = (x: number) => Math.sin(Math.PI * Math.min(1, x * 1.6 < 0.5 ? x * 1.6 : 0.5 + (x - 0.3125) * 0.727)) ** 1.5

const recipes: Record<Sound, () => AudioBuffer> = {
  card: () => buffer(0.14, (d, r) => addNoise(d, r, 0, 0.12, 1500, 6500, 0.45, bump)),
  flip: () =>
    buffer(0.16, (d, r) => {
      addNoise(d, r, 0, 0.07, 1800, 7000, 0.38, bump)
      addNoise(d, r, 0.055, 0.05, 700, 5200, 1.1, (x) => Math.exp(-x * 9))
    }),
  chip: () =>
    buffer(0.2, (d, r) => {
      addChip(d, r, 0, 1)
      addChip(d, r, rand(0.035, 0.06), 0.7)
    }),
  chips: () =>
    buffer(0.5, (d, r) => {
      let t = 0
      for (let i = 0; i < 6; i++) {
        addChip(d, r, t, rand(0.55, 1))
        t += rand(0.026, 0.06)
      }
    }),
  allin: () =>
    buffer(1.1, (d, r) => {
      addNoise(d, r, 0, 0.55, 300, 2600, 0.5, (x) => Math.sin(Math.PI * x))
      let t = 0
      for (let i = 0; i < 20; i++) {
        addChip(d, r, t, rand(0.4, 0.95))
        t += rand(0.018, 0.05)
      }
    }),
  sweep: () =>
    buffer(0.75, (d, r) => {
      addNoise(d, r, 0, 0.4, 400, 3200, 0.35, (x) => Math.sin(Math.PI * x))
      let t = 0.02
      for (let i = 0; i < 11; i++) {
        addChip(d, r, t, rand(0.3, 0.7))
        t += rand(0.02, 0.055)
      }
    }),
  check: () =>
    buffer(0.4, (d, r) => {
      addKnock(d, r, 0, 0.55)
      addKnock(d, r, rand(0.12, 0.145), 0.42)
    }),
  fold: () => buffer(0.24, (d, r) => addNoise(d, r, 0, 0.2, 900, 4200, 0.45, bump)),
  turn: () =>
    buffer(0.95, (d, r) => {
      addNote(d, r, 0, 587.3, 0.26)
      addNote(d, r, 0.11, 880, 0.24)
    }),
  tick: () => buffer(0.12, (d, r) => addNote(d, r, 0, 1250, 0.22, 0.022)),
  win: () =>
    buffer(2, (d, r) => {
      ;[440, 554.4, 659.3, 880].forEach((f, i) => addNote(d, r, i * 0.09, f, 0.17, 0.5))
      let t = 0.05
      for (let i = 0; i < 26; i++) {
        addChip(d, r, t, rand(0.25, 0.65))
        t += rand(0.02, 0.06)
      }
    }),
  say: () => buffer(0.2, (d, r) => addNote(d, r, 0, 740, 0.13, 0.05)),
}

/** Browsers allow sound only after a touch, click or key. */
function unlock() {
  if (!ctx) {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    ctx = new Ctx()
    out = ctx.createGain()
    const soft = ctx.createDynamicsCompressor()
    soft.threshold.value = -16
    soft.ratio.value = 4
    out.connect(soft).connect(ctx.destination)
  }
  if (ctx.state === 'suspended') void ctx.resume()
}
for (const e of ['pointerdown', 'keydown', 'touchend'] as const) addEventListener(e, unlock, { passive: true })

export function play(name: Sound, delayMs = 0, loud = 1) {
  const p = prefs()
  if (!p.sound || !ctx || !out || ctx.state !== 'running') return
  // In a hidden tab only the call to act is worth hearing.
  if (document.visibilityState === 'hidden' && name !== 'turn') return
  const key = `${name}${Math.floor(Math.random() * VARIANTS)}`
  let b = made.get(key)
  if (!b) made.set(key, (b = recipes[name]()))
  out.gain.value = p.volume
  const src = ctx.createBufferSource()
  src.buffer = b
  src.playbackRate.value = name === 'turn' || name === 'win' ? 1 : rand(0.95, 1.06)
  const g = ctx.createGain()
  g.gain.value = loud
  src.connect(g).connect(out)
  src.start(ctx.currentTime + delayMs / 1000)
}

export function buzz(pattern: number | number[]) {
  if (prefs().sound && matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(pattern)
}
