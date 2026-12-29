import { Quaternion, Vector3 } from 'three'

/** Recorded movements of real people. Joint rotations are relative to the parent, so any body can play them. */
export interface Clip {
  name: string
  frames: number
  secs: number
  turns: Int16Array
  hips: Float32Array
}
export interface Motion {
  fps: number
  joints: string[]
  clips: Map<string, Clip>
}

export function readMotion(buf: ArrayBuffer): Motion {
  const size = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size))) as { fps: number; joints: string[]; clips: { name: string; frames: number; at: number }[] }
  const n = head.joints.length
  const clips = new Map<string, Clip>()
  for (const c of head.clips) {
    const from = 4 + size + c.at
    const bytes = c.frames * n * 8
    const pad = (4 - (bytes % 4)) % 4
    clips.set(c.name, {
      name: c.name,
      frames: c.frames,
      secs: (c.frames - 1) / head.fps,
      turns: new Int16Array(buf.slice(from, from + bytes)),
      hips: new Float32Array(buf.slice(from + bytes + pad, from + bytes + pad + c.frames * 12)),
    })
  }
  return { fps: head.fps, joints: head.joints, clips }
}

const a = new Quaternion()
const b = new Quaternion()
const p = new Vector3()

/** Mixes one moment of a clip into a pose. A share of 1 replaces what was there. */
export function mixIn(m: Motion, c: Clip, secs: number, turns: Quaternion[], hips: Vector3, share: number) {
  const n = m.joints.length
  const at = Math.min(c.frames - 1.001, Math.max(0, secs * m.fps))
  const i = Math.floor(at)
  const k = at - i
  const q = c.turns
  for (let j = 0; j < n; j++) {
    const o = (i * n + j) * 4
    const o2 = o + n * 4
    a.set(q[o], q[o + 1], q[o + 2], q[o + 3]).normalize()
    b.set(q[o2], q[o2 + 1], q[o2 + 2], q[o2 + 3]).normalize()
    a.slerp(b, k)
    if (share >= 1) turns[j].copy(a)
    else turns[j].slerp(a, share)
  }
  const h = c.hips
  p.set(h[i * 3] + (h[i * 3 + 3] - h[i * 3]) * k, h[i * 3 + 1] + (h[i * 3 + 4] - h[i * 3 + 1]) * k, h[i * 3 + 2] + (h[i * 3 + 5] - h[i * 3 + 2]) * k)
  if (share >= 1) hips.copy(p)
  else hips.lerp(p, share)
}
