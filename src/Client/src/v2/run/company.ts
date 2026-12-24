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

/** 並んだ 1 体。位置は足元の中心（舞台の px）、scale は絵の 1 ドットの大きさ、look は向き（-1 = 左、1 = 右）、shade は明るさ（1 = 元のまま）。 */
export type Figure = Companion & {
  readonly x: number
  readonly y: number
  readonly scale: number
  readonly look: -1 | 1
  readonly rim: RimSide
  readonly shade: number
}

/** 1 つの席。wide・tall は、入る体の大きさ（舞台の px）。giant は、とても大きい体だけの席。until は、体の右の端がここを越えない（火に掛からない）線。 */
type Seat = {
  readonly x: number
  readonly y: number
  readonly wide: number
  readonly tall: number
  readonly look: -1 | 1
  readonly rim: RimSide
  readonly shade?: number
  readonly giant?: boolean
  readonly until?: number
}

/** 体の大きさ（ドット。高さは足元の線から）。 */
export function bodyOf({ kind, id }: Pick<Companion, 'kind' | 'id'>): { wide: number; tall: number } {
  const metrics = actorMetrics(kind, id)
  return metrics ? { wide: metrics.footprint, tall: ACTOR_CANVAS.footRow - metrics.top } : { wide: 64, tall: 80 }
}

const isGiant = ({ wide, tall }: { wide: number; tall: number }) => wide > 95 || tall > 92

/** 席に立つ。体が左の端や right（右の端）からはみ出す分は、内側へ寄る。 */
const stand = (one: Companion, { x, y, look, rim, shade = 1, until }: Seat, scale: number, right: number): Figure => {
  const half = bodyOf(one).wide * scale / 2 + 6
  return { ...one, x: Math.round(Math.max(half, Math.min((until ?? right) - half, x))), y: Math.round(y), scale, look, rim, shade }
}

/**
 * 仲間を、体の大きい順に、席の並びの先頭から座らせる（大きい体が奥、小さい体が手前になる）。
 * 大きさ（1 ドットの px）は scales の先頭から試し、どの席にも入らない大きな体だけ、次の大きさで立つ。
 */
function settle(companions: readonly Companion[], seats: readonly Seat[], right: number, scales: readonly number[]): Figure[] {
  const free = [...seats]
  return companions
    .map(one => ({ one, body: bodyOf(one) }))
    .sort((a, b) => b.body.wide * b.body.tall - a.body.wide * a.body.tall)
    .flatMap(({ one, body }) => {
      const fitting = (scale: number) => free.findIndex(seat => (!seat.giant || isGiant(body)) && body.wide * scale <= seat.wide && body.tall * scale <= seat.tall)
      const scale = scales.find(size => fitting(size) >= 0)
      return scale === undefined ? [] : [stand(one, free.splice(fitting(scale), 1)[0], scale, right)]
    })
}

/** 野営の絵（places/night_camp.png、480×320）の中の点。火の真ん中の足元・火の輪の右下・火の右・火の左・左の奥・火の向こう。どこも平らな地面。 */
const FIRE = [178.6, 222.1] as const
const RING = [212, 231] as const
const RIGHT = [249.3, 227.5] as const
const LEFT = [112.5, 226.4] as const
const FAR_LEFT = [53.6, 212] as const
const BEYOND = [178.6, 167.9] as const
/** 3 人からは、火の左右の 2 人が少し奥へ下がり、手前の左右に、あとの人が立つ。 */
const RIGHT_BACK = [249.3, 214] as const
const LEFT_BACK = [100, 214] as const

/** 野営の、1 ドットの大きさ。絵のドット（2.8〜3.4px）にそろえる（小さく描くと、火の輪や丸太に比べて、人が小さく見える）。 */
const CAMP_DOT = 3
/** 席に入りきらない大きな体（ボスなど）は、入る大きさまで下げる。 */
const CAMP_DOTS = [CAMP_DOT, 2.5, 2, 1] as const

/**
 * 野営の席。火のまわりは絵の中の位置で、手前の列は火の少し手前（低い舞台では下の端）から決める。
 * どの席も、火・主人公の顔・右の窓に掛からない。火から遠い席ほど、暗くなる。
 */
