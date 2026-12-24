// src/Client/src/v2/ui/pennants.ts
// 何人目かの旗（キャラクター選択の、棚の顔とチームの並び）。竿から垂れる、先の割れた布に、数字を織り込む。
// 先頭だけは布が宝石の色に輝き、金の竿に冠が載る。1 ドット = 2 px。色は主人公ごと（heroThemes.ts）。
import type { KitTheme } from './heroThemes'
import { dot, mixPaint, outline, stamp, type Bitmap, type Paint } from './pixelArt'
import { glyphRows, type DigitGlyph } from './pixelDigits'

const INK = '#070A1C' as const satisfies Paint
/** R・r = 竿、t = 布の縁、h = 竿の影、l・c・d = 布（左から光が当たる）。 */
const CLOTH = [
  'RRRRRRRRRRRR',
  'rrrrrrrrrrrr',
  'thhhhhhhhhht',
  ...Array.from({ length: 11 }, () => 'tlccccccccdt'),
  'tlcccttcccdt',
  'tlcct..tccdt',
  'tlct....tcdt',
  'ttt......ttt',
]
const CROWN = [
  '..Y..YY..Y..',
  '..YY.YY.YY..',
  '..YYYYYYYY..',
  '..yjyjjyjy..',
]
/** 布の上の、数字の左上（ドット）。 */
const DIGIT = { x: 3, y: 4 } as const

function pennant(order: DigitGlyph, cloth: readonly string[], palette: Readonly<Record<string, Paint>>, ink: { face: Paint; shade: Paint }): Bitmap {
  const made = stamp(cloth, palette)
  const top = cloth.length - CLOTH.length + DIGIT.y
  const rows = glyphRows(order)
  // 影を先に敷いて、字は布から浮かせる。
  for (const [paint, dx, dy] of [[ink.shade, 1, 1], [ink.shade, 0, 1], [ink.shade, 1, 0], [ink.face, 0, 0]] as const) {
    rows.forEach((row, y) => [...row].forEach((cell, x) => { if (cell === '#') dot(made, DIGIT.x + x + dx, top + y + dy, paint) }))
  }
  return outline(made, INK)
}

/** order-1 = 先頭（28×48 px）、order-2〜4（28×40 px）。 */
export function drawPennants({ metal, gem, face }: Pick<KitTheme, 'metal' | 'gem' | 'face'>) {
  const cloth = mixPaint(face, gem.body, 0.34)
  const plain = { R: metal.bright, r: metal.dark, t: metal.light, h: mixPaint(cloth, INK, 0.5), l: mixPaint(cloth, gem.light, 0.35), c: cloth, d: mixPaint(cloth, INK, 0.3) }
  const lead = { R: '#FFF3BF', r: '#A0591C', t: '#FFD45E', h: gem.deep, l: mixPaint(gem.body, gem.light, 0.7), c: gem.body, d: mixPaint(gem.body, gem.deep, 0.5), Y: '#FFDC70', y: '#E9A232', j: gem.light } as const
  const follow = (order: DigitGlyph) => pennant(order, CLOTH, plain, { face: '#FFFFFF', shade: mixPaint(cloth, INK, 0.66) })
  return {
    'order-1': pennant('1', [...CROWN, ...CLOTH], lead, { face: '#FFFFFF', shade: mixPaint(gem.deep, INK, 0.55) }),
    'order-2': follow('2'), 'order-3': follow('3'), 'order-4': follow('4'),
  } satisfies Record<string, Bitmap>
}
