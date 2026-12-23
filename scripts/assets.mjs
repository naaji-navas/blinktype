// Keep the runtime same-origin. Install the model once at build time.
import { mkdir, readdir, readFile, copyFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const base = new URL('../public/vision/', import.meta.url)
const wasm = new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url)
await mkdir(base, { recursive: true })
for (const name of await readdir(wasm)) {
  if (/\.(js|wasm)$/.test(name)) await copyFile(new URL(name, wasm), new URL(name, base))
}
const url =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
const path = new URL('face_landmarker.task', base)
const expected = '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff'
const valid = (bytes) => createHash('sha256').update(bytes).digest('hex') === expected
if (!valid(await readFile(path).catch(() => Buffer.alloc(0)))) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) })
  if (!response.ok) throw new Error('Face Landmarker download failed: ' + response.status)
  const data = Buffer.from(await response.arrayBuffer())
  if (!valid(data)) throw new Error('Unexpected model checksum. Check the pinned model release.')
  await writeFile(path, data)
}
