#!/usr/bin/env node
// node tools/art-pipeline/gen-legend-frames.mjs
// node tools/art-pipeline/build-assets.mjs cards/frames/legend
import fs from 'node:fs'
import { writePng } from './png.mjs'
import { Canvas } from './lib/draw.mjs'
import { classes, corners } from './lib/card-enamels.mjs'

const ink = '#130a09'

// 虹は全面絵の外縁に限定し、クラス色と細い暗線を内側に残す。
function legend(spec) {
  const c = new Canvas(112, 157)
  const spectrum = ['#ff7895', '#ffae68', '#ffe780', '#81efaa', '#62e2ff', '#859aff', '#df92ff']
  for (let y = 0; y < 157; y++) for (let x = 0; x < 112; x++) {
    const d = Math.min(x, y, 111 - x, 156 - y)
    if (d > 4) continue
    const band = Math.floor((x + y) / 22) % spectrum.length
    c.set(x, y, d === 0 || d === 4 ? ink : d === 3 ? spec.enamel[3] : spectrum[band])
  }
  const pearl = '#fff9dd'
  for (const flip of [false, true]) for (const bottom of [false, true]) {
    const X = n => flip ? 111 - n : n
    const Y = n => bottom ? 156 - n : n
    for (let i = 1; i <= 12; i++) {
      c.set(X(i), Y(1), pearl)
      c.set(X(1), Y(i), pearl)
    }
    c.line(X(2), Y(9), X(9), Y(2), pearl)
    c.set(X(4), Y(4), pearl)
  }
  corners(c, spec)
  return c
}

const out = 'art/source/cards/frames/legend'
fs.mkdirSync(out, { recursive: true })
for (const [id, spec] of Object.entries(classes)) {
  writePng(`${out}/${id}.png`, legend(spec).img, { palette: true })
}
