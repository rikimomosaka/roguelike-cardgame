// src/Client/src/v2/battle/comboLook.ts
// つながった数で変わる、コンボの見せ方。数が増えるほど字が大きくなり、5 つからは、虹色とオーラ（comboGlow.ts）になる。
// 人が並んで狭い時は、隣の人と体力を隠さないように、入る大きさにする。
import type { Mark } from '../fx/marks'
import type { PixelFx, Point } from '../fx/pixelFx'
import type { Tone } from '../fx/plot'
import { GLOW } from '../fx/glow'
import { RAINBOW } from '../fx/luck'
import { textDots, type DigitTone, type TextDots } from '../ui/pixelDigits'
import { world } from '../world/world'
import { metricsOf, type Size } from './layout'
import type { Span } from './places'

export type ComboLook = {
  /** 段（0〜4）。 */
  tier: number
  /** 数字と「COMBO」の、1 ドットの大きさ（舞台の px）。 */
  dot: number
  word: number
  digits: DigitTone | 'rainbow'
  /** 飛び散る光の色（虹色の段では、つながるたびに次の色）。 */
  tone: Tone
  /** まわりのオーラの強さ（0 = なし）。 */
  glow: number
}

const LOOKS: readonly (Omit<ComboLook, 'tier' | 'tone'> & { from: number; tone?: Tone })[] = [
  { from: 0, dot: 4, word: 2, digits: 'crystal', tone: 'crystal', glow: 0 },
  { from: 3, dot: 5, word: 3, digits: 'gold', tone: 'gold', glow: 0 },
  { from: 5, dot: 7, word: 4, digits: 'rainbow', glow: 0.55 },
  { from: 7, dot: 8, word: 4, digits: 'rainbow', glow: 0.75 },
  { from: 10, dot: 10, word: 5, digits: 'rainbow', glow: 1 },
]

export function comboLook(count: number): ComboLook {
  let tier = 0
  while (tier + 1 < LOOKS.length && count >= LOOKS[tier + 1].from) tier++
  const { dot, word, digits, glow, tone = RAINBOW[count % RAINBOW.length] } = LOOKS[tier]
  // つながっていない時は、小さな白い 0。
  return count > 0 ? { tier, dot, word, digits, tone, glow } : { tier, dot: 2, word, digits: 'white', tone, glow }
}

export const COMBO_WORD = 'COMBO'
const WORD = textDots(COMBO_WORD)
/** 下の段（MAX と NEXT）の、ふだんの幅（拡大する前）。 */
const SUB_WIDTH = 162

/** 数と「COMBO」の並び（舞台の px）。字の下の端をそろえる。 */
function lineUp(number: TextDots, dot: number, word: number) {
  const left = number.width * dot + word
  return {
    number: { dots: number, dot, left: 0, top: 0 }, word: { dots: WORD, dot: word, left, top: (number.height - 1) * (dot - word) },
    width: left + WORD.width * word, height: number.height * dot,
  }
}
export type ComboLine = ReturnType<typeof lineUp>

/** 幅に入る、いちばん大きい並び。「COMBO」は数字の 4 分の 1 まで小さくしてよい。どちらも、いちばん小さい段の大きさより小さくはしない。 */
function fit({ dot: most, word: widest }: ComboLook, number: TextDots, room: number): ComboLine {
  const [least, smallest] = [Math.min(most, LOOKS[0].dot), LOOKS[0].word]
  for (let dot = most; dot > least; dot--) {
    for (let word = widest; word >= Math.max(smallest, dot / 4); word--) {
      const line = lineUp(number, dot, word)
      if (line.width <= room) return line
    }
  }
  return lineUp(number, least, smallest)
}

/**
 * コンボの字の大きさと並び、真ん中の x。ふだんは、段の大きさのまま、舞台の真ん中に出す。
 * 空いている幅からはみ出す時は、まず空いている方へ寄せ、それでも入らなければ「COMBO」から小さくする（数字の大きさを、なるべく残す）。
 */
export function comboSpot(count: number, { left, right }: Span, stage: Size): { look: ComboLook; line: ComboLine; x: number } {
  const { tag } = metricsOf(stage)
  const look = comboLook(count)
  const line = fit(look, textDots(String(count)), (right - left) / tag)
  const half = Math.max(line.width, SUB_WIDTH) * tag / 2
  const x = right - left < half * 2 ? (left + right) / 2 : Math.min(right - half, Math.max(left + half, stage.width / 2))
  return { look, line, x: Math.round(x) }
}

/** 散らす色。虹色の段では、虹の全部の色へ、数を分ける。 */
const scattered = (look: ComboLook, count: number): { tone: Tone; count: number }[] => look.glow > 0
  ? RAINBOW.map(tone => ({ tone, count: Math.ceil(count / RAINBOW.length) }))
  : [{ tone: look.tone, count }]

type Stage = {
  fx: PixelFx
  /** 数字の真ん中。 */
  at: Point
  /** 主人公の印と、魔法陣の星。 */
  mark: Mark
  star: readonly [number, number]
  shake: (px: number) => void
}

/** 数が増えた瞬間の光。段が上がった時は、魔法陣と大きな輪で祝う。 */
export function burstCombo({ fx, at, mark, star, shake }: Stage, count: number, before: number) {
  const look = comboLook(count)
  const { tier, tone } = look
  const up = tier > comboLook(before).tier
  const size = Math.min(12, count)
  fx.ring(at, { tone, from: 16, radius: 58 + size * 13, flat: 0.62, thick: 3 + (tier >> 1), life: 380 })
  fx.hit(at, { tone, size: 54 + size * 9, arms: tier >= 2 ? 8 : 4, life: 260 })
  for (const each of scattered(look, 7 + size * 4)) fx.sparks(at, { ...each, speed: 230 + size * 32, gravity: 420, size: tier >= 2 ? 3 : 2, life: 460 + tier * 90 })
  if (tier >= 1) fx.marks({ x: at.x, y: at.y + 24 }, { mark, tone, count: 3 + tier * 3, spreadX: 60 + tier * 26, spreadY: 26, travel: -90 - tier * 22, life: 700, scale: 2 })
  if (tier >= 1) world.flash(at, GLOW[tone], { power: 0.35 + tier * 0.34, life: 300 + tier * 110, r: 130 + tier * 62 })
  if (!up) {
    if (tier >= 3) shake(tier)
    return
  }
  fx.circle(at, { tone, radius: 96 + tier * 26, flat: 1, spin: 3, life: 620 + tier * 80, star })
  fx.bloom(at, { tone, radius: 90 + tier * 58, life: 300 + tier * 60 })
  fx.ring(at, { tone: 'silver', from: 30, radius: 170 + tier * 86, flat: 0.5, thick: 4 + tier, life: 420 + tier * 60, delay: 50 })
  if (tier >= 2) fx.sparks(at, { tone: 'gold', count: 14 + tier * 9, speed: 380 + tier * 70, gravity: 380, size: 3, life: 760, delay: 60 })
  shake(2 + tier * 3)
}

/** 続いていたコンボが切れて、数字が砕ける。 */
export function breakCombo({ fx, at }: Pick<Stage, 'fx' | 'at'>, before: number) {
  const look = comboLook(before)
  const { tier } = look
  for (const each of scattered(look, 8 + tier * 5)) fx.shards(at, { ...each, speed: 170 + tier * 40, size: 3 + tier, spreadX: 20 + tier * 14, spreadY: 14 + tier * 5, life: 620 })
}
