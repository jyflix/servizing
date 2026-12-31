/*
 * Small drawn pictures that stand in for the photos people take of a problem and of the finished work. They are painted here,
 * pixel by pixel, so that the demo needs no image files and works without a network.
 */
const [WIDE, HIGH, SCALE] = [480, 360, 1.5]

/** A shape says how far a point is from its edge. Inside is negative. All lengths are on a sheet of 320 by 240. */
interface Shape {
  box: [left: number, top: number, right: number, bottom: number]
  far: (x: number, y: number) => number
}
// `Math.hypot` is many times slower.
const length = (x: number, y: number) => Math.sqrt(x * x + y * y)
function rect(x: number, y: number, w: number, h: number, round = 0, turn = 0): Shape {
  const [cx, cy, cos, sin, reach] = [x + w / 2, y + h / 2, Math.cos(turn), Math.sin(turn), turn ? length(w, h) / 2 : 0]
  return {
    box: reach ? [cx - reach, cy - reach, cx + reach, cy + reach] : [x, y, x + w, y + h],
    far: (px, py) => {
      const dx = px - cx
      const dy = py - cy
      const qx = Math.abs(dx * cos + dy * sin) - w / 2 + round
      const qy = Math.abs(dy * cos - dx * sin) - h / 2 + round
      return length(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - round
    },
  }
}
const circle = (cx: number, cy: number, r: number, flat = 1): Shape => ({ box: [cx - r, cy - r * flat, cx + r, cy + r * flat], far: (x, y) => (length(x - cx, (y - cy) / flat) - r) * flat })
const ring = (cx: number, cy: number, r: number, width: number): Shape => ({ box: [cx - r - width, cy - r - width, cx + r + width, cy + r + width], far: (x, y) => Math.abs(length(x - cx, y - cy) - r) - width / 2 })
/** A stroke with round ends through several points. */
function line(width: number, ...points: [number, number][]): Shape {
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])]
  return {
    box: [Math.min(...xs) - width / 2, Math.min(...ys) - width / 2, Math.max(...xs) + width / 2, Math.max(...ys) + width / 2],
    far: (x, y) => {
      let least = Infinity
      for (let i = 1; i < points.length; i++) {
        const [ax, ay, dx, dy] = [xs[i - 1]!, ys[i - 1]!, xs[i]! - xs[i - 1]!, ys[i]! - ys[i - 1]!]
        const along = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
        least = Math.min(least, length(x - ax - along * dx, y - ay - along * dy))
      }
      return least - width / 2
    },
  }
}
const channels = (colour: string) => [parseInt(colour.slice(1, 3), 16), parseInt(colour.slice(3, 5), 16), parseInt(colour.slice(5, 7), 16)] as const

class Sheet {
  readonly pixels = new Uint8Array(WIDE * HIGH * 3)

