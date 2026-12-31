// src/Client/src/v2/run/company.ts
// 野営の火のそばと、旅から帰った所に並ぶ顔ぶれ（主人公たちと、サモンカードで呼べる仲間）。だれが来て、どこに立つかを決める。
// 見せるだけの物。デッキ・保存・ゲームの乱数には触らない。
import { parseSummonCardId, type SummonSource } from '../../api/summonCards'
import type { RunStateDto } from '../../api/types'
import { hostMemberId, isPartyRun } from '../../party/partyView'
import { ACTOR_CANVAS, actorMetrics, type ActorKind } from '../../presentation/assets'
import type { RimSide } from '../ui/PixelHero'
import type { StageSize } from '../ui/useStageSize'
import { spotOn } from '../world/places'
import { steady } from './steady'

/** いっしょに並ぶサモンの数の上限（席は、主人公が 1 人の時に 8 つ、4 人の時に 4 つある）。 */
export const COMPANIONS_MAX = 4

// ---------------------------------------------------------------- だれが来るか

export type Companion = { readonly key: string; readonly kind: ActorKind; readonly id: string }

/**
 * サモンカードを、1 枚につき 1 体の仲間にする（同じ相手が何枚あれば、その数だけ並ぶ）。上限より多い時は、くじで選ぶ。
 * くじは name（どの休憩所か・どの旅の結果か）と「何枚目の、だれのカードか」だけで決まり、何度描き直しても同じ顔ぶれになる。
 * 残り HP はカードの ID に入っていて、休むと変わる。くじには使わない。
 */
export function companionsOf(
  cardIds: readonly string[], sources: Readonly<Record<string, SummonSource>>, name: string, max = COMPANIONS_MAX,
): Companion[] {
  const all = cardIds.flatMap(id => {
    const sourceId = parseSummonCardId(id)?.sourceId
    const source = sourceId === undefined ? undefined : sources[sourceId]
    return source ? [source] : []
  }).map((source, order): Companion => ({ key: `${order}:${source.id}`, kind: source.isEnemy ? 'enemies' : 'units', id: source.imageId }))
  if (all.length <= max) return all
  return all
    .map((one, order) => ({ one, order, lot: steady(`${name}:${one.key}`) }))
    .sort((a, b) => a.lot - b.lot)
    .slice(0, max)
    .sort((a, b) => a.order - b.order)
    .map(({ one }) => one)
}

/** 野営にいる人たち（first が先頭。ids と heroes は同じ並び）と、みんなの持っているカード。 */
export function campBand(run: RunStateDto, first = hostMemberId(run)): { ids: string[]; heroes: string[]; cards: string[] } {
  if (!isPartyRun(run)) return { ids: [first], heroes: [run.characterId], cards: run.deck.map(card => card.id) }
  const members = [...run.partyMembers ?? []]
    .sort((a, b) => Number(b.memberId === first) - Number(a.memberId === first) || a.slotIndex - b.slotIndex)
  return {
    ids: members.map(member => member.memberId), heroes: members.map(member => member.characterId),
    cards: members.flatMap(member => member.deck.map(card => card.id)),
  }
}

// ---------------------------------------------------------------- どこに立つか

/**
 * 大きさの決まり: 仲間の 1 ドットは、いつも、いっしょに並ぶ主人公の 1 ドットと同じ大きさで描く（戦闘の画面と同じ。戦闘は、だれも 1 ドット = 2px）。
 * 原画のドット数が、そのまま背丈の比になる。大きくて並びきらない体も縮めない（体の端が、画面の端・窓・手前の人の後ろに隠れるのはよい）。
 */

/** 並んだ 1 体。位置は足元の中心（舞台の px）、scale は絵の 1 ドットの大きさ、look は向き（-1 = 左、1 = 右）、shade は明るさ（1 = 元のまま）。 */
export type Figure = Companion & {
  readonly x: number
  readonly y: number
  readonly scale: number
  readonly look: -1 | 1
  readonly rim: RimSide
  readonly shade: number
}

/** 1 つの席。giant は、とても大きい体のための席。体は from と until（火の右と左の端）の間に収める。spill は、舞台の端の外へ出てよい割合（体の幅の）。 */
type Seat = {
  readonly x: number
  readonly y: number
  readonly look: -1 | 1
  readonly rim: RimSide
  readonly shade?: number
  readonly giant?: boolean
  readonly from?: number
  readonly until?: number
  readonly spill?: number
}

