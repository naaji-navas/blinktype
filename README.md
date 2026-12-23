# Blinktype

[**Open the studio**](https://naaji-navas.github.io/blinktype/) · [Play in a terminal](#terminal-player) · [Run locally](#development)

Turn two or three photos into a blinking ASCII portrait. The letters follow the eyelids, and the log shows which characters changed as each frame was drawn.

![A blinking pair of fictional eyes drawn in warm gold characters](docs/preview.gif)

## Make your own

1. Choose **two or three pictures of the same person** together. Try one with eyes open and one gently closed, lit from the same side. A third photo helps balance the lighting. JPG, PNG and WebP are supported up to 20 MB each.
2. Check the eye labels. Click a thumbnail to reposition its markers or correct the open or closed setting. If detection misses a face, place the markers on the centers of the eyes. With only open eyes, the app estimates a closed lid.
3. Click the portrait to blink. Pause or scrub to inspect a frame. Try a different ink color, character density or playback speed.
4. Choose **PNG** for the current frame, **Video** for one loop, or **Terminal** for a monochrome loop. Video format depends on your browser's MP4 or WebM recording support. Keep the tab visible until the recording ends.

Use a clear, near-frontal view with one face in each photo. Strong head turns, glare, hair over the eyes or mismatched lighting can produce a poor fit. Manual markers replace the detected lid contours with an approximate eye shape.

## Terminal player

On macOS or Linux, use Python 3.9 or newer. The standalone player needs no pip packages, web server or browser.

```sh
git clone https://github.com/naaji-navas/blinktype.git
cd blinktype
./render eyes --live
```

To play your own **Terminal** export from the browser, run the following in the same folder.

```sh
python3 render ~/Downloads/blinktype.blink
```

Press **Space** to blink or **Q** to quit. For more detail, maximize the terminal and reduce its font size. The player uses a 256-color terminal's grayscale ramp. Each `.blink` file stores a fixed 5.4-second loop at 60 samples per second in a compressed 180 × 60 brightness grid. It contains the visible portrait, so share it with the same care as a photo.

## Privacy and rendering

The studio decodes your images in browser memory. It has no upload endpoint, analytics or photo storage. The app loads [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js) and its model from the same origin when you choose photos. The development and deployment builds fetch the pinned model once and check its digest. The default [demo](docs/demo.md) uses a synthetic subject.

- [Photo alignment](src/photos.ts) locates the corners and contours of each eye. A [similarity transform](src/geometry.ts) removes roll and scale differences while preserving proportions.
- [The renderer](src/portrait.ts) samples the aligned photos, normalizes the lighting and moves a textured upper lid over each stationary iris. The eyebrows remain fixed. A glyph atlas lets the canvas redraw individual cells.
- [The console](src/terminal.ts) reports the frame number, eyelid opening, actual glyph substitutions and the number of edits since the last line.

## Development

Use Node.js 22.13+ and npm. The first build needs internet access for the model.

```sh
npm ci
npm run dev
```

Run `npm test` for geometry and blink timing, then `npm run build` for a type-checked static site in `dist/`. Run `npm run preview` to inspect the build. For a browser smoke test, point `BROWSER_PATH` to a Chromium-compatible executable and run `npm run test:browser` after building. This checks the demo, reduced motion, photo selection, marker adjustment and terminal export, and rejects unexpected network requests.

Contributions are welcome. Use synthetic or permission-cleared fixtures, keep image processing on the device, and include a test for changes to the blink or alignment.

## License

[MIT](LICENSE). The bundled runtime and fonts retain their [third-party notices](public/licenses/README.md).