  /** Paints a shape in one colour, or fading from the first at the top to the second at the bottom. `soft` blurs its edge. */
  paint({ box, far }: Shape, colour: string | [string, string], { opacity = 1, soft = 0 } = {}): this {
    const [r0, g0, b0] = channels(typeof colour === 'string' ? colour : colour[0])
    const [r1, g1, b1] = channels(typeof colour === 'string' ? colour : colour[1])
    const half = (soft || 1 / SCALE) / 2
    const [x0, y0] = [Math.max(0, Math.floor((box[0] - half) * SCALE)), Math.max(0, Math.floor((box[1] - half) * SCALE))]
    const [x1, y1] = [Math.min(WIDE, Math.ceil((box[2] + half) * SCALE)), Math.min(HIGH, Math.ceil((box[3] + half) * SCALE))]
    for (let y = y0; y < y1; y++) {
      const at = (y + 0.5) / SCALE
      const down = Math.max(0, Math.min(1, (at - box[1]) / (box[3] - box[1])))
      const r = r0 + (r1 - r0) * down
      const g = g0 + (g1 - g0) * down
      const b = b0 + (b1 - b0) * down
      for (let x = x0; x < x1; ) {
        const d = far((x + 0.5) / SCALE, at)
        // Nothing changes between here and the nearest edge, so that stretch is done in one go. A wide blur changes slowly.
        const same = Math.max(1, Math.floor((Math.abs(d) - half) * SCALE), Math.floor(soft / 10))
        if (d < half) this.blend(y * WIDE + x, y * WIDE + Math.min(x1, x + same), r, g, b, Math.min(1, 0.5 - d / half / 2) * opacity)
        x += same
      }
    }
    return this
  }
  private blend(from: number, to: number, r: number, g: number, b: number, cover: number) {
    const p = this.pixels
    const keep = 1 - cover
    for (let i = from * 3; i < to * 3; i += 3) {
      p[i] = p[i]! * keep + r * cover
      p[i + 1] = p[i + 1]! * keep + g * cover
      p[i + 2] = p[i + 2]! * keep + b * cover
    }
  }
  /** Fills everything behind the scene. */
  back(colour: [string, string]): this {
    return this.paint(rect(-10, -10, 340, 260), colour)
  }
  tiles(size: number, colour: string, opacity = 0.7): this {
    for (let x = size / 2; x < 320; x += size) this.paint(rect(x - 0.8, 0, 1.6, 240), colour, { opacity })
    for (let y = size / 2; y < 240; y += size) this.paint(rect(0, y - 0.8, 320, 1.6), colour, { opacity })
    return this
  }
  drop(x: number, y: number, size = 5): this {
    return this.paint(line(size * 0.7, [x, y - size * 1.3], [x, y]), '#4f9fc9').paint(circle(x, y, size), '#4f9fc9').paint(circle(x - size * 0.3, y, size * 0.3), '#d6eef8')
  }
  /** The mark of something clean. */
  gleam(x: number, y: number, size = 9): this {
    return this.paint(line(1.6, [x - size, y], [x + size, y]), '#ffffff').paint(line(1.6, [x, y - size], [x, y + size]), '#ffffff').paint(circle(x, y, 2.6), '#ffffff')
  }
}

const WALL: [string, string] = ['#d9e4de', '#bfd0c8']
const angles = (n: number, from = 0) => Array.from({ length: n }, (_, i) => from + (i / n) * Math.PI * 2)

