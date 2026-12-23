import { baseline, clamp, ease, height, openness, registration, width, type Point } from './geometry.ts'
import { canvas, type Photo } from './photos.ts'

export type RenderFrame = {
  levels: Int16Array
  cols: number
  rows: number
  changed: number
  index: number
  from: string
  to: string
  shut: number
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const backgrounds = '#090908'
const alphabet = [' . .·,.', '.,:;~!', '!|/i+*=', 'tx1j?<r', 'su2ankz', 'ohm3b69', 'KROQ8DX', 'MW#@%&B']
export const colors = {
  Honey: [255, 215, 150],
  Silver: [218, 229, 244],
  Mint: [132, 247, 195],
  Coral: [255, 143, 133],
}
export type Color = keyof typeof colors

function line(points: Point[], x: number) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    if (b.x >= x) return mix(a.y, b.y, clamp((x - a.x) / Math.max(0.01, b.x - a.x)))
  }
  return points[points.length - 1].y
}

function sample(photo: Photo) {
  const { a, b, e, f, map } = registration(photo.eyes)
  const w = width * 2,
    h = height * 2
  const ctx = canvas(w, h).getContext('2d')!
  ctx.setTransform(a * 2, b * 2, -b * 2, a * 2, e * 2, f * 2)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(photo.canvas, 0, 0)
  const rgb = ctx.getImageData(0, 0, w, h).data
  const light = Float32Array.from(
    { length: w * h },
    (_, i) => 0.3 * rgb[4 * i] + 0.59 * rgb[4 * i + 1] + 0.11 * rgb[4 * i + 2],
  )
  const values = light.filter((_, i) => rgb[4 * i + 3] > 128).sort()
  if (values.length < w * h * 0.25) throw Error('Move the markers onto the eyes and try again.')
  // Stretch each photo independently. Subtract a neighborhood mean so the
  // pupil and lashes survive uneven lighting without flattening the nose.
  const low = values[Math.floor(values.length * 0.035)],
    high = values[Math.floor(values.length * 0.98)]
  const range = Math.max(24, high - low)
  const stride = w + 1,
    sums = new Float64Array(stride * (h + 1))
  for (let y = 0; y < h; y++) {
    let total = 0
    for (let x = 0; x < w; x++) {
      total += light[y * w + x]
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + total
    }
  }
  // Ease the darker side towards the brighter exposure. Use broad regions
  // so the same correction applies to the iris and its surrounding skin.
  function exposure(x: number) {
    const l = x - 60,
      r = x + 60,
      t = 24,
      b = 136
    return (
      (sums[b * stride + r] - sums[t * stride + r] - sums[b * stride + l] + sums[t * stride + l]) /
      ((r - l) * (b - t))
    )
  }
  const difference = clamp((exposure(100) - exposure(300)) / range, -0.25, 0.25)
  const texture = light.map((v, i) => {
    const x = i % w,
      y = Math.floor(i / w)
    const l = Math.max(0, x - 21),
      r = Math.min(w, x + 22),
      t = Math.max(0, y - 21),
      b = Math.min(h, y + 22)
    const mean =
      (sums[b * stride + r] - sums[t * stride + r] - sums[b * stride + l] + sums[t * stride + l]) /
      ((r - l) * (b - t))
    const boost = Math.max(0, difference * (x < w / 2 ? -1 : 1)) * 0.6 * ease(Math.abs(x - w / 2) / 72)
    return clamp(0.045 + (0.86 * (v - low)) / range + (0.64 * (v - mean)) / range + boost)
  })
  function at(x: number, y: number) {
    const u = clamp(x * 2 - 0.5, 0, w - 1.001),
      v = clamp(y * 2 - 0.5, 0, h - 1.001)
    const col = Math.floor(u),
      row = Math.floor(v),
      i = row * w + col
    return mix(
      mix(texture[i], texture[i + 1], u - col),
      mix(texture[i + w], texture[i + w + 1], u - col),
      v - row,
    )
  }
  const eyes = photo.eyes.map((eye) => {
    const upper = eye.upper.map(map),
      lower = eye.lower.map(map)
    const left = upper[0].x,
      span = Math.max(1, upper[8].x - left)
    return (x: number) => {
      const t = (x - left) / span
      const top = line(upper, x),
        bottom = Math.max(top, line(lower, x))
      return { t, top, bottom, seam: mix(top, bottom, 0.5), left, span }
    }
  })
  return { at, eyes, closed: photo.closed }
}

// Atlas of tiny text tiles. Redrawing only changed cells keeps the lettering
// still between frames and gives the terminal actual before/after characters.
function atlas(color: Color) {
  const sheet = canvas(32 * 10, 48 * 12),
    ctx = sheet.getContext('2d')!
  const names: string[] = []
  ctx.font = 'bold 14px "Courier New", monospace'
  ctx.textAlign = 'center'
  ctx.lineWidth = 0.45
  const [r, g, b] = colors[color]
  for (let level = 0; level < 48; level++) {
    const v = level / 47,
      chars = alphabet[Math.floor(level / 6)]
    const red = mix(r, 255, v ** 3),
      green = mix(g * 0.62, Math.min(255, g + 30), v),
      blue = mix(b * 0.42, Math.min(255, b + 55), v)
    ctx.fillStyle = backgrounds
    ctx.fillRect(0, 12 * level, sheet.width, 12)
    ctx.fillStyle = ctx.strokeStyle = 'rgba(' + [red, green, blue, 0.12 + 0.88 * v].join(',') + ')'
    for (let k = 0; k < 32; k++) {
      const ch = chars[k % chars.length]
      names.push(ch)
      ctx.fillText(ch, k * 10 + 5, 12 * level + 10)
      ctx.strokeText(ch, k * 10 + 5, 12 * level + 10)
    }
  }
  return { sheet, names }
}

