import './style.css'
import { blinkAt, closure, loopMs } from './geometry.ts'
import { canvas, demo, readPhotos, type Photo } from './photos.ts'
import { colors, portrait, type Color } from './portrait.ts'
import { adjust } from './align.ts'
import { createTerminal } from './terminal.ts'

const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!
const screen = $<HTMLCanvasElement>('#screen')
const seek = $<HTMLInputElement>('#seek')
const files = $<HTMLInputElement>('#files')
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const controls = [
  '#add',
  '#reset',
  '#export',
  '#png',
  '#terminal',
  '#toggle',
  '#blink',
  '#face',
  '#seek',
  '#swatches button',
  '.group button',
  '#photos button',
].join(',')
let shots: Photo[] = [],
  original: Photo[] = []
let columns = 180,
  color: Color = 'Honey',
  speed = 1
let active = !motion.matches,
  busy = false,
  recording = false
let time = 0,
  elapsed = 0,
  last = 0,
  raf = 0
let draw: ReturnType<typeof portrait>
let cleanup = new AbortController()
let log: ReturnType<typeof createTerminal>

function message(id: string, text = '') {
  const el = $(id)
  el.textContent = text
  el.hidden = !text
}

function update() {
  if (!draw) return
  const data = draw(closure(time), time)
  log(data, active ? elapsed : null)
  seek.value = String(time)
  seek.style.setProperty('--pos', (time / loopMs) * 100 + '%')
  $('#clock').textContent = (time / 1000).toFixed(2) + ' / 5.40'
}
function tick(now: number) {
  if (!active || document.hidden) return
  const delta = last ? Math.min(80, now - last) : 0
  last = now
  elapsed += delta
  time += delta * speed
  if (time >= loopMs) {
    if (recording) {
      time = loopMs
      update()
      recorder?.stop()
      return
    }
    time %= loopMs
  }
  update()
  raf = requestAnimationFrame(tick)
}
function play(on: boolean) {
  cancelAnimationFrame(raf)
  active = on
  last = 0
  document.body.classList.toggle('paused', !on)
  $('#state').textContent = recording ? 'Recording' : on ? 'Live preview' : 'Paused'
  $('#toggle').setAttribute('aria-label', on ? 'Pause' : 'Play')
  $('#toggle use').setAttribute('href', on ? '#pause' : '#play')
  if (on && !document.hidden) raf = requestAnimationFrame(tick)
  else if (!document.hidden) update()
}
function rebuild() {
  draw = portrait(screen, shots, columns, color)
  $('#grid').textContent = columns + ' × ' + Math.round(columns / 3)
  cleanup.abort()
  cleanup = new AbortController()
  log = createTerminal($('#console'), cleanup.signal)
  elapsed = 0
  update()
}
function lock(value: boolean) {
  busy = value
  document.querySelectorAll<HTMLButtonElement>(controls).forEach((el) => {
    el.disabled = value || (shots === original && el.classList.contains('shot'))
  })
}
function display() {
  $('#reset').hidden = shots === original
  $('#demoTag').hidden = shots !== original
  const container = $('#photos')
  container.replaceChildren()
  shots.forEach((shot, i) => {
    const btn = document.createElement('button')
    btn.className = 'shot'
    const label = shot.closed ? 'Closed' : 'Open'
    btn.setAttribute(
      'aria-label',
      (shots === original ? 'Demo' : 'Adjust') + ' photo ' + (i + 1) + ', ' + label,
    )
    const thumb = canvas(320, 145)
    const ctx = thumb.getContext('2d')!
    const [a, b] = shot.eyes.map((e) => e.center)
    const size = (b.x - a.x) * 2.25
    ctx.translate(160, 71)
    ctx.scale(320 / size, 320 / size)
    ctx.rotate(-Math.atan2(b.y - a.y, b.x - a.x))
    ctx.drawImage(shot.canvas, -(a.x + b.x) / 2, -(a.y + b.y) / 2)
    btn.append(thumb)
    const desc = document.createElement('span')
    desc.textContent = label
    if (shots === original) btn.disabled = true
    else {
      desc.insertAdjacentHTML('beforeend', '<svg><use href="#pencil"/></svg>')
      btn.onclick = async () => {
        const edit = await adjust(shot, i)
        if (edit) apply(shots.map((s, j) => (i === j ? edit : s)))
      }
    }
    btn.append(desc)
    container.append(btn)
  })
  $('#hint').textContent =
    shots === original
      ? 'Use one photo with eyes open and one closed. A third photo is optional.'
      : shots.some((p) => p.closed)
        ? 'Click a photo to refine its eye markers.'
        : 'Blink estimated from open eyes. Add a closed photo for a closer match.'
}
function apply(next: Photo[]) {
  const before = shots
  try {
    shots = next
    rebuild()
    display()
    message('#notice')
  } catch (err) {
    shots = before
    if (!before.length) throw err
    message('#notice', (err as Error).message)
  }
}
async function load(list: FileList) {
  if (busy || !list.length) return
  clearTimeout(reducedTimer)
  lock(true)
  message('#notice', 'Finding eyes on this device…')
  try {
    const picked = await readPhotos([...list])
    for (const [i, shot] of picked.entries()) {
      if (!shot.manual) continue
      message('#notice', 'Check the eye markers before rendering.')
      const edit = await adjust(shot, i)
      if (!edit) {
        message('#notice')
        return
      }
      picked[i] = edit
    }
    if (picked.every((shot) => shot.closed)) {
      message('#notice', 'Select a photo with open eyes, or correct its label.')
      const edit = await adjust(picked[0], 0)
      if (!edit || edit.closed) {
        message('#notice', 'Choose at least one photo with open eyes.')
        return
      }
      picked[0] = edit
    }
    time = 0
    apply(picked)
  } catch (err) {
    message('#notice', (err as Error).message)
  } finally {
    lock(false)
    files.value = ''
  }
}
$('#add').onclick = () => files.click()
files.onchange = () => {
  if (files.files) void load(files.files)
}
$('#reset').onclick = () => {
  time = 0
  apply(original)
}
const drop = $('#inputPanel')
window.ondragover = (e) => {
  e.preventDefault()
  drop.classList.add('dragging')
}
window.ondragleave = (e) => {
  if (!e.relatedTarget) drop.classList.remove('dragging')
}
window.ondrop = (e) => {
  e.preventDefault()
  drop.classList.remove('dragging')
  if (e.dataTransfer) void load(e.dataTransfer.files)
}

