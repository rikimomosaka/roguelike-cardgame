// src/Client/src/v2/ui/pixelKit.ts
// 窓・ボタン・枠・カーソルの絵を打ち、CSS 変数（--kv-*）として渡す。主人公ごとの色と飾り（heroThemes.ts）で打ち直せる。
// 1 ドット = 舞台の 2 px。CSS では「border-image: var(--kv-win) 12 / 24px」のように、切り分けの 2 倍の太さで使う。
import { MARKS, type Mark } from '../fx/marks'
import { drawBackIcon } from './cardBackIcons'
import { BASE, type Gem, type HeroTheme, type KitTheme, type Metal } from './heroThemes'
import { bitmap, copy, dithered, dot, enlarge, flipX, frame, legible, mixPaint, outline, ramp, stamp, type Bitmap, type Paint, type Rim } from './pixelArt'
import { DIGIT_TONES, digitSheet, type DigitTone } from './pixelDigits'
import { drawPennants } from './pennants'
import { drawPlates } from './plates'
import { drawVessel } from './vessels'

const INK = '#070A1C' as const satisfies Paint

const SILVER: Metal = BASE.kit.metal
const GOLD: Metal = { bright: '#FFF7CF', light: '#FFD75E', mid: '#E9A232', dark: '#A8621D', deep: '#5E3216' }

export const GEMS = {
  crystal: { shine: '#F2FFFF', light: '#A6F3FF', body: '#3FC4F5', deep: '#1D6FC4' },
  ruby: { shine: '#FFF0F0', light: '#FFA0AC', body: '#F23D63', deep: '#981A48' },
  leaf: { shine: '#F4FFEE', light: '#A9F7BE', body: '#37C27F', deep: '#157052' },
  violet: { shine: '#FBF2FF', light: '#D8BFFF', body: '#9562F2', deep: '#5230A6' },
  gold: { shine: '#FFFDE8', light: '#FFE58A', body: '#FFB932', deep: '#B5641B' },
} as const satisfies Record<string, Gem>

const gemPalette = (gem: Gem) => ({ o: INK, w: gem.shine, l: gem.light, c: gem.body, d: gem.deep }) as const
const cornerPalette = ({ gem, second }: Pick<KitTheme, 'gem' | 'second'>) => ({ ...gemPalette(gem), A: second.light, B: second.body }) as const

/** 菱形の小さな宝石（7×7）。 */
export const smallGem = (gem: Gem) => stamp([
  '...o...',
  '..owo..',
  '.owlco.',
  'owlccdo',
  '.occdo.',
  '..odo..',
  '...o...',
], gemPalette(gem))

/** 主人公の横に残る小さな札（10×13）: 青い札 = 残光が再実行する攻撃、伏せた札 = 仕掛けた伏策、金の札 = 伏策が返った所。 */
const KEEP_SAVED = ['.oooooooo.', 'ollllllllo', 'olddddddlo', 'oldddddwlo', 'olddddwwlo', 'oldddwwclo', 'olddwwcdlo', 'oldwwcddlo', 'olwwcdddlo', 'olwcddddlo', 'olddddddlo', 'ollllllllo', '.oooooooo.'] as const
const KEEP_ARMED = ['.oooooooo.', 'ommmmmmmmo', 'omddddddmo', 'omddccddmo', 'omdclccdmo', 'omclwlccmo', 'omcllcccmo', 'omdccccdmo', 'omddccddmo', 'omddddddmo', 'omAddddBmo', 'ommmmmmmmo', '.oooooooo.'] as const
const KEEP_OPEN = ['.oooooooo.', 'owwwwwwwwo', 'owllllllwo', 'owllwwllwo', 'owlwwwwlwo', 'owwwwwwwwo', 'owwwwwwwwo', 'owlwwwwlwo', 'owllwwllwo', 'owllllllwo', 'owcllllcwo', 'owwwwwwwwo', '.oooooooo.'] as const

