// src/Client/src/v2/battle/layout.ts
// 戦場の配置（舞台のローカル座標、px）。キャラ・手札・操作の位置と、カードが飛ぶ先をここだけで決める。純粋関数だけ。
// 並びは 2 通り: 広い画面（DESK）と、スマホなどの小さい画面（PALM。文字と押す所を大きくし、キャラを上げて場所を作る）。

/** compact = 舞台が小さく縮んで出ている（ui/useStageSize.ts が決める）。 */
export type Size = { readonly width: number; readonly height: number; readonly compact?: boolean }
export type Point = { x: number; y: number }
/** カードの姿勢: 中心の位置・角度・拡大率。 */
export type Pose = { x: number; y: number; r: number; s: number }

export const CARD = { width: 112, height: 156.8 } as const

export type PileId = 'draw' | 'discard' | 'exhaust'

/** 並びの寸法。y は舞台の下端から、x は（右の操作と捨札・除外は右端から、ほかは左端から）の px。 */
export type Metrics = {
  /** 地面の線（キャラの足元）。 */
  ground: number
  /** 手札の場の上端。 */
  table: number
  /** コンボの数字の下端。カーソルを合わせて立てた札より上、キャラの足元と同じ高さに大きく出す。 */
  combo: number
  /** 左の操作（エナジー・ゲージ・戦技と奥義）と右の操作（READY・AUTO）の、左上の角。 */
  power: Point
  turn: Point
  /** 山札などのボタンの真ん中。 */
  piles: Readonly<Record<PileId, Point>>
  /** バックパック（エナジーの真上）の真ん中。step = 隣の品までの間、column = 品を上へ積む（横に並べない）。 */
  pack: Point & { step: number; column: boolean }
  /** 手札が使える幅の、左右の空き。zone = バックパックのカードを離すと手札に加わる幅の、左右の空き。 */
  room: { left: number; right: number }
  zone: { left: number; right: number }
  /** 手札の札の真ん中。 */
  hand: number
  handScale: number
  /** 選んで立てた札と、つかんで狙っている間の札。 */
  hoverScale: number
  aimScale: number
  /** 中央に出る札。 */
  centerScale: number
  /** 立てた札に添える説明の幅。 */
  note: number
  /** 左右の操作と持ち物・キャラの頭上と足元の窓の拡大率（CSS の --kv-ui・--kv-tag）。 */
  ui: number
  tag: number
  /** 呼んだ仲間が立つ奥の列: 足元を上げる高さ（主人公が 1 人の時・何人も並ぶ時）と、1 人の時の、その人から後ろへの間。 */
  back: { rise: number; crowd: number; behind: number }
  /** 何人もいる時に、左上に並ぶ札（ui/PartyStrip）の下端。印がぶら下がる分も入れる。 */
  strip: number
}

const DESK: Metrics = {
  ground: 252, table: 182, combo: 246,
  power: { x: 12, y: 140 }, turn: { x: 160, y: 156 },
  piles: { draw: { x: 58, y: 34 }, exhaust: { x: 124, y: 34 }, discard: { x: 48, y: 34 } },
  // キャラの足元の体力・状態は、バックパックの段より上に収まる。
  pack: { x: 34, y: 168, step: 42, column: false },
  room: { left: 270, right: 270 }, zone: { left: 276, right: 176 }, hand: 88, handScale: 1.08, hoverScale: 1.5, aimScale: 1.5, centerScale: 1.36, note: 252,
  ui: 1, tag: 1, back: { rise: 60, crowd: 104, behind: 140 }, strip: 116,
}
const PALM: Metrics = {
  ground: 328, table: 212, combo: 224,
  power: { x: 14, y: 217 }, turn: { x: 224, y: 230 },
  piles: { draw: { x: 82, y: 41 }, exhaust: { x: 173, y: 41 }, discard: { x: 65, y: 41 } },
  // 品は左の端に沿って上へ積む（横に並べると、キャラの足元に重なる）。
  pack: { x: 45, y: 254, step: 61, column: true },
  room: { left: 392, right: 236 }, zone: { left: 392, right: 236 }, hand: 96, handScale: 1.35, hoverScale: 2.4, aimScale: 1.6, centerScale: 1.7, note: 368,
  ui: 1.42, tag: 1.35, back: { rise: 44, crowd: 72, behind: 150 }, strip: 122,
}
export const metricsOf = (stage: Size): Metrics => stage.compact ? PALM : DESK

export function fieldLayout(stage: Size) {
  const { width, height } = stage
  const m = metricsOf(stage)
  const ground = height - m.ground
  return {
    ground,
    /** 使ったカード・効果を見せるカードが止まる所。 */
    center: { x: width / 2, y: Math.round(ground * 0.52 + 12) },
    combo: { x: width / 2, y: height - m.combo },
    left: { x: m.power.x, y: height - m.power.y },
    pack: { x: m.pack.x, y: height - m.pack.y },
    right: { x: width - m.turn.x, y: height - m.turn.y },
    piles: {
      draw: { x: m.piles.draw.x, y: height - m.piles.draw.y },
      exhaust: { x: width - m.piles.exhaust.x, y: height - m.piles.exhaust.y },
      discard: { x: width - m.piles.discard.x, y: height - m.piles.discard.y },
    } satisfies Record<PileId, Point>,
  }
}

/** 山へ飛び込む時の姿勢（小さく、少し回って消える）。 */
export function pilePose(stage: Size, pile: PileId): Pose {
  const at = fieldLayout(stage).piles[pile]
  return { x: at.x, y: at.y, r: pile === 'draw' ? -24 : 24, s: 0.26 }
}

