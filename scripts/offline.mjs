import { build } from 'vite'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

const { output } = await build({
  build: {
    write: false,
    copyPublicDir: false,
    assetsInlineLimit: 100000,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
const style = output.find((entry) => entry.fileName.endsWith('.css')).source
const js = output.find((entry) => entry.isEntry).code
const icon = 'data:image/svg+xml;base64,' + (await readFile('public/mark.svg')).toString('base64')
const licenseFiles = [
  'LICENSE',
  'public/licenses/README.md',
  'public/licenses/Apache-2.0.txt',
  'public/licenses/Manrope.txt',
  'public/licenses/IBM-Plex-Mono.txt',
]
const notices = (await Promise.all(licenseFiles.map((file) => readFile(file, 'utf8')))).join('\n')
const sources = {
  demo: 'demo.png',
  loader: 'vision/vision_wasm_nosimd_internal.js',
  wasm: 'vision/vision_wasm_nosimd_internal.wasm',
  model: 'vision/face_landmarker.task',
}
const resources = await Promise.all(
  Object.entries(sources).map(async ([key, path]) => {
    const bytes = await readFile('public/' + path)
    const base64 = gzipSync(bytes, { level: 9 }).toString('base64')
    return '<script type="application/octet-stream" id="offline-' + key + '">' + base64 + '</script>'
  }),
)
const html = (await readFile('index.html', 'utf8'))
  .replaceAll('./mark.svg', icon)
  .replace('</head>', () => '<style>' + style + '</style></head>')
  .replace(
    /<script type="module" src="[^"]+"><\/script>/,
    () =>
      resources.join('\n') +
      '<script type="text/plain" id="licenses">' +
      notices +
      '</script>' +
      '<script type="module">' +
      js.replaceAll('</script', '<\\/script') +
      '</script>',
  )
await mkdir('release', { recursive: true })
await writeFile('release/Blinktype.html', html)
console.log('Created release/Blinktype.html')