/** 窓の角: 金属の板に飾りを 1 つ留める（12×12）。 */
function cornerPlate(metal: Metal, jewel: Bitmap, cut: number): Bitmap {
  const size = 12
  const made = bitmap(size, size)
  // 板: 左上を落とした四角。右と下の辺に影を付けて、縁より 1 段高く見せる。
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 10; x++) {
      const depth = Math.min(x, y, x + y - cut)
      if (depth < 0) continue
      const last = 9 - Math.max(x, y)
      const paint = depth === 0 || last === 0 ? INK : depth === 1 ? metal.bright : last === 1 ? metal.dark : last === 2 ? metal.mid : metal.light
      dot(made, x, y, paint)
    }
  }
  dot(made, 9, 9, null)
  copy(made, jewel, 2, 2)
  return made
}

const metalRims = (metal: Metal): Rim[] => [
  INK,
  { light: metal.bright, mid: metal.light, dark: metal.light },
  { light: metal.mid, mid: metal.mid, dark: metal.dark },
  { light: metal.dark, mid: metal.dark, dark: metal.deep },
  INK,
]

/** ボタン: 角を 2 ドット落とし、上に照り・下に影の行を持つ。 */
function button(rim: { light: Paint; dark: Paint }, fill: Paint, over: readonly Paint[], under: readonly Paint[], outer: Paint = INK): Bitmap {
  return frame({ slice: 6, cut: 2, rims: [outer, { light: rim.light, mid: rim.light, dark: rim.dark }], fill, over, under })
}

/** 札（見出しの帯）。左右の端が切れこみになる。横だけ伸ばす（高さ 20 ドット）。 */
function ribbon(metal: Metal, face: { light: Paint; body: Paint; deep: Paint }): Bitmap {
  const width = 33
  const height = 20
  const made = bitmap(width, height)
  const edge = (x: number, y: number) => {
    const side = Math.min(x, width - 1 - x)
    // 両端は、真ん中の高さほど内側へ切れこむ。
    const notch = 5 - Math.abs(y - (height - 1) / 2) * 0.62
    return Math.min(side - Math.max(0, notch), y, height - 1 - y)
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const depth = Math.floor(edge(x, y))
      if (depth < 0) continue
      const upper = y < height / 2
      const paint = depth === 0 ? INK : depth === 1 ? (upper ? metal.light : metal.dark)
        : depth === 2 ? (upper ? metal.mid : metal.deep) : depth === 3 && upper ? face.light : y > height - 6 ? face.deep : face.body
      dot(made, x, y, paint)
    }
  }
  return made
}

/** 窓の地の紋（40×40 ドットの繰り返し）: 主人公の印を、半分ずつずらして薄く並べる。印が無ければ何も打たない。 */
function motif(mark: Mark | null, paint: Paint): Bitmap {
  const made = bitmap(40, 40)
  if (!mark) return made
  const rows = MARKS[mark]
  const put = (cx: number, cy: number, size: number) => rows.forEach((row, j) => [...row].forEach((key, i) => {
    if (key !== '#') return
    for (let k = 0; k < size * size; k++) {
      dot(made, Math.round(cx - row.length * size / 2) + i * size + k % size, Math.round(cy - rows.length * size / 2) + j * size + Math.floor(k / size), paint)
    }
  }))
  put(10, 10, 2)
  put(30, 30, 2)
  return made
}

/** 会話の窓のしっぽ（下向き）。窓の下の縁に重ねる。 */
function tail(metal: Metal, fill: Paint): Bitmap {
  const rows = 9
  const made = bitmap(rows * 2 + 1, rows)
  for (let y = 0; y < rows; y++) {
    for (let x = y; x < made.width - y; x++) {
      const depth = Math.min(x - y, made.width - 1 - y - x)
      dot(made, x, y, depth === 0 ? INK : depth === 1 ? (x < rows ? metal.light : metal.dark) : fill)
    }
  }
  return made
}

const POINTER = [
  'o...........',
  'oo..........',
  'owo.........',
  'owlo........',
  'owllo.......',
  'owlllo......',
  'owlllco.....',
  'owllccco....',
  'owllcccco...',
  'owlccccddo..',
  'owlccdooooo.',
  'owlcodco....',
  'owlo.odco...',
  'owo..odco...',
  'oo....oddo..',
  '.......oo...',
] as const

/** 選んでいる所を指す水晶（右向き）。 */
const SPEAR = [
  'oo..........',
  'owoo........',
  'olwwoo......',
  '.olwwwoo....',
  '.ollwwwwoo..',
  '..olllllwwoo',
  '..occcccccdo',
  '.occcccddoo.',
  '.occcddoo...',
  'occddoo.....',
  'oddoo.......',
  'ooo.........',
] as const

