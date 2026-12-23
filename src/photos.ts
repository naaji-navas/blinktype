import { clamp, distance, manualPair, openness, type Eye, type Pair, type Point } from './geometry.ts'

export type Photo = { canvas: HTMLCanvasElement; eyes: Pair; manual: boolean; closed: boolean }
export function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

// The downloadable edition embeds these resources in its HTML. Only
// decompress the detector when the user selects photos.
async function embedded(id: string, mime: string) {
  const text = document.getElementById(id)?.textContent
  if (!text) return null
  const packed = Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0))
  const bytes = await new Response(
    new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer()
  return new Blob([bytes], { type: mime })
}

export async function demo(): Promise<Photo[]> {
  const image = new Image()
  const local = await embedded('offline-demo', 'image/png')
  image.src = local ? URL.createObjectURL(local) : new URL('demo.png', document.baseURI).href
  await image.decode()
  if (local) URL.revokeObjectURL(image.src)
  return [false, true].map((closed, i) => {
    const c = canvas(1536, 512)
    c.getContext('2d')!.drawImage(image, 0, -512 * i)
    // Measured corners of the generated diptych, in pixels of each panel.
    const pair = manualPair(
      { x: 574, y: closed ? 294 : 273 },
      { x: 1013, y: closed ? 296 : 278 },
      closed,
    )
    const adjust = (eye: Eye, top: number[], bottom: number[]) => {
      eye.upper.forEach((p, j) => {
        p.y = top[j]
      })
      eye.lower.forEach((p, j) => {
        p.y = bottom[j]
      })
    }
    if (!closed) {
      adjust(
        pair[0],
        [266, 244, 232, 226, 225, 229, 240, 259, 281],
        [266, 279, 286, 290, 291, 290, 288, 283, 281],
      )
      adjust(
        pair[1],
        [283, 261, 243, 234, 231, 234, 243, 257, 273],
        [283, 286, 290, 293, 296, 295, 291, 284, 273],
      )
    }
    return { canvas: c, eyes: pair, manual: false, closed }
  })
}

async function loadDetector() {
  const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
  const path = new URL('vision', document.baseURI).href
  const [loader, binary, model] = await Promise.all([
    embedded('offline-loader', 'application/javascript'),
    embedded('offline-wasm', 'application/wasm'),
    embedded('offline-model', 'application/octet-stream'),
  ])
  const files =
    loader && binary
      ? {
          wasmLoaderPath: URL.createObjectURL(loader),
          wasmBinaryPath: URL.createObjectURL(binary),
        }
      : await FilesetResolver.forVisionTasks(path)
  const baseOptions = model
    ? { modelAssetBuffer: new Uint8Array(await model.arrayBuffer()) }
    : { modelAssetPath: path + '/face_landmarker.task' }
  return FaceLandmarker.createFromOptions(files, {
    baseOptions,
    runningMode: 'IMAGE',
    numFaces: 2,
    minFaceDetectionConfidence: 0.45,
  })
}
let detector: ReturnType<typeof loadDetector> | undefined

// Both contours run from the viewer's left to right. Corners are more stable
// than pupils for registering different gaze directions or a closed eye.
export function landmarks(points: Point[], w: number, h: number): Pair {
  const pt = (i: number) => ({ x: points[i].x * w, y: points[i].y * h })
  function eye(top: number[], bottom: number[]): Eye {
    const upper = top.map(pt),
      lower = bottom.map(pt)
    const p = upper[0],
      q = upper[8]
    return { center: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, upper, lower }
  }
  return [
    eye([33, 246, 161, 160, 159, 158, 157, 173, 133], [33, 7, 163, 144, 145, 153, 154, 155, 133]),
    eye([362, 398, 384, 385, 386, 387, 388, 466, 263], [362, 382, 381, 380, 374, 373, 390, 249, 263]),
  ]
}

export async function readPhotos(files: File[]): Promise<Photo[]> {
  if (files.length < 2 || files.length > 3) throw Error('Choose two or three photos together.')
  if (files.some((f) => !/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > 20 * 1024 * 1024))
    throw Error('Choose JPG, PNG or WebP files up to 20 MB each.')
  detector ??= loadDetector()
  const model = await detector.catch(() => {
    detector = undefined
    return null
  })
  const photos: Photo[] = []
  for (const file of files) {
    const bitmap = await createImageBitmap(file).catch(() => {
      throw Error('A photo could not be decoded. Try another JPG, PNG or WebP.')
    })
    const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height))
    const c = canvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale))
    if (Math.min(c.width, c.height) < 80) {
      bitmap.close()
      throw Error('Choose a larger picture of the face.')
    }
    c.getContext('2d')!.drawImage(bitmap, 0, 0, c.width, c.height)
    bitmap.close()
    let pair: Pair | undefined
    try {
      const faces = model?.detect(c).faceLandmarks ?? []
      if (faces.length > 1) throw Error('More than one face. Crop each photo to the same person.')
      if (faces.length) pair = landmarks(faces[0], c.width, c.height)
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('More than')) throw err
    }
    if (pair && (distance(pair[0].center, pair[1].center) < 16 || pair[0].center.x >= pair[1].center.x))
      pair = undefined
    const closed = pair ? openness(pair) < 0.115 : photos.length === files.length - 1
    const y = c.height * clamp(c.width / c.height > 1.6 ? 0.5 : 0.42)
    const eyes = pair ?? manualPair({ x: c.width * 0.35, y }, { x: c.width * 0.65, y }, closed)
    photos.push({ canvas: c, eyes, manual: !pair, closed })
  }
  return photos
}
