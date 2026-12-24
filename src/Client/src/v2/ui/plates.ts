// src/Client/src/v2/ui/plates.ts
// 戦闘の操作の板。READY と AUTO = 両端の尖った金属の縁に、面を切った宝石をはめた板。戦技と奥義 = 左に宝石の座、右の端は斜め。ゲージ = 斜めの筒。山札など = 角を落とした小さな板。
// 伸ばさずに使う（1 ドット = 2 px の決め打ち。小さい画面では押しやすいように高さが増えるので、高い板を別に打つ）。色と印は主人公ごと（heroThemes.ts）。
import { MARKS, type Mark } from '../fx/marks'
import type { Gem, KitTheme, Metal } from './heroThemes'
import { bayer, bitmap, copy, dot, mixPaint, outline, stamp, type Bitmap, type Paint } from './pixelArt'

const INK = '#070A1C' as const satisfies Paint
const GOLD: Metal = { bright: '#FFFBE0', light: '#FFDC70', mid: '#E9A232', dark: '#A0591C', deep: '#5E3216' }
const GOLD_GEM: Gem = { shine: '#FFFDE8', light: '#FFE58A', body: '#FFB932', deep: '#B5641B' }

// ---------------------------------------------------------------- 形

type Corner = readonly [x: number, y: number]
/** depth = 縁からの深さ（負 = 外）、lit = その縁の向き（1 = 左上から光が当たる、-1 = 影）。 */
type Spot = { depth: number; lit: number }
type Shape = (x: number, y: number) => Spot

/** 出っぱりだけの形（角を時計回りに並べる）。 */
function convex(...corners: readonly Corner[]): Shape {
  const sides = corners.map((from, i) => {
    const to = corners[(i + 1) % corners.length]
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
    const length = Math.hypot(dx, dy)
    return { from, inX: -dy / length, inY: dx / length }
  })
  return (x, y) => {
    let spot: Spot = { depth: Infinity, lit: 0 }
    for (const { from, inX, inY } of sides) {
      const depth = (x + 0.5 - from[0]) * inX + (y + 0.5 - from[1]) * inY
      if (depth < spot.depth) spot = { depth, lit: inX * 0.45 + inY * 0.893 }
    }
    return spot
  }
}
/** 重ねた形。 */
const either = (...shapes: readonly Shape[]): Shape => (x, y) => shapes.map(shape => shape(x, y)).reduce((best, spot) => spot.depth > best.depth ? spot : best)
/** 両端が尖った、横長の六角形。 */
function spear(left: number, right: number, top: number, bottom: number): Shape {
  const half = (bottom - top) / 2
  return convex([left + half, top], [right - half, top], [right, top + half], [right - half, bottom], [left + half, bottom], [left, top + half])
}
/** 角を落とした四角。 */
const chip = (left: number, right: number, top: number, bottom: number, cut: number): Shape =>
  convex([left + cut, top], [right - cut, top], [right, top + cut], [right, bottom - cut], [right - cut, bottom], [left + cut, bottom], [left, bottom - cut], [left, top + cut])

// ---------------------------------------------------------------- 色

const lighter = (paint: Paint, t: number) => mixPaint(paint, '#FFFFFF', t)
const darker = (paint: Paint, t: number) => mixPaint(paint, '#05060F', t)
/** 光の当たり方（4 段）から色を選ぶ。 */
const facing = (lit: number, shades: readonly [Paint, Paint, Paint, Paint]): Paint => shades[lit > 0.6 ? 0 : lit > 0.05 ? 1 : lit > -0.6 ? 2 : 3]
/** 色の並びの途中。境は網目のドットで混ぜる。 */
function between(stops: readonly Paint[], t: number, x: number, y: number): Paint {
  const at = Math.max(0, Math.min(1, t)) * (stops.length - 1)
  const from = Math.min(stops.length - 2, Math.floor(at))
  return bayer(x, y) < at - from ? stops[from + 1] : stops[from]
}

/** 面の色。facet = 宝石の斜めの面（光の当たり方の 4 段）、flat = 真ん中の平らな面（上 → 下）。 */
type Face = { facet: readonly [Paint, Paint, Paint, Paint]; flat: readonly Paint[]; glint: Paint | null }
type Look = { metal: Metal; face: Face }

