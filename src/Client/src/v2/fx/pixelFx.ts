// src/Client/src/v2/fx/pixelFx.ts
// ドットの演出の engine（canvas 1 枚）。斬撃・火花・輪・光の柱・炎・泡・結界・魔法陣を、荒いドットのまま毎秒 30 こまで打つ。
// 頼む側は舞台の座標（px）で言う。描く物が無い間は、何も動かさない。
import { bayer } from '../ui/pixelArt'
import { hammerTurn, paintHammer } from './hammerPaint'
import { plotMark, type Mark } from './marks'
import { disc, hoop, magicCircle, put, sift, speck, star, TONE, type Field, type Tone } from './plot'

export type Point = { x: number; y: number }

type Act = { born: number; life: number; draw: (field: Field, t: number, ms: number) => void }

const FRAME_MS = 1000 / 30
const random = (from: number, to: number) => from + Math.random() * (to - from)
const easeOut = (t: number) => 1 - (1 - t) ** 3
const clamp = (t: number) => Math.max(0, Math.min(1, t))

type Timing = { life?: number; delay?: number }

export class PixelFx {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D | null
  private readonly dot: number
  private image: ImageData | null = null
  private field: Field | null = null
  private acts: Act[] = []
  private frame = 0
  private last = -1
  /** 閃光を出してよいか。止めている間は、面が一気に明るくなる物（網目の光・光の柱の中）を打たず、輪や火花の色で見分けられるようにする。 */
  bright = true

  constructor(canvas: HTMLCanvasElement, dot = 2) {
    this.canvas = canvas
    this.dot = dot
    this.ctx = canvas.getContext('2d')
  }

  /** 舞台の px で大きさを決める。 */
  resize(width: number, height: number) {
    const w = Math.max(1, Math.ceil(width / this.dot))
    const h = Math.max(1, Math.ceil(height / this.dot))
    this.canvas.width = w
    this.canvas.height = h
    this.image = this.ctx?.createImageData(w, h) ?? null
    this.field = this.image && { width: w, height: h, out: new Uint32Array(this.image.data.buffer) }
  }

  destroy() {
    window.cancelAnimationFrame(this.frame)
    this.frame = 0
    this.acts = []
    this.field = null
  }

  clear() {
    this.acts = []
  }

  get idle() {
    return this.acts.length === 0
  }

  private add({ life = 500, delay = 0 }: Timing, draw: Act['draw']) {
    if (!this.field) return
    this.acts.push({ born: performance.now() + delay, life, draw })
    if (!this.frame) this.frame = window.requestAnimationFrame(this.step)
  }

  private readonly step = (now: number) => {
    const { field, ctx, image } = this
    if (!field || !ctx || !image) {
      this.frame = 0
      return
    }
    const tick = Math.floor(now / FRAME_MS)
    if (tick !== this.last) {
      this.last = tick
      field.out.fill(0)
      this.acts = this.acts.filter(act => now < act.born + act.life)
      for (const act of this.acts) {
        const ms = now - act.born
        if (ms >= 0) act.draw(field, Math.min(1, ms / act.life), ms)
      }
      ctx.putImageData(image, 0, 0)
    }
    this.frame = this.acts.length > 0 ? window.requestAnimationFrame(this.step) : 0
  }

  // -------------------------------------------------------------- 当たり

