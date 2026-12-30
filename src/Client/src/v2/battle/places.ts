// src/Client/src/v2/battle/places.ts
// 戦場のキャラの立ち位置。純粋関数だけ。
import type { CharacterDemo } from '../../screens/BattleScreen'
import { allyFormation } from '../../screens/battleScreen/partyControl'
import { anchorsOf, SPRITE, SPRITE_FOOT } from './heads'
import { fieldLayout, metricsOf, placeSide, type Point, type Size } from './layout'

export type Place = {
  /** 足元の中心。 */
  x: number
  ground: number
  /** 頭の真ん中の x と、頭のてっぺんの y（頭上の予告は、ここへ出す）。 */
  headX: number
  headY: number
  /** 見えている所の上端の y（杖や翼の先まで。押せる所に使う）。 */
  topY: number
  /** 体の中心（攻撃が当たる所・数字が出る所）。 */
  bodyX: number
  centerY: number
  bodyWidth: number
  /** 頭上と足元の窓の拡大率。room と overRoom は、拡大する前の幅。 */
  tag: number
  /** 隣のキャラの足元までの幅（体力の棒が、隣とくっつかないようにする）。 */
  room: number
  /** 斜め前に立つ主人公までの幅（呼んだ仲間 1 体の時だけ）。棒の長さは変えず、帯電の札を外へ出す幅だけに使う（主人公の位相の印に掛からないように）。 */
  beside?: number
  /** 隣の人の予告とぶつからない、予告の幅。 */
  overRoom: number
  /** 足元の名前に使える幅（隣の人の名前にかからない所まで）。 */
  plate?: number
  /** 奥の列に立つ人の、体力の棒の下端（足元からの高さ）。前の人に隠れないように、体力・状態・予告をまとめて頭の上へ出す。 */
  above?: number
  /** 頭上の物が入ってはいけない所の下端（何人もいる時は、上に並ぶ札の下）。 */
  roof?: number
  /** 押せる幅の上限（主人公が何人も並ぶ時。間から見えている奥の人を押せるように）。 */
  reach?: number
}

/** 体の真ん中と、足元。 */
export const bodyOf = (place: Place): Point => ({ x: place.bodyX, y: place.centerY })
export const feetOf = (place: Place): Point => ({ x: place.x, y: place.ground - 2 })

/** hero = 主人公（呼んだ仲間と敵は false）。 */
export type ActorView = { demo: CharacterDemo; id: string; side: 'Ally' | 'Enemy'; slot: number; dead: boolean; hero: boolean }

/** 絵の寸法が無いキャラ（古い絵）は、標準の体つきとみなす。 */
const FALLBACK = { bodyWidth: 110, centerY: 0.6 }

/** 両隣までの、近い方の幅（隣がいなければ、絵の幅）。 */
const gap = (xs: readonly number[], index: number) =>
  Math.min(...[xs[index - 1], xs[index + 1]].map(x => x === undefined ? SPRITE : Math.abs(x - xs[index])))

/** 名前に使える幅。隣がいなければ、棒のいちばん長い時と同じ幅まで。隣の名前とは PLATE_GAP だけ空ける。 */
const plateOf = (xs: readonly number[], index: number) =>
  Math.min(PLATE_MAX, ...[xs[index - 1], xs[index + 1]].map(x => x === undefined ? Infinity : Math.abs(x - xs[index]) - PLATE_GAP))
const PLATE_MAX = 190
/** 隣どうしの名前の間（拡大した後の舞台の px）。狭いと、長い名前どうしが続いて 1 つの名前に読める（「ケーブ・バット Aケーブ・バット B」）。 */
const PLATE_GAP = 16

/** 足元の体力の棒の幅（拡大する前）。決まりは battle.css の .kv-actor__under と同じ。 */
const lifeWidth = ({ bodyWidth, room, tag }: Pick<Place, 'bodyWidth' | 'room' | 'tag'>) =>
  Math.min(Math.max(118, bodyWidth / tag + 10), room - 14, 190)

/** 棒の真ん中の数の幅（拡大する前）。「今/最大」の時と、今の数だけの時（大きなドットの数字は 1 桁 14px）。 */
const fullText = (max: number) => String(max).length * 20 + 14
const shortText = (max: number) => String(max).length * 14 + 2
/** ブロックの盾が、棒の左の端から中へ入る幅（battle.css の .kv-block: 幅 38px・left -19px）と、数との間。 */
const SHIELD_IN = 19
const SHIELD_GAP = 2

