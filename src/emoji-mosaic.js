// Emoji Art mosaic algorithm.
//
// Turns a photo into a portrait made of thousands of real emoji. It's the
// same algorithm that runs on https://emojiart.mattferre.com, with no
// dependencies. It works in the browser (canvas or OffscreenCanvas) and in
// Node with any canvas library that has the standard 2D API, such as
// @napi-rs/canvas.
//
// How it works, in four steps:
//   1. Measure every emoji. Each emoji's visible pixels are averaged into one
//      color, together with how much it varies, how much of its box it covers
//      and how many dark pixels it has.
//   2. Find the backdrop. Flat regions that touch the edge of the photo are
//      flood-filled and treated as background, so they get calm, even marks.
//   3. Split the photo into adaptive tiles. Every 8x8 block of a small
//      thumbnail is split into quarters, recursively (up to 4 levels), wherever
//      light or color changes a lot. Detailed areas get small emoji and flat
//      areas get large ones.
//   4. Match and stamp. Each tile picks an emoji whose average color is
//      closest in a perceptual color space, with a little randomness among
//      near-equal choices so the mosaic doesn't repeat. Large marks are drawn
//      first, so the finest strokes stay on top. Every emoji is drawn at full
//      opacity in its true colors: there is no tint or blend over the result.
//
// Portraits can also be made of one theme only, hearts or food. A theme has
// few emoji, so step 4 works differently there: see paintTheme() below.

/** Color used behind transparent photos and when no backdrop is found. */
export const MATTE = [20, 19, 21]

/** Emoji per side of the longest edge at each detail level (low, medium, high). */
export const DETAIL_GRID = [16, 24, 48]

/**
 * Map RGB to a simple perceptual space: weighted lightness plus two
 * color-difference axes. Distances here track what the eye notices better
 * than raw RGB.
 */
export function colorVector(r, g, b) {
  return [(0.2126 * r + 0.7152 * g + 0.0722 * b) * 1.24, (r - g) * 0.66, (b - g) * 0.69]
}

const dist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

const familyOf = name => name.replace(/:.*skin tone.*/, '').replace(/^(man|woman) /, 'person ')

const plainId = id => id.replace(/\ufe0f/g, '')
const HEARTS = new Set(['💌', '💘', '💝', '💖', '💗', '💓', '💞', '💕', '💟', '❣', '💔', '❤\u200d🔥', '❤\u200d🩹',
  '❤', '🩷', '🧡', '💛', '💚', '💙', '🩵', '💜', '🤎', '🖤', '🩶', '♥'])

// Emoji names follow Unicode order: food and drink runs from grapes to ice.
function foodIds(names) {
  const ids = Object.keys(names)
  return new Set(ids.slice(ids.findIndex(id => names[id] === 'grapes'), ids.findIndex(id => names[id] === 'chopsticks')))
}

/**
 * The emoji of a set that belong to a theme: 'hearts' or 'food'. Used by
 * renderMosaic({ only }), and handy for listing what a portrait can contain.
 *
 * The plain white heart is left out on purpose: next to copies of itself it
 * reads as a flat gray patch, not as hearts.
 */
export function themePalette(set, theme) {
  if (theme === 'hearts') return set.palette.filter(p => HEARTS.has(plainId(p.id)))
  if (theme === 'food') return set.palette.filter(p => p.food)
  throw Error(`Unknown theme "${theme}". Use 'hearts' or 'food'.`)
}

const defaultCanvas = (w, h) => {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  if (typeof document !== 'undefined') return Object.assign(document.createElement('canvas'), { width: w, height: h })
  throw Error('Pass createCanvas(width, height) when there is no DOM, for example from @napi-rs/canvas.')
}

/**
 * True when a palette has enough emoji and enough range (darks, lights and
 * varied hues) to draw a convincing portrait.
 */
export function isUsablePalette(palette) {
  if (palette.length < 1000) return false
  const bins = new Set(palette.map(({ rgb: [r, g, b] }) => (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5)))
  return bins.size >= 65 && palette.some(p => Math.max(...p.rgb) < 85) && palette.some(p => Math.min(...p.rgb) > 205)
}