  /** 斬撃。from から to へ、弧を描いて走る三日月。 */
  slash(from: Point, to: Point, { tone = 'crystal' as Tone, width = 34, bend = 0.26, life = 300, delay = 0 } = {}) {
    const d = this.dot
    const a = { x: from.x / d, y: from.y / d }
    const b = { x: to.x / d, y: to.y / d }
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const nx = -(b.y - a.y) / length
    const ny = (b.x - a.x) / length
    const c = { x: (a.x + b.x) / 2 + nx * length * bend, y: (a.y + b.y) / 2 + ny * length * bend }
    const side = Math.sign(bend) || 1
    const colors = TONE[tone]
    const steps = Math.ceil(length * 2.6)
    this.add({ life, delay }, (field, t) => {
      const head = easeOut(clamp(t / 0.42))
      const tail = clamp((t - 0.24) / 0.76) ** 1.4
      if (head <= tail) return
      for (let i = Math.floor(tail * steps); i <= head * steps; i++) {
        const u = i / steps
        const v = (u - tail) / (head - tail)
        // 先へ行くほど太く、先端でまた細る。
        const half = (width / d) * Math.sin(Math.PI * Math.min(1, v ** 1.35)) * (1 - t * 0.55)
        const x = (1 - u) ** 2 * a.x + 2 * (1 - u) * u * c.x + u * u * b.x
        const y = (1 - u) ** 2 * a.y + 2 * (1 - u) * u * c.y + u * u * b.y
        const tx = 2 * (1 - u) * (c.x - a.x) + 2 * u * (b.x - c.x)
        const ty = 2 * (1 - u) * (c.y - a.y) + 2 * u * (b.y - c.y)
        const size = Math.hypot(tx, ty) || 1
        for (let k = 0; k <= half; k += 0.7) {
          const depth = k / Math.max(1, half)
          const px = x + (ty / size) * k * side
          const py = y - (tx / size) * k * side
          const color = depth < 0.24 ? colors[0] : depth < 0.5 ? colors[1] : depth < 0.8 ? colors[2] : colors[3]
          sift(field, px, py, color, depth < 0.55 ? 1 : 1.55 - depth - t * 0.4)
        }
      }
    })
  }

  /** 当たった所の、星の光。 */
  hit(at: Point, { tone = 'gold' as Tone, size = 60, arms = 4, life = 240, delay = 0 } = {}) {
    const turn = random(-0.3, 0.3) + Math.PI / 4
    const reach = (this.bright ? size : size * 0.5) / this.dot
    this.add({ life, delay }, (field, t) => {
      const grow = easeOut(clamp(t / 0.35))
      star(field, at.x / this.dot, at.y / this.dot, reach * (0.4 + grow * 0.6), reach * 0.2 * (1 - t) + 0.6, tone, turn, arms)
    })
  }

  /** 飛び散る火花。angle（ラジアン）を中心に spread の幅で飛ぶ。 */
  sparks(at: Point, { tone = 'gold' as Tone, count = 14, angle = -Math.PI / 2, spread = Math.PI * 2, speed = 260, gravity = 520, size = 2, life = 520, delay = 0, spreadX = 0, spreadY = 0 } = {}) {
    const d = this.dot
    const colors = TONE[tone]
    const bits = Array.from({ length: count }, () => {
      const turn = angle + random(-0.5, 0.5) * spread
      const pace = speed * random(0.35, 1)
      return { x: at.x + random(-1, 1) * spreadX, y: at.y + random(-1, 1) * spreadY, vx: Math.cos(turn) * pace, vy: Math.sin(turn) * pace, end: random(0.55, 1), size: Math.random() < 0.35 ? size + 1 : size }
    })
    this.add({ life, delay }, (field, _, ms) => {
      const s = ms / 1000
      for (const bit of bits) {
        const t = ms / (life * bit.end)
        if (t >= 1) continue
        const x = (bit.x + bit.vx * s * (1 - 0.3 * t)) / d
        const y = (bit.y + bit.vy * s * (1 - 0.3 * t) + 0.5 * gravity * s * s) / d
        const color = colors[t < 0.2 ? 0 : t < 0.5 ? 1 : t < 0.8 ? 2 : 3]
        // 速い間は、後ろに短い尾を引く。
        if (t < 0.55) put(field, x - (bit.vx * 0.012) / d, y - (bit.vy * 0.012) / d, colors[2])
        speck(field, x, y, t < 0.72 ? bit.size : 1, color)
      }
    })
  }

  /** 広がる輪（flat で床の輪になる）。 */
  ring(at: Point, { tone = 'crystal' as Tone, from = 10, radius = 80, flat = 0.34, thick = 3, life = 460, delay = 0 } = {}) {
    const d = this.dot
    const colors = TONE[tone]
    this.add({ life, delay }, (field, t) => {
      const r = (from + (radius - from) * easeOut(t)) / d
      const keep = t < 0.5 ? 1 : 1.12 - (t - 0.5) * 2
      hoop(field, at.x / d, at.y / d, r, r * flat, colors[t < 0.25 ? 0 : t < 0.55 ? 1 : 2], { thick: Math.max(1, Math.round(thick * (1 - t))), keep })
      hoop(field, at.x / d, at.y / d, r - thick, (r - thick) * flat, colors[3], { keep: keep * 0.7 })
    })
  }