/** Each scene twice: as it was, and as it is now. */
const SCENES = {
  fan: (s: Sheet, done: boolean) => {
    s.back(done ? ['#e4ece7', '#c9d8d0'] : ['#c3cbc2', '#a5b0a6']).tiles(46, done ? '#b5c7bd' : '#8f9b90')
    s.paint(rect(84, 34, 160, 160, 14), '#3c4a44', { opacity: 0.35, soft: 16 }).paint(rect(80, 28, 160, 160, 14), done ? ['#ffffff', '#e3e9e5'] : ['#d5d3c2', '#b9b6a2'])
    s.paint(circle(160, 108, 70), done ? ['#22332f', '#3d534c'] : ['#2b2a22', '#3f3c30'])
    for (const a of angles(5, done ? 0.5 : 0.1)) s.paint(line(25, [160 + 22 * Math.cos(a), 108 + 22 * Math.sin(a)], [160 + 50 * Math.cos(a + 0.25), 108 + 50 * Math.sin(a + 0.25)]), done ? ['#ffffff', '#cfdcd6'] : ['#96917a', '#7c7763'])
    if (done) s.paint(circle(160, 108, 66), '#ffffff', { opacity: 0.16 }).paint(ring(160, 108, 55, 2.4), '#ffffff', { opacity: 0.45 }).paint(ring(160, 108, 40, 2), '#ffffff', { opacity: 0.35 })
    s.paint(circle(160, 108, 13), done ? '#1d3ba8' : '#5f5b4a')
    for (const r of [70, 54, 38]) s.paint(ring(160, 108, r, r === 70 ? 5 : 1.8), done ? '#f4f7f5' : '#aba78f', { opacity: 0.9 })
    for (const a of angles(8)) s.paint(line(1.6, [160 + 14 * Math.cos(a), 108 + 14 * Math.sin(a)], [160 + 70 * Math.cos(a), 108 + 70 * Math.sin(a)]), done ? '#f4f7f5' : '#aba78f', { opacity: 0.8 })
    if (done) s.paint(circle(222, 172, 4), '#2fbf71').gleam(100, 48)
    else s.paint(circle(118, 150, 20), '#4a4433', { opacity: 0.4, soft: 24 }).paint(rect(150, 188, 9, 40, 4), '#5d5644', { opacity: 0.45, soft: 9 }).paint(rect(186, 186, 6, 26, 3), '#5d5644', { opacity: 0.4, soft: 7 }).paint(line(0.9, [90, 38], [118, 62], [132, 52]), '#f0eee2', { opacity: 0.8 })
  },
  flush: (s: Sheet, done: boolean) => {
    s.back(WALL).tiles(40, '#aabfb4').paint(rect(-5, 196, 330, 60), ['#8fa39a', '#7b9087'])
    if (!done) s.paint(circle(170, 220, 92, 0.2), '#79b7d6', { opacity: 0.85 }).paint(circle(150, 217, 40, 0.16), '#c9e6f3', { opacity: 0.7 })
    s.paint(circle(160, 222, 60, 0.16), '#22302b', { opacity: 0.3, soft: 12 })
    s.paint(rect(134, 168, 52, 54, 12), ['#eef2ef', '#c8d2cc']).paint(rect(102, 128, 116, 56, 27), ['#ffffff', '#dbe3de']).paint(rect(108, 122, 104, 16, 8), done ? '#ffffff' : '#f1f4f2')
    s.paint(rect(112, 34, 96, 78, 9), ['#ffffff', '#e2e9e5'])
    if (done) s.paint(rect(106, 26, 108, 13, 6), '#ffffff').paint(rect(106, 37, 108, 2.4), '#b8c5be').paint(circle(160, 32, 6), '#c3cec8').gleam(196, 58).gleam(128, 150, 6)
    else {
      s.paint(rect(116, 38, 88, 12, 3), '#39453f').paint(rect(118, 16, 108, 13, 6, 0.2), '#fbfdfc')
      for (const x of [136, 152, 168, 184]) s.paint(line(5, [x, 104], [x - 2, 132]), '#6fb3d6', { opacity: 0.85 })
      s.drop(118, 142).drop(206, 150, 4).drop(226, 188, 5)
    }
  },
  geyser: (s: Sheet, done: boolean) => {
    s.back(['#dde3ea', '#c3ccd6']).tiles(52, '#b0bcc8')
    if (!done) s.paint(rect(150, 140, 60, 100, 20), '#8a7a5c', { opacity: 0.35, soft: 26 })
    s.paint(rect(94, 30, 140, 124, 42), '#2c3844', { opacity: 0.3, soft: 16 }).paint(rect(90, 22, 140, 124, 42), ['#ffffff', '#dfe5ea']).paint(rect(104, 34, 12, 96, 6), '#ffffff')
    s.paint(rect(126, 112, 68, 20, 6), '#2b3b4c')
    if (done) s.paint(circle(140, 122, 13), '#ff6a3d', { opacity: 0.55, soft: 14 })
    s.paint(circle(140, 122, 4.5), done ? '#ff7a45' : '#5a6673').paint(rect(154, 119, 30, 6, 3), done ? '#79e0a6' : '#46535f')
    for (const [x, colour] of [[134, '#c0503f'], [186, '#3f74b8']] as const) s.paint(line(10, [x, 146], [x, 236]), '#c7ced4').paint(rect(x - 2, 146, 3, 94), '#eef2f5').paint(rect(x - 9, 170, 18, 12, 3), colour).paint(rect(x - 9, 144, 18, 8, 2), '#97a3ad')
    if (done) for (const x of [252, 268, 284]) s.paint(line(3.4, [x, 96], [x + 6, 82], [x, 68], [x + 6, 54]), '#ffffff', { opacity: 0.8 })
    else s.drop(198, 164, 4.5).drop(196, 194, 5).drop(200, 222, 4.5)
  },
  pipe: (s: Sheet, done: boolean) => {
    s.back(done ? ['#a98a64', '#8d7150'] : ['#7f6849', '#5f4d36']).paint(rect(-5, 204, 330, 50), done ? ['#c9a87c', '#b8966a'] : ['#8a7354', '#75614a'])
    s.paint(rect(60, -20, 200, 82, 24), ['#dfe6e8', '#a9b5b9']).paint(rect(76, -20, 168, 66, 18), ['#c3cdd0', '#8f9ca1'])
    const [body, light] = done ? ['#eef3f1', '#ffffff'] : ['#9d9684', '#b9b39f']
    s.paint(line(22, [160, 62], [160, 142], [172, 160], [196, 164], [218, 152], [222, 112], [330, 108]), body).paint(line(5, [155, 66], [155, 140]), light).paint(line(5, [236, 104], [330, 102]), light)
    for (const [x, y, w, h] of [[144, 64, 32, 13], [144, 122, 32, 13], [207, 118, 30, 12], [262, 94, 13, 30]] as const) s.paint(rect(x, y, w, h, 4), done ? '#2f62c9' : '#7a705a')
    if (done) s.gleam(182, 88).paint(rect(40, 196, 74, 16, 6), '#e9674c').paint(rect(46, 192, 62, 12, 6), '#f28a70')
    else s.paint(circle(168, 222, 96, 0.15), '#5fa9cf', { opacity: 0.8 }).paint(circle(146, 219, 38, 0.13), '#bfe2f1', { opacity: 0.7 }).paint(circle(160, 136, 11), '#6fb7da', { opacity: 0.7, soft: 8 }).drop(158, 158, 5).drop(162, 182, 6).drop(157, 204, 5)
  },
  tile: (s: Sheet, done: boolean) => {
    s.back(['#a4b1aa', '#93a29a'])
    const shades = ['#dfe7e1', '#d5dfd8', '#e6ede8', '#d9e2db']
    for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) s.paint(rect(4 + col * 79, 3 + row * 79, 75, 75, 3), row === 1 && col === 1 ? (done ? ['#f6faf7', '#e6eee9'] : '#cfd8d1') : shades[(row * 3 + col) % 4]!)
    if (done) s.paint(rect(80, 79, 81, 81, 5), '#ffffff', { opacity: 0.35 }).paint(rect(83, 82, 75, 75, 3), ['#f8fbf9', '#e8efeb']).gleam(142, 98, 10)
    else {
      s.paint(line(2.6, [83, 118], [102, 112], [114, 124], [130, 116], [158, 128]), '#3f4a44').paint(line(2, [114, 124], [118, 142], [108, 157]), '#3f4a44').paint(line(1.7, [102, 112], [106, 96], [98, 82]), '#3f4a44')
      s.paint(line(26, [142, 142], [152, 150]), '#77716a').paint(line(14, [146, 144], [152, 150]), '#5d5750').paint(rect(174, 168, 16, 9, 2, 0.5), '#c3cdc6').paint(rect(196, 182, 10, 7, 2, 1), '#c3cdc6')
    }
  },
  panel: (s: Sheet, done: boolean) => {
    s.back(['#e6e2d6', '#cfcabb'])
    s.paint(rect(56, 34, 216, 176, 9), '#3a372c', { opacity: 0.32, soft: 16 }).paint(rect(52, 28, 216, 176, 9), ['#f3f5f4', '#d8dddb']).paint(rect(64, 40, 192, 152, 5), ['#33413c', '#46564f'])
    for (const [i, colour] of ['#c0503f', '#e0b23c', '#3f74b8', '#c0503f', '#3b8f5c', '#3f74b8'].entries()) s.paint(line(4, [82 + i * 31, 40], [82 + i * 31, 84]), colour)
    s.paint(rect(70, 122, 180, 9), '#8d9994')
    for (let i = 0; i < 6; i++) {
      const down = !done && i === 3
      s.paint(rect(69 + i * 31, 82, 27, 82, 4), ['#ffffff', '#dfe5e2']).paint(rect(76 + i * 31, 106, 13, 32, 3), '#2a3732').paint(rect(77 + i * 31, down ? 124 : 107, 11, 13, 2), down ? '#d8412c' : '#f0f3f1').paint(rect(75 + i * 31, 147, 15, 4, 2), '#a5b2ac')
    }
    if (done) s.paint(circle(242, 180, 9), '#45d68a', { opacity: 0.5, soft: 9 }).paint(circle(242, 180, 3.8), '#45d68a').gleam(84, 48)
    else s.paint(circle(176, 90, 21), '#1a1410', { opacity: 0.75, soft: 22 }).paint(circle(242, 180, 3.8), '#5b6a64')
  },
  light: (s: Sheet, done: boolean) => {
    s.back(done ? ['#f3e9cf', '#dccda6'] : ['#2b3640', '#1b232b'])
    const [tread, riser] = done ? ['#efe5cc', '#bda981'] : ['#3b4853', '#263039']
    for (let i = 0; i < 6; i++) s.paint(rect(44 + i * 46, 208 - i * 23, 340, 260), riser).paint(rect(44 + i * 46, 208 - i * 23, 340, 7), tread)
    const rail = done ? '#7c6137' : '#11171c'
    for (let i = 0; i < 6; i++) s.paint(line(3, [66 + i * 46, 208 - i * 23], [66 + i * 46, 142 - i * 23]), rail)
    s.paint(line(6, [40, 155], [320, 15]), rail)
    if (done) s.paint(rect(16, 40, 148, 26, 13), '#fffdf2', { opacity: 0.85, soft: 46 })
    s.paint(rect(24, 44, 132, 7, 3), done ? '#d9d2bd' : '#59656f').paint(rect(30, 51, 120, 9, 4), done ? '#ffffff' : '#7d8890')
  },
  damp: (s: Sheet, done: boolean) => {
    s.back(done ? ['#f0ead9', '#e3dbc6'] : ['#ddd5c0', '#cdc4ad']).paint(rect(-5, -5, 330, 60), done ? ['#ffffff', '#f7f4ea'] : ['#ece6d6', '#e0d9c6']).paint(rect(-5, 53, 330, 3), '#b7ad93', { opacity: 0.7 })
    if (done) {
      s.paint(rect(196, 96, 74, 26, 11), '#f6f8f7').paint(rect(196, 96, 74, 12, 6), '#ffffff').paint(line(5, [270, 109], [284, 109], [284, 140], [233, 140], [233, 158]), '#6f7d76').paint(rect(226, 156, 14, 58, 6), ['#1d3ba8', '#152c80']).paint(rect(50, 70, 140, 40, 3), '#faf6ea', { opacity: 0.75, soft: 14 }).gleam(84, 36, 7)
      return
    }
    for (const [x, y, r, o] of [[128, 58, 64, 0.5], [176, 74, 44, 0.45], [96, 88, 34, 0.4], [150, 40, 40, 0.5]] as const) s.paint(circle(x, y, r, 0.72), '#8a6a3c', { opacity: o, soft: 34 })
    s.paint(circle(138, 62, 54, 0.62), '#6d5230', { opacity: 0.25, soft: 6 })
    for (const [x, y, r] of [[118, 72, 9], [146, 84, 7], [168, 66, 11], [134, 98, 5], [98, 66, 6]] as const) s.paint(circle(x, y, r), '#efe6d0', { opacity: 0.9 }).paint(circle(x + 1.5, y + 2, r * 0.8), '#c9b78f', { opacity: 0.7 })
    s.paint(rect(150, 92, 5, 74, 2), '#8a6a3c', { opacity: 0.45, soft: 6 }).paint(rect(118, 96, 4, 44, 2), '#8a6a3c', { opacity: 0.4, soft: 6 }).drop(152, 172, 4.5)
  },
  cabinet: (s: Sheet, done: boolean) => {
    s.back(['#e8ece9', '#d3dbd6']).tiles(36, '#c0ccc5').paint(rect(38, 34, 244, 164, 6), '#33413a', { opacity: 0.3, soft: 16 }).paint(rect(34, 28, 252, 164, 5), '#5c7f6b').paint(rect(42, 36, 236, 148, 3), '#2f443a')
    s.paint(rect(42, 108, 236, 5), '#7c9c8a')
    for (const [x, h, colour] of [[182, 30, '#e0b23c'], [204, 40, '#c0503f'], [228, 26, '#d9dfdb'], [250, 36, '#3f74b8']] as const) if (!done) s.paint(rect(x, 108 - h, 17, h, 4), colour)
    const door = (x: number, y: number, turn: number) => s.paint(rect(x, y, 116, 146, 4, turn), ['#86ab95', '#6b917c']).paint(rect(x + 13, y + 13, 90, 120, 3, turn), ['#7a9f89', '#628873'])
    door(43, 37, 0).paint(rect(142, 96, 6, 34, 3), '#e8edea')
    if (done) door(161, 37, 0).paint(rect(172, 96, 6, 34, 3), '#e8edea').gleam(254, 56)
    else door(178, 62, 0.2).paint(rect(186, 112, 6, 34, 3, 0.2), '#e8edea').paint(rect(270, 40, 12, 9, 2), '#c7ced4').paint(circle(276, 52, 2.4), '#c7ced4')
  },
  lift: (s: Sheet, done: boolean) => {
    s.back(['#e2dccb', '#c9c1ab']).paint(rect(-5, 212, 330, 40), ['#9aa39d', '#848e88']).paint(rect(72, 26, 176, 188, 3), '#59655f').paint(rect(80, 34, 160, 180), '#10171a')
    if (!done) s.paint(rect(118, 44, 84, 170), ['#4c5a60', '#2b363b']).paint(rect(126, 150, 68, 5, 2), '#8fa0a6')
    // The two leaves of the door, shut or half open.
    for (const [x, w] of done ? ([[80, 79.5], [160.5, 79.5]] as const) : ([[80, 42], [204, 36]] as const)) s.paint(rect(x, 34, w, 180), ['#dfe5e6', '#a8b3b6']).paint(rect(x + w * 0.22, 34, 5, 180), '#f5f8f8', { opacity: 0.7 })
    s.paint(rect(134, 6, 52, 16, 3), '#141c1a').paint(line(3, [160, 18], [160, 11]), done ? '#45d68a' : '#e5432e').paint(line(3, [154, done ? 14 : 11], [160, done ? 9 : 17], [166, done ? 14 : 11]), done ? '#45d68a' : '#e5432e')
    s.paint(rect(262, 100, 20, 36, 4), ['#f3f5f4', '#cfd6d3']).paint(circle(272, 111, 4.5), done ? '#ffd27a' : '#9aa6a1').paint(circle(272, 125, 4.5), '#9aa6a1')
    if (done) s.gleam(104, 60)
    else s.paint(rect(24, 212, 48, 6, 2), '#c9471f').paint(line(13, [48, 176], [48, 206]), '#f0692f').paint(line(24, [48, 200], [48, 204]), '#f0692f').paint(rect(38, 186, 20, 6), '#ffffff')
  },
}
export type Scene = keyof typeof SCENES

