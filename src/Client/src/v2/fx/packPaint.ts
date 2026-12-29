// src/Client/src/v2/fx/packPaint.ts
// カードパックを、ドットで打つ。形は本物のカードゲームのパックにならう: 縦に長い箔の袋で、上下は縦の筋で押した封、切り口はぎざぎざ。
// 箔・封・下の帯の色は主人公の色。袋に刷る主人公の絵・ロゴ・名前は、run/packFace.ts がこの上に重ねる。中身がよいかどうかは、袋の絵には出さない（先バレの気配は、run/CardDeal.tsx が袋の後ろに別の層で重ねる）。
// 上の封を横に引くと、引いた所まで裂けてめくれ、口から光がもれる。純粋関数だけ（開け方は run/CardDeal.tsx、描く時は run/CardPack.tsx）。
import type { HeroTheme } from '../ui/heroThemes'
import { bayer, type Paint } from '../ui/pixelArt'
import { drawVessel } from '../ui/vessels'
import { MARKS } from './marks'
import { NIGHT, pack, star, TONE, type Field, type Tone } from './plot'

/** 絵の大きさ（ドット）と、その中の袋。まわりは、めくれた端と光のための余白。seam = 裂ける線（袋の上の端から）。 */
export const PACK = { width: 172, height: 270, left: 26, top: 34, w: 120, h: 220, seam: 22 } as const
export const MID = PACK.w / 2
/** 下の封が始まる所。 */
export const FOOT = PACK.h - PACK.seam
/** 光が放射に広がる真ん中。主人公の顔は、ここへ来る。 */
export const PACK_FOCUS = { x: MID, y: 107 } as const
/** 名前を刷る下の帯と、その左の端に留めた、主人公の紋（エナジーの器と同じ形）。 */
export const PACK_BAND = { top: 171, bottom: FOOT - 1 } as const
export const PACK_CREST = { left: 3, top: 160, size: 37 } as const

/** 袋の姿を決める物。 */
export type PackLook = Pick<HeroTheme, 'tone' | 'accent' | 'mark' | 'kit'>

export const inks = (...paints: Paint[]) => paints.map(pack)
/** 口からのぞく、札の縁。 */
const PAPER = inks('#8D7FA8', '#E9E2F6')

const channel = (color: number, shift: number) => (color >>> shift) & 255
/** 2 つの色の間。 */
export const mix = (a: number, b: number, t: number) => [0, 8, 16].reduce((made, shift) => made | Math.round(channel(a, shift) + (channel(b, shift) - channel(a, shift)) * t) << shift, 255 << 24) >>> 0
/** 透ける白（照り）と、透ける影。 */
export const shine = (alpha: number) => (Math.round(alpha * 255) << 24 | 0xffffff) >>> 0
const shadow = (alpha: number) => (Math.round(alpha * 255) << 24 | (NIGHT & 0xffffff)) >>> 0

/** 箔の 7 段（暗い方から）。 */
export function foilOf(tone: Tone): readonly number[] {
  const [glint, light, body, deep] = TONE[tone]
  return [mix(NIGHT, deep, 0.34), mix(NIGHT, deep, 0.68), deep, mix(deep, body, 0.55), body, light, glint]
}
/** 封の金属の 6 段（暗い方から）。 */
export const metalOf = ({ metal }: HeroTheme['kit']) => [mix(NIGHT, pack(metal.deep), 0.6), ...inks(metal.deep, metal.dark, metal.mid, metal.light, metal.bright)]

/** 段（小数）を、網目で 2 つの色に打ち分ける。 */
export function step(ramp: readonly number[], x: number, y: number, level: number): number {
  const base = Math.floor(level)
  return ramp[Math.max(0, Math.min(ramp.length - 1, base + (bayer(x & 3, y & 3) < level - base ? 1 : 0)))]
}

/** 主人公の紋。形は、戦闘でエナジーを入れている器と同じ（炎・二色の玉・三日月・盾など）。 */
function crest(field: Field, { kit }: PackLook, left: number, top: number, size: number) {
  const { data } = drawVessel(kit.vessel === 'gem' ? 'harlequin' : kit.vessel, kit, size)
  const dots = new Uint32Array(data.buffer)
  for (let i = 0; i < dots.length; i++) if (dots[i]) field.out[(top + Math.floor(i / size)) * field.width + left + i % size] = dots[i]
}

// ---------------------------------------------------------------- 袋の形

