// src/Client/src/v2/fx/pixels.ts
// 絵を、その絵のドット 1 つずつに分けて動かす: 集まって形になる（ロゴ・召喚・登場）／崩れて光になる（撃破）。
// 1 こまごとに画素の並びへ直接書く（ドットは絵と同じ大きさのまま。回したり縮めたりしない）。

export type Picture = { width: number; height: number; pixels: Uint32Array }
export type SwarmMode = 'gather' | 'scatter'

const cache = new Map<string, Promise<Picture>>()

/**
 * 絵を読み、決めた大きさのドットの並びにする。きれいな絵を渡すと、ドット絵に落とす。
 * area = 使う範囲（元の絵の px）。
 */
export function readPicture(src: string, width: number, height: number, area?: readonly [x: number, y: number, width: number, height: number]): Promise<Picture> {
  const key = `${src}|${width}x${height}|${area?.join() ?? ''}`
  const known = cache.get(key)
  if (known) return known
  const made = (async () => {
    const image = new Image()
    image.src = src
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('no 2d context')
    const [sx, sy, sw, sh] = area ?? [0, 0, image.naturalWidth, image.naturalHeight]
    ctx.imageSmoothingEnabled = sw > width
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, sx, sy, sw, sh, 0, 0, width, height)
    return { width, height, pixels: new Uint32Array(ctx.getImageData(0, 0, width, height).data.buffer) }
  })()
  cache.set(key, made)
  made.catch(() => cache.delete(key))
  if (cache.size > 24) cache.delete(cache.keys().next().value!)
  return made
}

const images = new Map<string, Promise<HTMLImageElement>>()

/** 絵そのもの（読み終えて、すぐ描ける状態）。同じ絵は 1 度だけ読む。 */
export function readImage(src: string): Promise<HTMLImageElement> {
  const known = images.get(src)
  if (known) return known
  const made = (async () => {
    const image = new Image()
    image.src = src
    await image.decode()
    return image
  })()
  images.set(src, made)
  made.catch(() => images.delete(src))
  if (images.size > 8) images.delete(images.keys().next().value!)
  return made
}

/** 色数を減らして、輪郭をはっきりさせる（きれいな絵をドット絵らしくする）。 */
export function sharpen({ width, height, pixels }: Picture, step = 20): Picture {
  const out = new Uint32Array(pixels.length)
  for (let i = 0; i < pixels.length; i++) {
    const value = pixels[i]
    if (value >>> 24 < 110) continue
    const x = i % width
    const y = (i - x) / width
    // 段の境は、市松の 1 ドットで混ぜる。
    const nudge = (x + y) % 2 ? step * 0.24 : -step * 0.24
    const level = (shift: number) => Math.max(0, Math.min(255, Math.round((((value >>> shift) & 255) + nudge) / step) * step))
    out[i] = (255 << 24 | level(16) << 16 | level(8) << 8 | level(0)) >>> 0
  }
  return { width, height, pixels: out }
}

const abgr = (r: number, g: number, b: number) => (255 << 24 | b << 16 | g << 8 | r) >>> 0

/** 2 つの色の間（0 = a、1 = b）。 */
function mix(a: number, b: number, t: number): number {
  const s = 1 - t
  return (255 << 24
    | Math.round(((a >>> 16) & 255) * s + ((b >>> 16) & 255) * t) << 16
    | Math.round(((a >>> 8) & 255) * s + ((b >>> 8) & 255) * t) << 8
    | Math.round((a & 255) * s + (b & 255) * t)) >>> 0
}

/** くり返しても同じになる乱れ（0〜1）。 */
const noise = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

type Options = {
  mode: SwarmMode
  /** 光の色（集まる途中・消える前の色）。 */
  light?: readonly [number, number, number]
  /** 渦の強さ（回る角度）。 */
  swirl?: number
  /** 集まる前・散った後の遠さ（ドット）。 */
  reach?: number
}

/** 絵 1 枚分のドットの群れ。描く先は、絵より広い画素の並びでよい。 */
export class Swarm {
  private readonly count: number
  private readonly x: Float32Array
  private readonly y: Float32Array
  private readonly angle: Float32Array
  private readonly radius: Float32Array
  private readonly wait: Float32Array
  private readonly wild: Float32Array
  private readonly color: Uint32Array
  private readonly pictureWidth: number
  private readonly centerX: number
  private readonly centerY: number
  private readonly light: number
  private readonly options: Required<Omit<Options, 'light'>>