/** 地図に線を引く羽根ペン（14×14）。左下の先に、線の色のインクが付いている。 */
const QUILL = [
  '..............',
  '..........ooo.',
  '........oowwlo',
  '......oowwwldo',
  '.....owwwwdlo.',
  '....owwwwdllo.',
  '....owwwdlco..',
  '...owwwdlcco..',
  '...owwdlcco...',
  '...owdlcoo....',
  '..ooddoo......',
  '..oddo........',
  '.opdo.........',
  'oppo..........',
  'ooo...........',
] as const
const quill = ({ metal, ink }: Pick<KitTheme, 'metal' | 'ink'>) => stamp(QUILL, { o: INK, w: '#FFFFFF', l: metal.light, c: metal.mid, d: metal.dark, p: ink })

/** 体力の印。 */
const HEART = [
  '..ooo...ooo..',
  '.owllo.occco.',
  'owwllcoccccco',
  'owlllcccccddo',
  'ollllcccccddo',
  'olllcccccdddo',
  '.olccccccddo.',
  '..occcccddo..',
  '...occcddo...',
  '....occdo....',
  '.....odo.....',
  '......o......',
] as const

/** ブロックに崩れる順番の絵: 16 こまを横に並べた、くり抜き（白い所だけ見える）。下から上へ、ところどころ早く崩れる。 */
function burnStrip(columns = 28, rows = 39, frames = 16): Bitmap {
  const made = bitmap(columns * frames, rows)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const wild = Math.sin((y * columns + x) * 127.1 + 311.7) * 43758.5453
      // 1 = 最後まで残る所。
      const lasting = 0.66 * (1 - y / (rows - 1)) + 0.34 * (wild - Math.floor(wild))
      for (let k = 0; k < frames; k++) if (lasting * (frames - 1.01) >= k) dot(made, k * columns + x, y, '#FFFFFF')
    }
  }
  return made
}

/** 大きな水晶（エナジー）。角を落とした菱形を面で塗り分ける。 */
export function bigGem(gem: Gem, size = 40): Bitmap {
  const made = bitmap(size, size)
  const middle = (size - 1) / 2
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - middle
      const dy = y - middle
      const depth = middle - Math.max(Math.abs(dx) * 0.92, Math.abs(dy)) * 0.45 - (Math.abs(dx) + Math.abs(dy)) * 0.55
      if (depth < 0) continue
      const inner = depth > size * 0.17
      const lit = -dx - dy * 1.4
      let paint: Paint
      if (depth < 1) paint = INK
      else if (depth < 2) paint = lit > 0 ? gem.shine : gem.deep
      else if (inner) paint = lit > size * 0.16 ? gem.light : lit > -size * 0.3 ? gem.body : gem.deep
      else if (dy < -Math.abs(dx) * 0.55) paint = gem.light
      else if (dy > Math.abs(dx) * 0.55) paint = gem.deep
      else paint = dx < 0 ? gem.body : gem.deep
      dot(made, x, y, paint)
    }
  }
  // 左上の、強い照り。
  const shine = Math.round(size * 0.3)
  for (let i = 0; i < Math.round(size * 0.14); i++) {
    dot(made, shine + i, shine + 3 - i, gem.shine)
    dot(made, shine + 1 + i, shine + 3 - i, gem.shine)
  }
  return made
}

/** ブロックの盾（19×21）。銀の縁の中で、左の面は明るく、右の面は暗い。数字を重ねて使う。 */
function blockShield(metal: Metal, gem: Gem): Bitmap {
  const width = 19
  const height = 21
  const made = bitmap(width, height)
  const middle = (width - 1) / 2
  const half = (y: number) => y < 0 || y >= height ? -1 : y < 11 ? middle : middle * Math.sqrt(Math.max(0, 1 - ((y - 10) / (height - 10)) ** 1.8))
  const inside = (x: number, y: number) => Math.abs(x - middle) <= half(y) && y + Math.abs(x - middle) * 0.34 >= 2
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!inside(x, y)) continue
      let depth = 0
      while (depth < 4 && inside(x - depth - 1, y) && inside(x + depth + 1, y) && inside(x, y - depth - 1) && inside(x, y + depth + 1)) depth++
      const left = x < middle
      dot(made, x, y, depth === 0 ? INK : depth === 1 ? (left ? metal.bright : metal.mid) : depth === 2 ? (left ? metal.mid : metal.dark)
        : left ? (y < 9 ? gem.body : gem.deep) : x === middle ? gem.body : gem.deep)
    }
  }
  return made
}