/**
 * Build an emoji set from a sprite sheet with precomputed measurements, such
 * as the bundled Twemoji sheet (twemoji/twemoji15.webp + twemoji/twemoji15.json).
 *
 * @param rows   Parsed JSON: [index, left, top, width, height, pixels, r, g, b, variance, darkPixels][]
 * @param sheet  The loaded sprite image (64 emoji per row, 48 px cells).
 * @param names  Parsed src/emoji-names.json ({ emoji: name }); row indexes refer to its key order.
 */
export function paletteFromSprite(rows, sheet, names) {
  const ids = Object.keys(names), food = foodIds(names)
  const palette = rows.map(([i, l, t, w, h, n, r, g, b, variance, dark]) => {
    const id = ids[i], rgb = [r, g, b]
    return {
      id, name: names[id], family: familyOf(names[id]), food: food.has(id), rgb, variance,
      bright: Math.min(...rgb) > 221, shadows: dark / n,
      x: i % 64 * 48 + l, y: (i >> 6) * 48 + t, w, h,
      c: colorVector(r, g, b), coverage: n / Math.max(w, h) ** 2,
    }
  })
  return { palette, atlas: sheet, sprite: true }
}

/**
 * Build an emoji set by drawing each emoji with a color font, for example
 * Apple Color Emoji on a Mac. Emoji the font can't draw in color are skipped.
 * Check the result with isUsablePalette() before using it.
 */
export function paletteFromFont(names, { font = '"Apple Color Emoji",sans-serif', createCanvas = defaultCanvas } = {}) {
  const palette = [], atlas = createCanvas(3072, 3072)
  const s = createCanvas(64, 64), c = s.getContext('2d', { willReadFrequently: true }), ctx = atlas.getContext('2d')
  c.font = '46px ' + font; c.textAlign = 'center'; c.textBaseline = 'middle'
  const food = foodIds(names), queue = Object.keys(names), all = queue.length
  for (const [at, id] of queue.entries()) {
    if (c.measureText(id).width > 61) continue
    c.clearRect(0, 0, 64, 64); c.fillText(id, 32, 32)
    const d = c.getImageData(0, 0, 64, 64).data
    let l = 64, r = 0, t = 64, b = 0, n = 0, color = 0, squares = 0, shadows = 0, R = 0, G = 0, B = 0
    for (let i = 0; i < 4096; i++) {
      const k = i * 4, x = i % 64, y = i >> 6
      if (d[k + 3] < 100) continue
      if (Math.max(d[k], d[k + 1], d[k + 2]) < 158) shadows++
      squares += d[k] ** 2 + d[k + 1] ** 2 + d[k + 2] ** 2
      n++; R += d[k]; G += d[k + 1]; B += d[k + 2]
      if (Math.max(d[k], d[k + 1], d[k + 2]) - Math.min(d[k], d[k + 1], d[k + 2]) > 18) color++
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y)
    }
    // Monochrome fallback glyphs normally fail this color check.
    const colorless = color < 12 && !['⚫', '🖤', '⬛'].includes(id)
    // The gray heart has no color of its own. Keep it for the hearts theme
    // only, measured last so the rest of the set isn't affected.
    const themeOnly = colorless && id === '🩶'
    if (themeOnly && at < all) { queue.push(id); continue }
    if (n < 440 || (colorless && !themeOnly)) continue
    const w = r - l + 1, h = b - t + 1, j = palette.length, x = j % 64 * 48, y = (j >> 6) * 48
    ctx.drawImage(s, l, t, w, h, x, y, 46, 46)
    palette.push({
      id, name: names[id], family: familyOf(names[id]), food: food.has(id), themeOnly, rgb: [R / n, G / n, B / n],
      variance: Math.max(0, squares / n - (R * R + G * G + B * B) / (n * n)),
      bright: Math.min(R, G, B) / n > 221, shadows: shadows / n, x, y, w, h,
      c: colorVector(R / n, G / n, B / n), coverage: n / Math.max(w, h) ** 2,
    })
    if (palette.length === 4096) break
  }
  return { palette, atlas, sprite: false }
}

