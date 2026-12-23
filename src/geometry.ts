export type Point = { x: number; y: number }
export type Eye = { center: Point; upper: Point[]; lower: Point[] }
export type Pair = [Eye, Eye]
export const width = 200,
  height = 80,
  baseline = 47
export const clamp = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x))
export function ease(t: number) {
  const x = clamp(t)
  return x * x * (3 - 2 * x)
}
export const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)

// A similarity transform levels the eyes without changing the shape of the face.
export function registration([left, right]: Pair) {
  const p = left.center,
    q = right.center
  const span = distance(p, q)
  if (span < 10 || p.x >= q.x) throw Error('Set the left and right markers farther apart.')
  const a = ((q.x - p.x) * 100) / (span * span)
  const b = ((p.y - q.y) * 100) / (span * span)
  const e = 50 - a * p.x + b * p.y,
    f = baseline - b * p.x - a * p.y
  const map = ({ x, y }: Point) => ({ x: a * x - b * y + e, y: b * x + a * y + f })
  return { a, b, e, f, map }
}

export function openness(pair: Pair) {
  const gaps = pair.map(
    ({ upper, lower }) => distance(upper[4], lower[4]) / Math.max(1, distance(upper[0], upper[8])),
  )
  return (gaps[0] + gaps[1]) / 2
}

// Only used for manual alignment when the face mesh cannot find the lids.
export function manualPair(a: Point, b: Point, closed: boolean): Pair {
  const dx = (b.x - a.x) / 100,
    dy = (b.y - a.y) / 100
  function eye(center: Point, side: number): Eye {
    const arc = (depth: number) =>
      Array.from({ length: 9 }, (_, k) => {
        const t = k / 4 - 1,
          x = t * 22,
          y = side * t * 1.6 + (1 - t * t) * depth
        return { x: center.x + x * dx - y * dy, y: center.y + x * dy + y * dx }
      })
    return { center, upper: arc(closed ? 1.6 : -8.8), lower: arc(closed ? 2.4 : 6.8) }
  }
  return [eye(a, 1), eye(b, -1)]
}

export const loopMs = 5400,
  blinkAt = 2160
export function closure(time: number) {
  const t = time - blinkAt
  return ease(Math.min(t / 330, (1120 - t) / 610))
}