export type LifeLook = {
  /** 「/最大値」まで出す。大勢が並んで入らない時は、今の数だけ（残りの割合は、棒の長さで分かる）。盾があっても無くても同じ。 */
  full: boolean
  /** ブロックの盾を、棒の左の端ではなく、棒の上（足元）に出す。 */
  raised: boolean
}

/**
 * 体力の棒の数と、ブロックの盾の置き方。数はいつも棒の真ん中に出し、盾をよけて寄せない（盾のために「/最大値」を省かない）。
 * 大勢が並んで棒が短く、左の端の盾が数に掛かる時は、盾を棒の上（足元）へ上げる（battle.css の .kv-block[data-raised]）。
 */
export function lifeLook(place: Pick<Place, 'bodyWidth' | 'room' | 'tag'>, max: number, blocked: boolean): LifeLook {
  const width = lifeWidth(place)
  const full = fullText(max) / 2 <= width / 2 + 2
  const half = (full ? fullText(max) : shortText(max)) / 2
  return { full, raised: blocked && width / 2 - half < SHIELD_IN + SHIELD_GAP }
}

/** 帯電の札の幅（battle.css の .kv-charge: 稲妻 16px + 数 + 左右の余白）と、棒の右の端から外へ出す幅の上限・下限。 */
const chargeWidth = (value: number) => 26 + String(value).length * 14
const CHARGE_OUT = 20
const CHARGE_OUT_LEAST = 5

/** 帯電の札の置き方。out = 棒の右の端から外へ出す幅、raised = 棒の上（右の端）へ上げる、width = 札の幅。 */
export type ChargeSpot = { out: number; raised: boolean; width: number }

/**
 * 帯電の札は、棒の右の端（左の端のブロックの盾と対）。隣の人の棒と、その左の端の盾に掛からない所までだけ外へ出す。
 * 棒が短くて真ん中の数に掛かる時は、棒の上へ上げる（盾と同じ決まり）。
 */
export function chargeSpot(place: Pick<Place, 'bodyWidth' | 'room' | 'tag' | 'beside'>, max: number, value: number): ChargeSpot {
  const width = lifeWidth(place)
  const box = chargeWidth(value)
  const out = Math.max(CHARGE_OUT_LEAST, Math.min(CHARGE_OUT, Math.round(Math.min(place.room, place.beside ?? Infinity) - width) - SHIELD_IN))
  const half = (lifeLook(place, max, false).full ? fullText(max) : shortText(max)) / 2
  return { out, raised: width / 2 - half < box - out + SHIELD_GAP, width: box }
}

/** 状態の印の幅と、詰めない時の間（battle.css の .kv-status: 32px・--kv-step）。 */
const CHIP = 32
const CHIP_STEP = 34

/**
 * 状態の印を 1 段に並べる時の間（左の端から、次の印の左の端まで）。width に入らない時は、重ねて詰める（左の物ほど手前）。
 * count には、先頭に並べるブロックの盾（奥の列のサモンが棒の上へ上げた物）も数える。盾は印より幅があるが、次の印が盾の後ろへ入るので、全体の幅は同じ。
 */
export const chipStep = (count: number, width: number) =>
  count > 1 ? Math.min(CHIP_STEP, Math.floor((width - CHIP) / (count - 1))) : CHIP_STEP

/** 重ねて詰める時の、いちばん狭い間（これより詰めると、隣の印の絵と数が読めない）。 */
export const CHIP_TIGHT = 22
/** 入りきらない時に、右の端に出す「etc…」の幅と、その左の印との間（battle.css の .kv-status--more）。 */
export const ETC_WIDTH = 38
const ETC_GAP = 2

/**
 * 状態の印の並べ方（2026-12-29〜）。そのキャラの幅（width）に入る間は、今までどおり全部を 1 段に並べる（多い時は、CHIP_TIGHT まで重ねて詰める）。
 * それでも入らない時は、入る数だけ出して、右の端を「etc…」にする（押すと、全部の一覧）。「etc…」も入れて、幅を超えない。
 * lead = 先頭に並べるブロックの盾の数（0 か 1）。shown = 出す印の数、step = 印の間、more = 「etc…」に隠れた数（0 = 全部出ている）。
 */