/** 狙いの照準（26×26）。四隅のかぎと、真ん中の点。 */
function reticle(gem: Gem): Bitmap {
  const size = 24
  const made = bitmap(size, size)
  for (let i = 0; i < 8; i++) {
    for (let k = 0; k < 2; k++) {
      const paint = k === 0 ? gem.light : gem.body
      for (const [x, y] of [[i, k], [k, i]] as const) {
        dot(made, x, y, paint)
        dot(made, size - 1 - x, y, paint)
        dot(made, x, size - 1 - y, paint)
        dot(made, size - 1 - x, size - 1 - y, paint)
      }
    }
  }
  for (const [x, y] of [[11, 11], [12, 11], [11, 12], [12, 12]] as const) dot(made, x, y, gem.shine)
  return outline(made, INK, true)
}

const lighter = (paint: Paint, t: number) => mixPaint(paint, '#FFFFFF', t)
const darker = (paint: Paint, t: number) => mixPaint(paint, '#05060F', t)

/** 主人公の色から決まる、ボタンや枠の色。 */
function shades({ metal, gem, night: [top, bottom], face }: KitTheme) {
  const over = mixPaint(face, gem.body, 0.28)
  const well = darker(bottom, 0.34)
  return {
    btn: { rim: { light: mixPaint(metal.light, face, 0.2), dark: mixPaint(metal.dark, face, 0.35) }, fill: face, over: [lighter(face, 0.3)], under: [darker(face, 0.42), darker(face, 0.22)] },
    btnOn: { rim: { light: lighter(gem.light, 0.5), dark: gem.body }, fill: lighter(over, 0.08), over: [lighter(over, 0.42)], under: [darker(over, 0.4), darker(over, 0.18)] },
    btnDown: { rim: { light: gem.body, dark: gem.light }, fill: darker(face, 0.24), over: [darker(face, 0.5)], under: [face] },
    btnOff: { rim: { light: mixPaint(metal.dark, bottom, 0.4), dark: mixPaint(metal.deep, bottom, 0.3) }, fill: mixPaint(bottom, '#565C74', 0.2), over: [mixPaint(bottom, '#6A7088', 0.3)], under: [mixPaint(bottom, '#3A3E50', 0.2)] },
    key: { rim: { light: gem.shine, dark: mixPaint(gem.deep, gem.body, 0.35) }, fill: gem.body, over: [lighter(gem.light, 0.25), mixPaint(gem.body, gem.light, 0.55)], under: [gem.deep, mixPaint(gem.deep, gem.body, 0.55)] },
    keyOn: { rim: { light: '#FFFFFF' as Paint, dark: gem.body }, fill: mixPaint(gem.body, gem.light, 0.5), over: [gem.shine, lighter(gem.light, 0.2)], under: [mixPaint(gem.deep, gem.body, 0.55), mixPaint(gem.body, gem.light, 0.12)] },
    slot: { light: mixPaint(metal.mid, metal.dark, 0.45), dark: mixPaint(metal.deep, bottom, 0.35), fill: well, over: darker(well, 0.4) },
    slotOn: { light: lighter(gem.light, 0.5), mid: mixPaint(gem.light, gem.body, 0.5), dark: gem.body, fill: mixPaint(bottom, face, 0.42), over: mixPaint(bottom, face, 0.12) },
    tab: { light: metal.mid, mid: metal.dark, dark: metal.deep, fill: mixPaint(top, bottom, 0.62), over: mixPaint(top, bottom, 0.2) },
    tabOn: { light: metal.bright, mid: metal.light, dark: metal.mid, fill: lighter(face, 0.06), over: lighter(face, 0.36) },
  }
}
const faced = ({ rim, fill, over, under }: { rim: { light: Paint; dark: Paint }; fill: Paint; over: readonly Paint[]; under: readonly Paint[] }) => button(rim, fill, over, under)