// ── PNG ──────────────────────────────────────────────────────────────
const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
/** Writes one part of the file at `at` and returns where the next one starts. */
function part(out: DataView, at: number, name: string, data: Uint8Array): number {
  const bytes = new Uint8Array(out.buffer)
  out.setUint32(at, data.length)
  for (let i = 0; i < 4; i++) bytes[at + 4 + i] = name.charCodeAt(i)
  bytes.set(data, at + 8)
  const end = at + 8 + data.length
  let crc = 0xffffffff
  for (let i = at + 4; i < end; i++) crc = CRC[(crc ^ bytes[i]!) & 255]! ^ (crc >>> 8)
  out.setUint32(end, (crc ^ 0xffffffff) >>> 0)
  return end + 4
}

async function png({ pixels }: Sheet): Promise<Uint8Array> {
  const stride = WIDE * 3
  // Every row is stored as its difference from the one above, which is nearly always nothing.
  const raw = new Uint8Array((stride + 1) * HIGH)
  for (let y = 0, from = 0, to = 0; y < HIGH; y++) {
    raw[to++] = 2
    for (const end = from + stride; from < end; from++) raw[to++] = pixels[from]! - (y ? pixels[from - stride]! : 0)
  }
  const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
  const head = new Uint8Array(13)
  new DataView(head.buffer).setUint32(0, WIDE)
  new DataView(head.buffer).setUint32(4, HIGH)
  // Eight bits each of red, green and blue.
  head.set([8, 2], 8)
  const out = new Uint8Array(8 + 3 * 12 + head.length + packed.length)
  out.set([137, 80, 78, 71, 13, 10, 26, 10])
  const view = new DataView(out.buffer)
  part(view, part(view, part(view, 8, 'IHDR', head), 'IDAT', packed), 'IEND', new Uint8Array())
  return out
}

const painted = new Map<string, Promise<Uint8Array>>()
/** One scene as a PNG, before the work or after it. Painted once, however often it is asked for. */
export function picture(scene: Scene, done: boolean): Promise<Uint8Array> {
  const key = `${scene} ${done}`
  let file = painted.get(key)
  if (!file) {
    const sheet = new Sheet()
    SCENES[scene](sheet, done)
    painted.set(key, (file = png(sheet)))
  }
  return file
}