/**
 * Give every emoji in a set its own small canvas. Browsers draw from one big
 * sprite sheet quickly, but some Node canvas libraries copy the whole sheet
 * on every draw. Call this once after building a set when running in Node.
 */
export function splitAtlas(set, createCanvas = defaultCanvas) {
  for (const p of set.palette) {
    const sw = set.sprite ? p.w : 46, sh = set.sprite ? p.h : 46
    p.image = createCanvas(sw, sh)
    p.image.getContext('2d').drawImage(set.atlas, p.x, p.y, sw, sh, 0, 0, sw, sh)
  }
  return set
}

/** Draw one emoji from a set, centered on (x, y), scaled by k. */
export function drawEmoji(ctx, set, p, x, y, k) {
  const sw = set.sprite ? p.w : 46, sh = set.sprite ? p.h : 46
  if (p.image) ctx.drawImage(p.image, 0, 0, sw, sh, x - p.w * k / 2, y - p.h * k / 2, p.w * k, p.h * k)
  else ctx.drawImage(set.atlas, p.x, p.y, sw, sh, x - p.w * k / 2, y - p.h * k / 2, p.w * k, p.h * k)
}

// Flood-fill low-texture regions connected to the frame's edge. Returns a mask
// (2 = backdrop) and one backdrop color estimated from similar edge samples.
function findBackdrop(data, w, h) {
  const mask = new Uint8Array(w * h), queue = new Int32Array(w * h)
  let tail = 0, edge = 0
  const bins = new Map()
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, j = i * 4
    let range = 0
    for (let k = 0; k < 3; k++) {
      const a = data[j + k], l = x ? data[j + k - 4] : a, r = x + 1 < w ? data[j + k + 4] : a
      const t = y ? data[j + k - 4 * w] : a, b = y + 1 < h ? data[j + k + 4 * w] : a
      range = Math.max(range, Math.max(a, l, r, t, b) - Math.min(a, l, r, t, b))
    }
    if (range > 20) continue
    if (x && y && x < w - 1 && y < h - 1) { mask[i] = 1; continue }
    mask[i] = 2; queue[tail++] = i; edge++
    const rgb = [data[j], data[j + 1], data[j + 2]]
    const key = (rgb[0] >> 4) * 256 + (rgb[1] >> 4) * 16 + (rgb[2] >> 4)
    const bin = bins.get(key) || [0, 0, 0, 0]
    for (let k = 0; k < 3; k++) bin[k] += rgb[k]
    bin[3]++; bins.set(key, bin)
  }
  const visit = i => { if (mask[i] === 1) { mask[i] = 2; queue[tail++] = i } }
  for (let head = 0; head < tail; head++) {
    const i = queue[head]
    if (i % w) visit(i - 1)
    if (i % w !== w - 1) visit(i + 1)
    visit(i - w); visit(i + w)
  }
  // The most common edge color, merged with neighboring color bins.
  const colors = [...bins.values()].map(([r, g, b, n]) => [r / n, g / n, b / n, n])
  const base = [...MATTE]
  let peak = 0
  for (const a of colors) {
    let r = 0, g = 0, b = 0, n = 0
    for (const c of colors) {
      if (Math.max(Math.abs(a[0] - c[0]), Math.abs(a[1] - c[1]), Math.abs(a[2] - c[2])) > 26) continue
      r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; n += c[3]
    }
    if (n > peak) { peak = n; base[0] = r / n; base[1] = g / n; base[2] = b / n }
  }
  // A gradient or mixed backdrop has no dominant color: use the average.
  if (edge && peak < edge * 0.32) {
    for (let k = 0; k < 3; k++) base[k] = colors.reduce((sum, c) => sum + c[k] * c[3], 0) / edge
  }
  if (tail < 0.025 * w * h || edge < 0.14 * (w + h)) { mask.fill(0); return { mask, base: MATTE } }
  return { mask, base: base.map(Math.round) }
}

const neutralShadow = (r, g, b) => {
  const peak = Math.max(r, g, b)
  return peak <= 88 && peak - Math.min(r, g, b) <= 18
}