  constructor(picture: Picture, { mode, light = [150, 236, 255], swirl = mode === 'gather' ? 2.6 : 0.9, reach }: Options) {
    const { width, height, pixels } = picture
    let count = 0
    for (const value of pixels) if (value >>> 24 > 0) count++
    this.count = count
    this.x = new Float32Array(count)
    this.y = new Float32Array(count)
    this.angle = new Float32Array(count)
    this.radius = new Float32Array(count)
    this.wait = new Float32Array(count)
    this.wild = new Float32Array(count)
    this.color = new Uint32Array(count)
    this.pictureWidth = width
    this.centerX = width / 2
    this.centerY = height / 2
    this.light = abgr(light[0], light[1], light[2])
    this.options = { mode, swirl, reach: reach ?? Math.max(width, height) * 0.62 }
    const far = Math.hypot(this.centerX, this.centerY)
    let k = 0
    for (let i = 0; i < pixels.length; i++) {
      if (pixels[i] >>> 24 === 0) continue
      const x = i % width
      const y = (i - x) / width
      const dx = x + 0.5 - this.centerX
      const dy = y + 0.5 - this.centerY
      this.x[k] = x
      this.y[k] = y
      this.angle[k] = Math.atan2(dy, dx)
      this.radius[k] = Math.hypot(dx, dy)
      this.wild[k] = noise(i)
      // 集まる時は真ん中から、崩れる時は足元から（ところどころ早い）。
      this.wait[k] = mode === 'gather' ? 0.42 * (0.65 * (this.radius[k] / far) + 0.35 * noise(i + 9001)) : 0.5 * (0.72 * (1 - y / height) + 0.28 * noise(i + 9001))
      this.color[k] = pixels[i]
      k++
    }
  }

  /**
   * t（0〜1）の時の姿を、out（width × height の画素）の (left, top) に描く。
   * rest（絵と同じ大きさの画素の並び）を渡すと、自分の場所にいるドットは out に描かず、rest の同じ所に印を付ける
   * （きれいな絵をドットに落として動かす時に、止まっている所だけは元のきれいな絵で見せるため。SwarmCanvas の smooth）。
   */
  draw(out: Uint32Array, width: number, height: number, left: number, top: number, t: number, rest?: Uint32Array) {
    const { mode, swirl, reach } = this.options
    for (let i = 0; i < this.count; i++) {
      const p = Math.max(0, Math.min(1, (t - this.wait[i]) / (mode === 'gather' ? 0.58 : 0.5)))
      const wild = this.wild[i]
      let x: number
      let y: number
      let color = this.color[i]
      if (mode === 'gather') {
        // 出る前のドットは、まばらな光の輪として見えている。
        if (p <= 0 && wild > 0.12) continue
        const rest = 1 - p
        const ease = 1 - rest * rest * rest
        const angle = this.angle[i] + (1 - ease) * (swirl + wild) + (1 - ease) * t * 1.6
        const radius = this.radius[i] * ease + (reach * (0.86 + wild * 0.3)) * (1 - ease)
        x = left + (ease >= 1 ? this.x[i] : Math.floor(this.centerX + Math.cos(angle) * radius))
        y = top + (ease >= 1 ? this.y[i] : Math.floor(this.centerY + Math.sin(angle) * radius * (1 - 0.35 * (1 - ease))))
        if (ease < 1) color = mix(this.light, color, ease * ease * ease)
      } else {
        if (p >= 1) continue
        const go = p * p * (3 - 2 * p)
        const angle = this.angle[i] + go * swirl * (wild - 0.5) * 2
        x = left + Math.round(this.x[i] + Math.cos(angle) * go * reach * 0.5 * (0.3 + wild))
        y = top + Math.round(this.y[i] + Math.sin(angle) * go * reach * 0.22 - go * go * reach * (0.35 + wild * 0.75))
        if (p > 0) color = p > 0.62 && wild < (p - 0.62) * 2.6 ? 0 : mix(color, this.light, Math.min(1, p * 1.7))
        if (color === 0) continue
      }
      if (rest && x === left + this.x[i] && y === top + this.y[i]) {
        rest[this.y[i] * this.pictureWidth + this.x[i]] = 0xffffffff
        continue
      }
      if (x < 0 || y < 0 || x >= width || y >= height) continue
      out[y * width + x] = color
    }
  }
}

/** 斜めの光が横切る（ロゴのきらめき）。t = 0〜1。 */
export function glint({ width, height, pixels }: Picture, out: Uint32Array, t: number) {
  const front = -30 + t * (width + height * 0.6 + 60)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = pixels[y * width + x]
      if (value >>> 24 === 0) continue
      const away = Math.abs(x + y * 0.6 - front)
      const power = away < 3 ? 0.85 : away < 7 ? 0.45 : away < 12 && (x + y) % 2 ? 0.25 : 0
      out[y * width + x] = power > 0 ? mix(value, 0xffffffff, power) : value
    }
  }
}