  // -------------------------------------------------------------- 効果の印

  /** 小さな印が昇る（回復の ＋、強化の ▲）・落ちる（弱体の ▼）。 */
  marks(at: Point, { mark = 'mote' as Mark, tone = 'leaf' as Tone, count = 9, spreadX = 46, spreadY = 26, travel = -84, life = 780, delay = 0, scale = 1 } = {}) {
    const d = this.dot
    const colors = TONE[tone]
    const bits = Array.from({ length: count }, (_, i) => ({
      x: at.x + ((i + random(0.1, 0.9)) / count - 0.5) * 2 * spreadX, y: at.y + random(-1, 1) * spreadY,
      wait: random(0, 0.42), sway: random(-5, 5), pace: random(0.75, 1.15), big: Math.random() < 0.3,
    }))
    this.add({ life, delay }, (field, t) => {
      for (const bit of bits) {
        const p = clamp((t - bit.wait) / (1 - 0.42))
        if (p <= 0 || p >= 1) continue
        const x = (bit.x + Math.sin(p * 5 + bit.wait * 20) * bit.sway) / d
        const y = (bit.y + travel * bit.pace * easeOut(p)) / d
        const size = bit.big ? scale + 1 : scale
        const color = colors[p < 0.25 ? 0 : p < 0.62 ? 1 : 2]
        plotMark(field, mark, x, y, size, color, p < 0.7 ? 1 : 1.1 - (p - 0.7) * 3)
      }
    })
  }

  /** 炎が立ちのぼる。 */
  flames(at: Point, { tone = 'fire' as Tone, count = 26, spreadX = 40, height = 96, size = 11, life = 720, delay = 0 } = {}) {
    const d = this.dot
    const colors = TONE[tone]
    const bits = Array.from({ length: count }, () => ({ x: random(-1, 1) * spreadX, wait: random(0, 0.5), pace: random(0.6, 1.1), size: random(0.55, 1) * size, sway: random(3, 9), seed: random(0, 6) }))
    this.add({ life, delay }, (field, t) => {
      for (const [level, scale] of [[3, 1], [2, 0.78], [1, 0.52], [0, 0.26]] as const) {
        for (const bit of bits) {
          const p = clamp((t - bit.wait) / 0.5)
          if (p <= 0 || p >= 1) continue
          const r = (bit.size * (1 - p) ** 0.7 * scale) / d
          if (r < 0.4 || (level === 0 && p > 0.4)) continue
          disc(field, (at.x + bit.x * (1 - p * 0.5) + Math.sin(p * 7 + bit.seed) * bit.sway) / d, (at.y - height * bit.pace * p) / d, r, r * 1.25, colors[level], 1.1 - p * 0.4)
        }
      }
    })
  }

  /** 毒の泡。上で弾ける。 */
  bubbles(at: Point, { tone = 'poison' as Tone, count = 11, spreadX = 40, spreadY = 34, rise = 74, life = 860, delay = 0 } = {}) {
    const d = this.dot
    const [shine, light, body, deep] = TONE[tone]
    const bits = Array.from({ length: count }, () => ({ x: random(-1, 1) * spreadX, y: random(-1, 1) * spreadY, wait: random(0, 0.45), r: random(3, 9), sway: random(-5, 5) }))
    this.add({ life, delay }, (field, t) => {
      for (const bit of bits) {
        const p = clamp((t - bit.wait) / 0.55)
        if (p <= 0 || p >= 1) continue
        const x = (at.x + bit.x + Math.sin(p * 6) * bit.sway) / d
        const y = (at.y + bit.y - rise * p) / d
        const r = Math.max(1.5, (bit.r * Math.min(1, p * 4)) / d)
        if (p > 0.84) {
          for (let k = 0; k < 5; k++) put(field, x + Math.cos(k * 1.26) * r * 1.7, y + Math.sin(k * 1.26) * r * 1.7, light)
          continue
        }
        disc(field, x, y, r, r, deep, 0.5)
        hoop(field, x, y, r, r, body)
        put(field, x - r * 0.45, y - r * 0.45, shine)
      }
    })
  }

