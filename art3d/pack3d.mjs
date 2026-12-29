// Turns the large exports in assets.local/out into small files the browser can load quickly.
// node art3d/pack3d.mjs [people] [room] [things]
import { NodeIO, PropertyType } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, meshopt, prune, resample, simplify, textureCompress, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import sharp from 'sharp'

const A = 'art3d/assets.local'
const OUT = 'public/3d'
mkdirSync(`${OUT}/people`, { recursive: true })
mkdirSync(`${OUT}/people-hq`, { recursive: true })
const want = process.argv.slice(2)
const doing = (k) => !want.length || want.includes(k)
await MeshoptEncoder.ready
await MeshoptDecoder.ready
await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
const kb = (f) => Math.round(statSync(f).size / 1000) + ' KB'

const SETS = [['people', 1024, 84], ['people-hq', 2048, 86]]
if (doing('people'))
  for (const [set, size, q] of SETS)
  for (const f of readdirSync(`${A}/out`).filter((f) => /^(Business|Male|Female)_.*\.glb$/.test(f))) {
    const doc = await io.read(`${A}/out/${f}`)
    const root = doc.getRoot()
    // Only faces need expressions, so clothes become a mesh of their own without them.
    for (const node of root.listNodes()) {
      const mesh = node.getMesh()
      if (!mesh) continue
      const parent = node.getParentNode()
      for (const p of mesh.listPrimitives()) {
        const name = p.getMaterial().getName().toLowerCase()
        const part = name.includes('head') ? 'head' : name.includes('body') ? 'body' : name.includes('glasses') ? 'glasses' : 'opacity'
        const m = doc.createMesh(part).addPrimitive(p)
        if (part === 'body') for (const t of p.listTargets()) p.removeTarget(t)
        else {
          m.setWeights(p.listTargets().map(() => 0)).setExtras(mesh.getExtras())
          for (const t of p.listTargets()) t.setAttribute('NORMAL', null)
        }
        // The export let some parts share a material, so each part gets its own here.
        const mat = p.getMaterial().clone().setName(part)
        p.setMaterial(mat)
        const own = (kind) => {
          const at = `${A}/skin/${f.slice(0, -4)}-${part}-${kind}.png`
          return existsSync(at) ? doc.createTexture(`${part}-${kind}`).setImage(readFileSync(at)).setMimeType('image/png') : null
        }
        const colour = own('color')
        if (colour) mat.setBaseColorTexture(colour).setAlphaMode('BLEND').setNormalTexture(null)
        const rough = own('rough')
        if (rough) mat.setMetallicRoughnessTexture(rough).setRoughnessFactor(1).setMetallicFactor(0)
        const n = doc.createNode(part).setMesh(m).setSkin(node.getSkin()).setMatrix(node.getMatrix())
        if (parent) parent.addChild(n)
        else root.listScenes()[0].addChild(n)
      }
      node.setMesh(null).dispose()
    }
    for (const m of root.listMaterials()) {
      m.getBaseColorTexture()?.setName(`${m.getName()}-color`)
      m.getNormalTexture()?.setName(`${m.getName()}-normal`)
    }
    await doc.transform(
      dedup(),
      prune({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE, PropertyType.MATERIAL, PropertyType.MESH], keepAttributes: false }),
      weld(),
      textureCompress({ encoder: sharp, targetFormat: 'webp', pattern: /head-color/, resize: [size, size], quality: q + 4 }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', pattern: /body-color/, resize: [size, size], quality: q }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', pattern: /(opacity|glasses)-color/, resize: [1024, 1024], quality: 84 }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', pattern: /-rough/, resize: [512, 512], quality: 78 }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', pattern: /head-normal/, resize: [size, size], quality: 82 }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', pattern: /-normal/, resize: [1024, 1024], quality: 82 }),
      meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 13 }),
    )
    const to = `${OUT}/${set}/${f}`
    await io.write(to, doc)
    console.log(set, f, kb(to))
  }

if (doing('room')) {
  // The render is far brighter than white in places. Its square root, scaled to four times white, fits a picture.
  const raw = await sharp(`${A}/out/room-coded.png`)
  await raw.clone().webp({ quality: 88 }).toFile(`${OUT}/room.webp`)
  await raw.clone().resize(3072).webp({ quality: 84 }).toFile(`${OUT}/room-s.webp`)
  copyFileSync(`${A}/out/light.hdr`, `${OUT}/light.hdr`)
  copyFileSync(`${A}/out/motion.bin`, `${OUT}/motion.bin`)
  await sharp('art3d/felt/emblem.png').resize(1536).webp({ quality: 84 }).toFile(`${OUT}/emblem.webp`)
  console.log('room', kb(`${OUT}/room.webp`), kb(`${OUT}/room-s.webp`), kb(`${OUT}/emblem.webp`))
}

if (doing('things')) {
  const tex = (name, kind, to, size, q = 80, f = (s) => s) => f(sharp(`${A}/ph/tex/${name}_${kind}.jpg`).resize(size, size)).webp({ quality: q }).toFile(`${OUT}/${to}.webp`)
  await tex('brown_leather', 'diff', 'leather', 1024)
  await tex('brown_leather', 'nor', 'leather-n', 1024, 84)
  await tex('brown_leather', 'rough', 'leather-r', 512)
  await tex('velour_velvet', 'diff', 'cloth', 1024, 82, (s) => s.greyscale().normalise())
  await tex('velour_velvet', 'nor', 'cloth-n', 1024, 84)
  await tex('dark_wood', 'diff', 'wood', 1024)
  await tex('dark_wood', 'nor', 'wood-n', 512, 84)
  const doc = await io.read(`${A}/out/chair.glb`)
  await doc.transform(
    dedup(),
    prune(),
    resample(),
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.22, error: 0.004 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 80 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  )
  await io.write(`${OUT}/chair.glb`, doc)
  for (const f of readdirSync(OUT)) if (f.includes('.')) console.log(f, kb(`${OUT}/${f}`))
}
