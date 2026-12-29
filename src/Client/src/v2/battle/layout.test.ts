import { describe, expect, it } from 'vitest'
import { CARD, NOTE_GAP, VICTORY_RADIUS, aimBeads, centerPose, fanLayout, fieldLayout, hoverPose, metricsOf, pilePose, placeSide, playLine, tapPose, victorySpot, type Size } from './layout'
import { PACK_CELL } from './packRow'

const base: Size = { width: 1280, height: 720 }
const wide: Size = { width: 1584, height: 720 }
const tall: Size = { width: 1280, height: 1024 }
/** 小さい画面（文字と押す所を大きくした並び）: 16:9 のスマホ・縦横比の大きいスマホ・狭い窓。 */
const PHONES: Size[] = [{ width: 1281, height: 720, compact: true }, { width: 1558, height: 720, compact: true }, { width: 1280, height: 960, compact: true }]
const HAND_SCALE = metricsOf(base).handScale
const HOVER_SCALE = metricsOf(base).hoverScale

describe('fanLayout', () => {
  it('左右対称に並び、両端ほど下がって外へ傾く', () => {
    const fan = fanLayout(5, base)
    expect(fan[2]).toMatchObject({ x: 640, r: 0 })
    expect(fan[0].x + fan[4].x).toBeCloseTo(1280)
    expect(fan[0].r).toBeLessThan(0)
    expect(fan[4].r).toBeGreaterThan(0)
    expect(fan[0].y).toBeGreaterThan(fan[2].y)
  })

  it.each([base, wide, tall])('10 枚でも左右の操作に重ならない（%o）', stage => {
    const fan = fanLayout(10, stage)
    const half = CARD.width * HAND_SCALE / 2
    expect(fan[0].x - half).toBeGreaterThanOrEqual(250)
    expect(fan[9].x + half).toBeLessThanOrEqual(stage.width - 250)
  })

  it.each(PHONES)('小さい画面でも、左右の操作に重ならない。10 枚でも、1 枚ずつ指で触れる幅が残る（%o）', stage => {
    const { handScale, room } = metricsOf(stage)
    const half = CARD.width * handScale / 2
    for (const count of [1, 5, 10]) {
      const fan = fanLayout(count, stage)
      expect(fan[0].x - half).toBeGreaterThanOrEqual(room.left - 1)
      expect(fan[count - 1].x + half).toBeLessThanOrEqual(stage.width - room.right + 1)
      if (count > 1) expect(fan[1].x - fan[0].x).toBeGreaterThan(50)
    }
  })

  it('選んだ札の両隣だけが、選んだ札から離れる', () => {
    const rest = fanLayout(8, base)
    const open = fanLayout(8, base, 3)
    expect(open[3].x).toBeCloseTo(rest[3].x)
    expect(open[2].x).toBeLessThan(rest[2].x)
    expect(open[4].x).toBeGreaterThan(rest[4].x)
  })

  it('0 枚・1 枚でも壊れない', () => {
    expect(fanLayout(0, base)).toEqual([])
    expect(fanLayout(1, base)[0].x).toBe(640)
  })
})

describe('hoverPose', () => {
  it('まっすぐ立ち、舞台からはみ出さない', () => {
    for (const rest of fanLayout(10, base)) {
      const pose = hoverPose(rest, base)
      expect(pose.r).toBe(0)
      expect(pose.y + CARD.height * HOVER_SCALE / 2).toBeLessThanOrEqual(720)
      expect(pose.x - CARD.width * HOVER_SCALE / 2).toBeGreaterThanOrEqual(0)
    }
  })

  it.each(PHONES)('小さい画面では、立てた札とその添え書きが、左右の操作の間に収まる（%o）', stage => {
    const { room, note, hoverScale } = metricsOf(stage)
    const half = CARD.width * hoverScale / 2
    const left = room.left
    const right = stage.width - room.right
    for (const count of [1, 5, 10]) {
      for (const rest of fanLayout(count, stage)) {
        const { x, y } = hoverPose(rest, stage)
        expect(x - half).toBeGreaterThanOrEqual(left)
        expect(x + half).toBeLessThanOrEqual(right)
        expect(y + CARD.height * hoverScale / 2).toBeLessThanOrEqual(stage.height)
        // 右か左の、どちらかには入る。
        expect(x + half + NOTE_GAP + note <= right || x - half - NOTE_GAP - note >= left).toBe(true)
      }
    }
  })

  it('つかんで狙っている間は、小さめに立てる（狙う相手を隠さない）', () => {
    const stage = PHONES[0]
    const [first] = fanLayout(5, stage)
    expect(hoverPose(first, stage, true).s).toBeLessThan(hoverPose(first, stage).s)
    expect(hoverPose(first, base, true)).toEqual(hoverPose(first, base))
  })
})