export function statusFit(count: number, width: number, lead = 0): { shown: number; step: number; more: number } {
  const all = count + lead
  if (all <= 1 || (all - 1) * CHIP_TIGHT + CHIP <= width) return { shown: count, step: chipStep(all, width), more: 0 }
  const room = width - ETC_GAP - ETC_WIDTH
  const fit = Math.max(lead, Math.floor((room - CHIP) / CHIP_TIGHT) + 1)
  const shown = Math.max(0, Math.min(count - 1, fit - lead))
  return { shown, step: Math.max(CHIP_TIGHT, chipStep(shown + lead, room)), more: count - shown }
}

/** 頭上の予告を 1 行に収める時に、字と字の間を詰める上限（px）と、それでも入らない時に字幅を縮める下限。 */
export const PLAN_SQUEEZE_MAX = 4
export const PLAN_SCALE_MIN = 0.6

/**
 * 頭上の予告は、いくつあっても 1 行（2026-12-29〜。折り返さない）。そのキャラの幅（room）を超える時は、まず字と字の間を詰める。
 * natural = 詰めない時の幅、slots = 間を 1px 詰めると縮む幅（= 詰められる間の数）。squeeze = 間 1 つあたりに詰める px、scale = それでも入らない時の字幅の倍率（下限つき）。
 */
export function planFit(natural: number, slots: number, room: number): { squeeze: number; scale: number } {
  if (natural <= room || natural <= 0) return { squeeze: 0, scale: 1 }
  const squeeze = slots > 0 ? Math.min(PLAN_SQUEEZE_MAX, Math.ceil((natural - room) / slots * 2) / 2) : 0
  const width = natural - squeeze * slots
  return { squeeze, scale: width <= room ? 1 : Math.max(PLAN_SCALE_MIN, Math.floor(room / width * 100) / 100) }
}

/** 主人公が何人も並ぶ時に、間から見えている奥の人を押せるように空けておく幅。 */
const PEEK = 34

/** 頭上の予告の 1 行と、頭の上に出す体力の棒の高さ、頭との間（どれも、拡大する前）。 */
export const INTENT_LINE = 32
export const LIFE_LINE = 23
const HEAD_GAP = 6

/** 舞台の上の帯の下の端。 */
export const HEAD_BAR = 60
/** 上の物と「行動確認」の間。 */
const CEILING_GAP = 4

/** 頭上の「行動確認」の高さ（下の間も入れた数。拡大する前。styles/check.css の .kv-actor__check と同じ）。小さい画面では、指で押せる高さにする。 */
export const checkLine = (tag: number): number => tag > 1 ? 38 : 32

/**
 * 頭上の「行動確認」が入ってはいけない所の下端（舞台の px）: 上の帯の下。何人もいる時は、上に並ぶ隊の札の下（roof）。
 * 頭が右上の帯の下に来る人は、その帯の下（どれも、戦場より手前にあって、重なると押せない）。
 */
export function checkCeiling(place: Pick<Place, 'roof'>): number {
  return Math.max(place.roof ?? HEAD_BAR, HEAD_BAR) + CEILING_GAP
}

/**
 * 「行動確認」が ceiling より上へはみ出す分（舞台の px）。この分だけ、頭上の物（予告と「行動確認」）を、まとめて体の上へ下げる（ボタンを、上の帯の下に隠さない）。
 * lines = 予告の行数。奥の列の人（above）は、体力の棒と、その上の 1 段（予告と状態。row = その段があるか）の上に積む。
 */
export function checkDrop(place: Pick<Place, 'headY' | 'ground' | 'above' | 'tag'>, ceiling: number, lines: number, row = true): number {
  const { tag } = place
  const top = place.above === undefined
    ? place.headY - HEAD_GAP - (lines * INTENT_LINE + checkLine(tag)) * tag
    : place.ground - place.above - (LIFE_LINE + (row ? INTENT_LINE : 0) + checkLine(tag)) * tag
  return Math.max(0, Math.ceil(ceiling - top))
}

/** 奥の列の足元は、舞台の端からこれより外へ出さない（決まりより多い仲間が来た時は、間を詰める）。 */
const EDGE = 56

/** 味方の並びの決まり: 主人公は 4 人まで、呼んだ仲間は主人公 1 人に 1 体、枠は重ならない。 */
const HEROES_MAX = 4