  /** 光の柱（呼び出し・奥義・回復）。 */
  pillar(at: Point, { tone = 'crystal' as Tone, width = 90, height = 420, life = 620, delay = 0 } = {}) {
    const d = this.dot
    const colors = TONE[tone]
    const { bright } = this
    this.add({ life, delay }, (field, t, ms) => {
      const open = t < 0.3 ? easeOut(t / 0.3) : (1 - (t - 0.3) / 0.7) ** 0.8
      const half = (width / d / 2) * open
      const cx = at.x / d
      const foot = at.y / d
      const top = Math.max(0, foot - height / d)
      for (let y = Math.floor(top); y < foot; y++) {
        const fade = Math.min(1, (y - top) / 40)
        if (!bright) {
          for (const x of [cx - half, cx + half]) sift(field, x, y, colors[2], fade * 0.8)
          continue
        }
        for (let x = Math.floor(cx - half); x <= cx + half; x++) {
          const away = Math.abs(x - cx) / Math.max(1, half)
          // 縦に走る筋。
          const streak = Math.sin(x * 2.4 + Math.floor(ms / 60) * 0.9) * 0.16
          const power = (1 - away) + streak
          const color = power > 0.78 ? colors[0] : power > 0.5 ? colors[1] : power > 0.24 ? colors[2] : colors[3]
          sift(field, x, y, color, (0.18 + power * 0.72) * fade * (t < 0.6 ? 1 : 1 - (t - 0.6) * 1.8))
        }
      }
    })
  }

  // -------------------------------------------------------------- 守り

  /** 六角の結界。broken は割れて飛び散る。 */
  shield(at: Point, { tone = 'crystal' as Tone, radius = 66, broken = false, life = 380, delay = 0 } = {}) {
    const d = this.dot
    const colors = TONE[tone]
    const r = radius / d
    const cell = 9
    this.add({ life, delay }, (field, t) => {
      const cx = at.x / d
      const cy = at.y / d
      const fade = broken ? 1 - clamp(t / 0.35) : 1 - clamp((t - 0.45) / 0.55)
      if (fade <= 0) return
      const wave = easeOut(clamp(t / 0.4))
      for (let y = Math.floor(cy - r); y <= cy + r; y++) {
        for (let x = Math.floor(cx - r * 0.7); x <= cx + r * 0.7; x++) {
          const dx = (x - cx) / 0.7
          const away = Math.hypot(dx, y - cy) / r
          if (away > 1) continue
          const edge = away > 0.93
          // 蜂の巣の線（段ごとに半分ずらす）。
          const row = Math.floor(y / 7)
          const honey = y % 7 === 0 || (x + (row % 2 ? cell / 2 : 0)) % cell < 1
          const lit = 1 - Math.abs(away - wave) * 2.6
          if (edge) sift(field, x, y, colors[lit > 0 ? 0 : 1], fade)
          else if (honey) sift(field, x, y, colors[lit > 0.4 ? 0 : lit > 0 ? 1 : 2], fade * (0.45 + Math.max(0, lit) * 0.55))
          else if (lit > 0.2) sift(field, x, y, colors[2], fade * 0.34 * lit)
        }
      }
    })
    if (broken) this.shards(at, { tone, count: 16, delay: delay + 40, spreadX: radius * 0.4, spreadY: radius * 0.6 })
  }

  /** 三角のかけら。 */
  shards(at: Point, { tone = 'crystal' as Tone, count = 12, speed = 300, size = 5, spreadX = 0, spreadY = 0, life = 560, delay = 0 } = {}) {
    const d = this.dot
    const colors = TONE[tone]
    const bits = Array.from({ length: count }, () => {
      const turn = random(0, Math.PI * 2)
      return { x: at.x + random(-1, 1) * spreadX, y: at.y + random(-1, 1) * spreadY, vx: Math.cos(turn) * speed * random(0.4, 1), vy: Math.sin(turn) * speed * random(0.4, 1) - 80, size: random(0.6, 1.2) * size, flip: Math.random() < 0.5, end: random(0.6, 1) }
    })
    this.add({ life, delay }, (field, _, ms) => {
      const s = ms / 1000
      for (const bit of bits) {
        const t = ms / (life * bit.end)
        if (t >= 1) continue
        const x = Math.round((bit.x + bit.vx * s) / d)
        const y = Math.round((bit.y + bit.vy * s + 420 * s * s) / d)
        // こまごとに表と裏が入れ替わる（回っているように見える）。
        const face = Math.floor(ms / 70 + bit.size * 3) % 3
        for (let j = 0; j < bit.size; j++) {
          for (let i = 0; i <= (bit.flip ? j : bit.size - j); i++) put(field, x + (face === 1 ? j : i), y + (face === 1 ? i : j), colors[i === 0 ? 0 : face === 2 ? 2 : 1])
        }
      }
    })
  }

