import { clamp, distance, manualPair, type Point } from './geometry.ts'
import type { Photo } from './photos.ts'

export function adjust(photo: Photo, index: number): Promise<Photo | undefined> {
  const dialog = document.querySelector<HTMLDialogElement>('#align')!
  const field = dialog.querySelector<HTMLElement>('.adjust')!
  const canvas = dialog.querySelector('canvas')!
  const pose = dialog.querySelector('select')!
  const error = dialog.querySelector<HTMLElement>('#invalid')!
  const { width: w, height: h } = photo.canvas
  const pts = photo.eyes.map((eye) => ({ ...eye.center }))
  const dots = [...field.querySelectorAll('button')]
  const events = new AbortController()
  const options = { signal: events.signal }
  dialog.querySelector('h2')!.textContent = 'Align photo ' + (index + 1)
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.drawImage(photo.canvas, 0, 0)
  field.style.setProperty('--photo-width', (w / h) * 43 + 'svh')
  pose.value = photo.closed ? 'closed' : 'open'
  let changed = false,
    active = -1
  error.hidden = true
  function place() {
    pts.forEach((p, i) => {
      dots[i].style.left = (p.x / w) * 100 + '%'
      dots[i].style.top = (p.y / h) * 100 + '%'
    })
  }
  function move(i: number, p: Point) {
    pts[i] = { x: clamp(p.x, 0, w), y: clamp(p.y, 0, h) }
    changed = true
    place()
  }
  function position(e: PointerEvent) {
    const box = canvas.getBoundingClientRect()
    return { x: ((e.clientX - box.left) * w) / box.width, y: ((e.clientY - box.top) * h) / box.height }
  }
  field.addEventListener(
    'pointerdown',
    (e) => {
      field.setPointerCapture(e.pointerId)
      const p = position(e)
      active = distance(p, pts[0]) < distance(p, pts[1]) ? 0 : 1
      move(active, p)
    },
    options,
  )
  field.addEventListener(
    'pointermove',
    (e) => {
      if (active !== -1) move(active, position(e))
    },
    options,
  )
  field.addEventListener(
    'lostpointercapture',
    () => {
      active = -1
    },
    options,
  )
  dots.forEach((dot, i) =>
    dot.addEventListener(
      'keydown',
      (e) => {
        if (!e.key.startsWith('Arrow')) return
        e.preventDefault()
        const d = e.shiftKey ? 6 : 1
        const { x, y } = pts[i]
        move(i, {
          x: x + (e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0),
          y: y + (e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0),
        })
      },
      options,
    ),
  )
  dialog.querySelector('form')!.addEventListener(
    'submit',
    (e) => {
      if (e.submitter?.id !== 'apply') return
      if (pts[1].x - pts[0].x < Math.max(10, w * 0.05)) {
        e.preventDefault()
        error.hidden = false
        error.textContent = 'Keep the left marker to the left of the right marker, one over each eye.'
      }
    },
    options,
  )
  place()
  dialog.returnValue = ''
  dialog.showModal()
  return new Promise((resolve) =>
    dialog.addEventListener(
      'close',
      () => {
        events.abort()
        canvas.width = canvas.height = 0
        if (dialog.returnValue !== 'apply') return resolve(undefined)
        const closed = pose.value === 'closed'
        const eyes =
          changed || photo.manual || closed !== photo.closed
            ? manualPair(pts[0], pts[1], closed)
            : photo.eyes
        resolve({ ...photo, eyes, closed, manual: false })
      },
      { once: true },
    ),
  )
}