export function centerPose(stage: Size): Pose {
  const { center } = fieldLayout(stage)
  return { ...center, r: 0, s: metricsOf(stage).centerScale }
}

/** 手札の扇。hovered（選んでいるカード）の両隣は、見やすいように少し退く。 */
export function fanLayout(count: number, stage: Size, hovered: number | null = null): Pose[] {
  const m = metricsOf(stage)
  const cardWidth = CARD.width * m.handScale
  const room = Math.max(420, stage.width - m.room.left - m.room.right)
  const center = (stage.width + m.room.left - m.room.right) / 2
  const step = count <= 1 ? 0 : Math.min(cardWidth - 4, (room - cardWidth) / (count - 1))
  // カードが離れて並ぶ時は、退く必要が無い。
  const push = Math.max(0, cardWidth - step) * 0.55
  const middle = (count - 1) / 2
  return Array.from({ length: count }, (_, index) => {
    const x = (index - middle) * step
    const t = x / 260
    const distance = hovered === null ? 0 : index - hovered
    const aside = hovered === null || distance === 0 ? 0 : Math.sign(distance) * push / Math.abs(distance)
    return {
      x: center + x + aside,
      y: stage.height - m.hand + 5 * t * t,
      r: 2.6 * t,
      s: m.handScale,
    }
  })
}

/** 立てた札と、その添え書きの間。 */
export const NOTE_GAP = 12

/**
 * 選んでいるカード: まっすぐに立てて大きくし、下端を舞台の下に合わせる。aiming = つかんで狙っている間。
 * 小さい画面では、添え書きが横に入る所まで寄せる（左右の操作の窓は隠さない）。
 */
export function hoverPose(rest: Pose, stage: Size, aiming = false): Pose {
  const m = metricsOf(stage)
  const s = aiming ? m.aimScale : m.hoverScale
  const half = CARD.width * s / 2
  const y = stage.height - 10 - CARD.height * s / 2
  const inside = (left: number, right: number) => Math.min(right - half, Math.max(left + half, rest.x))
  if (!stage.compact) return { x: inside(8, stage.width - 8), y, r: 0, s }
  const left = m.room.left
  const right = stage.width - m.room.right
  const beside = aiming ? 0 : NOTE_GAP + m.note
  // 真ん中より右の札は、添え書きを左に出す。
  return { x: rest.x > (left + right) / 2 ? inside(left + beside, right) : inside(left, right - beside), y, r: 0, s }
}

/** カードの姿勢を CSS の transform にする（基準はカードの中心）。 */
export const poseTransform = (pose: Pose): string =>
  `translate(${pose.x.toFixed(1)}px, ${pose.y.toFixed(1)}px) rotate(${pose.r.toFixed(2)}deg) scale(${pose.s.toFixed(3)})`

/** これより上へ持ち上げたカードは「使う」。 */
export const playLine = (stage: Size) => stage.height - metricsOf(stage).table - 28

const MIN_SLOT = 138

/**
 * 1 つの側の並び。widths は中央に近い順の体の幅。返すのは足元の中心の x（同じ順）。
 * 体の幅に合わせて間を取り、入りきらない時は間を詰める（重なってよい）。spare = 列の外側に空けておく分（標準の間の何倍か）。
 */
export function placeSide(widths: readonly number[], side: 'Ally' | 'Enemy', stage: Size, spare = 0): number[] {
  if (widths.length === 0) return []
  const slots = widths.map(width => Math.max(MIN_SLOT, width + 26))
  const total = slots.reduce((sum, slot) => sum + slot, spare * MIN_SLOT)
  const inner = side === 'Enemy' ? 84 : 96
  // 小さい画面では、左の端に持ち物が積んである。
  const outer = side === 'Enemy' ? 26 : stage.compact ? 100 : 60
  const room = stage.width / 2 - inner - outer
  const scale = total > room ? room / total : 1
  // 少ない時は、側の真ん中より少し中央寄りに立たせる。
  const start = inner + Math.max(0, room - total) * (side === 'Enemy' ? 0.44 : 0.4)
  let cursor = start
  return slots.map(slot => {
    const at = cursor + slot * scale / 2
    cursor += slot * scale
    return Math.round(stage.width / 2 + (side === 'Enemy' ? at : -at))
  })
}

/** 狙いの線の、照準に近い所は空けておく。 */
const AIM_CLEAR = 30

/** カードから狙い先へ、弧を描いて並ぶ光の玉の位置（gap おき。照準の手前まで）。 */
export function aimBeads(from: Point, to: Point, gap = 26): Point[] {
  const lift = Math.min(170, 60 + Math.hypot(to.x - from.x, to.y - from.y) * 0.22)
  const bend = { x: from.x + (to.x - from.x) * 0.32, y: Math.min(from.y, to.y) - lift }
  const at = (u: number): Point => ({
    x: (1 - u) ** 2 * from.x + 2 * (1 - u) * u * bend.x + u * u * to.x,
    y: (1 - u) ** 2 * from.y + 2 * (1 - u) * u * bend.y + u * u * to.y,
  })
  const beads: Point[] = [from]
  let last = from
  let walked = 0
  for (let i = 1; i <= 160; i++) {
    const now = at(i / 160)
    walked += Math.hypot(now.x - last.x, now.y - last.y)
    last = now
    if (Math.hypot(now.x - to.x, now.y - to.y) < AIM_CLEAR) break
    if (walked < gap) continue
    beads.push(now)
    walked = 0
  }
  return beads
}