describe('placeSide', () => {
  it('味方は中央の左、敵は右に、先頭が中央寄りで並ぶ', () => {
    const allies = placeSide([110, 100], 'Ally', base)
    const enemies = placeSide([120, 120, 120], 'Enemy', base)
    expect(allies[0]).toBeGreaterThan(allies[1])
    expect(allies[0]).toBeLessThan(640)
    expect(enemies[0]).toBeGreaterThan(640)
    expect(enemies[0]).toBeLessThan(enemies[1])
    expect(enemies[1]).toBeLessThan(enemies[2])
  })

  it('大きい敵が並んでも舞台に収まる', () => {
    const widths = [240, 240, 240, 240]
    const placed = placeSide(widths, 'Enemy', base)
    expect(placed[0]).toBeGreaterThan(640)
    expect(placed[3]).toBeLessThan(1280)
  })
})

describe('そのほかの位置', () => {
  it('使う線は手札より上、地面より下にある', () => {
    for (const stage of [base, wide, tall, ...PHONES]) {
      const field = fieldLayout(stage)
      expect(playLine(stage)).toBeLessThan(fanLayout(5, stage)[2].y - CARD.height * metricsOf(stage).handScale / 2)
      expect(playLine(stage)).toBeGreaterThan(field.ground)
      expect(pilePose(stage, 'discard').x).toBe(field.piles.discard.x)
    }
  })

  it('左右の操作の窓は、キャラの足元の窓（体力・状態）に重ならない。左の窓の真上に、バックパックがある', () => {
    for (const stage of [base, wide, tall, ...PHONES]) {
      const field = fieldLayout(stage)
      const { tag, ui } = metricsOf(stage)
      const cell = PACK_CELL * ui
      // 足元の窓は、地面の 10 px 下から、体力 + 状態の 1 段（62 px）。
      const under = field.ground + 10 + 62 * tag
      expect(Math.min(field.left.y, field.right.y)).toBeGreaterThanOrEqual(under)
      expect(field.pack.y + cell / 2).toBeLessThanOrEqual(field.left.y)
      // バックパックと、その上に積む品は、左の端に沿う（いちばん左の味方の外側）。
      expect(field.pack.x + cell / 2).toBeLessThan(80)
      // 広い画面は、エナジーの器を 26px 上げて、山札との間に「LOG」を挟む（battle.css）。バックパックは、上げた器に掛からない。
      if (!stage.compact) expect(field.pack.y + cell / 2).toBeLessThanOrEqual(field.left.y - 26 + 4)
    }
  })

  it('コンボの数字は、キャラの足元の線より上に出て、立てた札にも隠れない', () => {
    for (const stage of [base, wide, tall, ...PHONES]) {
      const { combo, ground } = fieldLayout(stage)
      const { combo: up, hoverScale } = metricsOf(stage)
      if (!stage.compact) expect(combo.y).toBeLessThan(ground)
      expect(combo.y).toBeLessThan(ground + 60)
      // 立てた札の上の端より上（小さい画面の札は、戦場の真ん中まで届くので除く）。
      if (!stage.compact) expect(up).toBeGreaterThan(CARD.height * hoverScale + 10)
    }
  })

  it.each(PHONES)('小さい画面でも、中央に出る札が、上の帯（54 px）と手札に重ならない（%o）', stage => {
    const { y, s } = centerPose(stage)
    expect(y - CARD.height * s / 2).toBeGreaterThan(56)
    expect(y + CARD.height * s / 2).toBeLessThan(playLine(stage))
  })

  it('狙いの玉は、カードから照準の手前まで、だいたい同じ間で並ぶ', () => {
    const from = { x: 640, y: 480 }
    const to = { x: 980, y: 330 }
    const beads = aimBeads(from, to)
    expect(beads[0]).toEqual(from)
    expect(beads.length).toBeGreaterThan(8)
    const gaps = beads.slice(1).map((bead, i) => Math.hypot(bead.x - beads[i].x, bead.y - beads[i].y))
    expect(Math.min(...gaps)).toBeGreaterThan(22)
    expect(Math.max(...gaps)).toBeLessThan(36)
    const last = beads[beads.length - 1]
    expect(Math.hypot(last.x - to.x, last.y - to.y)).toBeGreaterThanOrEqual(30)
    // 弧は、2 つの点より上を通る。
    expect(Math.min(...beads.map(bead => bead.y))).toBeLessThan(330)
  })

  it('狙い先がカードのすぐ近くでも壊れない', () => {
    expect(aimBeads({ x: 100, y: 100 }, { x: 104, y: 98 }).length).toBeGreaterThan(0)
  })
})

