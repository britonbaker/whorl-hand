// Make a baked hand about eight times smaller to download.
//   npm install meshoptimizer      (once, only for this tool)
//   node tools/pack-glb.mjs baked.glb small.glb
// The same points and triangles. The bend shapes are kept to about a hundredth of a millimeter.
// A packed file needs three's MeshoptDecoder; loadHand() sets it for you.
import {readFile, writeFile} from 'node:fs/promises'
import {MeshoptEncoder as E, MeshoptDecoder as D} from 'meshoptimizer'
await Promise.all([E.ready, D.ready])
const [src, out] = process.argv.slice(2)
if (!src || !out) throw Error('node tools/pack-glb.mjs baked.glb small.glb')
const file = await readFile(src), size = file.readUInt32LE(12)
const doc = JSON.parse(file.subarray(20, 20 + size).toString()), bin = file.subarray(28 + size)
if (doc.extensionsUsed?.includes('EXT_meshopt_compression')) throw Error('Already packed')
// What each stretch of the file holds decides how it is packed.
const kind = new Map(), mark = (view, k) => kind.set(view, k)
for (const mesh of doc.meshes) for (const p of mesh.primitives) {
  mark(doc.accessors[p.indices].bufferView, 'index')
  for (const [name, a] of Object.entries(p.attributes)) mark(doc.accessors[a].bufferView, name)
  for (const t of p.targets ?? []) for (const a of Object.values(t)) {
    const s = doc.accessors[a].sparse
    if (s) { mark(s.indices.bufferView, 'list'); mark(s.values.bufferView, 'shape') }
  }
}
const GRID = 65536 // steps in a meter: 0.015 mm
const parts = []; let at = 0, raw = 0
const put = bytes => { const start = at; parts.push(bytes); at += bytes.length; const pad = (4 - at % 4) % 4; if (pad) { parts.push(Buffer.alloc(pad)); at += pad } return start }
doc.bufferViews.forEach((v, i) => {
  const from = v.byteOffset ?? 0, bytes = new Uint8Array(bin.subarray(from, from + v.byteLength)), k = kind.get(i)
  const stride = {POSITION: 12, NORMAL: 12, TEXCOORD_0: 8, COLOR_0: 4, JOINTS_0: 4, WEIGHTS_0: 16, index: 4, list: 4, shape: 12}[k]
  const smooth = {shape: 16, NORMAL: 12, WEIGHTS_0: 12}[k]
  delete v.byteOffset
  if (!stride || v.byteStride || bytes.length % stride) { v.buffer = 0; v.byteOffset = put(Buffer.from(bytes)); return }
  const count = bytes.length / stride, mode = k === 'index' ? 'TRIANGLES' : k === 'list' ? 'INDICES' : 'ATTRIBUTES'
  let data = bytes, filter
  if (smooth) {
    filter = 'EXPONENTIAL'
    const v = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4)
    data = E.encodeFilterExp(k === 'shape' ? v.map(x => Math.round(x * GRID) / GRID) : v, count, stride, smooth, 'SharedComponent') }
  const packed = E.encodeGltfBuffer(data, count, stride, mode, 0), start = put(Buffer.from(packed))
  // Prove that it opens again before writing it.
  const back = new Uint8Array(bytes.length); D.decodeGltfBuffer(back, count, stride, packed, mode, filter)
  const a = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4), b = new Float32Array(back.buffer)
  if (smooth) { let off = 0; for (let q = 0; q < a.length; q++) off = Math.max(off, Math.abs(a[q] - b[q])); if (off > (k === 'shape' ? 3.2e-5 : 2e-3)) throw Error('Lost too much in ' + k + ': ' + off) }
  else if (mode !== 'TRIANGLES') { for (let q = 0; q < bytes.length; q++) if (back[q] !== bytes[q]) throw Error('Changed ' + k) }
  v.buffer = 1; v.byteOffset = raw
  v.extensions = {EXT_meshopt_compression: {buffer: 0, byteOffset: start, byteLength: packed.length, byteStride: stride, count, mode, ...(filter && {filter})}}
  raw += bytes.length + (4 - bytes.length % 4) % 4
})
doc.buffers = [{byteLength: at}, {byteLength: raw, extensions: {EXT_meshopt_compression: {fallback: true}}}]
doc.extensionsUsed = [...doc.extensionsUsed ?? [], 'EXT_meshopt_compression']; doc.extensionsRequired = [...doc.extensionsRequired ?? [], 'EXT_meshopt_compression']
let json = Buffer.from(JSON.stringify(doc)); json = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)])
const head = Buffer.alloc(20), mid = Buffer.alloc(8)
head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + at, 8); head.writeUInt32LE(json.length, 12); head.write('JSON', 16)
mid.writeUInt32LE(at, 0); mid.write('BIN\0', 4)
await writeFile(out, Buffer.concat([head, json, mid, ...parts]))
console.log(out, (file.length / 1e6).toFixed(1) + ' MB to ' + ((28 + json.length + at) / 1e6).toFixed(1) + ' MB')