export function portrait(target: HTMLCanvasElement, shots: Photo[], columns: number, color: Color) {
  const ordered = shots
    .slice()
    .sort((a, b) => Number(a.closed) - Number(b.closed) || openness(b.eyes) - openness(a.eyes))
  if (ordered[0].closed) throw Error('Choose at least one photo with open eyes.')
  const [open, ...others] = ordered.map(sample)
  const shut = others.filter((p) => p.closed)
  const lids = shut.length ? shut : others
  const rows = Math.round(columns / 3),
    size = width / columns
  target.width = columns * 10
  target.height = rows * 12
  const ctx = target.getContext('2d', { alpha: false })!
  const { sheet, names } = atlas(color)
  const prev = new Int16Array(columns * rows).fill(-1)
  const tracks = Array.from({ length: columns }, (_, col) => {
    const x = (col + 0.5) * size,
      side = x < width / 2 ? 0 : 1
    const { t, top, bottom } = open.eyes[side](x)
    const edge = ease(Math.min(t, 1 - t) * 11)
    const seam = mix(top, bottom, 0.9)
    // Register each lash line separately to handle changes of perspective.
    const refs = lids.map((p) => {
      const contour = p.eyes[side]
      const { left, span } = contour(x)
      const u = left + span * t,
        ref = contour(u)
      return { at: p.at, x: u, y: p.closed ? ref.seam : ref.top - 2.5 }
    })
    return { x, top, bottom, seam, edge, refs }
  })
  const cells = Array.from({ length: columns * rows }, (_, i) => {
    const col = i % columns,
      row = Math.floor(i / columns)
    const { x, top, edge } = tracks[col]
    const y = ((row + 0.5) * height) / rows
    const shade = ease(Math.min(x / 19, (width - x) / 19, y / 10, (height - y) / 12))
    let value = open.at(x, y)
    // A third exposure helps balance skin lighting outside the iris.
    if (others.length === 2 && (edge === 0 || y < top - 8 || y > baseline + 14)) {
      value = mix(value, (others[0].at(x, y) + others[1].at(x, y)) * 0.5, 0.12)
    }
    return { y, value, shade, k: Math.floor(Math.random() * 32) }
  })
  return (blink: number, time: number, paint = true): RenderFrame => {
    let changes = 0,
      delta = 0,
      index = -1,
      first = '',
      last = ''
    const shift = 0.32 * Math.sin((time * Math.PI * 2) / 5400)
    for (let i = 0; i < cells.length; i++) {
      const col = i % columns,
        row = Math.floor(i / columns)
      const { y, value, shade, k } = cells[i]
      const { top, bottom, seam, edge, refs } = tracks[col]
      let v = value
      if (blink > 0 && edge > 0 && y > top - 9 && y < bottom + 5) {
        const upper = mix(top, seam, blink),
          lower = mix(bottom, seam, blink)
        const above = upper - y
        const weight = edge * ease((y - top + 9) / 7) * ease((bottom + 5 - y) / 4) * ease(blink * 4)
        if (above > -1) {
          let lid = 0
          for (const ref of refs) lid += ref.at(ref.x, ref.y - above * (shut.length ? 1 : 0.52))
          v = mix(v, lid / refs.length, weight * ease((above + 1) / 2))
        }
        // Occlude the stationary iris with the upper and lower lids.
        if (y > lower && y > upper)
          v = mix(v, open.at(tracks[col].x, bottom + y - lower), weight * ease((y - lower) / 2))
        const lash = ease(1 - Math.abs(above) / (1.85 + 0.5 * blink)) * edge * ease(blink * 6)
        v *= 1 - 0.93 * lash
      }
      // A small change in reflected light below the brows, locked to the loop.
      const glow = shift * ease((y - 29) / 10) * ease((74 - y) / 14)
      const level = Math.round((46.6 + glow) * clamp(v * 1.07) * shade)
      const old = prev[i]
      if (old === level) continue
      const from = names[old * 32 + k],
        to = names[level * 32 + k]
      if (from !== to) {
        changes++
        if (from && from !== ' ' && to !== ' ' && Math.abs(old - level) > delta) {
          delta = Math.abs(old - level)
          index = i
          first = from
          last = to
        }
      }
      prev[i] = level
      if (paint) ctx.drawImage(sheet, k * 10, level * 12, 10, 12, col * 10, row * 12, 10, 12)
    }
    return {
      levels: prev,
      cols: columns,
      rows,
      changed: changes,
      index,
      from: first,
      to: last,
      shut: blink,
    }
  }
}
