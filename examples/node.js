// Render a photo as an emoji mosaic from the command line.
//
//   npm install
//   node examples/node.js <photo> [output.png] [detail 0-2]

import { readFile, writeFile } from 'node:fs/promises'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { paletteFromSprite, renderMosaic, splitAtlas } from '../src/emoji-mosaic.js'

const [input = 'examples/astronaut.jpg', output = 'emoji-art.png', detail = '2'] = process.argv.slice(2)
const file = path => new URL('../' + path, import.meta.url)

// The bundled Twemoji sprite and its precomputed color measurements.
const names = JSON.parse(await readFile(file('src/emoji-names.json'), 'utf8'))
const rows = JSON.parse(await readFile(file('twemoji/twemoji15.json'), 'utf8'))
const sheet = await loadImage(file('twemoji/twemoji15.webp'))
const emoji = splitAtlas(paletteFromSprite(rows, sheet, names), createCanvas)

const photo = await loadImage(await readFile(input))
const { canvas, total, unique } = renderMosaic(photo, emoji, { detail: Number(detail), createCanvas })

await writeFile(output, await canvas.encode('png'))
console.log(`${output}: ${total.toLocaleString()} emoji, ${unique} different, ${canvas.width} × ${canvas.height} px`)
