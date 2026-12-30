// src/Client/src/v2/ui/pixelDigits.ts
// 大きな数と、コンボの英字（COMBO・MAX・NEXT・ANY）・READY・上の帯の TURN・攻撃を防いだ時の GUARD／JUST GUARD に使う、2 ドットの太さの字。色は上から下へ変わり、まわりに夜色の縁が付く。
import { bitmap, copy, dot, mixPaint, outline, type Bitmap, type Paint } from './pixelArt'

const GLYPHS = {
  '0': ['.####.', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '.####.'],
  '1': ['..##..', '.###..', '####..', '..##..', '..##..', '..##..', '..##..', '..##..', '######'],
  '2': ['.####.', '##..##', '....##', '....##', '...##.', '..##..', '.##...', '##....', '######'],
  '3': ['.####.', '##..##', '....##', '....##', '..###.', '....##', '....##', '##..##', '.####.'],
  '4': ['...##.', '..###.', '.####.', '##.##.', '##.##.', '######', '######', '...##.', '...##.'],
  '5': ['######', '##....', '##....', '#####.', '....##', '....##', '....##', '##..##', '.####.'],
  '6': ['.####.', '##..##', '##....', '##....', '#####.', '##..##', '##..##', '##..##', '.####.'],
  '7': ['######', '##..##', '....##', '...##.', '...##.', '..##..', '..##..', '..##..', '..##..'],
  '8': ['.####.', '##..##', '##..##', '##..##', '.####.', '##..##', '##..##', '##..##', '.####.'],
  '9': ['.####.', '##..##', '##..##', '##..##', '.#####', '....##', '....##', '##..##', '.####.'],
  '+': ['......', '......', '..##..', '..##..', '######', '######', '..##..', '..##..', '......'],
  '-': ['......', '......', '......', '......', '######', '######', '......', '......', '......'],
  '/': ['....##', '....##', '...##.', '...##.', '..##..', '..##..', '.##...', '.##...', '##....'],
  '×': ['......', '......', '##..##', '.####.', '..##..', '.####.', '##..##', '......', '......'],
  '?': ['.####.', '##..##', '....##', '...##.', '..##..', '..##..', '......', '..##..', '..##..'],
  A: ['.####.', '##..##', '##..##', '##..##', '######', '######', '##..##', '##..##', '##..##'],
  B: ['#####.', '##..##', '##..##', '##..##', '#####.', '##..##', '##..##', '##..##', '#####.'],
  C: ['.####.', '##..##', '##..##', '##....', '##....', '##....', '##..##', '##..##', '.####.'],
  D: ['#####.', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '#####.'],
  E: ['######', '##....', '##....', '##....', '#####.', '##....', '##....', '##....', '######'],
  G: ['.####.', '##..##', '##....', '##....', '##.###', '##..##', '##..##', '##..##', '.####.'],
  J: ['....##', '....##', '....##', '....##', '....##', '....##', '##..##', '##..##', '.####.'],
  M: ['##...##', '###.###', '#######', '#######', '##.#.##', '##.#.##', '##...##', '##...##', '##...##'],
  N: ['##..##', '##..##', '###.##', '######', '######', '##.###', '##..##', '##..##', '##..##'],
  O: ['.#####.', '##...##', '##...##', '##...##', '##...##', '##...##', '##...##', '##...##', '.#####.'],
  R: ['#####.', '##..##', '##..##', '##..##', '#####.', '####..', '##.##.', '##..##', '##..##'],
  S: ['.####.', '##..##', '##....', '##....', '.####.', '....##', '....##', '##..##', '.####.'],
  T: ['######', '######', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..', '..##..'],
  U: ['##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '.####.'],
  X: ['##..##', '##..##', '.####.', '.####.', '..##..', '.####.', '.####.', '##..##', '##..##'],
  Y: ['##..##', '##..##', '##..##', '.####.', '.####.', '..##..', '..##..', '..##..', '..##..'],
} as const satisfies Record<string, readonly string[]>

export type DigitGlyph = keyof typeof GLYPHS
/** 縁を付ける前の、字の形（# = 塗る所）。 */
export const glyphRows = (key: DigitGlyph): readonly string[] => GLYPHS[key]
export const DIGITS = Object.keys(GLYPHS).sort((a, b) => a.localeCompare(b)) as DigitGlyph[]
/** 縁を含めた、数字 1 文字のドット数。となりの文字とは縁を 1 ドット重ねる。 */
export const DIGIT_WIDTH = 8
export const DIGIT_HEIGHT = 11
/** 縁を含めた、その字の幅（ドット）。M と O だけは、数字より 1 ドット広い。 */
export const glyphWidth = (key: DigitGlyph) => GLYPHS[key][0].length + 2
/** 全部の字を横に並べた絵の幅と、その中の字ごとの左端（ドット）。 */
export const SHEET_WIDTH = DIGITS.reduce((sum, key) => sum + glyphWidth(key), 0)
export const GLYPH_LEFT = Object.fromEntries(DIGITS.map((key, index) => [
  key, DIGITS.slice(0, index).reduce((sum, before) => sum + glyphWidth(before), 0),
])) as Record<DigitGlyph, number>

export const DIGIT_TONES = {
  white: ['#FFFFFF', '#E4EAFF', '#A9B7E6'],
  gold: ['#FFFBE0', '#FFD45E', '#E8851F'],
  crystal: ['#F2FFFF', '#7BE9FF', '#2F8FE8'],
  ruby: ['#FFF4EE', '#FF8E94', '#E0284F'],
  leaf: ['#F6FFEC', '#86F0A8', '#27A06B'],
  violet: ['#FBF4FF', '#CDAEFF', '#7C4FE0'],
  fire: ['#FFFBE0', '#FFB03E', '#E0431C'],
  poison: ['#FBFFE0', '#C3EE5E', '#5B9E2C'],
  charge: ['#F2FFFC', '#6FF5DC', '#12A08F'],
} as const satisfies Record<string, readonly [Paint, Paint, Paint]>
export type DigitTone = keyof typeof DIGIT_TONES

/** 行ごとの色（上 → 中 → 下）。 */
function toneAt(tone: DigitTone, y: number, height: number): Paint {
  const [top, middle, bottom] = DIGIT_TONES[tone]
  const t = y / (height - 1)
  return t < 0.5 ? mixPaint(top, middle, t * 2) : mixPaint(middle, bottom, t * 2 - 1)
}

/** 字を横に並べた 1 枚の絵（CSS の背景として、ずらして使う）。 */
export function digitSheet(tone: DigitTone): Bitmap {
  const sheet = bitmap(SHEET_WIDTH, DIGIT_HEIGHT)
  for (const key of DIGITS) {
    const rows = GLYPHS[key]
    const glyph = bitmap(rows[0].length, rows.length)
    rows.forEach((row, y) => [...row].forEach((cell, x) => { if (cell === '#') dot(glyph, x, y, toneAt(tone, y, rows.length)) }))
    copy(sheet, outline(glyph, '#070A1C', true), GLYPH_LEFT[key], 0)
  }
  return sheet
}

export const isDigit = (value: string): value is DigitGlyph => value in GLYPHS

/** 文を打ったドットの並び。cells は 0 = 空き・1 = 縁・2 = 字。 */
export type TextDots = { width: number; height: number; cells: Uint8Array }

/** 文を、縁まで含めた 1 枚のドットの並びにする（canvas へ自分で打つ時に使う。幅は、PixelNumber で並べた時と同じ）。 */
export function textDots(text: string): TextDots {
  const keys = [...text].filter(isDigit)
  const width = keys.reduce((sum, key) => sum + glyphWidth(key) - 1, 1)
  const cells = new Uint8Array(width * DIGIT_HEIGHT)
  let left = 0
  for (const key of keys) {
    GLYPHS[key].forEach((row, y) => [...row].forEach((cell, x) => {
      if (cell !== '#') return
      for (let j = 0; j < 3; j++) {
        for (let i = 0; i < 3; i++) {
          const at = (y + j) * width + left + x + i
          cells[at] = Math.max(cells[at], i === 1 && j === 1 ? 2 : 1)
        }
      }
    }))
    left += glyphWidth(key) - 1
  }
  return { width, height: DIGIT_HEIGHT, cells }
}
