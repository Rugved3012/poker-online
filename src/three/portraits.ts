import { Color, PerspectiveCamera, PointLight, Scene, SpotLight, Vector3, type Texture, type WebGLRenderer } from 'three'
import { BODY, type Body } from './cast'
import type { Lens } from './lens'
import type { Person } from './person'

/** Development only: photographs every character with the renderer of an open card room. */
export async function portraits(room: object, w = 480, h = 600): Promise<Record<string, string>> {
  const r = room as { gl: WebGLRenderer; world: { environment: Texture }; body: (f: string, k: 'm' | 'f') => Promise<Person>; bodies: Map<string, unknown>; lens: Lens; raf: number }
  cancelAnimationFrame(r.raf)
  const s = new Scene()
  s.background = new Color(0.085, 0.036, 0.017)
  s.environment = r.world.environment
  s.environmentIntensity = 0.9
  const key = new SpotLight(0xffe6cc, 9, 6, 0.7, 0.9, 1.7)
  key.position.set(-0.75, 2.05, 1.75)
  key.target.position.set(0, 1.2, 0)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.bias = -0.0005
  key.shadow.normalBias = 0.008
  key.shadow.radius = 14
  const rim = new SpotLight(0xffb268, 15, 6, 0.8, 0.8, 1.7)
  rim.position.set(1.3, 1.9, -1.3)
  rim.target = key.target
  const warm = new PointLight(0xff9a4a, 1.6, 3, 1.6)
  warm.position.set(-0.7, 1.35, -0.8)
  s.add(key, key.target, rim, warm)
  const cam = new PerspectiveCamera(24, w / h, 0.1, 10)
  // Your own body had everything but the arms removed, so all of them are loaded again.
  r.bodies.clear()
  r.lens.use = { ao: true, blur: false }
  r.gl.setPixelRatio(1)
  r.gl.setSize(w, h, false)
  const out: Record<string, string> = {}
  for (const [id, b] of Object.entries(BODY) as [string, Body][]) {
    const p = await r.body(b.file, b.kind)
    const old = p.root.parent
    p.root.position.set(0, 0, 0)
    p.root.rotation.y = 0.24
    p.play(`${b.kind}_neutral`, 0.01, 0.2)
    p.mood.smile = 0.75
    p.mood.brow = 0.2
    s.add(p.root)
    for (let i = 0; i < 60; i++) p.update(0.033)
    const head = p.headSpot(new Vector3())
    cam.position.set(head.x * 0.5 + 0.02, head.y + 0.07, head.z + 1.34)
    p.look = cam.position.clone()
    for (let i = 0; i < 60; i++) p.update(0.033)
    p.headSpot(head)
    cam.lookAt(head.x, head.y - 0.02, head.z)
    r.lens.resize(w, h)
    r.lens.draw(s, cam, 1.05, 0)
    r.lens.draw(s, cam, 1.05, 0)
    out[id] = r.gl.domElement.toDataURL('image/png')
    s.remove(p.root)
    old?.add(p.root)
  }
  return out
}