  /** 金貨が噴き上がり、床で 1 度跳ねて転がる。floor = 床の高さ（舞台の px）、gush = 噴き出している長さ。 */
  coins(at: Point, { count = 24, speed = 700, spread = 0.9, floor = at.y + 40, size = 9, life = 1700, gush = 420, delay = 0 } = {}) {
    const d = this.dot
    const [shine, light, body, deep] = TONE.gold
    const gravity = 1500
    const bits = Array.from({ length: count }, (_, i) => {
      const turn = -Math.PI / 2 + random(-0.5, 0.5) * spread
      const pace = speed * random(0.6, 1)
      const vy = Math.sin(turn) * pace
      const ground = floor + random(-12, 20)
      const land = (-vy + Math.sqrt(vy * vy + 2 * gravity * Math.max(0, ground - at.y))) / gravity
      // 床に着いた時の速さの 3 割で、もう 1 度だけ跳ねる。
      const hop = (vy + gravity * land) * 0.3
      return { x: at.x + random(-1, 1) * 16, vx: Math.cos(turn) * pace, vy, ground, land, hop, rest: land + 2 * hop / gravity, wait: (i / count) * gush, spin: random(9, 15), phase: random(0, 6), r: size * random(0.8, 1.15) / d }
    })
    this.add({ life: life + gush, delay }, (field, _, ms) => {
      for (const bit of bits) {
        const age = ms - bit.wait
        if (age < 0 || age > life) continue
        // 消える前は、ちかちかする。
        if (age > life * 0.82 && Math.floor(age / 60) % 2) continue
        const s = age / 1000
        const flying = s < bit.rest
        const after = Math.min(s, bit.rest) - bit.land
        const x = (bit.x + bit.vx * Math.min(s, bit.land) + (after > 0 ? bit.vx * 0.35 * after : 0)) / d
        const y = (after > 0 ? bit.ground - bit.hop * after + 0.5 * gravity * after * after : at.y + bit.vy * s + 0.5 * gravity * s * s) / d
        const wide = flying ? Math.max(0.8, Math.abs(Math.cos(bit.phase + s * bit.spin)) * bit.r) : bit.r
        const tall = flying ? bit.r : bit.r * 0.45
        disc(field, x, y, wide, tall, deep)
        disc(field, x, y, wide - 1, tall - 1, body)
        if (wide > 2) disc(field, x - wide * 0.2, y - tall * 0.2, wide * 0.4, tall * 0.45, light)
        put(field, x - wide * 0.3, y - tall * 0.4, shine)
      }
    })
  }

  /** 鍛冶の槌を 1 振り。当たるのは、delay + life × HAMMER_HIT（fx/hammerPaint.ts）。size = 絵の 1 ドットを、何ドットで打つか。 */
  hammer(at: Point, { size = 3, life = 400, delay = 0 } = {}) {
    const d = this.dot
    this.add({ life, delay }, (field, t) => {
      paintHammer(field, at.x / d, at.y / d, hammerTurn(t), size, t < 0.8 ? 1 : 1 - (t - 0.8) / 0.2)
    })
  }

  // -------------------------------------------------------------- 魔法陣・飛ぶ光

  /** 魔法陣が描かれて、回って、消える。 */
  circle(at: Point, { tone = 'crystal' as Tone, radius = 90, flat = 0.34, spin = 1.6, life = 900, delay = 0, star = [6, 2] as readonly [number, number] } = {}) {
    const d = this.dot
    const from = random(0, 6)
    this.add({ life, delay }, (field, t, ms) => {
      magicCircle(field, at.x / d, at.y / d, radius / d, { tone, star, turn: from + (ms / 1000) * spin, flat, drawn: clamp(t / 0.4), keep: t < 0.72 ? 1 : 1.08 - (t - 0.72) * 3.8 })
    })
  }