/** 字の色など、絵のほかに主人公の色へ合わせる CSS 変数。 */
export function kitColors({ metal, gem, face, ribbon: band, night: [top, bottom] }: KitTheme): Readonly<Record<string, Paint>> {
  // 薄い字も、窓の地のいちばん明るい所（上の端）で読めるようにする。
  return {
    // 地の色: 窓・小さな窓と添え書き・空の溝・空のマス。
    '--kv-ground': bottom, '--kv-well': darker(bottom, 0.36), '--kv-groove': darker(bottom, 0.55), '--kv-cell': mixPaint(bottom, face, 0.2),
    // 触れている行の光: 左の明るい所・右の消える所・上の縁。
    '--kv-lit': `${mixPaint(gem.light, gem.body, 0.4)}57`, '--kv-lit-end': `${mixPaint(gem.light, gem.body, 0.4)}0D`, '--kv-lit-rim': `${gem.light}80`,
    '--kv-text-off': legible(mixPaint(metal.mid, bottom, 0.25), top, 2.3), '--kv-line': `${metal.mid}57`,
    '--kv-crystal': mixPaint(gem.light, gem.body, 0.4), '--kv-silver': mixPaint(metal.light, metal.mid, 0.5), '--kv-silver-dark': metal.dark,
    '--kv-sapphire-hi': band.body, '--kv-deep': darker(bottom, 0.4),
    '--kv-text-soft': mixPaint(metal.light, '#F2F6FF', 0.3), '--kv-text-faint': legible(mixPaint(metal.mid, '#F2F6FF', 0.25), top, 4.5),
    '--kv-key-ink': darker(gem.deep, 0.52),
  }
}

export type KitName = keyof ReturnType<typeof drawKit>

