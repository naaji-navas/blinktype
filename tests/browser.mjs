import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { pathToFileURL } from 'node:url'
import { inflateSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const base = process.env.OFFLINE
  ? pathToFileURL('release/Blinktype.html')
  : new URL(server.resolvedUrls.local[0])
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH })
  const page = await browser.newPage({ viewport: { width: 375, height: 667 }, reducedMotion: 'reduce' })
  const failures = []
  page.setDefaultTimeout(15000)
  page.on('pageerror', (error) => failures.push(error.message))
  await page.route('**/*', (route) => {
    const request = route.request()
    if (request.method() === 'GET' && request.url().startsWith(base.href)) return route.continue()
    failures.push(request.method() + ' ' + request.url())
    return route.abort()
  })
  await page.goto(base.href)
  await page.waitForSelector('#face:enabled')
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 375)
  const pixels = () => page.locator('#screen').evaluate((el) => el.toDataURL())
  const start = await pixels()
  await page.waitForTimeout(120)
  assert.ok(start === (await pixels()))
  await page.click('#blink')
  assert.ok(start !== (await pixels()))
  await page.waitForTimeout(360)
  assert.ok(start === (await pixels()))
  const download = page.waitForEvent('download')
  await page.click('#terminal')
  const file = await download
  const levels = inflateSync(await readFile(await file.path()))
  assert.equal(levels.length, 324 * 180 * 60)
  assert.ok(!levels.some((n) => n > 47))
  assert.ok(!levels.subarray(0, 10800).equals(levels.subarray(154 * 10800, 155 * 10800)))
  await page.waitForSelector('#add:enabled')
  await page.setInputFiles('#files', 'public/demo.png')
  assert.match(await page.locator('#notice').textContent(), /two or three/)

  const fixture = 'data:image/png;base64,' + (await readFile('public/demo.png')).toString('base64')
  // Simulate the file picker with the two individual, fictional demo exposures.
  for (const count of [2, 3]) {
    await page.evaluate(
      async ({ count, fixture }) => {
        const image = document.querySelector('#files')
        const source = new Image()
        source.src = fixture
        await source.decode()
        const files = new DataTransfer()
        const canvas = document.createElement('canvas')
        canvas.width = 1536
        canvas.height = 512
        const ctx = canvas.getContext('2d')
        for (let i = 0; i < count; i++) {
          ctx.drawImage(source, 0, i % 2 ? -512 : 0)
          const blob = await new Promise((resolve) => canvas.toBlob(resolve))
          files.items.add(new File([blob], 'sample-' + i + '.png', { type: 'image/png' }))
        }
        image.files = files.files
        image.dispatchEvent(new Event('change'))
      },
      { count, fixture },
    )
    for (let step = 0; step <= count; step++) {
      await page.waitForFunction(
        () => document.querySelector('#align').open || !document.querySelector('#add').disabled,
      )
      if (!(await page.locator('#align').isVisible())) break
      throw Error('Expected automatic landmarks for both demo inputs')
    }
    await page.waitForSelector('#add:enabled')
    const labels = await page.locator('.shot').allTextContents()
    console.log('Photo labels', labels)
    assert.equal(labels.length, count)
    assert.ok(labels.includes('Open'))
    assert.ok(await page.locator('#reset').isVisible())
    await page.locator('.shot').first().click()
    await page.locator('#left').press('ArrowRight')
    await page.click('#apply')
    await page.click('#reset')
  }
  assert.deepEqual(failures, [])
  console.log('Blink, privacy, upload, manual correction and terminal export passed.')
} finally {
  await browser?.close()
  server.httpServer.close()
}