function campSeats(stage: StageSize, heroes: number): { heroes: Seat[]; companions: Seat[] } {
  const fire = spotOn('camp', stage, FIRE)
  const ring = spotOn('camp', stage, RING)
  const crowd = heroes > 2
  const lit = (seat: Seat): Seat => ({ ...seat, shade: Math.max(0.66, Math.min(1, 1 - (Math.hypot(seat.x - fire.x, seat.y - fire.y) - 210) / 700)) })
  const on = (dot: readonly [number, number], look: -1 | 1, more: Partial<Seat> = {}): Seat =>
    lit({ ...spotOn('camp', stage, dot), wide: 290, tall: 300, look, rim: look, ...more })
  const floor = Math.min(stage.height, fire.y + 236)
  const front = (x: number, up: number, look: -1 | 1, wide: number, tall: number, rim: RimSide = look): Seat =>
    lit({ x, y: floor - up, wide, tall, look, rim })
  // 手前の左右の人は、火の輪に体が掛からない所まで、横へ寄る。
  const beside = ring.x - fire.x + 90
  const beyond = spotOn('camp', stage, BEYOND)
  // 右の窓の下（窓の下の端は、舞台の真ん中より 92px 下まで）。
  const below = Math.max(floor - 6, Math.min(stage.height - 6, (54 + stage.height) / 2 + 332))
  const side = (x: number): Seat => lit({ x, y: below, wide: 260, tall: 234, look: -1, rim: -1 })
  return {
    heroes: [
      on(crowd ? RIGHT_BACK : RIGHT, -1), on(crowd ? LEFT_BACK : LEFT, 1),
      front(fire.x - beside, 10, 1, 220, 270, 'above'), front(fire.x + beside, 10, -1, 220, 270, 'above'),
    ].slice(0, heroes),
    companions: [
      on(BEYOND, 1, { rim: 'below', giant: !crowd, wide: 330, tall: beyond.y - 62 }),
      ...(heroes < 2 ? [on(LEFT, 1, { until: 2 * fire.x - ring.x + 12 })] : []),
      on(FAR_LEFT, 1),
      ...(crowd ? [] : [
        front(fire.x - 250, 40, 1, 290, 240),
        front(fire.x + 267, 65, -1, 200, 168),
        front(fire.x, 8, 1, 220, floor - 12 - ring.y, 'above'),
      ]),
      side(stage.width - 340),
      side(stage.width - 122),
    ],
  }
}

/** 野営に並ぶ姿。先頭が、見ている人の主人公。 */
export function campLine(stage: StageSize, heroes: readonly string[], companions: readonly Companion[]): Figure[] {
  const seats = campSeats(stage, heroes.length)
  return [
    ...seats.heroes.map((seat, index) => stand({ key: `hero:${index}`, kind: 'heroes', id: heroes[index] }, seat, CAMP_DOT, stage.width)),
    ...settle(companions, seats.companions, stage.width, CAMP_DOTS),
  ]
}

/** 結果の画面の、記録の窓の左に空いている幅（窓の幅は front.css・compact.css の .kv-result__body）。 */
export const homeWidth = ({ width, compact }: StageSize) => width - (compact ? 792 : 700)

/** 旅の終わりに並ぶ姿。1 人の旅は大きく立ち、仲間はその左右と奥に並ぶ。何人かの旅は手前に 1 列で立ち、仲間は後ろの列に並ぶ。 */
export function homeLine(stage: StageSize, heroes: readonly string[], companions: readonly Companion[]): Figure[] {
  const width = homeWidth(stage)
  // 記録の窓の縁までは、体が寄ってよい。
  const edge = width + 16
  const middle = width / 2
  const ground = stage.height - 118
  const hero = (id: string, index: number): Companion => ({ key: `hero:${index}`, kind: 'heroes', id })
  const seat = (x: number, y: number): Seat => ({ x, y, wide: 220, tall: 240, look: x > middle ? -1 : 1, rim: -1 })
  if (heroes.length === 1) {
    const [near, far, ...more] = [[14, 185], [140, 178], [225, 80], [300, 190]]
      .map(([up, side]) => [seat(middle - side, ground - up), seat(middle + side, ground - up)])
    const seats = companions.length > 2 ? [far, near, ...more] : [near, far, ...more]
    return [stand(hero(heroes[0], 0), seat(middle, ground), 3, edge), ...settle(companions, seats.flat(), edge, [2, 1])]
  }
  const step = Math.min(170, (width - 150) / Math.max(1, heroes.length - 1))
  // 後ろの列は、体の幅の順に詰める。並びきらない時は重ね、1 体おきに少し奥へ下げて、顔が隠れないようにする。
  const wide = companions.map(one => bodyOf(one).wide * 2)
  const total = wide.reduce((sum, one) => sum + one, 0)
  const squeeze = Math.min(1, edge / total)
  const gap = Math.max(0, edge - total) / (companions.length + 1)
  let left = gap
  return [
    ...heroes.map((id, index) => stand(hero(id, index), { ...seat(middle + (index - (heroes.length - 1) / 2) * step, ground + 14), look: 1 }, 2.5, edge)),
    ...companions.map((one, index) => {
      const x = left + wide[index] * squeeze / 2
      left += wide[index] * squeeze + gap
      return stand(one, seat(x, ground - 150 - (squeeze < 1 && index % 2 ? 46 : 0)), 2, edge)
    }),
  ]
}

/** 倒れた旅・あきらめた旅は、主人公だけが横たわる（仲間は連れ帰れていない）。 */
export function fallenLine(stage: StageSize, heroes: readonly string[]): Figure[] {
  const middle = homeWidth(stage) / 2
  const ground = stage.height - 118
  const alone = heroes.length === 1
  return heroes.map((id, index) => ({
    key: `hero:${index}`, kind: 'heroes', id, scale: alone ? 3 : 2.5, look: 1, rim: 1, shade: 1,
    x: Math.round(alone ? middle : middle + (index % 2 ? 130 : -130)),
    y: Math.round(alone ? ground : ground - (Math.floor((heroes.length - 1) / 2) - Math.floor(index / 2)) * 110),
  }))
}
