<p align="center">
  <img src="docs/images/hero.webp" alt="Emoji Art: one image, 22,571 emoji" width="100%">
</p>

<h1 align="center">Emoji Art</h1>

<p align="center">
  <strong>Looks like you. Made of emoji.</strong><br>
  Turn any photo into a portrait built from thousands of real emoji, then zoom in until you can see every one.
</p>

<p align="center">
  <a href="https://emojiart.mattferre.com"><strong>Try it live → emojiart.mattferre.com</strong></a>
</p>

---

## The studio

Upload a photo, pick how many emoji to use, and drag the slider to compare your original with the mosaic.

![The Emoji Art studio comparing an original with its emoji mosaic](docs/images/studio.webp)

## Zoom in

It isn't a filter. Every mark is a real emoji, drawn at full opacity in its true colors. Zoom up to 8× and the lettering on this cover turns into individual red and black emoji.

![Close-up of red and black emoji forming hand-drawn lettering](docs/images/zoom-detail.webp)

## Emoji count

**Low**, **Medium** and **High** trade boldness for likeness. The same portrait goes from about 1,900 to 22,571 emoji.

![The same portrait at low, medium and high emoji count](docs/images/emoji-count.webp)

## Apple or Twemoji

On a Mac or iPhone you can switch between your device's Apple emoji and the bundled Twemoji set. Each set is color-measured separately, so each style picks its own best emoji. Windows and Android use Twemoji.

![The same portrait rendered with Apple emoji and with Twemoji](docs/images/apple-vs-twemoji.webp)

## How it works

1. **Measure every emoji once.** For each emoji: its average color, brightness, color spread and how much of its square it fills. Apple emoji are measured from the visitor's own font. Twemoji arrives pre-measured with its sprite sheet.
2. **Split the photo where it's busy.** The image is cut into a grid. Cells with detail (eyes, hair, edges) are split again, up to four levels, so fine features get small emoji and flat areas get big ones.
3. **Match and paint.** Each cell gets the closest-colored emoji, with a little controlled randomness so the texture never repeats. Big marks are painted first, fine ones on top.
4. **Export.** Save a PNG up to 3,840 px, copy it or share it, with an optional `EMOJI ART · mattferre.com` signature strip.

**Private by design.** Everything runs in the browser. Photos never leave the device. No uploads, accounts, cookies or analytics.

## Run it locally

No build step, no dependencies:

```sh
cd site
python3 -m http.server 8000
# open http://localhost:8000
```

## Project layout

```
site/
  index.html            the whole app: markup, styles and script
  twemoji15.webp/.json  Twemoji sprite sheet and its measured colors
  *.bin, tw-*.bin       pre-built demo mosaics (Apple and Twemoji)
  vercel.json           production security headers
docs/images/            pictures used in this README
```

The original photos behind the demo portraits are not included, so in a local copy the Compare slider works on your own uploads.

## Credits

- Built-in emoji: [Twemoji](https://github.com/jdecked/twemoji) by Twitter, Inc. and contributors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See `site/twemoji-package-license.txt`.
- Emoji names and sequences: Unicode Emoji data, © Unicode, Inc.
- Apple emoji are drawn by the visitor's own device and are not included here.

A creative experiment by [Matt Ferre](https://www.mattferre.com).
