<p align="center">
  <img src="docs/images/hero.webp" alt="Emoji Art: one image, 22,571 emoji" width="100%">
</p>

<h1 align="center">Emoji Art</h1>

<p align="center">
  <strong>Looks like you. Made of emojis.</strong><br>
  A free photo to emoji mosaic maker. Turn any photo into a portrait built from thousands of real emojis, then zoom in until you can see every one. It runs entirely in your browser.
</p>

<p align="center">
  <a href="https://emojiart.mattferre.com"><strong>Try it live → emojiart.mattferre.com</strong></a>
</p>

---

## Use the algorithm

The whole mosaic algorithm is one dependency-free file, [`src/emoji-mosaic.js`](src/emoji-mosaic.js). Drop it into your own project, in the browser or in Node.

![A NASA portrait, its emoji mosaic, and a close-up of the face made of emojis](docs/images/example-astronaut.webp)

<sub>Photo of astronaut Eileen Collins by NASA, public domain. Rendered at High detail: 34,793 emojis.</sub>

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
const rows = JSON.parse(await readFile('twemoji/twemoji15.json', 'utf8'))
const emoji = splitAtlas(paletteFromSprite(rows, await loadImage('twemoji/twemoji15.webp'), names), createCanvas)

// 2. Render a photo. detail: 0 = low, 1 = medium, 2 = high.
const photo = await loadImage(await readFile('my-photo.jpg'))
const { canvas, total } = renderMosaic(photo, emoji, { detail: 2, createCanvas })

await writeFile('my-photo-emoji.png', await canvas.encode('png'))
```

### In the browser

```js
import { paletteFromSprite, renderMosaic } from './src/emoji-mosaic.js'

const sheet = new Image()
sheet.src = 'twemoji/twemoji15.webp'
await sheet.decode()
const names = await (await fetch('src/emoji-names.json')).json()
const rows = await (await fetch('twemoji/twemoji15.json')).json()
const emoji = paletteFromSprite(rows, sheet, names)

renderMosaic(myImage, emoji, { detail: 2, canvas: document.querySelector('canvas') })
```

There's a working page in [`examples/browser.html`](examples/browser.html). Run `npm start` and open `/examples/browser.html`.

To use the device's own emojis (Apple emojis on a Mac), build the set with `paletteFromFont(names)` instead and check it with `isUsablePalette()`.

### Only hearts, only food

Pass `only` to build the whole portrait from one theme:

```js
import { isUsablePalette, paletteFromFont, renderMosaic } from './src/emoji-mosaic.js'

const names = await (await fetch('src/emoji-names.json')).json()
const apple = paletteFromFont(names) // the visitor's own Apple emojis
if (isUsablePalette(apple.palette)) {
  renderMosaic(myImage, apple, { detail: 2, only: 'food', canvas }) // or 'hearts'
}
```

![The same portrait made only of heart emojis, and only of food emojis](docs/images/hearts-and-food.webp)

These themes are made for **Apple emojis**, so run them in a browser on a Mac, iPhone or iPad. Apple's artwork can't be bundled here. The option also runs with Twemoji, but its flat colors melt together, so you see patches of color instead of separate emojis.

### API

| Function | What it does |
| --- | --- |
| `paletteFromSprite(rows, sheet, names)` | Emoji set from a sprite sheet with measured colors (the bundled Twemoji). |
| `paletteFromFont(names, { font })` | Emoji set measured from a color emoji font in the browser. |
| `isUsablePalette(palette)` | True if a set has enough emojis and color range for a portrait. |
| `renderMosaic(photo, set, { detail, only, size, canvas, createCanvas })` | Draws the mosaic. Returns `{ canvas, total, unique, counts }`. |
| `themePalette(set, theme)` | The emojis a `'hearts'` or `'food'` portrait can use. |
| `splitAtlas(set, createCanvas)` | Speeds up drawing in Node by giving each emoji its own canvas. |
| `drawEmoji(ctx, set, emoji, x, y, scale)` | Draws one emoji from a set. |

The output is deterministic: the same photo and settings always give the same mosaic.

## The app

The app is live at **[emojiart.mattferre.com](https://emojiart.mattferre.com)**. It runs the same algorithm in the browser.

### The studio

Upload a photo, pick how many emojis to use, and drag the slider to compare your original with the mosaic.

![The Emoji Art studio comparing an original with its emoji mosaic](docs/images/studio.webp)

### Emoji count

**Low**, **Medium** and **High** trade boldness for likeness. The same portrait goes from about 1,900 to 22,571 emojis.

![The same portrait at low, medium and high emoji count](docs/images/emoji-count.webp)

### Apple or Twemoji

On a Mac or iPhone you can switch between your device's Apple emojis and the bundled Twemoji set. Each set is color-measured separately, so each style picks its own best emojis. Windows and Android use Twemoji.

![The same portrait rendered with Apple emojis and with Twemoji](docs/images/apple-vs-twemoji.webp)

### Made of

With Apple emojis you can also build the portrait from **All** emojis, only **Hearts** or only **Food**.

## How it works

Every step is commented in [`src/emoji-mosaic.js`](src/emoji-mosaic.js).

1. **Measure every emoji once.** For each emoji: its average color, brightness, color spread and how much of its square it fills. Apple emojis are measured from the visitor's own font. Twemoji arrives pre-measured with its sprite sheet.
2. **Find the backdrop.** Flat areas that touch the edge of the photo are treated as background and get calm, even emojis.
3. **Split the photo where it's busy.** The image is cut into a grid. Cells with detail (eyes, hair, edges) are split again, up to four levels, so fine features get small emojis and flat areas get big ones.
4. **Match and paint.** Each cell gets the closest-colored emoji, with a little controlled randomness so the texture never repeats. Big marks are painted first, fine ones on top.
5. **Keep themes readable.** Hearts and Food have few emojis, so copies would merge into flat color. Touching emojis have to look different, and each one makes up for the color its neighbors missed. More emojis fill the gaps, so there's no background showing through.
6. **Export (in the app).** Save a PNG up to 3,840 px, copy it or share it, with an optional `EMOJI ART · mattferre.com` signature strip.

**Private by design.** Everything runs in the browser. Photos never leave the device. No uploads, accounts, cookies or analytics.

## Project layout

```
src/
  emoji-mosaic.js       the algorithm, on its own
  emoji-names.json      emojis and their Unicode names
examples/
  node.js               photo in, emoji PNG out
  browser.html          minimal page using the algorithm
twemoji/
  twemoji15.webp/.json  Twemoji sprite sheet and its measured colors
  LICENSE.txt           Twemoji license
docs/images/            pictures used in this README
```

## License

The code is [MIT](LICENSE), so you can use it in your own projects. Twemoji artwork has its own license (below).

## Credits

- Built-in emojis: [Twemoji](https://github.com/jdecked/twemoji) by Twitter, Inc. and contributors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See `twemoji/LICENSE.txt`.
- Emoji names and sequences: Unicode Emoji data, © Unicode, Inc.
- Example photo: NASA, public domain (via scikit-image).
- Apple emojis are drawn by the visitor's own device and are not included here.

A creative experiment by [Matt Ferre](https://www.mattferre.com).