/** 体の大きさ（ドット。高さは足元の線から）。 */
export function bodyOf({ kind, id }: Pick<Companion, 'kind' | 'id'>): { wide: number; tall: number } {
  const metrics = actorMetrics(kind, id)
  return metrics ? { wide: metrics.footprint, tall: ACTOR_CANVAS.footRow - metrics.top } : { wide: 64, tall: 80 }
}

const isGiant = ({ wide, tall }: { wide: number; tall: number }) => wide > 95 || tall > 92

export type Box = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

export const bodyBox = ({ x, y, scale, ...one }: Figure): Box => {
  const { wide, tall } = bodyOf(one)
  return { left: x - wide * scale / 2, right: x + wide * scale / 2, top: y - tall * scale, bottom: y }
}
/** 頭のあたり（体の上の端から 30 ドット、横は真ん中の 30 ドット。主人公は、髪まで入る 36 ドット）。 */
export const headBox = (one: Figure): Box => {
  const { top } = bodyBox(one)
  const size = (one.kind === 'heroes' ? 36 : 30) * one.scale
  return { left: one.x - size / 2, right: one.x + size / 2, top, bottom: top + size }
}
/** a のうち、b に隠れる割合。 */
export const hiddenBy = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  / ((a.right - a.left) * (a.bottom - a.top))

/** 席に立つ。体が左の端や right（右の端）からはみ出す分は、内側へ寄る（席の spill の分だけは、はみ出してよい）。 */
const stand = (one: Companion, { x, y, look, rim, shade = 1, from = 0, until, spill = 0 }: Seat, scale: number, right: number): Figure => {
  const half = bodyOf(one).wide * scale / 2 + 6
  const inside = half * (1 - 2 * spill)
  const most = until === undefined ? right - inside : until - half
  const least = from > 0 ? from + half : inside
  return { ...one, x: Math.round(Math.max(least, Math.min(most, x))), y: Math.round(y), scale, look, rim, shade }
}

/** 隠してはいけない所。fire は体が掛からない所、cover は、下にもぐった頭が見えなくなる所（右の窓）、top は頭の上の線。 */
type Keep = { readonly fire?: Box; readonly cover?: Box; readonly top: number }

/** その立ち方で、隠れて困る度合い（0 = 何も隠れない）。火・窓・主人公の顔は重く、仲間の頭どうしの重なりは軽く数える。 */
function trouble(one: Figure, others: readonly Figure[], { fire, cover, top }: Keep): number {
  const [body, head] = [bodyBox(one), headBox(one)]
  const walls = (fire && hiddenBy(fire, body) > 0 ? 10 : 0) + (cover ? 10 * hiddenBy(head, cover) : 0) + (body.top < top ? 10 : 0)
  return others.reduce((sum, other) => sum + (other.y >= one.y
    ? hiddenBy(head, bodyBox(other))
    : hiddenBy(headBox(other), body) * (other.kind === 'heroes' ? 10 : 1)), walls)
}

/**
 * 仲間を、体の大きい順に席へ着かせる。席の並びの先頭から見て、何も隠さず、頭も隠れない席に立つ。
 * どの席でも何かが隠れる時は、いちばん隠れない席に立つ。大きさ（dot = 1 ドットの px）は変えない。
 */
function settle(companions: readonly Companion[], seats: readonly Seat[], dot: number, right: number, heroes: readonly Figure[], keep: Keep): Figure[] {
  const free = [...seats]
  const placed: Figure[] = []
  const bySize = companions.map(one => ({ one, body: bodyOf(one) })).sort((a, b) => b.body.wide * b.body.tall - a.body.wide * a.body.tall)
  for (const { one, body } of bySize) {
    const tries = free
      .map(seat => {
        const figure = stand(one, seat, dot, right)
        return { seat, figure, cost: trouble(figure, [...heroes, ...placed], keep) }
      })
    const best = tries.find(({ seat, cost }) => cost < 0.2 && (!seat.giant || isGiant(body)))
      ?? tries.reduce<(typeof tries)[number] | undefined>((least, one) => least && least.cost <= one.cost ? least : one, undefined)
    if (!best) break
    placed.push(best.figure)
    free.splice(free.indexOf(best.seat), 1)
  }
  return placed
}