/**
 * 届いた味方の並びが決まりと違う時の、違う所（合っていれば null）。違っていても全員を出し、押せるようにする。
 * 何人もいる時の仲間の枠は「4 + 持ち主の枠」。1 人の時の仲間は、その 1 人の物。
 */
export function oddLineup(views: readonly ActorView[]): string | null {
  const allies = views.filter(view => view.side === 'Ally' && !view.dead)
  const heroes = allies.filter(view => view.hero)
  const units = allies.filter(view => !view.hero)
  const strays = heroes.length > 1 ? units.filter(unit => !heroes.some(hero => hero.slot === unit.slot - HEROES_MAX)) : []
  const troubles = [
    heroes.length > HEROES_MAX && `主人公 ${heroes.length} 人`,
    units.length > Math.max(1, Math.min(HEROES_MAX, heroes.length)) && `呼んだ仲間 ${units.length} 体`,
    new Set(allies.map(view => view.slot)).size < allies.length && `枠の重なり（${allies.map(view => view.slot).join(' ')}）`,
    strays.length > 0 && `持ち主のいない仲間（${strays.map(unit => unit.id).join(' ')}）`,
  ].filter(Boolean)
  return troubles.length > 0 ? troubles.join('・') : null
}

/**
 * 側ごとに、中央に近い順（枠の番号順）で並べる。倒れたキャラの場所も空けておく（ほかの人が動かないように）。
 * 味方の前の列は主人公だけ。立つ所は人数と枠の番号だけで決まり、仲間を呼んでも、いなくなっても動かない。
 * 呼んだ仲間は、持ち主の斜め後ろ（次の主人公との間）の奥の列に立つ（間の決まりは v1 と同じ allyFormation）。
 */
export function placeActors(views: readonly ActorView[], stage: Size): Map<string, Place> {
  const { ground } = fieldLayout(stage)
  const { tag, back, strip } = metricsOf(stage)
  const places = new Map<string, Place>()
  const lineOf = (side: ActorView['side']) => views.filter(view => view.side === side).sort((a, b) => a.slot - b.slot)
  const bodies = (line: readonly ActorView[]) => line.map(view => view.demo.stage?.bodyWidth ?? FALLBACK.bodyWidth)
  const stand = (line: readonly ActorView[], xs: readonly number[], feet: number, more: (place: Place) => Partial<Place> = () => ({})) => {
    const anchors = line.map(view => anchorsOf(view.demo))
    const heads = anchors.map((anchor, index) => xs[index] + anchor.headX - SPRITE / 2)
    line.forEach((view, index) => {
      const shape = view.demo.stage ?? FALLBACK
      const top = feet - SPRITE_FOOT
      const place: Place = {
        x: xs[index], ground: feet, headX: heads[index], headY: top + anchors[index].headTop, topY: top + anchors[index].top,
        bodyX: xs[index] + anchors[index].bodyX - SPRITE / 2, centerY: top + SPRITE * shape.centerY, bodyWidth: shape.bodyWidth,
        tag, room: gap(xs, index) / tag, overRoom: gap(heads, index) / tag, plate: plateOf(xs, index) / tag,
      }
      places.set(view.id, { ...place, ...more(place) })
    })
  }
  const foes = lineOf('Enemy')
  stand(foes, placeSide(bodies(foes), 'Enemy', stage), ground)
  const allies = lineOf('Ally')
  const heroes = allies.filter(view => view.hero)
  const units = allies.filter(view => !view.hero)
  if (heroes.length === 0) {
    stand(units, placeSide(bodies(units), 'Ally', stage), ground)
    return places
  }
  const crowd = heroes.length > 1
  const front = placeSide(heroes.map(() => 0), 'Ally', stage, crowd ? 0.5 : 0)
  const step = crowd ? front[0] - front[1] : back.behind
  stand(heroes, front, ground, crowd ? () => ({ reach: step - PEEK, roof: strip }) : undefined)
  const { slots, backGapByIndex } = allyFormation(allies.map(({ id, slot, hero }) => ({ id, slotIndex: slot, definitionId: hero ? 'hero' : id })))
  const between = (id: string) => backGapByIndex[slots.findIndex(entry => entry?.id === id)] ?? 0
  const spots = units.map(view => between(view.id) + (crowd ? 0.5 : 1))
  const pace = Math.min(step, (front[0] - EDGE) / Math.max(1, ...spots))
  const behind = spots.map(spot => Math.round(front[0] - pace * spot))
  if (!crowd) {
    stand(units, behind, ground - back.rise, ({ x }) => ({ beside: (front[0] - x) / tag }))
    return places
  }
  // 体力は、隣の主人公の予告とぶつからない高さまで上げる（予告が出ても、出なくても動かない）。背が高くて入りきらない仲間は、自分の体に重ねる。
  const heads = heroes.map(view => places.get(view.id)!)
  stand(units, behind, ground - back.crowd, ({ headX, headY, ground: feet }) => {
    const near = heads.filter(hero => Math.abs(hero.headX - headX) < step).map(hero => hero.headY - INTENT_LINE * tag)
    return { roof: strip, above: feet - Math.max(Math.min(headY, ...near) - HEAD_GAP, strip + (LIFE_LINE + INTENT_LINE) * tag) }
  })
  return places
}

