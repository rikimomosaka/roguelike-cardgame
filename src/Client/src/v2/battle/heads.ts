// src/Client/src/v2/battle/heads.ts
// 立ち絵の中で、頭と体がどこにあるか（128×128 のドット座標。絵を 1 枚ずつ見て決めた）。
// 杖・翼・武器が頭より高い絵や、体が片側に寄った絵でも、頭上の予告・数字・当たった光が、その人からずれないようにする。
// 表に無い絵（後から足した絵）は、見えている所の真ん中と上端を使う。
import type { CharacterDemo } from '../../screens/BattleScreen'

/** 頭の真ん中の x、予告を置く高さ（頭のてっぺん。近くに翼などがあれば、その上）、体の真ん中の x（頭と違う時だけ）。 */
type Anchor = readonly [headX: number, headTop: number, bodyX?: number]

export const HEADS: Readonly<Record<string, Anchor>> = {
  'enemies/act2_boss': [57, 12],
  'enemies/act2_brute': [52, 36, 67],
  'enemies/act2_elite': [70, 40, 78],
  'enemies/act2_grunt': [63, 68, 71],
  'enemies/act3_boss': [58, 21],
  'enemies/act3_brute': [53, 45, 65],
  'enemies/act3_elite': [58, 38, 63],
  'enemies/act3_grunt': [60, 69, 67],
  'enemies/bandit': [54, 58, 62],
  'enemies/cave_bat_a': [63, 74],
  'enemies/cave_bat_b': [64, 74],
  'enemies/cultist_dark': [69, 52, 70],
  'enemies/dragon_sleep': [58, 30, 62],
  'enemies/goblin_a': [61, 71, 66],
  'enemies/goblin_b': [66, 77, 68],
  'enemies/goblin_c': [65, 73, 67],
  'enemies/guardian_golem': [53, 15, 62],
  'enemies/hobgoblin': [58, 48, 66],
  'enemies/iron_golem_a': [55, 19, 64],
  'enemies/iron_golem_b': [53, 15, 63],
  'enemies/iron_golem_c': [60, 24, 63],
  'enemies/jaw_worm': [52, 68, 60],
  'enemies/louse_red': [62, 100],
  'enemies/mushroom_a': [64, 61],
  'enemies/mushroom_b': [61, 61, 63],
  'enemies/ogre': [59, 45, 67],
  'enemies/orc_blue': [59, 47, 67],
  'enemies/orc_red': [57, 47, 67],
  'enemies/six_ghost': [56, 3, 62],
  'enemies/slime_big': [63, 89],
  'enemies/slime_green_s': [58, 101, 60],
  'enemies/slime_king': [57, 25, 62],
  'enemies/slime_spike_s': [63, 100],
  'enemies/wolf_dire': [46, 69, 58],
  'units/wisp': [69, 64, 68],
  'heroes/default': [69, 48, 66],
  'heroes/striker_shion': [66, 48],
  'heroes/striker_cain': [68, 34],
  'heroes/tutorial_tsukasa': [66, 50],
  'heroes/guardian_sylvie': [69, 50, 67],
  'heroes/guardian_baldo': [68, 39, 67],
  'heroes/guardian_mireille': [71, 48],
  'heroes/enhancer_lilith': [65, 45, 69],
  'heroes/enhancer_lyra': [65, 46],
  'heroes/enhancer_ceres': [71, 51, 68],
  'heroes/tactician_yuno': [62, 48, 60],
  'heroes/tactician_theo': [66, 45],
  'heroes/tactician_arle': [67, 56, 66],
}

/** 絵の大きさ（128px のドット絵を 2 倍で出す）と、絵の中の足元の高さ。 */
export const SPRITE = 256
export const SPRITE_FOOT = 246
const DOT = SPRITE / 128

/** 絵の寸法が無いキャラ（古い絵）は、標準の体つきとみなす。 */
const HEAD_TOP = 70

export type Anchors = {
  /** どれも、絵の左上からの px（左右を裏返した絵は、裏返した後の位置）。 */
  headX: number
  headTop: number
  bodyX: number
  /** 見えている所の上端。 */
  top: number
  /** 「ｚｚｚ」の出どころ（伏せて寝ている竜などは、頭が絵の上には無い）。 */
  mouth: { x: number; y: number }
}

export function anchorsOf({ image, mirrored, stage }: Pick<CharacterDemo, 'image' | 'mirrored' | 'stage'>): Anchors {
  const known = HEADS[image?.match(/\/actors\/((?:heroes|enemies|units)\/[a-z0-9_-]+)\//i)?.[1] ?? '']
  const middle = stage ? stage.bodyLeft + stage.bodyWidth / 2 : SPRITE / 2
  const flip = (x: number) => Math.round(mirrored ? SPRITE - x : x)
  const top = stage?.headTop ?? HEAD_TOP
  const headX = known ? known[0] * DOT : middle
  const headTop = known ? known[1] * DOT : top
  const mouth = stage?.headAnchor ?? { x: headX, y: headTop }
  return { headX: flip(headX), headTop, bodyX: flip(known?.[2] !== undefined ? known[2] * DOT : known ? headX : middle), top: Math.min(top, headTop), mouth: { x: flip(mouth.x), y: mouth.y } }
}