const jewel = (gem: Gem): Face => ({
  facet: [lighter(gem.light, 0.3), mixPaint(gem.light, gem.body, 0.35), mixPaint(gem.body, gem.deep, 0.6), gem.deep],
  flat: [mixPaint(gem.body, gem.light, 0.42), gem.body, gem.body, mixPaint(gem.body, gem.deep, 0.62)], glint: mixPaint(gem.body, gem.light, 0.8),
})
const plain = (face: Paint, glint = 0.2): Face => ({
  facet: [lighter(face, 0.36), lighter(face, 0.14), darker(face, 0.3), darker(face, 0.52)], flat: [lighter(face, 0.1), face, face, darker(face, 0.3)], glint: glint > 0 ? lighter(face, glint) : null,
})

type Cut = {
  /** 縁の太さ: 金属の段の数（外と内の、暗い 1 ドットは別）。 */
  rim?: 1 | 2
  /** 斜めの面の幅。 */
  facet: number
}

/** 形に合わせて、夜色の縁・金属・溝・宝石の面を打つ。 */
function carve(made: Bitmap, shape: Shape, { metal, face }: Look, { rim = 2, facet }: Cut, top = 0, bottom = made.height) {
  const inside = rim + 2
  for (let y = 0; y < made.height; y++) {
    for (let x = 0; x < made.width; x++) {
      const { depth, lit } = shape(x, y)
      if (depth < 0) continue
      const layer = Math.floor(depth)
      dot(made, x, y, layer === 0 || layer === rim + 1 ? INK
        : layer === 1 ? facing(lit, [metal.bright, metal.light, metal.mid, metal.dark])
          : layer <= rim ? facing(lit, [metal.light, metal.mid, metal.dark, metal.deep])
            : depth < inside + facet ? facing(lit, face.facet)
              : between(face.flat, (y + 0.5 - top - inside - facet) / Math.max(1, bottom - top - (inside + facet) * 2), x, y))
    }
  }
}
/** 平らな面を斜めに横切る照り。 */
function glint(made: Bitmap, shape: Shape, paint: Paint, inset: number, at: number, widths: readonly (readonly [offset: number, width: number])[]) {
  for (let y = 0; y < made.height; y++) {
    for (const [offset, width] of widths) {
      for (let k = 0; k < width; k++) {
        const x = at + offset + k + Math.floor((made.height - y) / 2)
        if (shape(x, y).depth >= inset) dot(made, x, y, paint)
      }
    }
  }
}
/** 主人公の印（縁取りなし）。size = 印の 1 マスのドットの数。 */
function markOf(mark: Mark, paint: Paint, size = 1): Bitmap {
  const rows = MARKS[mark]
  const made = bitmap(rows[0].length * size, rows.length * size)
  rows.forEach((row, j) => [...row].forEach((cell, i) => {
    if (cell === '#') for (let b = 0; b < size; b++) for (let a = 0; a < size; a++) dot(made, i * size + a, j * size + b, paint)
  }))
  return made
}
const bead = (gem: Gem): Bitmap => outline(stamp(['..w..', '.wlc.', 'wlccd', '.ccd.', '..d..'], { w: gem.shine, l: gem.light, c: gem.body, d: gem.deep }), INK)
const centered = (made: Bitmap, part: Bitmap, x: number, y: number) => copy(made, part, Math.round(x - part.width / 2), Math.round(y - part.height / 2))

// ---------------------------------------------------------------- READY と AUTO

const READY = { width: 74, height: 27 } as const
/** 両端の外に浮かぶ、山形の羽。 */
function fins(made: Bitmap, metal: Metal) {
  const { width, height } = made
  const middle = (height - 1) / 2
  for (let y = 0; y < height; y++) {
    const off = Math.abs(y - middle)
    if (off > 10) continue
    for (const [step, paint] of [[0, INK], [1, y < middle ? metal.light : metal.dark], [2, y < middle ? metal.mid : metal.deep], [3, INK]] as const) {
      // 羽の先は、細く消える。
      if (off > 8 && step !== 1) { if (step === 0 || step === 2) dot(made, step === 0 ? Math.round(off) : width - 1 - Math.round(off), y, off > 9 ? null : INK) }
      if (off > 8 && step > 1) continue
      const x = Math.round(off) + step
      dot(made, x, y, paint)
      dot(made, width - 1 - x, y, paint)
    }
  }
}

function readyPlate(look: Look, gem: Gem, dull = false): Bitmap {
  const made = bitmap(READY.width, READY.height)
  const shape = spear(4, READY.width - 4, 0, READY.height)
  fins(made, look.metal)
  carve(made, shape, look, { facet: 3 })
  if (look.face.glint) glint(made, shape, look.face.glint, 7, 13, [[0, 4], [6, 1]])
  if (!dull) for (const x of [14, READY.width - 14]) centered(made, bead(gem), x, READY.height / 2)
  return made
}

