// Counts which parts of a head follow the eye joints.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
for (const f of process.argv.slice(2)) {
  const d = await io.read(f)
  const skin = d.getRoot().listSkins()[0]
  const names = skin.listJoints().map((j) => j.getName())
  for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0'), c = {}
    for (let i = 0; i < J.getCount(); i++) { const j = J.getElement(i, []), w = W.getElement(i, []); const k = w.indexOf(Math.max(...w)); const n = names[j[k]]; if (/Eye|UpperArm|Forearm|Hand/.test(n)) c[n] = (c[n] ?? 0) + 1 }
    console.log(f.split('/').pop(), m.getName(), J.getCount(), JSON.stringify(c))
  }
}