export type Span = { left: number; right: number }
/** コンボの字と、隣の人の体・体力の棒との間。 */
const COMBO_GAP = 6

/**
 * コンボの字に空いている幅: いちばん前の味方と敵の、体と体力の棒の間。
 * 倒れた人の場所も空けたままにする（戦いの途中で、字の大きさや場所が変わらないように）。
 */
export function comboRoom(views: readonly ActorView[], places: ReadonlyMap<string, Place>, stage: Size): Span {
  let [left, right] = [0, stage.width]
  for (const { id, side } of views) {
    const place = places.get(id)
    if (!place) continue
    const { x, bodyX, bodyWidth, tag } = place
    const [bar, body] = [lifeWidth(place) * tag / 2, bodyWidth / 2]
    if (side === 'Ally') left = Math.max(left, x + bar, bodyX + body)
    else right = Math.min(right, x - bar, bodyX - body)
  }
  return { left: left + COMBO_GAP, right: right - COMBO_GAP }
}

/** 頭のてっぺんから、あごまで（主人公の絵で測った高さ）。 */
export const FACE = 50
/** 顔の幅の半分（光の太さの分、広めに取る）。 */
const FACE_HALF = 34
/** 体の上に出る数の、跳ねる高さと半分の高さを足した物（拡大する前）。 */
const NUMBER_RISE = 44

/** 体の上に出る数の、真ん中の y。顔より下で、足元の体力より上（背の低い敵は、体の真ん中の辺り）。 */
export const numberY = ({ headY, centerY, ground, tag }: Place): number =>
  Math.round(Math.min(ground - 30 * tag, Math.max(centerY, headY + FACE + NUMBER_RISE * tag)))

/** 上の帯から来る光が着く所: 体の真ん中。まっすぐ行くと顔の前を横切る時は、頭の上で受ける。 */
export function landingOf(from: Point, { headX, headY, bodyX, centerY, tag }: Place): Point {
  const at = (y: number) => from.x + (bodyX - from.x) * (y - from.y) / (centerY - from.y)
  const [a, b] = [at(headY), at(headY + FACE)]
  const crossing = Math.max(a, b) > headX - FACE_HALF && Math.min(a, b) < headX + FACE_HALF
  return crossing ? { x: headX, y: Math.round(headY - 20 * tag) } : { x: bodyX, y: centerY }
}

/** 指している所にいるキャラ。重なっている所は、体の中心に近い方。 */
export function actorAt(point: Point, places: ReadonlyMap<string, Place>, candidates: readonly string[]): string | null {
  let best: string | null = null
  let nearest = Infinity
  for (const id of candidates) {
    const place = places.get(id)
    if (!place) continue
    const half = Math.max(46, place.bodyWidth / 2 + 16)
    const dx = Math.abs(point.x - place.x)
    // 奥の列の人は、体力も頭の上に出している（足元より下は、前の人の物）。
    const [over, under] = place.above === undefined ? [place.topY - 54 * place.tag, 74] : [place.ground - place.above - (LIFE_LINE + INTENT_LINE) * place.tag, 0]
    if (dx > half || point.y < Math.min(over, place.topY) || point.y > place.ground + under * place.tag) continue
    if (dx < nearest) {
      nearest = dx
      best = id
    }
  }
  return best
}
