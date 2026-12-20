<p align="center">
  <img src="docs/images/hero.webp" alt="Emoji Art: one image, 22,571 emoji" width="100%">
</p>

<h1 align="center">Emoji Art</h1>

<p align="center">
  <strong>Looks like you. Made of emoji.</strong><br>
  A free photo to emoji mosaic maker. Turn any photo into a portrait built from thousands of real emoji, then zoom in until you can see every one. It runs entirely in your browser.
</p>

<p align="center">
  <a href="https://emojiart.mattferre.com"><strong>Try it live → emojiart.mattferre.com</strong></a>
</p>

---

## Use the algorithm

The whole mosaic algorithm is one dependency-free file, [`src/emoji-mosaic.js`](src/emoji-mosaic.js). Drop it into your own project, in the browser or in Node.

![A NASA portrait, its emoji mosaic, and a close-up of the face made of emoji](docs/images/example-astronaut.webp)

<sub>Photo of astronaut Eileen Collins by NASA, public domain. Rendered at High detail: 34,793 emoji.</sub>

### In Node

```sh
git clone https://github.com/mattferre95/emoji-art.git
cd emoji-art
npm install
node examples/node.js my-photo.jpg my-photo-emoji.png
```

```js
import { readFile, writeFile } from 'node:fs/promises'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { paletteFromSprite, renderMosaic, splitAtlas } from './src/emoji-mosaic.js'

// 1. Load an emoji set: the bundled Twemoji sheet and its measured colors.
const names = JSON.parse(await readFile('src/emoji-names.json', 'utf8'))
const rows = JSON.parse(await readFile('site/twemoji15.json', 'utf8'))
const emoji = splitAtlas(paletteFromSprite(rows, await loadImage('site/twemoji15.webp'), names), createCanvas)

// 2. Render a photo. detail: 0 = low, 1 = medium, 2 = high.
const photo = await loadImage(await readFile('my-photo.jpg'))
const { canvas, total } = renderMosaic(photo, emoji, { detail: 2, createCanvas })

await writeFile('my-photo-emoji.png', await canvas.encode('png'))
```

### In the browser

```js
import { paletteFromSprite, renderMosaic } from './src/emoji-mosaic.js'

const sheet = new Image()
sheet.src = 'site/twemoji15.webp'
await sheet.decode()
const names = await (await fetch('src/emoji-names.json')).json()
const rows = await (await fetch('site/twemoji15.json')).json()
const emoji = paletteFromSprite(rows, sheet, names)

renderMosaic(myImage, emoji, { detail: 2, canvas: document.querySelector('canvas') })
```

There's a working page in [`examples/browser.html`](examples/browser.html). Run `npm start` and open `/examples/browser.html`.

To use the device's own emoji (Apple emoji on a Mac), build the set with `paletteFromFont(names)` instead and check it with `isUsablePalette()`.

### API

| Function | What it does |
| --- | --- |
| `paletteFromSprite(rows, sheet, names)` | Emoji set from a sprite sheet with measured colors (the bundled Twemoji). |
| `paletteFromFont(names, { font })` | Emoji set measured from a color emoji font in the browser. |
| `isUsablePalette(palette)` | True if a set has enough emoji and color range for a portrait. |
| `renderMosaic(photo, set, { detail, size, canvas, createCanvas })` | Draws the mosaic. Returns `{ canvas, total, unique, counts }`. |
| `splitAtlas(set, createCanvas)` | Speeds up drawing in Node by giving each emoji its own canvas. |
| `drawEmoji(ctx, set, emoji, x, y, scale)` | Draws one emoji from a set. |

The output is deterministic: the same photo and settings always give the same mosaic.

## The app

### The studio

Upload a photo, pick how many emoji to use, and drag the slider to compare your original with the mosaic.

![The Emoji Art studio comparing an original with its emoji mosaic](docs/images/studio.webp)

### Emoji count

**Low**, **Medium** and **High** trade boldness for likeness. The same portrait goes from about 1,900 to 22,571 emoji.

![The same portrait at low, medium and high emoji count](docs/images/emoji-count.webp)

### Apple or Twemoji

On a Mac or iPhone you can switch between your device's Apple emoji and the bundled Twemoji set. Each set is color-measured separately, so each style picks its own best emoji. Windows and Android use Twemoji.

![The same portrait rendered with Apple emoji and with Twemoji](docs/images/apple-vs-twemoji.webp)

## How it works

Every step is commented in [`src/emoji-mosaic.js`](src/emoji-mosaic.js).

1. **Measure every emoji once.** For each emoji: its average color, brightness, color spread and how much of its square it fills. Apple emoji are measured from the visitor's own font. Twemoji arrives pre-measured with its sprite sheet.
2. **Find the backdrop.** Flat areas that touch the edge of the photo are treated as background and get calm, even emoji.
3. **Split the photo where it's busy.** The image is cut into a grid. Cells with detail (eyes, hair, edges) are split again, up to four levels, so fine features get small emoji and flat areas get big ones.
4. **Match and paint.** Each cell gets the closest-colored emoji, with a little controlled randomness so the texture never repeats. Big marks are painted first, fine ones on top.
5. **Export (in the app).** Save a PNG up to 3,840 px, copy it or share it, with an optional `EMOJI ART · mattferre.com` signature strip.

**Private by design.** Everything runs in the browser. Photos never leave the device. No uploads, accounts, cookies or analytics.

## Run the app locally

No build step:

```sh
npm start
# open http://localhost:3000/site/
```

## Project layout

```
src/
  emoji-mosaic.js       the algorithm, on its own
  emoji-names.json      emoji and their Unicode names
examples/
  node.js               photo in, emoji PNG out
  browser.html          minimal page using the algorithm
site/
  index.html            the whole app in one file (it runs the same algorithm inline, so it works offline)
  twemoji15.webp/.json  Twemoji sprite sheet and its measured colors
  *.bin, tw-*.bin       pre-built demo mosaics (Apple and Twemoji)
  vercel.json           production security headers
docs/images/            pictures used in this README
```

The original photos behind the demo portraits are not included, so in a local copy the Compare slider works on your own uploads.

## License

The code is [MIT](LICENSE), so you can use it in your own projects. Twemoji artwork has its own license (below).

## Credits

- Built-in emoji: [Twemoji](https://github.com/jdecked/twemoji) by Twitter, Inc. and contributors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See `site/twemoji-package-license.txt`.
- Emoji names and sequences: Unicode Emoji data, © Unicode, Inc.
- Example photo: NASA, public domain (via scikit-image).
- Apple emoji are drawn by the visitor's own device and are not included here.

A creative experiment by [Matt Ferre](https://www.mattferre.com).