  /** 光の玉が、弧を描いて飛ぶ。 */
  comet(from: Point, to: Point, { tone = 'crystal' as Tone, size = 9, arc = -70, life = 340, delay = 0 } = {}) {
    const d = this.dot
    const colors = TONE[tone]
    const at = (u: number) => ({
      x: (from.x + (to.x - from.x) * u) / d,
      y: (from.y + (to.y - from.y) * u + Math.sin(Math.PI * u) * arc) / d,
    })
    this.add({ life, delay }, (field, t) => {
      const head = t * t * (3 - 2 * t)
      for (let k = 13; k >= 0; k--) {
        const u = head - k * 0.026
        if (u < 0) continue
        const { x, y } = at(u)
        const r = (size / d) * (1 - k / 14)
        disc(field, x, y, r, r, colors[k < 2 ? 0 : k < 5 ? 1 : k < 9 ? 2 : 3], 1 - k * 0.05)
      }
    })
  }

  /**
   * 稲妻: 折れ曲がった細い線が、2 点の間を走る。形は 3 こまごとに打ち直し（ちらつく）、最後は途切れながら消える。
   * 面を光らせないので、閃光を止めている時も出してよい。branches = 途中で分かれる枝の数。
   */
  bolt(from: Point, to: Point, { tone = 'teal' as Tone, thick = 2, sway = 14, branches = 1, life = 200, delay = 0 } = {}) {
    const d = this.dot
    const colors = TONE[tone]
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    const joints = Math.max(3, Math.round(length / 22))
    const [nx, ny] = length === 0 ? [0, 0] : [-(to.y - from.y) / length, (to.x - from.x) / length]
    const jag = () => Array.from({ length: joints + 1 }, (_, i) => {
      const off = i === 0 || i === joints ? 0 : random(-1, 1) * sway
      return { x: (from.x + (to.x - from.x) * i / joints + nx * off) / d, y: (from.y + (to.y - from.y) * i / joints + ny * off) / d }
    })
    let path = jag()
    let forks: { at: number; x: number; y: number }[] = []
    let drawn = -1
    const line = (field: Field, a: Point, b: Point, size: number, color: number) => {
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))))
      for (let i = 0; i <= steps; i++) speck(field, a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps, size, color)
    }
    this.add({ life, delay }, (field, t, ms) => {
      const shape = Math.floor(ms / (FRAME_MS * 3))
      if (shape !== drawn) {
        drawn = shape
        path = jag()
        forks = Array.from({ length: branches }, () => ({ at: Math.floor(random(1, joints)), x: random(-1, 1) * sway * 2 / d, y: random(0.4, 1.4) * sway * 1.6 / d }))
      }
      const reach = Math.min(1, t * 5)
      const last = Math.max(1, Math.ceil(joints * reach))
      for (let i = 0; i < last; i++) {
        if (t > 0.62 && Math.random() < (t - 0.62) * 2.2) continue
        line(field, path[i], path[i + 1], thick + 2, colors[2])
      }
      for (let i = 0; i < last; i++) if (t < 0.8) line(field, path[i], path[i + 1], thick, colors[0])
      for (const fork of forks) {
        const root = path[fork.at]
        if (root && fork.at < last && t < 0.6) line(field, root, { x: root.x + fork.x, y: root.y + fork.y }, Math.max(1, thick - 1), colors[1])
      }
    })
  }

  /** 印が列になって、弧を描いて走る。前の印から順に着いて、着いた所で消える（最後の 1 つが着くまでが life）。 */
  stream(from: Point, to: Point, { mark = 'mote' as Mark, tone = 'crystal' as Tone, count = 6, arc = -50, life = 340, delay = 0, scale = 2 } = {}) {
    const d = this.dot
    const colors = TONE[tone]
    const lag = count > 1 ? 0.42 : 0
    const at = (u: number) => ({ x: (from.x + (to.x - from.x) * u) / d, y: (from.y + (to.y - from.y) * u + Math.sin(Math.PI * u) * arc) / d })
    this.add({ life, delay }, (field, t) => {
      for (let i = count - 1; i >= 0; i--) {
        const p = (t - lag * i / Math.max(1, count - 1)) / (1 - lag)
        if (p <= 0 || p >= 1) continue
        const u = p * p * (3 - 2 * p)
        for (const [k, size] of [[3, 1], [2, 2], [1, 2]] as const) {
          const tail = at(Math.max(0, u - k * 0.035))
          speck(field, tail.x, tail.y, size, colors[k])
        }
        const head = at(u)
        plotMark(field, mark, head.x, head.y, i % 3 ? Math.max(1, scale - 1) : scale, colors[i % 3 ? 1 : 0])
      }
    })
  }

  /** 印が、体のまわりを回る。half = 奥の半分か手前の半分（体の後ろと手前の canvas に分けて打ち、体を挟む）。from = 始まりの角度。 */
  orbit(at: Point, { mark = 'twinkle' as Mark, tone = 'gold' as Tone, count = 6, rx = 90, ry = 24, turns = 1.2, life = 760, delay = 0, from = 0, scale = 2, half = 'front' as 'front' | 'back' } = {}) {
    const d = this.dot
    const colors = TONE[tone]
    this.add({ life, delay }, (field, t) => {
      const open = easeOut(clamp(t / 0.3))
      const keep = t < 0.72 ? 1 : 1.1 - (t - 0.72) * 3.6
      for (let i = 0; i < count; i++) {
        const turn = from + (i / count + t * turns) * Math.PI * 2
        const depth = Math.sin(turn)
        if ((depth >= 0) !== (half === 'front')) continue
        plotMark(field, mark, (at.x + Math.cos(turn) * rx * open) / d, (at.y + depth * ry) / d, depth > 0.5 ? scale + 1 : scale, colors[depth > 0.5 ? 0 : depth >= 0 ? 1 : 2], keep)
      }
    })
  }

  /** 張った鎖が震え、真ん中から切れて、輪が左右へ飛び散る。half = 真ん中から端まで。 */
  chain(at: Point, { tone = 'silver' as Tone, half = 90, life = 460, delay = 0 } = {}) {
    const d = this.dot
    const colors = TONE[tone]
    const snap = 0.26
    const step = 8
    const reach = Math.max(1, Math.round(half / step))
    const links = Array.from({ length: reach * 2 + 1 }, (_, i) => {
      const side = i - reach
      return { x: at.x + side * step, mark: i % 2 ? 'bar' as const : 'link' as const, vx: (Math.sign(side) || (Math.random() < 0.5 ? 1 : -1)) * random(130, 340), vy: random(-240, -50) }
    })
    this.add({ life, delay }, (field, t, ms) => {
      if (t < snap) {
        const pull = Math.floor(ms / 34) % 2 ? 1 : -1
        for (const { x, mark } of links) plotMark(field, mark, x / d, at.y / d + (mark === 'bar' ? pull : 0), 1, colors[mark === 'bar' ? 2 : 1])
        return
      }
      const s = (ms - snap * life) / 1000
      const keep = t < 0.7 ? 1 : 1.1 - (t - 0.7) * 3.4
      links.forEach(({ x, mark, vx, vy }, i) => {
        // 飛んでいる間は、正面と横が入れ替わる（回っているように見える）。
        const turned = Math.floor(ms / 60 + i) % 2 ? 'link' : 'bar'
        plotMark(field, s > 0.05 ? turned : mark, (x + vx * s) / d, (at.y + vy * s + 450 * s * s) / d, 1, colors[i % 3 ? 1 : 0], keep)
      })
    })
  }

  /** 網目の光が、丸くひろがって消える（決まった時の光）。 */
  bloom(at: Point, { tone = 'gold' as Tone, radius = 150, life = 420, delay = 0 } = {}) {
    if (!this.bright) return
    const d = this.dot
    const colors = TONE[tone]
    this.add({ life, delay }, (field, t) => {
      const r = (radius / d) * easeOut(clamp(t / 0.5))
      const cx = at.x / d
      const cy = at.y / d
      const power = 1 - t
      for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(field.height - 1, cy + r); y++) {
        for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(field.width - 1, cx + r); x++) {
          const near = 1 - Math.hypot(x - cx, y - cy) / r
          if (near <= 0 || bayer(x & 3, y & 3) > near * power * 1.25) continue
          field.out[y * field.width + x] = colors[near * power > 0.62 ? 0 : near > 0.4 ? 1 : 2]
        }
      }
    })
  }
}
