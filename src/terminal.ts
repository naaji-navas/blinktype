import type { RenderFrame } from './portrait'

type Line = { time: number; action: string; message: string; extra: string }
const pad = (n: number, digits = 2) => String(n).padStart(digits, '0')

export function createTerminal(root: HTMLElement, signal: AbortSignal) {
  const canvas = root.querySelector<HTMLCanvasElement>('.ey-output')!
  const status = root.querySelector<HTMLElement>('.ey-command b')!
  const ctx = canvas.getContext('2d')!
  const log: Line[] = []
  let width = 0,
    height = 0,
    font = 12
  let lastPrint = 0,
    lastRate = 0,
    count = 0,
    updates = 0,
    frame = 0
  let previous = 0,
    sample = '',
    location = '',
    scroll = 0,
    cursor = true
  let prompt = '',
    state = 'open'

  function write(time: number, action: string, message: string, extra = '') {
    log.push({ time, action, message, extra })
    if (log.length > 5) log.shift()
    scroll = log.length > 4 ? 1 : 0
  }

  function paint() {
    if (width === 0) return
    const line = height / 5
    const ch = font * 0.6
    ctx.clearRect(0, 0, width, height)
    ctx.font = font + 'px "Courier New", monospace'
    ctx.textBaseline = 'middle'
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, width, 4 * line)
    ctx.clip()
    log.forEach(({ time, action, message, extra }, i) => {
      const y = (i + 0.5 + scroll - Math.max(0, log.length - 4)) * line
      const stamp =
        pad(Math.floor(time / 60000)) +
        ':' +
        pad(Math.floor(time / 1000) % 60) +
        '.' +
        pad(Math.floor(time / 10) % 100)
      ctx.fillStyle = '#ac9787'
      ctx.fillText(stamp, 0, y)
      ctx.fillStyle = action === 'blink' ? '#ffc094' : '#a3d6b4'
      ctx.fillText(action, 9.5 * ch, y)
      ctx.fillStyle = '#ebd8bd'
      ctx.fillText(message, 17 * ch, y, width - 17 * ch)
      if (width > 59 * ch && extra) {
        ctx.fillStyle = '#c59d77'
        ctx.fillText(extra, 44 * ch, y, width - 44 * ch)
      }
    })
    ctx.restore()
    ctx.fillStyle = '#f8cd86'
    ctx.fillText(prompt, 0, line * 4.52, width - 2 * ch)
    if (cursor)
      ctx.fillRect(Math.min(width - ch, (prompt.length + 0.6) * ch), line * 4.5 - font / 2, ch, font)
  }

  const resize = new ResizeObserver(([entry]) => {
    width = entry.contentRect.width
    height = entry.contentRect.height
    font = parseFloat(getComputedStyle(canvas).fontSize)
    const scale = window.devicePixelRatio || 1
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    paint()
  })
  resize.observe(canvas)
  signal.addEventListener('abort', () => resize.disconnect())

  return (data: RenderFrame, elapsed: number | null) => {
    const time = elapsed ?? lastPrint
    const initial = !log.length
    if (initial) {
      write(time, 'canvas', data.cols + ' × ' + data.rows + ' grid')
      write(time, 'draw', data.changed.toLocaleString('en-US') + ' characters')
      write(time, 'layer', 'brows locked')
      write(time, 'eyes', 'open')
      lastRate = lastPrint = time
    }
    const phase =
      data.shut === 1
        ? 'closed'
        : data.shut === 0
          ? 'open'
          : data.shut > previous
            ? 'closing'
            : data.shut < previous
              ? 'opening'
              : state
    previous = data.shut
    if (elapsed === null) {
      if (state !== phase) write(time, 'blink', phase)
      state = phase
      status.textContent = 'Still'
      prompt = '› paused · eyes ' + phase
      scroll = 0
      cursor = true
      return paint()
    }

    frame++
    if (!initial) {
      count++
      updates += data.changed
    }
    if (time - lastRate >= 850) {
      status.textContent = Math.round((1000 * count) / (time - lastRate)) + ' fps'
      lastRate = time
      count = 0
    }
    if (data.index >= 0) {
      sample = data.from + '→' + data.to
      location = 'cell[' + (data.index % data.cols) + ',' + Math.floor(data.index / data.cols) + ']'
    }
    // Each row accounts for the glyph swaps since the preceding line.
    const event = state !== phase
    if (event || time - lastPrint >= 210) {
      state = phase
      const detail = String(updates).padStart(5) + ' edits  ' + sample
      write(
        time,
        event ? 'blink' : '#' + pad(frame, 5),
        event ? phase + '  ' + detail : detail,
        location ? location + '  +' + Math.round(time - lastPrint) + 'ms' : '',
      )
      lastPrint = time
      updates = 0
      sample = location = ''
    }
    const percent = Math.round((1 - data.shut) * 100)
    const bars = Math.round(percent / 10)
    const next =
      '› open [' +
      '='.repeat(bars) +
      ' '.repeat(10) +
      '] ' +
      String(percent).padStart(3) +
      '%  frame ' +
      pad(frame, 5)
    const visible = time % 700 < 430
    if (scroll > 0 || next !== prompt || visible !== cursor) {
      scroll = Math.max(0, 1 - (time - lastPrint) / 92)
      cursor = visible
      prompt = next
      paint()
    }
  }
}