const AUTO = { width: 74, low: 17, tall: 22 } as const
/** 右へ進む山形（早送りの印）。 */
const CHEVRONS = ['#..#...', '##.##..', '.##.##.', '..##.##', '.##.##.', '##.##..', '#..#...'] as const
function autoPlate(look: Look, height: number, arrow: Paint): Bitmap {
  const made = bitmap(AUTO.width, height)
  const shape = spear(3, AUTO.width - 3, 0, height)
  carve(made, shape, look, { rim: 1, facet: 2 })
  const sign = stamp(CHEVRONS, { '#': arrow })
  for (const x of [15, AUTO.width - 14]) centered(made, sign, x, height / 2)
  return made
}

// ---------------------------------------------------------------- 戦技と奥義

const SKILL = { width: 82, low: 24, tall: 26 } as const
type SkillLook = { plate: Look; seat: Look; mark: Paint }
/** 左に宝石の座（中に、要るゲージの数）、右へ延びる板。右の端は斜め。grand = 奥義（座から、四方へ尖った光が出る）。 */
function skillPlate({ plate, seat, mark: trace }: SkillLook, height: number, mark: Mark, grand: boolean): Bitmap {
  const made = bitmap(SKILL.width, height)
  const [top, bottom] = [2, height - 2]
  const slant = (bottom - top) / 2
  const body = convex([8, top], [SKILL.width, top], [SKILL.width - slant, bottom], [8, bottom])
  carve(made, body, plate, { rim: 1, facet: 1 }, top, bottom)
  // 板の右寄りに、主人公の印を薄く重ねる。
  const sign = markOf(mark, trace, 2)
  for (let j = 0; j < sign.height; j++) {
    for (let i = 0; i < sign.width; i++) {
      const [x, y] = [SKILL.width - 19 + i, Math.round(height / 2 - sign.height / 2) + j]
      if (sign.data[(j * sign.width + i) * 4 + 3] > 0 && body(x, y).depth >= 4) dot(made, x, y, trace)
    }
  }
  const [cx, cy] = [12, height / 2]
  const seatOf = (r: number, cut: number) => chip(cx - r, cx + r, cy - r, cy + r, cut)
  const needle = (long: number, thin: number) => convex([cx, cy - long], [cx + thin, cy], [cx, cy + long], [cx - thin, cy])
  carve(made, grand ? either(seatOf(9, 5), needle(12, 6), needle(6, 12)) : seatOf(11, 7), seat, { rim: grand ? 1 : 2, facet: grand ? 2 : 1 }, cy - 11, cy + 11)
  return made
}

// ---------------------------------------------------------------- 山札・捨札・除外

const PILE = { narrow: 36, wide: 46, height: 22 } as const
function pilePlate(look: Look, width: number): Bitmap {
  const made = bitmap(width, PILE.height)
  carve(made, chip(0, width, 0, PILE.height, 4), look, { rim: 1, facet: 1 })
  return made
}

// ---------------------------------------------------------------- ゲージ

/** 中のマスは 7 ドットおき（左の端のマスは、下の角が左から 5 ドット、上から 3 ドット）。 */
const GAUGE = { width: 82, height: 13 } as const
function gaugeFrame(metal: Metal, groove: Paint): Bitmap {
  const made = bitmap(GAUGE.width, GAUGE.height)
  const slant = GAUGE.height / 2
  carve(made, convex([slant, 0], [GAUGE.width, 0], [GAUGE.width - slant, GAUGE.height], [0, GAUGE.height]), { metal, face: { facet: [darker(groove, 0.4), groove, groove, groove], flat: [groove, groove], glint: null } }, { rim: 1, facet: 1 })
  return made
}
/** ゲージの 1 マス（9×7）。筒と同じ向きに傾く。 */
function gaugeCell(rows: readonly Paint[], edge: Paint): Bitmap {
  const made = bitmap(9, 7)
  rows.forEach((paint, y) => {
    const from = Math.floor((6 - y) / 2)
    for (let x = 0; x < 6; x++) dot(made, from + x, y, x === 0 ? edge : paint)
  })
  return made
}

// ---------------------------------------------------------------- 全部