for (const name of Object.keys(colors) as Color[]) {
  const btn = document.createElement('button')
  btn.style.setProperty('--color', 'rgb(' + colors[name].join(',') + ')')
  btn.title = name
  btn.setAttribute('aria-label', name)
  btn.setAttribute('aria-pressed', String(name === color))
  btn.onclick = () => {
    color = name
    selected(btn)
    rebuild()
  }
  $('#swatches').append(btn)
}
function selected(btn: HTMLElement) {
  btn
    .parentElement!.querySelectorAll('button')
    .forEach((el) => el.setAttribute('aria-pressed', String(el === btn)))
}
document.querySelectorAll<HTMLButtonElement>('.group button').forEach(
  (btn) =>
    (btn.onclick = () => {
      selected(btn)
      const value = Number(btn.dataset.value)
      if (btn.parentElement!.id === 'detail') {
        columns = value
        rebuild()
      } else speed = value
    }),
)
$('#toggle').onclick = () => play(!active)
let reducedTimer = 0
$('#blink').onclick = $('#face').onclick = () => {
  clearTimeout(reducedTimer)
  if (motion.matches && !active) {
    time = blinkAt + 400
    update()
    reducedTimer = window.setTimeout(() => {
      time = 0
      update()
    }, 300)
  } else {
    time = blinkAt
    play(true)
  }
}
seek.oninput = () => {
  clearTimeout(reducedTimer)
  time = Number(seek.value)
  play(false)
}
motion.onchange = () => {
  if (!recording) play(!motion.matches)
}
document.addEventListener('visibilitychange', () => {
  if (recording && document.hidden) {
    interrupted = true
    if (recorder?.state === 'recording') recorder.stop()
  }
  play(active)
})

function save(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'blinktype.' + name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
$('#png').onclick = () =>
  screen.toBlob((blob) => {
    if (blob) save(blob, 'png')
  })
// A terminal loop stores intensities alone. No face landmarks, photo names,
// executable content or original image metadata are needed by the player.
$('#terminal').onclick = async () => {
  lock(true)
  message('#recording', 'Preparing the terminal loop…')
  try {
    const render = portrait(canvas(1, 1), shots, 180, color)
    const frames = new Uint8Array(324 * 180 * 60)
    for (let i = 0; i < 324; i++) {
      const t = (i * 1000) / 60
      frames.set(render(closure(t), t, false).levels, i * 180 * 60)
      if (i % 18 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
    }
    const compressed = new Blob([frames]).stream().pipeThrough(new CompressionStream('deflate'))
    save(await new Response(compressed).blob(), 'blink')
    message('#recording', 'In the Blinktype folder, run python3 render ~/Downloads/blinktype.blink')
  } catch {
    message('#recording', 'Could not save the loop. Try a current desktop browser.')
  } finally {
    lock(false)
  }
}
let recorder: MediaRecorder | undefined,
  interrupted = false
$('#export').onclick = () => {
  const type =
    typeof MediaRecorder !== 'undefined' &&
    ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t))
  if (!type || !screen.captureStream) {
    message('#recording', 'Video export is unavailable here. You can still save a PNG.')
    return
  }
  const prior = { active, time }
  const parts: Blob[] = []
  const stream = screen.captureStream(30)
  const done = () => {
    stream.getTracks().forEach((track) => track.stop())
    recording = false
    lock(false)
    time = prior.time
    play(prior.active)
    message(
      '#recording',
      interrupted ? 'Recording interrupted. Keep this tab visible to save a loop.' : '',
    )
  }
  try {
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 10000000 })
    interrupted = false
    recorder.ondataavailable = (e) => {
      if (e.data.size) parts.push(e.data)
    }
    recorder.onerror = () => {
      interrupted = true
    }
    recorder.onstop = () => {
      if (!parts.length) interrupted = true
      if (!interrupted) save(new Blob(parts, { type }), type.includes('mp4') ? 'mp4' : 'webm')
      done()
    }
    clearTimeout(reducedTimer)
    recording = true
    lock(true)
    time = 0
    recorder.start()
    play(true)
    message('#recording', 'Recording one loop. Keep this tab visible.')
  } catch {
    done()
    message('#recording', 'Could not start video export in this browser.')
  }
}
lock(true)
demo()
  .then((data) => {
    original = data
    apply(original)
    play(active)
  })
  .catch(() => message('#notice', 'Demo unavailable. Choose your own photos to begin.'))
  .finally(() => lock(false))