describe('tapPose（指で触れて立てた札）', () => {
  const stages: Size[] = [base, wide, tall, ...PHONES, { width: 1385, height: 720, compact: true }]

  it.each(stages)('触れた所が、立てた札の真ん中になる（%o）', stage => {
    const { hoverScale, room } = metricsOf(stage)
    // 手札の場の真ん中あたり（端に寄せる必要の無い所）で、札より下に余裕のある高さ。
    const at = { x: stage.width / 2 + (stage.compact ? (room.left - room.right) / 2 : 0) + 30, y: stage.height - 10 - CARD.height * hoverScale / 2 - 20 }
    expect(tapPose(at, stage)).toEqual({ x: at.x, y: at.y, r: 0, s: hoverScale })
  })

  it.each(stages)('手札のどの札のどこに触れても、立てた札は触れた所を含み、舞台と左右の操作からはみ出さない（%o）', stage => {
    const { hoverScale, handScale, room } = metricsOf(stage)
    const [halfWidth, halfHeight] = [CARD.width * hoverScale / 2, CARD.height * hoverScale / 2]
    const [left, right] = stage.compact ? [room.left, stage.width - room.right] : [0, stage.width]
    for (const count of [1, 3, 5, 10]) {
      for (const rest of fanLayout(count, stage)) {
        // 札の四隅の少し内側と、真ん中。
        for (const [dx, dy] of [[0, 0], [-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) {
          const at = { x: rest.x + dx * CARD.width * handScale, y: Math.min(stage.height - 1, rest.y + dy * CARD.height * handScale) }
          if (at.x < left || at.x > right) continue
          const pose = tapPose(at, stage)
          expect(Math.abs(pose.x - at.x)).toBeLessThanOrEqual(halfWidth)
          expect(pose.y - halfHeight).toBeLessThanOrEqual(at.y)
          expect(pose.x - halfWidth).toBeGreaterThanOrEqual(left)
          expect(pose.x + halfWidth).toBeLessThanOrEqual(right)
          expect(pose.y + halfHeight).toBeLessThanOrEqual(stage.height)
          expect(pose.y - halfHeight).toBeGreaterThanOrEqual(0)
        }
      }
    }
  })

  it('端に触れた時は、はみ出さない所まで内側へ寄せる', () => {
    const half = CARD.width * HOVER_SCALE / 2
    expect(tapPose({ x: 4, y: 650 }, base).x).toBe(8 + half)
    expect(tapPose({ x: 1279, y: 650 }, base).x).toBe(1280 - 8 - half)
    // 下は、札の下端を舞台の下に合わせる（指より上に、札の残りが出る）。
    expect(tapPose({ x: 640, y: 715 }, base).y).toBe(720 - 10 - CARD.height * HOVER_SCALE / 2)
  })
})

describe('victorySpot', () => {
  /** 上の帯の高さ（run.css の .kv-scene の上の端と同じ）。 */
  const HEAD = 54

  it.each([base, wide, tall, ...PHONES])('「勝利」の字と魔法陣は舞台の真ん中に出て、上の帯にも舞台の外にも掛からない（%o）', stage => {
    const { x, y } = victorySpot(stage)
    expect(x).toBe(stage.width / 2)
    expect(y).toBe(Math.round(stage.height / 2))
    expect(y - VICTORY_RADIUS).toBeGreaterThanOrEqual(HEAD)
    expect(y + VICTORY_RADIUS).toBeLessThanOrEqual(stage.height)
  })

  it.each(PHONES.filter(stage => stage.height === 720))('札が止まる所（キャラの頭上）より下。前は、横長の小さい画面で魔法陣の上が上の帯に隠れていた（%o）', stage => {
    const before = centerPose(stage).y + 20
    expect(before - VICTORY_RADIUS).toBeLessThan(HEAD)
    expect(victorySpot(stage).y).toBeGreaterThan(before)
  })
})