/** 野営の絵（places/night_camp.png、480×320）の中の点。火の真ん中の足元・火の輪の左上と右下・火の右・火の左・左の奥・火の向こう。どこも平らな地面。 */
const FIRE = [178.6, 222.1] as const
const FLAME = [146, 168] as const
const RING = [212, 231] as const
const RIGHT = [249.3, 227.5] as const
const LEFT = [112.5, 226.4] as const
const FAR_LEFT = [53.6, 212] as const
const BEYOND = [178.6, 167.9] as const
/** 3 人からは、火の左右の 2 人が少し奥へ下がり、手前の左右に、あとの人が立つ。 */
const RIGHT_BACK = [249.3, 214] as const
const LEFT_BACK = [100, 214] as const
/** とても大きい体が立つ、火の左右の人の後ろ。 */
const BEHIND_RIGHT = [276, 211] as const
const BEHIND_LEFT = [100, 199] as const

/** 野営の、1 ドットの大きさ。絵のドット（2.8〜3.4px）にそろえる（小さく描くと、火の輪や丸太に比べて、人が小さく見える）。 */
const CAMP_DOT = 3

/**
 * 野営の席と、隠してはいけない所。火のまわりは絵の中の位置で、手前の列は火の少し手前（低い舞台では下の端）から決める。火から遠い席ほど、暗くなる。
 */
function campSeats(stage: StageSize, heroes: number): { heroes: Seat[]; companions: Seat[]; keep: Keep } {
  const at = (dot: readonly [number, number]) => spotOn('camp', stage, dot)
  const [fire, flame, ring] = [at(FIRE), at(FLAME), at(RING)]
  const crowd = heroes > 2
  const lit = (seat: Seat): Seat => ({ ...seat, shade: Math.max(0.66, Math.min(1, 1 - (Math.hypot(seat.x - fire.x, seat.y - fire.y) - 210) / 700)) })
  const on = (dot: readonly [number, number], look: -1 | 1, more: Partial<Seat> = {}): Seat => lit({ ...at(dot), look, rim: look, ...more })
  const floor = Math.min(stage.height, fire.y + 236)
  const front = (x: number, up: number, look: -1 | 1, more: Partial<Seat> = {}): Seat => lit({ x, y: floor - up, look, rim: look, ...more })
  // 手前の左右の人は、火の輪に体が掛からない所まで、横へ寄る。
  const beside = ring.x - fire.x + 90
  // 右の窓の左の端と、下の端（窓の下の端は、舞台の真ん中より 92px 下まで）。
  const menu = stage.width - (stage.compact ? 540 : 456)
  const below = Math.max(floor - 6, Math.min(stage.height - 6, (54 + stage.height) / 2 + 332))
  const side = (x: number): Seat => lit({ x, y: below, look: -1, rim: -1 })
  // 左の手前に立つ、いちばん前の主人公の顔の左の端。
  const face = (crowd ? fire.x - beside : at(LEFT).x) - 56
  return {
    heroes: [
      on(crowd ? RIGHT_BACK : RIGHT, -1), on(crowd ? LEFT_BACK : LEFT, 1),
      front(fire.x - beside, 10, 1, { rim: 'above' }), front(fire.x + beside, 10, -1, { rim: 'above' }),
    ].slice(0, heroes),
    companions: [
      on(BEYOND, 1, { rim: 'below', giant: !crowd }),
      ...(heroes < 2 ? [on(LEFT, 1, { until: 2 * fire.x - ring.x + 12 })] : []),
      on(BEHIND_RIGHT, -1, { giant: true, x: Math.min(at(BEHIND_RIGHT).x, menu - 48), from: ring.x - 12 }),
      ...(heroes < 2 ? [] : [on(BEHIND_LEFT, 1, { giant: true, until: 2 * fire.x - ring.x + 12 })]),
      on(FAR_LEFT, 1),
      on(FAR_LEFT, 1, { giant: true, x: 0, spill: 0.22 }),
      ...(heroes < 2 ? [] : [front(face, 2, 1, { giant: true, until: face, spill: 0.25 })]),
      ...(crowd ? [] : [
        front(fire.x - 250, 40, 1),
        front(fire.x + 267, 65, -1),
        front(fire.x, 8, 1, { rim: 'above' }),
      ]),
      side(stage.width - 340),
      side(stage.width - 122),
    ],
    keep: {
      fire: { left: flame.x + 12, top: flame.y, right: ring.x - 12, bottom: ring.y },
      cover: { left: menu, top: 0, right: stage.width - (stage.compact ? 40 : 56), bottom: (54 + stage.height) / 2 + 92 },
      top: 58,
    },
  }
}