/**
 * Render a photo as an emoji mosaic.
 *
 * @param photo  Any drawable image: <img>, ImageBitmap, canvas, or a Node canvas Image.
 * @param set    An emoji set from paletteFromSprite() or paletteFromFont().
 * @param options.detail        0 = low, 1 = medium, 2 = high (more, smaller emoji).
 * @param options.only          'hearts' or 'food' for a portrait made of that theme only. Made for
 *                               Apple emoji: flat sets like Twemoji melt into areas of one color.
 * @param options.size          Output size of the longest edge in pixels (default 3840).
 * @param options.canvas        Canvas to draw into. Created when omitted.
 * @param options.createCanvas  (w, h) => canvas, needed outside the browser.
 * @returns { canvas, total, unique, counts } where counts maps each emoji to how often it was used.
 */
export function renderMosaic(photo, set, { detail = 1, only, size = 3840, canvas, createCanvas = defaultCanvas } = {}) {
  const palette = only ? themePalette(set, only) : set.palette.filter(p => !p.themeOnly)
  if (only ? !palette.length : !isUsablePalette(palette)) throw Error('This emoji set is too small or too narrow to draw a portrait.')
  const level = detail
  const count = DETAIL_GRID[level], step = size / count
  const pw = photo.naturalWidth || photo.width, ph = photo.naturalHeight || photo.height, ar = pw / ph
  const cols = Math.max(1, Math.round(count * Math.min(1, ar))), rows = Math.max(1, Math.round(count * Math.min(1, 1 / ar)))

  // Analyse an 8 px per emoji thumbnail of the photo.
  const w = cols * 8, h = rows * 8, a = createCanvas(w, h), c = a.getContext('2d')
  c.fillStyle = 'rgb(' + MATTE.join(',') + ')'; c.fillRect(0, 0, w, h); c.drawImage(photo, 0, 0, w, h)
  const data = c.getImageData(0, 0, w, h).data
  const { mask, base } = findBackdrop(data, w, h)

  const art = canvas || createCanvas(cols * step, rows * step)
  art.width = cols * step; art.height = rows * step
  const out = art.getContext('2d')
  const lightMatte = Math.min(...base) > 200
  out.fillStyle = 'rgb(' + base.join(',') + ')'
  out.fillRect(0, 0, art.width, art.height)

  // Seeded randomness: the same photo always gives the same mosaic.
  let seed = 8123, total = 0
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296)
  const bins = new Map(), counts = new Map()
  const draw = (p, x, y, k) => drawEmoji(out, set, p, x, y, k)

  // Emoji for pure white areas: clouds and white shapes in Twemoji, the
  // brightest clean emoji otherwise.
  const whites = palette.filter(p => p.bright && p.shadows < 0.006)
  const clean = set.sprite
    ? palette.filter(p => ['cloud', 'white heart', 'white circle'].includes(p.name))
    : whites.length ? whites : palette.slice().sort((a, b) => b.c[0] - a.c[0]).slice(0, 2)

  // The 18 closest emoji to a color, grouped by family (so skin-tone variants
  // of one emoji count as one choice). Cached per 5-bit color bin.
  function nearby(r, g, b) {
    const key = (r >> 3) * 1024 + (g >> 3) * 32 + (b >> 3)
    if (bins.has(key)) return bins.get(key)
    const center = colorVector(r, g, b)
    const nearest = []
    for (const p of palette) {
      const d = dist(center, p.c) + 0.65 * ((r - p.rgb[0]) ** 2 + (g - p.rgb[1]) ** 2 + (b - p.rgb[2]) ** 2)
      if (nearest.length === 18 && d >= nearest[17].d) continue
      let i = nearest.length
      while (i && nearest[i - 1].d > d) i--
      nearest.splice(i, 0, { p, d })
      if (nearest.length > 18) nearest.pop()
    }
    const families = new Map()
    for (const { p } of nearest) {
      if (!families.has(p.family)) families.set(p.family, [])
      families.get(p.family).push(p)
    }
    const choices = [...families.values()]
    bins.set(key, choices)
    return choices
  }

  // For backdrop tiles: emoji that are flat, well filled and close in hue, so
  // the background reads as one calm surface. Flags are left out.
  const plainBins = new Map()
  const unmarked = palette.filter(p => !p.name.startsWith('flag:'))
  const backdropPalette = unmarked.length ? unmarked : palette
  function plainChoices(r, g, b) {
    const key = (r >> 3) * 1024 + (g >> 3) * 32 + (b >> 3)
    if (plainBins.has(key)) return plainBins.get(key)
    const target = colorVector(r, g, b)
    const ranked = []
    for (const p of backdropPalette) {
      const error = dist(target, p.c) + 0.4 * ((r - p.rgb[0]) ** 2 + (g - p.rgb[1]) ** 2 + (b - p.rgb[2]) ** 2)
      const cost = error + 0.88 * p.variance + 17000 * Math.max(0, 0.67 - p.coverage) +
        1.4 * ((r - g - p.rgb[0] + p.rgb[1]) ** 2 + (b - g - p.rgb[2] + p.rgb[1]) ** 2)
      if (ranked.length === 4 && cost >= ranked[3].cost) continue
      const choice = { p, cost }
      let j = ranked.length
      while (j && ranked[j - 1].cost > cost) j--
      ranked.splice(j, 0, choice)
      if (ranked.length > 4) ranked.pop()
    }
    const pool = ranked.filter(item => item.cost <= ranked[0].cost * 1.65 + 850)
    plainBins.set(key, pool)
    return pool
  }

  // Black emoji for deep neutral shadows.
  const ink = palette.filter(p => ['⚫', '🖤', '⬛'].includes(p.id) && Math.max(...p.rgb) < 95)
  if (!ink.length) ink.push(plainChoices(0, 0, 0)[0].p)

  // Choose and draw the emoji for one tile.
  function stamp(x, y, size, r, g, b, plain) {
    const paper = Math.min(r, g, b) > 210 && Math.max(r, g, b) - Math.min(r, g, b) < 25
    const v = colorVector(r, g, b)
    let score = Infinity, best, scale = 1
    if (neutralShadow(r, g, b)) {
      best = ink[Math.floor(rand() * ink.length)]
      scale = 0.78
    } else if (plain && !paper) {
      const pool = plainChoices(r, g, b)
      best = pool[Math.floor(rand() * pool.length)].p
      // Grow backdrop marks the further they are from the backdrop color.
      const separation = Math.max(Math.abs(r - base[0]), Math.abs(g - base[1]), Math.abs(b - base[2]))
      const mix = Math.min(1, separation / 55)
      scale = mix < 1 ? 0.9 + 0.33 * mix : 1.23
    } else if (paper) {
      best = clean[Math.floor(rand() * clean.length)]
    } else for (const group of nearby(r, g, b)) {
      // One random member per family, scored with jitter so near-ties vary.
      const p = group[Math.floor(rand() * group.length)]
      const delta = dist(v, p.c) + 0.65 * ((r - p.rgb[0]) ** 2 + (g - p.rgb[1]) ** 2 + (b - p.rgb[2]) ** 2)
      const cost = (delta + 480) * (1 + rand() * 0.45) + Math.max(0, 0.65 - p.coverage) * 1800
      if (cost < score) { score = cost; best = p }
    }
    const p = best, k = size * scale * (paper && lightMatte ? 0.90 + 0.18 * rand() : 1.24 + 0.15 * rand()) / Math.max(p.w, p.h)
    draw(p, x, y, k)
    total++; counts.set(p.id, (counts.get(p.id) || 0) + 1)
  }

  // Themed portraits. A small set repeats a lot, and copies of one emoji merge
  // into a flat color. So touching emoji must differ, and each one makes up for
  // the color its neighbors missed (error diffusion). The mix reads as the
  // right tone from afar and as separate emoji up close.
  function paintTheme(leaves) {
    const skins = new Map(), grid = new Array(w * h)
    // The most common color of an emoji, which is what melts into a neighbor.
    function skin(p) {
      if (skins.has(p)) return skins.get(p)
      const s = createCanvas(24, 24), c = s.getContext('2d', { willReadFrequently: true }), bins = new Map()
      drawEmoji(c, set, p, 12, 12, 24 / Math.max(p.w, p.h))
      const d = c.getImageData(0, 0, 24, 24).data
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 250) continue
        const key = (d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4), bin = bins.get(key) || [0, 0, 0, 0]
        bin[0] += d[i]; bin[1] += d[i + 1]; bin[2] += d[i + 2]; bin[3]++; bins.set(key, bin)
      }
      const [r, g, b, n] = [...bins.values()].sort((a, b) => b[3] - a[3])[0] || [...p.rgb, 1]
      const color = colorVector(r / n, g / n, b / n)
      skins.set(p, color)
      return color
    }
    // Tiles already filled around this one.
    function touching(l) {
      const list = new Set(), n = l.units
      for (let i = -1; i <= n; i++) for (const [x, y] of [[l.gx + i, l.gy - 1], [l.gx + i, l.gy + n], [l.gx - 1, l.gy + i], [l.gx + n, l.gy + i]]) {
        if (x >= 0 && y >= 0 && x < w && y < h && grid[y * w + x]) list.add(grid[y * w + x])
      }
      return [...list]
    }
    // How much two neighbors would merge, from 0 (clearly different) up. A
    // shaded emoji keeps its outline next to a copy of itself, a flat one doesn't.
    const alike = (p, o) => {
      const gap = dist(skin(p), skin(o))
      return gap < 900 ? (1 - gap / 900) * (o === p ? 1.3 : 1) * Math.max(0.1, 1 - Math.max(p.variance, o.variance) / 2000) : 0
    }
    // Closest color, with jitter and a penalty for merging with the neighbors.
    function choose(target, near, avoid, from = palette) {
      let score = Infinity, best
      for (const p of from) {
        let cost = 3 * (target[0] - p.c[0]) ** 2 + 3 * ((target[1] - p.c[1]) ** 2 + (target[2] - p.c[2]) ** 2)
        cost = (cost + 400) * (1 + rand() * 0.5) + Math.max(0, 0.65 - p.coverage) * 2500
        if (cost >= score) continue
        for (const o of near) cost += alike(p, o.pick) * 22000
        if (avoid && alike(p, avoid) > 0.2) cost += 1e5
        if (cost < score) { score = cost; best = p }
      }
      return best
    }
    for (const l of leaves.sort((a, b) => a.depth - b.depth || a.order - b.order)) {
      const near = touching(l), want = colorVector(l.r, l.g, l.b)
      l.want = want.slice()
      for (let i = 0; i < 3; i++) {
        let miss = 0
        for (const o of near) miss += o.miss[i] / near.length
        want[i] += miss * 0.4
      }
      l.pick = choose(want, near)
      l.miss = want.map((v, i) => Math.max(-60, Math.min(60, v - l.pick.c[i])))
      for (let y = 0; y < l.units; y++) for (let x = 0; x < l.units; x++) grid[(l.gy + y) * w + l.gx + x] = l
    }
    const place = (p, x, y, size) => {
      draw(p, x, y, size / Math.max(p.w, p.h))
      total++; counts.set(p.id, (counts.get(p.id) || 0) + 1)
    }
    // Three layers, so what shows between emoji is more emoji: a large one
    // behind each tile, one on every tile corner, then the tile's own pick.
    const solid = palette.filter(p => p.coverage > 0.6)
    for (const l of leaves) l.back = choose(l.want, [], l.pick, solid.length ? solid : palette)
    for (const l of leaves) place(l.back, l.x + l.size / 2, l.y + l.size / 2, l.size * 2.1)
    // Tiles share corners. Leaves run large to small, so the first visit is the
    // largest and one emoji covers the corner for all of them.
    const corners = new Uint8Array((w + 1) * (h + 1))
    for (const l of leaves) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const at = (l.gy + dy * l.units) * (w + 1) + l.gx + dx * l.units
      if (corners[at]++) continue
      place(choose(l.want, [], l.pick), l.x + l.size * dx, l.y + l.size * dy, l.size * 0.8)
    }
    for (const l of leaves) {
      place(l.pick, l.x + l.size * (0.5 + (rand() - 0.5) * 0.1), l.y + l.size * (0.5 + (rand() - 0.5) * 0.1), l.size * (1.12 + 0.1 * rand()))
    }
  }

  // Quadtree: split a block into quarters while it has enough contrast.
  // Each level has its own threshold, and a little randomness keeps the
  // tile grid from looking mechanical.
  const layers = [[], [], [], []], leaves = []
  function tile(x, y, size, depth) {
    let smooth = 0, r = 0, g = 0, b = 0, min = 256, max = -1, lo = 510, hi = -510
    for (let j = y; j < y + size; j++) for (let i = x; i < x + size; i++) {
      const k = 4 * (j * w + i), R = data[k], G = data[k + 1], B = data[k + 2]
      if (mask[j * w + i] === 2) smooth++
      const light = 0.25 * R + 0.6 * G + 0.15 * B, chroma = R - B
      r += R; g += G; b += B
      min = Math.min(min, light); max = Math.max(max, light)
      lo = Math.min(lo, chroma); hi = Math.max(hi, chroma)
    }
    const n = size * size, contrast = max - min + (hi - lo) * 0.32
    const factor = size * step / 8
    const split = (depth <= level || (level === 0 && depth === 1 && contrast > 95)) && (contrast > [14, 27, 42][depth] ||
      (depth === 0 && rand() < 0.63) || (depth === 1 && rand() < 0.075))
    if (only) {
      if (!split) leaves.push({ x: x * step / 8, y: y * step / 8, gx: x, gy: y, units: size, size: factor, depth, r: r / n, g: g / n, b: b / n, order: rand() })
    }
    // Fill behind dark tiles with their own gray so transparent emoji corners
    // don't show the backdrop through black areas.
    if (!only && !split && neutralShadow(r / n, g / n, b / n)) {
      const gray = Math.round((r + g + b) / (3 * n))
      out.fillStyle = 'rgb(' + gray + ',' + gray + ',' + gray + ')'
      out.fillRect(x * step / 8, y * step / 8, factor, factor)
    }
    // Leaf tiles get an emoji. Top-level blocks always keep one as an
    // underlayer, which fills gaps between smaller emoji.
    if (!only && (!split || depth === 0)) {
      const jitter = depth === 3 ? 0.07 : 0.15
      const plain = smooth >= n * 0.7 && contrast < 36 &&
        (Math.max(Math.abs(r / n - base[0]), Math.abs(g / n - base[1]), Math.abs(b / n - base[2])) < 90 || contrast < 10)
      layers[depth].push([(x + size * 0.5) * step / 8 + (rand() - 0.5) * factor * jitter,
        (y + size * 0.5) * step / 8 + (rand() - 0.5) * factor * jitter,
        factor * (0.88 + 0.24 * rand()), r / n, g / n, b / n, rand(), plain])
    }
    if (split) for (let dy = 0; dy < size; dy += size / 2) for (let dx = 0; dx < size; dx += size / 2)
      tile(x + dx, y + dy, size / 2, depth + 1)
  }
  for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) tile(x, y, 8, 0)
  if (only) paintTheme(leaves)

  // White areas first get a staggered layer of clouds, so they look soft.
  const cloud = palette.find(p => p.name === 'cloud')
  if (cloud) {
    const cells = new Set()
    for (const [x, y, , r, g, b] of layers[0]) {
      if (Math.min(r, g, b) > 210 && Math.max(r, g, b) - Math.min(r, g, b) < 25)
        cells.add(Math.floor(x / step) + ',' + Math.floor(y / step))
    }
    let clouds = 0
    for (const cell of cells) {
      const [col, row] = cell.split(',').map(Number)
      for (let j = 0; j < 3; j++) {
        draw(cloud, (col + (j % 2 ? 0.13 : 0.63)) * step, (row + (j + 0.5) / 3) * step, step * 1.52 / cloud.w)
        clouds++
      }
    }
    if (clouds) counts.set(cloud.id, clouds)
    total += clouds
  }

  // Largest emoji first, shuffled within each layer, finest strokes last.
  for (const layer of layers) {
    layer.sort((a, b) => a[6] - b[6])
    for (const [x, y, size, r, g, b, , plain] of layer) stamp(x, y, size, r, g, b, plain)
  }
  return { canvas: art, total, unique: counts.size, counts }
}