/** 操作の板の絵（名前 → 絵）。 */
export function drawPlates({ metal, gem, second, night: [, bottom], face }: KitTheme, mark: Mark) {
  const dim: Metal = { bright: mixPaint(metal.mid, bottom, 0.3), light: mixPaint(metal.dark, bottom, 0.2), mid: mixPaint(metal.dark, bottom, 0.5), dark: mixPaint(metal.deep, bottom, 0.4), deep: mixPaint(metal.deep, bottom, 0.6) }
  const well = mixPaint(bottom, face, 0.24)
  const dull = plain(mixPaint(bottom, '#565C74', 0.22), 0)
  const quiet = plain(mixPaint(face, bottom, 0.25))
  const stir = plain(mixPaint(face, gem.body, 0.3), 0.3)
  const bright: Gem = { shine: '#FFFFFF', light: lighter(gem.light, 0.35), body: mixPaint(gem.body, gem.light, 0.42), deep: mixPaint(gem.deep, gem.body, 0.5) }
  const gold = jewel(GOLD_GEM)
  const golden = jewel({ shine: '#FFFFFF', light: '#FFF3BF', body: '#FFCF58', deep: '#CC842A' })
  const auto = (height: number) => ({
    rest: autoPlate({ metal, face: quiet }, height, mixPaint(gem.light, gem.body, 0.4)), on: autoPlate({ metal, face: stir }, height, lighter(gem.light, 0.4)),
    gold: autoPlate({ metal: GOLD, face: gold }, height, '#FFFDE8'), off: autoPlate({ metal: dim, face: dull }, height, mixPaint(bottom, '#6A7088', 0.4)),
  })
  const skills = (height: number) => {
    const seatOff: Look = { metal: dim, face: plain(mixPaint(bottom, metal.dark, 0.3), 0) }
    const plate = (kind: 'rest' | 'ready' | 'lit', grand: boolean) => skillPlate(
      kind === 'rest' ? { plate: { metal: dim, face: plain(well, 0) }, seat: seatOff, mark: lighter(well, 0.09) }
        : grand ? { plate: { metal: GOLD, face: plain(kind === 'lit' ? '#A8581C' : '#7E3A16') }, seat: { metal: GOLD, face: kind === 'lit' ? golden : gold }, mark: kind === 'lit' ? '#D08A34' : '#9C5420' }
          : { plate: { metal, face: plain(kind === 'lit' ? mixPaint(face, gem.body, 0.5) : mixPaint(face, gem.body, 0.12)) }, seat: { metal, face: jewel(kind === 'lit' ? bright : gem) }, mark: mixPaint(face, gem.light, kind === 'lit' ? 0.62 : 0.34) }, height, mark, grand)
    return { tactic: plate('ready', false), tacticOn: plate('lit', false), tacticOff: plate('rest', false), ultimate: plate('ready', true), ultimateOn: plate('lit', true), ultimateOff: plate('rest', true) }
  }
  const [low, tall] = [auto(AUTO.low), auto(AUTO.tall)]
  const [flat, high] = [skills(SKILL.low), skills(SKILL.tall)]
  return {
    ready: readyPlate({ metal, face: jewel(gem) }, second), 'ready-on': readyPlate({ metal, face: jewel(bright) }, second),
    'ready-set': readyPlate({ metal, face: quiet }, gem), 'ready-set-on': readyPlate({ metal, face: stir }, gem), 'ready-off': readyPlate({ metal: dim, face: dull }, gem, true),
    auto: low.rest, 'auto-on': low.on, 'auto-gold': low.gold, 'auto-off': low.off,
    'auto-tall': tall.rest, 'auto-tall-on': tall.on, 'auto-tall-gold': tall.gold, 'auto-tall-off': tall.off,
    tactic: flat.tactic, 'tactic-on': flat.tacticOn, 'tactic-off': flat.tacticOff, ultimate: flat.ultimate, 'ultimate-on': flat.ultimateOn, 'ultimate-off': flat.ultimateOff,
    'tactic-tall': high.tactic, 'tactic-tall-on': high.tacticOn, 'tactic-tall-off': high.tacticOff, 'ultimate-tall': high.ultimate, 'ultimate-tall-on': high.ultimateOn, 'ultimate-tall-off': high.ultimateOff,
    pile: pilePlate({ metal, face: plain(well, 0) }, PILE.narrow), 'pile-on': pilePlate({ metal, face: stir }, PILE.narrow),
    'pile-wide': pilePlate({ metal, face: plain(well, 0) }, PILE.wide), 'pile-wide-on': pilePlate({ metal, face: stir }, PILE.wide),
    gauge: gaugeFrame(metal, darker(bottom, 0.5)),
    'gauge-on': gaugeCell(['#FFFDE8', '#FFE58A', '#FFD45A', '#FFB932', '#FFB932', '#E08F28', '#B5641B'], '#FFFDE8'),
    'gauge-off': gaugeCell([darker(well, 0.3), well, well, well, well, lighter(well, 0.05), lighter(well, 0.12)], darker(well, 0.2)),
  } satisfies Record<string, Bitmap>
}