/** 部品の絵（名前 → 絵）。mark = 窓の地に敷く、その主人公の印。 */
export function drawKit(theme: KitTheme = BASE.kit, mark: Mark | null = null) {
  const { metal, gem, second, night, ribbon: band, vessel } = theme
  const aim = theme.aim ?? gem
  const paint = shades(theme)
  const slotRims = (light: Paint, dark: Paint): Rim[] => [INK, { light: dark, mid: dark, dark: light }]
  // 使い切った器は、縁の金属の色に沈む。
  const dull: Gem = { shine: metal.light, light: mixPaint(metal.mid, night[1], 0.3), body: mixPaint(metal.dark, night[1], 0.45), deep: mixPaint(metal.deep, night[1], 0.55) }
  const energy = (full: Gem, other: Gem) => vessel === 'gem' ? bigGem(full) : drawVessel(vessel, { gem: full, second: other, metal })
  return {
    // 窓
    win: frame({ slice: 12, cut: 4, rims: metalRims(metal), corner: cornerPlate(metal, stamp(theme.corner, cornerPalette(theme)), 4) }),
    'win-gold': frame({ slice: 12, cut: 4, rims: metalRims(GOLD), corner: cornerPlate(GOLD, smallGem(GEMS.ruby), 4) }),
    thin: frame({ slice: 6, cut: 2, rims: [INK, { light: metal.light, mid: metal.mid, dark: metal.dark }, INK] }),
    'thin-gold': frame({ slice: 6, cut: 2, rims: [INK, { light: GOLD.light, mid: GOLD.mid, dark: GOLD.dark }, INK] }),
    'thin-crystal': frame({ slice: 6, cut: 2, rims: [INK, { light: lighter(gem.light, 0.5), mid: mixPaint(gem.light, gem.body, 0.5), dark: mixPaint(gem.body, gem.deep, 0.4) }, INK] }),
    fill: dithered(ramp(night[0], night[1], 7), 180),
    'fill-dark': dithered(ramp(mixPaint(night[0], night[1], 0.6), darker(night[1], 0.4), 6), 120),
    motif: motif(mark, `${metal.light}16`),
    ribbon: ribbon(metal, band),
    'ribbon-gold': ribbon(GOLD, { light: '#E0486A', body: '#B52A52', deep: '#7B1740' }),
    tail: tail(metal, night[1]),
    // ボタン
    btn: faced(paint.btn), 'btn-on': faced(paint.btnOn), 'btn-down': faced(paint.btnDown), 'btn-off': faced(paint.btnOff),
    key: faced(paint.key), 'key-on': faced(paint.keyOn),
    'ruby-btn': button({ light: '#FFC4CB', dark: '#981A48' }, '#D42E58', ['#FF8193'], ['#8A1740', '#AE224D']),
    'ruby-btn-on': button({ light: '#FFF0F0', dark: '#C92A55' }, '#F0486E', ['#FFB0BA'], ['#A91F4B', '#D03560']),
    'gold-btn': button({ light: '#FFF7CF', dark: '#A8621D' }, '#F0AE33', ['#FFE58A', '#FFCB4F'], ['#B0661C', '#D08A26']),
    'gold-btn-on': button({ light: '#FFFFFF', dark: '#CC842A' }, '#FFC850', ['#FFF6C4', '#FFE07A'], ['#C97F24', '#E8A63A']),
    // 枠
    slot: frame({ slice: 6, cut: 2, rims: slotRims(paint.slot.light, paint.slot.dark), fill: paint.slot.fill, over: [paint.slot.over] }),
    'slot-on': frame({ slice: 6, cut: 2, rims: [INK, paint.slotOn], fill: paint.slotOn.fill, over: [paint.slotOn.over] }),
    'slot-gold': frame({ slice: 6, cut: 2, rims: [INK, { light: GOLD.bright, mid: GOLD.light, dark: GOLD.mid }], fill: '#33203F', over: ['#241533'] }),
    field: frame({ slice: 6, cut: 2, rims: slotRims(metal.mid, paint.slot.dark), fill: paint.slot.fill, over: [paint.slot.over] }),
    tab: frame({ slice: 6, cut: 3, rims: [INK, paint.tab], fill: paint.tab.fill, over: [paint.tab.over] }),
    'tab-on': frame({ slice: 6, cut: 3, rims: [INK, paint.tabOn], fill: paint.tabOn.fill, over: [paint.tabOn.over] }),
    bar: frame({ slice: 4, cut: 1, rims: [INK, { light: metal.light, mid: metal.mid, dark: metal.dark }, INK], fill: '#0A0D26' }),
    // 印
    gem: smallGem(gem), 'gem-crystal': smallGem(GEMS.crystal), 'gem-ruby': smallGem(GEMS.ruby), 'gem-leaf': smallGem(GEMS.leaf), 'gem-gold': smallGem(GEMS.gold), 'gem-violet': smallGem(GEMS.violet),
    heart: stamp(HEART, gemPalette(GEMS.ruby)),
    burn: burnStrip(),
    spear: stamp(SPEAR, gemPalette(gem)),
    'spear-left': flipX(stamp(SPEAR, gemPalette(gem))),
    quill: quill(theme),
    ...drawPennants(theme),
    /** その主人公の飾り（見出しやコンボの脇に置く）。 */
    crest: stamp(theme.corner, cornerPalette(theme)),
    energy: energy(gem, second), 'energy-low': energy(dull, { ...dull, body: mixPaint(dull.body, dull.deep, 0.5) }),
    /** 二色の器の、色が入れ替わった姿（転相した時）。 */
    'energy-alt': energy(second, gem),
    // 戦闘
    ...drawPlates(theme, mark ?? BASE.mark),
    shield: blockShield(SILVER, GEMS.crystal), 'shield-calm': blockShield(SILVER, { ...GEMS.crystal, body: '#3D7BFF', deep: '#1B3FB8' }), 'shield-motion': blockShield(SILVER, GEMS.ruby),
    bead: stamp(['.oo.', 'olco', 'ocdo', '.oo.'], gemPalette(aim)), 'bead-on': stamp(['.oo.', 'olco', 'ocdo', '.oo.'], gemPalette(GEMS.ruby)),
    reticle: reticle(aim), 'reticle-on': reticle(GEMS.ruby),
    'keep-saved': stamp(KEEP_SAVED, gemPalette({ shine: '#F1F7FF', light: '#A8CBFF', body: '#3F7CF7', deep: '#1C3AA6' })),
    'keep-armed': stamp(KEEP_ARMED, { ...cornerPalette(theme), m: metal.light }), 'keep-open': stamp(KEEP_OPEN, gemPalette(GEMS.gold)),
    /** 戦場の下へ、網目で夜に沈む帯（高さ 200 px）。 */
    dusk: dithered(['#070A1C00', '#070A1C5A', '#070A1CA8', '#070A1CD8', '#070A1CEE'], 100),
  } satisfies Record<string, Bitmap>
}