/** 野営に並ぶ姿。先頭が、見ている人の主人公。 */
export function campLine(stage: StageSize, heroes: readonly string[], companions: readonly Companion[]): Figure[] {
  const seats = campSeats(stage, heroes.length)
  const people = seats.heroes.map((seat, index) => stand({ key: `hero:${index}`, kind: 'heroes', id: heroes[index] }, seat, CAMP_DOT, stage.width))
  return [...people, ...settle(companions, seats.companions, CAMP_DOT, stage.width, people, seats.keep)]
}

/** 結果の画面の、記録の窓の左に空いている幅（窓の幅は front.css・compact.css の .kv-result__body）。 */
export const homeWidth = ({ width, compact }: StageSize) => width - (compact ? 792 : 700)

/** 旅の終わりの、1 ドットの大きさ。1 人の旅は大きく立ち、何人かの旅は少し小さい。仲間は、いっしょに立つ主人公と同じ。 */
const homeDot = (heroes: number) => heroes === 1 ? 3 : 2.5

/** 旅の終わりに並ぶ姿。1 人の旅は、仲間がその左右と奥に並ぶ。何人かの旅は手前に 1 列で立ち、仲間は後ろの列に並ぶ。 */
export function homeLine(stage: StageSize, heroes: readonly string[], companions: readonly Companion[]): Figure[] {
  const width = homeWidth(stage)
  // 記録の窓の縁までは、体が寄ってよい。
  const edge = width + 16
  const middle = width / 2
  const ground = stage.height - 118
  const dot = homeDot(heroes.length)
  const hero = (id: string, index: number): Companion => ({ key: `hero:${index}`, kind: 'heroes', id })
  const seat = (x: number, y: number, spill = 0): Seat => ({ x, y, look: x > middle ? -1 : 1, rim: -1, spill })
  if (heroes.length === 1) {
    const people = [stand(hero(heroes[0], 0), seat(middle, ground), dot, edge)]
    const many = companions.length > 2
    const pair = (up: number, side: number) => [seat(middle - side, ground - up, many ? 0.22 : 0), seat(middle + side, ground - up, many ? 0.22 : 0)]
    const near = pair(14, Math.max(185, width * 0.32))
    // 3 体からは、大きい体が奥の列に立ち、小さい体がその手前の外側に立つ。
    return [...people, ...settle(companions, many ? [...pair(120, 130), ...near] : near, dot, edge, people, { top: 58 })]
  }
  const step = Math.min(170, (width - 150) / Math.max(1, heroes.length - 1))
  // 後ろの列は、体の幅の順に詰める。並びきらない時は、両端の体を少し舞台の外と窓の後ろへ出して重ね、1 体おきに奥へ下げて、顔が隠れないようにする。
  const wide = companions.map(one => bodyOf(one).wide * dot)
  const total = wide.reduce((sum, one) => sum + one, 0)
  const tight = total > edge
  const gap = Math.max(0, edge - total) / (companions.length + 1)
  const [first, last] = [(wide[0] ?? 0) * 0.28, edge - (wide.at(-1) ?? 0) * 0.28]
  // 背の低い体は、手前の主人公の頭の上から見えるように、少し奥に立つ。
  const back = (one: Companion) => Math.min(46, Math.max(0, 60 - bodyOf(one).tall) * dot)
  const roomy = (index: number) => gap * (index + 1) + wide.slice(0, index).reduce((sum, one) => sum + one, 0) + wide[index] / 2
  return [
    ...heroes.map((id, index) => stand(hero(id, index), { ...seat(middle + (index - (heroes.length - 1) / 2) * step, ground + 14), look: 1 }, dot, edge)),
    ...companions.map((one, index) => stand(one, tight
      ? seat(first + (last - first) * index / Math.max(1, companions.length - 1), ground - 150 - (index % 2 ? 46 : 0), 0.22)
      : seat(roomy(index), ground - 150 - back(one)), dot, edge)),
  ]
}

/** 倒れた旅・あきらめた旅は、主人公だけが横たわる（仲間は連れ帰れていない）。 */
export function fallenLine(stage: StageSize, heroes: readonly string[]): Figure[] {
  const middle = homeWidth(stage) / 2
  const ground = stage.height - 118
  const alone = heroes.length === 1
  return heroes.map((id, index) => ({
    key: `hero:${index}`, kind: 'heroes', id, scale: homeDot(heroes.length), look: 1, rim: 1, shade: 1,
    x: Math.round(alone ? middle : middle + (index % 2 ? 130 : -130)),
    y: Math.round(alone ? ground : ground - (Math.floor((heroes.length - 1) / 2) - Math.floor(index / 2)) * 110),
  }))
}
