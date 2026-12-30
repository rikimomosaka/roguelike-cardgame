// src/Client/src/v2/battle/floats.ts
// 浮かぶ字（playback の FloatSpec）を、どこに・どう見せるか: ドットの数字・盾の増減・ただの字。
import { DIGIT_WIDTH, type DigitTone } from '../ui/pixelDigits'
import { GUARD_WORD, JUST_GUARD_WORD } from './guard'
import type { FloatSpec, FloatTone } from './playback'

export type FloatLook =
  | { kind: 'number'; value: string; tone: DigitTone; dot: number }
  | { kind: 'block'; value: string; tone: DigitTone; dot: number }
  /** 帯電の増減（稲妻の印と数）。 */
  | { kind: 'charge'; value: string; tone: DigitTone; dot: number }
  | { kind: 'plan'; value: string; tone: DigitTone; dot: number }
  /** アタックをブロックで全部防いだ時の、ドットの英字。just = ジャストガード（金の、ひと回り大きな字）。 */
  | { kind: 'guard'; value: string; tone: DigitTone; dot: number; just: boolean }
  | { kind: 'word'; text: string }

const TONE: Readonly<Record<FloatTone, DigitTone>> = {
  damage: 'white', poison: 'poison', burn: 'fire', block: 'crystal', guard: 'crystal', justGuard: 'gold', heal: 'leaf', buff: 'gold', debuff: 'violet', attack: 'ruby', fail: 'violet', trait: 'white', charge: 'charge',
}

/** ダメージの大きさで変わる、1 ドットの大きさ（舞台の px）。 */
export const damageDot = (amount: number): number => amount >= 40 ? 6 : amount >= 18 ? 5 : 4


/** hurt = 味方が受けた物（赤で出す）。敵へのダメージは白、大きな一撃は金。 */
export function readFloat({ tone, text }: Pick<FloatSpec, 'tone' | 'text'>, hurt = false): FloatLook {
  if (tone === 'guard' && text === GUARD_WORD) return { kind: 'guard', value: text, tone: 'crystal', dot: 2, just: false }
  if (tone === 'justGuard' && text === JUST_GUARD_WORD) return { kind: 'guard', value: text, tone: 'gold', dot: 3, just: true }
  const plain = text.replaceAll('−', '-')
  const block = /^盾 ([+-]\d+)$/.exec(plain)
  if (block) return { kind: 'block', value: block[1], tone: 'crystal', dot: 3 }
  // 増えた予約は、頭上の予告の横に数だけを出して、予告の数へ吸い込ませる（どの予約かは、予告の印で分かる）。
  const plan = tone === 'attack' && /予約 ([+-]\d+)$/.exec(plain)
  if (plan) return { kind: 'plan', value: plan[1], tone: 'gold', dot: 2 }
  if (!/^[+-]?\d+$/.test(plain)) return { kind: 'word', text }
  if (tone === 'charge') return { kind: 'charge', value: plain, tone: 'charge', dot: 3 }
  const amount = Math.abs(Number(plain))
  const loss = tone === 'damage' || tone === 'poison' || tone === 'burn'
  const color = tone === 'damage' ? (hurt ? 'ruby' : amount >= 18 ? 'gold' : 'white') : TONE[tone]
  return { kind: 'number', value: plain, tone: color, dot: loss ? damageDot(amount) : tone === 'heal' ? 4 : 3 }
}

// ---------------------------------------------------------------- 置き場所

/** 出る所。head = 頭上の予告の、さらに上（字）、body = 体の上（数）、plan = 頭上の予告の横（増えた予約）。どれも、顔と足元の体力には重ねない。 */
export type Lane = 'head' | 'body' | 'plan'
export function laneOf(spec: Pick<FloatSpec, 'tone' | 'text'>): Lane {
  const { kind } = readFloat(spec)
  return kind === 'word' || kind === 'guard' ? 'head' : kind === 'plan' ? 'plan' : 'body'
}

/** 頭の上の字が使う段の数。ジャストガードの大きな字だけ、2 段。 */
export function rowsOf(spec: Pick<FloatSpec, 'tone' | 'text'>): number {
  const look = readFloat(spec)
  return look.kind === 'guard' && look.just ? 2 : 1
}
/** 頭の上に積まれた字の、いちばん上の段の、さらに上（何段ぶんの高さが要るか）。 */
export const rowsUsed = (words: readonly (Pick<FloatSpec, 'tone' | 'text'> & { order: number })[]): number =>
  Math.max(0, ...words.map(word => word.order + rowsOf(word)))

/** 1 人の同じ所へ、同時に並べる数。 */
export const SLOTS = 5
/**
 * 空いている、いちばん手前の段。taken = 今出ている物の段（古い順）。全部ふさがっていれば、いちばん古い物の段（その物と入れ替わる）。
 * rows = 続けて使う段の数（ジャストガードの大きな字は 2 段）。
 */
export function freeSlot(taken: readonly number[], rows = 1): number {
  for (let slot = 0; slot + rows <= SLOTS; slot++) {
    if (Array.from({ length: rows }, (_unused, i) => slot + i).every(row => !taken.includes(row))) return slot
  }
  return taken[0] ?? 0
}

/** 体の上の数の並び: 真ん中 → 右 → 左 → その間の少し下。上へは積まない（顔に重なる）。 */
const SPOTS = [[0, 0], [1, 0], [-1, 0], [0.5, 1], [-0.5, 1]] as const
export function bodySpot(order: number, width: number): { x: number; y: number } {
  const [dx, dy] = SPOTS[order] ?? SPOTS[0]
  return { x: dx * Math.max(60, width + 4), y: dy * 16 }
}

/** 数の幅（舞台の px）。盾の印は、数に少し重ねて左に付く。 */
export const lookWidth = (look: FloatLook): number =>
  look.kind === 'word' || look.kind === 'guard' ? 0 : (look.value.length * (DIGIT_WIDTH - 1) + 1) * look.dot + (look.kind === 'block' ? 32 : look.kind === 'charge' ? 18 : 0)