/** ウインドウの外まで拡大できない「マウスの矢印」は、2 倍にした絵そのものを渡す。 */
export function drawPointers(theme: Pick<KitTheme, 'gem' | 'metal' | 'ink'> = BASE.kit) {
  return {
    'point': enlarge(stamp(POINTER, gemPalette(theme.gem)), 2),
    'point-on': enlarge(stamp(POINTER, gemPalette(GEMS.gold)), 2),
    'point-quill': enlarge(quill(theme), 2),
  } satisfies Record<string, Bitmap>
}
/** 矢印の先・ペン先の位置（px）。 */
const TIP: Readonly<Record<keyof ReturnType<typeof drawPointers>, string>> = { 'point': ' 1 1', 'point-on': ' 1 1', 'point-quill': ' 2 27' }

function toUrl({ width, height, data }: Bitmap): string | null {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.putImageData(new ImageData(data, width, height), 0, 0)
  return `url(${canvas.toDataURL('image/png')})`
}

/** 主人公ごとの CSS 変数。1 度打った物は取っておく（選ぶ画面で行き来しても、打ち直さない）。 */
const drawn = new Map<string, ReadonlyMap<string, string>>()
function varsOf({ id, kit, mark }: HeroTheme): ReadonlyMap<string, string> {
  const known = drawn.get(id)
  if (known) return known
  const vars = new Map<string, string>(Object.entries(kitColors(kit)))
  const put = (name: string, picture: Bitmap, suffix = '') => {
    const url = toUrl(picture)
    if (url) vars.set(`--kv-${name}`, url + suffix)
  }
  for (const [name, picture] of Object.entries(drawKit(kit, id === BASE.id ? null : mark))) put(name, picture)
  const pointers = drawPointers(kit)
  for (const name of Object.keys(pointers) as (keyof typeof pointers)[]) put(name, pointers[name], TIP[name])
  drawn.set(id, vars)
  return vars
}

/**
 * これから着せ替えるかもしれない主人公の部品を、手の空いた時に 1 人ずつ打っておく
 * （主人公選びで、初めて選んだ人の所だけ、部品を打つ間 一瞬止まるのを無くす。打った物は varsOf の控えに入る）。返す関数で、残りをやめる。
 */
export function warmKits(themes: readonly HeroTheme[]): () => void {
  const rest = themes.filter((theme, index) => !drawn.has(theme.id) && themes.indexOf(theme) === index)
  const idle = typeof window.requestIdleCallback === 'function'
  let handle = 0
  let stopped = false
  const plan = () => {
    if (stopped || rest.length === 0) return
    handle = idle ? window.requestIdleCallback(next, { timeout: 2000 }) : window.setTimeout(next, 120)
  }
  const next = () => {
    const theme = rest.shift()
    if (stopped || !theme) return
    varsOf(theme)
    plan()
  }
  plan()
  return () => {
    stopped = true
    if (idle) window.cancelIdleCallback(handle)
    else window.clearTimeout(handle)
  }
}

/** 部品を、この主人公の姿にする（前と同じ値の変数には触らない）。 */
export function dressKit(theme: HeroTheme, root: HTMLElement = document.documentElement) {
  if (root.dataset.kvHero === theme.id) return
  root.dataset.kvHero = theme.id
  for (const [name, value] of varsOf(theme)) if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value)
}

/** カードの裏面を重ねた印（どの主人公でも同じ）。 */
const BACKS = { '--kv-backs-deck': 'deck', '--kv-backs-draw': 'draw', '--kv-backs-discard': 'discard' } as const

/** 全部の部品を CSS 変数にする（起動した時に 1 度だけ）。 */
export function installPixelKit(root: HTMLElement = document.documentElement) {
  dressKit(BASE, root)
  for (const [name, pile] of Object.entries(BACKS)) {
    const url = toUrl(drawBackIcon(pile))
    if (url) root.style.setProperty(name, url)
  }
  for (const tone of Object.keys(DIGIT_TONES) as DigitTone[]) {
    const url = toUrl(digitSheet(tone))
    if (url) root.style.setProperty(`--kv-num-${tone}`, url)
  }
}