/** 上下の切り口の、ぎざぎざ。 */
const TEETH = [0, 1, 2, 3, 2, 1]
/** 袋の内側か（0 = 外、1 = いちばん外の 1 ドット、2 以上 = 中）。横は、ふくらんだ分だけ真ん中が引っ込む。 */
export function depth(x: number, y: number): number {
  const puff = Math.round(2.2 * Math.sin(Math.PI * Math.max(0, Math.min(1, (y - PACK.seam) / (FOOT - PACK.seam)))))
  const side = Math.min(x, PACK.w - 1 - x) - puff
  const end = Math.min(y - TEETH[x % 6], PACK.h - 1 - y - TEETH[(x + 3) % 6])
  return Math.max(0, Math.min(side, end) + 1)
}

/** 裂け目のぎざぎざ（列ごとの、裂ける線の高さ）。 */
const JAG = [0, 1, 0, -1, 0, 2, 1, 0, -1, 1, 0, 1, -1, 0, 1, 2, 0]
export const packSeam = (x: number) => PACK.seam - 1 + JAG[x % JAG.length]

/** 封に押した筋。 */
export const RIDGE = [1, 0.2, -1, -0.3]
/** 封の近くに寄るしわ（始まる x・傾き・長さ）。 */
const CREASES = [[9, 0.5, 18], [21, 0.22, 13], [34, 0.1, 22], [47, -0.12, 15], [63, 0.1, 19], [77, -0.16, 13], [90, -0.12, 21], [103, -0.34, 15], [112, -0.5, 17]] as const

/** 主人公の色の箔の 1 ドット: 真ん中から広がる 14 本の光と、散らした小さな印。 */
export function foilAt(foil: readonly number[], rows: readonly string[], x: number, y: number): number {
  const dx = x + 0.5 - PACK_FOCUS.x
  const dy = y + 0.5 - PACK_FOCUS.y
  const r = Math.hypot(dx, dy)
  // 14 本の光。真ん中ほど明るく、四隅は沈む。
  const ray = ((Math.atan2(dy, dx) / (Math.PI * 2) + 1) * 14 + 0.25) % 1 < 0.5 ? 0.72 : -0.72
  let level = 5.9 - r / 23 + ray * Math.min(1, r / 24)
  // 箔に散らした、小さな印。
  const [gx, gy] = [(x + (Math.floor(y / 17) % 2) * 11) % 22 - 8, y % 17 - 6]
  if (r > 44 && rows[gy]?.[gx] === '#') level += 0.95
  return step(foil, x, y, level)
}

/** 袋の地: 封の金属と、主人公の色の箔に放射の光。主人公の絵は、この上に刷る。 */
export function paintPackBack(field: Field, { tone, accent, mark, kit }: PackLook) {
  const { w, h, seam } = PACK
  const foil = foilOf(tone)
  const metal = metalOf(kit)
  const rows = MARKS[mark]
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inside = depth(x, y)
      if (!inside) continue
      const u = (x + 0.5 - MID) / MID
      const at = y * w + x
      const fromEnd = Math.min(y, h - 1 - y)
      if (inside === 1) field.out[at] = NIGHT
      else if (fromEnd < seam - 1) {
        // 封。縦の筋と、横に 2 本ずつの押し跡。
        const press = fromEnd === 6 || fromEnd === 16 ? -1.3 : fromEnd === 7 || fromEnd === 17 ? 0.9 : 0
        field.out[at] = step(metal, x, y, 2.9 + 1.1 * Math.cos(u * 1.8 + 0.6) + RIDGE[x % 4] * 0.9 + press)
      } else if (fromEnd === seam - 1) field.out[at] = metal[0]
      else field.out[at] = foilAt(foil, rows, x, y)
    }
  }
  // 顔の後ろの、二重の輪。
  for (let y = seam; y < FOOT; y++) {
    for (let x = 3; x < w - 3; x++) {
      const dx = x + 0.5 - PACK_FOCUS.x
      const dy = y + 0.5 - PACK_FOCUS.y
      const r = Math.hypot(dx, dy)
      if (r < 41 || r > 51) continue
      const lit = (-dx * 0.6 - dy * 0.8) / r
      const at = y * w + x
      if (r > 50 || (r <= 46 && r > 45)) field.out[at] = NIGHT
      else if (r > 46) field.out[at] = metal[Math.max(1, Math.min(5, Math.round((r > 49 ? 3 : r > 47.4 ? 4.2 : 2.4) + lit * 1.6)))]
      else if (r > 42 && r <= 43.4) field.out[at] = metal[4]
    }
  }
  for (const [x, y, reach] of [[17, 47, 8], [104, 60, 6], [13, 116, 5], [107, 136, 8]] as const) star(field, x, y, reach, 1.4, accent)
}

