import test from 'node:test'
import assert from 'node:assert/strict'
import { registration, manualPair, closure, openness, baseline, loopMs } from '../src/geometry.ts'

test('roll and scale correction register two tilted eyes without shear', () => {
  const a = { x: 107, y: 110 },
    b = { x: 218, y: 154 }
  const tr = registration(manualPair(a, b, false))
  const { x, y } = tr.map(a),
    right = tr.map(b)
  assert.ok(Math.abs(x - 50) < 1e-6 && Math.abs(y - baseline) < 1e-6)
  assert.ok(Math.abs(right.x - 150) < 1e-6 && Math.abs(right.y - baseline) < 1e-6)
  const down = tr.map({ x: a.x - 44, y: a.y + 111 })
  assert.ok(Math.abs(down.y - baseline - 100) < 1e-6 && Math.abs(down.x - 50) < 1e-6)
})
test('overlapping and reversed markers are rejected', () => {
  const a = { x: 60, y: 42 }
  assert.throws(() => registration(manualPair(a, a, false)))
  assert.throws(() => registration(manualPair(a, { x: 1, y: 32 }, false)))
})
test('openness is invariant to rotation and scale', () => {
  const a = { x: 20, y: 70 }
  for (const b of [
    { x: 100, y: 50 },
    { x: 340, y: 200 },
  ]) {
    const open = openness(manualPair(a, b, false)),
      closed = openness(manualPair(a, b, true))
    assert.ok(Math.abs(open - 15.6 / Math.hypot(44, 3.2)) < 1e-6)
    assert.ok(closed < 0.115 && open > 0.115)
  }
})
for (const hz of [30, 60, 120]) {
  test('one full blink, smooth release and a clean loop at ' + hz + ' Hz', () => {
    let previous = 0,
      contacts = 0,
      starts = 0
    for (let n = 0; n <= (hz * loopMs) / 1000; n++) {
      const value = closure((n * 1000) / hz)
      assert.ok(value >= 0 && value <= 1)
      assert.ok(Math.abs(value - previous) < 5 / hz)
      if (value === 1) contacts++
      if (value > 0 && !previous) starts++
      previous = value
    }
    assert.equal(starts, 1)
    assert.ok(contacts >= hz * 0.15)
    assert.equal(previous, 0)
    assert.equal(closure(0), 0)
  })
}