/** 絵の無い主人公の袋に、代わりに大きく刷る紋。 */
export const paintPackCrest = (field: Field, look: PackLook) => crest(field, look, PACK_FOCUS.x - 42, PACK_FOCUS.y - 42, 84)

/** 主人公の絵の手前: 名前を刷る帯と紋、袋の照り・しわ・影。 */
export function paintPackFront(field: Field, look: PackLook) {
  const { w, seam } = PACK
  const { kit } = look
  const metal = metalOf(kit)
  const [top, bottom] = inks(...kit.night)
  const plate = [mix(NIGHT, bottom, 0.8), bottom, mix(bottom, top, 0.5), top]
  for (let y = seam; y < FOOT; y++) {
    for (let x = 0; x < w; x++) {
      const inside = depth(x, y)
      // 絵が、袋の縁取りの上まで来ていることがあるので、縁は打ち直す。
      if (inside < 2) {
        if (inside) field.out[y * w + x] = NIGHT
        continue
      }
      const down = y - PACK_BAND.top
      const up = PACK_BAND.bottom - y
      if (down < 0 || up < 0) continue
      const edge = Math.min(down, up)
      field.out[y * w + x] = edge === 0 || edge === 3 ? NIGHT : edge === 1 ? metal[4] : edge === 2 ? metal[2] : step(plate, x, y, 3 - down / 9)
    }
  }
  // 紋は、影を帯に落として、少しはみ出して留める。
  const { left, top: head, size } = PACK_CREST
  const cast = { ...field, out: new Uint32Array(field.out.length) }
  crest(cast, look, left, head, size)
  for (let i = 0; i < cast.out.length; i++) if (cast.out[i] && i + 2 * w + 2 < FOOT * w) field.out[i + 2 * w + 2] = NIGHT
  for (let i = 0; i < cast.out.length; i++) if (cast.out[i]) field.out[i] = cast.out[i]
  // 袋の照り・しわ・影（透ける白と夜の色を重ねる）。
  for (let y = seam; y < FOOT; y++) {
    for (let x = 0; x < w; x++) {
      const inside = depth(x, y)
      if (inside < 2) continue
      const at = y * w + x
      const near = Math.min(y - seam, FOOT - 1 - y)
      const slant = x + y * 0.5
      let light = (slant > 78 && slant < 112 ? 0.13 : 0) + (slant > 118 && slant < 124 ? 0.13 : 0)
      let dark = near < 2 ? 0.42 : near < 4 ? 0.2 : 0
      if (x >= 6 && x <= 9) light += 0.3
      if (x === 12) light += 0.16
      if (x > w - 8) dark += 0.26
      else if (x > w - 13) dark += 0.12
      else if (x === w - 15) light += 0.24
      for (const [from, lean, length] of CREASES) {
        if (near > length) continue
        const off = x - (from + lean * near)
        const fade = 1 - near / length
        if (off >= 0 && off < 1) light += 0.55 * fade
        else if (off >= 1 && off < 2.6) dark += 0.34 * fade
      }
      const veil = light - dark
      if (Math.abs(veil) < 0.03) continue
      const under = field.out[at]
      if (under) field.out[at] = mix(under, veil > 0 ? shine(1) : NIGHT, Math.min(0.8, Math.abs(veil)) * 0.8)
      else field.out[at] = veil > 0 ? shine(Math.min(0.72, veil)) : shadow(Math.min(0.6, -veil))
    }
  }
}

// ---------------------------------------------------------------- 裂く

export type PackPose = {
  tone: Tone
  /** 裂けた割合（0〜1）と、どちらの端から裂いているか。 */
  tear: number
  from: 'left' | 'right'
  /** 口からもれる光（0〜1）。 */
  glow: number
  /** 裂き終わった後、切れ端が飛んで袋が散っていく割合（0〜1）。 */
  gone: number
}

/** 裂いている先から、その列までの長さ（0 以下 = まだ裂けていない）。 */
const torn = ({ tear, from }: PackPose, x: number) => tear * PACK.w - (from === 'right' ? PACK.w - 1 - x : x)
export const isTorn = (pose: PackPose, x: number) => torn(pose, x) > 0
/** 散っていく間、袋が沈む分。 */
export const packSink = ({ gone }: PackPose) => gone * 16

/** 切れ端の、その列のずれ（裂けた所ほど、めくれ上がって横へ流れる）。shade = 裏へ回って暗くなる割合。 */
export function stripShift(pose: PackPose, x: number): { dx: number; dy: number; shade: number } {
  const gap = Math.max(0, torn(pose, x))
  const { gone } = pose
  return {
    dx: (Math.min(8, gap * 0.07) + gone * 40) * (pose.from === 'right' ? -1 : 1),
    dy: -(Math.min(20, (gap / 15) ** 1.7) + gone * 30 - gone ** 2 * 20),
    shade: Math.max(0, Math.min(0.5, (gap - 26) / 90)),
  }
}

function plotter(field: Field) {
  return (x: number, y: number, color: number, keep = 1) => {
    const i = Math.round(PACK.left + x)
    const j = Math.round(PACK.top + y)
    if (i < 0 || j < 0 || i >= field.width || j >= field.height) return
    if (keep < 1 && bayer(i & 3, j & 3) >= keep) return
    field.out[j * field.width + i] = color
  }
}

/** 袋の後ろ: 口の中（後ろの面と、札の縁）と、もれる光。 */
export function paintMouth(field: Field, pose: PackPose) {
  if (pose.tear <= 0) return
  const { w } = PACK
  const foil = foilOf(pose.tone)
  const [glint, light, body] = TONE[pose.tone]
  const plot = plotter(field)
  const sink = packSink(pose)
  const keep = 1 - pose.gone
  for (let x = 2; x < w - 2; x++) {
    const gap = torn(pose, x)
    if (gap <= 0) continue
    const rim = packSeam(x)
    const wide = Math.min(1, gap / 12)
    for (let k = 0; k < Math.round(4 * wide); k++) plot(x, rim - k + sink, k === 3 ? foil[3] : foil[0], keep)
    if (wide > 0.6 && x > 8 && x < w - 9) for (let k = 0; k < 2; k++) plot(x, rim - k + sink, PAPER[k], keep)
    // 光は口から上へ立ち、真ん中ほど高い。袋が散るのに合わせて、薄れる。
    const reach = (14 + 38 * pose.glow) * wide * (0.62 + 0.38 * Math.sin((x / w) * Math.PI))
    const thick = (0.34 + 0.6 * pose.glow) * (1 - pose.gone ** 2)
    for (let k = 1; k < reach; k++) plot(x, rim - k + sink, k < reach * 0.28 ? glint : k < reach * 0.6 ? light : body, (1 - k / reach) * thick)
  }
}

/** 袋の手前: 裂けた縁の白い筋と、裂いている先の火花。 */
export function paintRip(field: Field, pose: PackPose) {
  if (pose.tear <= 0) return
  const [glint, light] = TONE[pose.tone]
  const plot = plotter(field)
  for (let x = 1; x < PACK.w - 1; x++) if (isTorn(pose, x)) plot(x, packSeam(x) + packSink(pose), glint, 1 - pose.gone)
  if (pose.tear >= 1) return
  const tip = pose.from === 'right' ? PACK.w * (1 - pose.tear) : PACK.w * pose.tear
  for (let k = -6; k <= 6; k++) {
    const color = Math.abs(k) < 3 ? glint : light
    const keep = 1 - Math.abs(k) * 0.12
    plot(tip + k, PACK.seam - 1, color, keep)
    plot(tip, PACK.seam - 1 + k, color, keep)
  }
}

// ---------------------------------------------------------------- 待っている間

/** 照りが 1 度走ってから、次に走るまで。 */
const SHEEN_MS = 3400
/** 何もしていない時の照りの位置。走っていない間は 0。 */
export function idleSheen(ms: number): number {
  const t = (ms % SHEEN_MS) / 900
  return t < 1 ? t : 0
}

/** 斜めに走る照り（at = 0〜1）。袋の形には、重ねる側が合わせる。 */
export function paintSheen(field: Field, at: number) {
  const middle = at * (PACK.w + PACK.h * 0.55 + 60) - 30
  for (let y = 0; y < PACK.h; y++) {
    const from = Math.floor(middle - y * 0.55 - 9)
    for (let x = Math.max(0, from); x < Math.min(PACK.w, from + 18); x++) {
      const off = Math.abs(x - from - 9)
      if (bayer(x & 3, y & 3) < (off < 4 ? 0.86 : 0.4)) field.out[(PACK.top + y) * field.width + PACK.left + x] = shine(off < 4 ? 0.66 : 0.42)
    }
  }
}
