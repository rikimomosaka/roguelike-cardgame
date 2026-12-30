// src/Client/src/v2/battle/chronicle.ts
// 前のターンに起きた事の記録。サーバーの返事に入っていた出来事を 1 ターン分だけ取っておき（演出で流した物ではないので、省略しても欠けない）、
// 「誰の HP・ブロック・ゲージ・状態が、何を受けて変わったか」をたどれる形に並べる。
// つなぐのは、由来が付いている出来事だけ（source・causeChain と、書き付けに物の名前がある時）。付いていない物は推測せず、起きた順の列へ分ける。
// 時計も React も無い。画面は RecordWindow.tsx、文は recordText.ts。
import type { BattleCardInstanceDto, BattleEventDto, BattleReplayEntryDto, BattleStateDto, CombatActorDto, CombatSourceDto } from '../../api/types'
import { replayEntryToActionResponse } from '../../screens/battleScreen/participantPresentation'
import { resolveFeedbackStatusId } from '../../screens/battleScreen/statusFeedback'
import { chargeEventsBetween, chargeSequenceOf, isLightning } from '../../screens/battleScreen/chargeEvents'

// ---------------------------------------------------------------- 形

export type CauseKind = 'card' | 'relic' | 'power' | 'potion' | 'status' | 'skill' | 'trait' | 'field'
/** 出来事の元になった物。 */
export type Cause = {
  kind: CauseKind
  /** 定義の ID（戦技と奥義は tactical / ultimate）。 */
  id: string
  /** カードの個体。今も場にあるかは、名前ではなくこれで見る。 */
  cardId: string | null
  /** 使った人・持っている人。 */
  actorId: string | null
}

export type Way = 'attack' | 'reflect' | 'poison' | 'burn' | 'self' | 'lightning'
export type What =
  /** power = 攻撃した側の数、covered = 護衛が代わりに受けた数、guarded = 自分のブロックで防いだ数、dealt = その後に当たった数、lost = 実際に減った HP。 */
  | { kind: 'hit'; just?: boolean; preserved?:boolean; way: Way; power: number | null; covered: number; guarded: number; dealt: number; lost: number; down: boolean }
  /** 護衛が、代わりに自分のブロックで受けた数。 */
  | { kind: 'cover'; amount: number; just?:boolean; preserved?:boolean }
  | { kind: 'block'; amount: number }
  | { kind: 'heal'; amount: number }
  /** left = 変わった後の数。 */
  | { kind: 'gauge'; amount: number; left: number | null }
  | { kind: 'status'; id: string; amount: number }
  /** 帯電が増えた。engraved = 刻印の蓄電（元の蓄電とは別の 1 行）、order = 何番目か（同じ行にまとめないための番号）。 */
  | { kind: 'charge'; amount: number; engraved: boolean; field: boolean; order: number }
  /** 放電で払った。short = 足りずに不発だった数（払っていない）。 */
  | { kind: 'discharge'; amount: number; short: number; cleared?: boolean }
  /** 自分の札に蓄電を刻んだ枚数。 */
  | { kind: 'engrave'; amount: number }

/** 戦いの始まり・カードを使っている間・ターンの終わり・次のターンの始まり。 */
export type Phase = 'start' | 'plan' | 'end' | 'next'
/** 起きた事 1 つ。links = これを受けて、続けて起きた事。 */
export type Effect = { key: number; targetId: string; what: What; links: Link[] }
export type Link = { key: number; cause: Cause; effects: Effect[] }
export type Chain = Link & { phase: Phase }
/** 元が確かめられない出来事。when = その時に使っていた物（それが元とは限らない）。 */
export type Stray = { key: number; phase: Phase; when: Cause | null; effect: Effect }

/** 記録に出てくる人（倒れて場から消えても、名前と絵を出せるように取っておく）。 */
export type Cast = { actor: CombatActorDto; characterId: string | null }
/** 抜けている所がある理由: 画面を読み込み直した・通信が途切れた。 */
export type Gap = 'reload' | 'network'
/** 記録が無い理由。first = まだ 1 度もターンが終わっていない。 */
export type NoRecord = 'first' | Gap

export type TurnRecord = {
  turn: number
  chains: readonly Chain[]
  strays: readonly Stray[]
  cast: Readonly<Record<string, Cast>>
  /** 強化済みだったカードの個体。 */
  upgraded: ReadonlySet<string>
  gap: Gap | null
}

// ---------------------------------------------------------------- 由来を読む

const CAUSE: Readonly<Record<string, CauseKind>> = {
  CardEffect: 'card', PowerEffect: 'power', RelicEffect: 'relic', PotionEffect: 'potion', Status: 'status', CharacterSkill: 'skill', CharacterTrait: 'trait', Field: 'field',
}
/** 書き付けが、効き目の名前そのものになっている回復。 */
const HEALERS = new Set(['regeneration', 'revive'])

/** 元が何かと、その何撃目か（同じ札の連撃を見分ける）。 */
type Step = { cause: Cause; hit: number | null }

function causeOf(source: CombatSourceDto | null | undefined): Cause | null {
  const kind = source ? CAUSE[source.kind] : undefined
  if (!source || !kind || !source.definitionId) return null
  return { kind, id: source.definitionId, cardId: kind === 'card' ? source.instanceId : null, actorId: source.actorInstanceId }
}

/** 由来が無い時に、書き付けに書いてある物（AUTO の記録と、再生などの回復）。 */
function notedCause({ kind, note, casterInstanceId, targetInstanceId }: BattleEventDto): Cause | null {
  const [, name, id] = /(?:^|;)(relic|power):([^;]+)/.exec(note ?? '') ?? []
  if (id) return { kind: name === 'relic' ? 'relic' : 'power', id, cardId: null, actorId: casterInstanceId }
  return kind === 'Heal' && note && HEALERS.has(note) ? { kind: 'status', id: note, cardId: null, actorId: targetInstanceId } : null
}

/** 最初の元から直前の元までの道。途中に分からない所があれば、その先だけ。何も分からなければ空。 */
function pathOf(event: BattleEventDto): Step[] {
  const frames = event.causeChain?.length ? event.causeChain.map(frame => ({ cause: causeOf(frame.source), hit: frame.hitIndex })) : [{ cause: causeOf(event.source) ?? notedCause(event), hit: null }]
  const known = frames.findLastIndex(frame => frame.cause === null)
  return frames.slice(known + 1).flatMap(({ cause, hit }) => cause ? [{ cause, hit }] : [])
}

const sameCause = (a: Cause, b: Cause) => a.kind === b.kind && a.id === b.id && a.cardId === b.cardId && a.actorId === b.actorId
const samePath = (a: readonly Step[], b: readonly Step[]) => a.length === b.length && a.every((step, at) => step.hit === b[at].hit && sameCause(step.cause, b[at].cause))

const WAYS: Readonly<Record<string, Way>> = { reflect: 'reflect', burn: 'burn', selfDamage: 'self' }

/** 出来事を、変わった数に直す。記録しない物（札の動き・予約・ターンの印など）は null。 */
function whatOf(event: BattleEventDto, power: number | null, covered: number): What | null {
  const amount = event.amount ?? 0
  const impact=event.blockImpact
  const guard=impact ? {just:impact.kind==='JustGuard',preserved:impact.consumed===0&&impact.block>0} : {}
  const absorbed=impact?Math.min(impact.damage,impact.block):amount
  switch (event.kind) {
    case 'DealDamage':
    case 'PoisonTick':
      return {
        kind: 'hit', way: event.kind === 'PoisonTick' ? 'poison' : isLightning(event) ? 'lightning' : WAYS[event.note ?? ''] ?? 'attack', power, covered,
        ...guard, guarded: impact?absorbed:event.blockedAmount ?? 0, dealt: amount, lost: event.actualHpLoss ?? amount, down: false,
      }
    case 'CoverBlockSpent': return absorbed > 0 ? { kind: 'cover', amount:absorbed,...guard } : null
    case 'GainBlock': return amount > 0 ? { kind: 'block', amount } : null
    case 'BlockSpent': return amount > 0 ? { kind: 'block', amount: -amount } : null
    case 'Heal': return amount > 0 ? { kind: 'heal', amount } : null
    case 'ComboGaugeChanged': {
      const left = /remaining=(\d+)/.exec(event.note ?? '')?.[1]
      return amount === 0 ? null : { kind: 'gauge', amount, left: left === undefined ? null : Number(left) }
    }
    case 'ApplyStatus': {
      const id = resolveFeedbackStatusId(event.note?.split(';', 1)[0])
      return id && amount !== 0 ? { kind: 'status', id, amount } : null
    }
    case 'ChargeGained': return amount > 0 ? { kind: 'charge', amount, engraved: /(?:^|;)engraved(?:;|$)/.test(event.note ?? ''), field: event.source?.kind === 'Field', order: event.order } : null
    case 'ChargeSpent': {
      const short = Number(/(?:^|;)short:(\d+)/.exec(event.note ?? '')?.[1] ?? 0)
      return amount > 0 || short > 0
        ? { kind: 'discharge', amount, short: amount > 0 ? 0 : short, ...(event.note === 'clear' ? { cleared: true } : {}) }
        : null
    }
    case 'ChargeEngraved': return amount > 0 ? { kind: 'engrave', amount } : null
    default: return null
  }
}

/** ここから先は、これを使っている間の出来事。 */
const MARKS: ReadonlySet<string> = new Set([
  'PlayCard', 'UseCharacterSkill', 'UsePotion', 'EnemyCardAction', 'ReenactCardEffects', 'ContingencyTriggered', 'OpeningAction', 'AttackFire',
])

function markOf(event: BattleEventDto): Cause | null {
  const cause = causeOf(event.source)
  if (cause) return cause
  const id = event.card?.definitionId ?? event.cardId
  return id ? { kind: event.kind === 'UsePotion' ? 'potion' : 'card', id, cardId: event.card?.cardInstanceId ?? null, actorId: event.casterInstanceId } : null
}

// ---------------------------------------------------------------- 並べる

type Written = Pick<TurnRecord, 'chains' | 'strays'>

/** 出来事の並びを、つながりと、つながりの分からない物に分ける。opening = 戦いの始まりに起きた分。 */
export function arrange(events: readonly BattleEventDto[], opening: readonly BattleEventDto[] = []): Written {
  const chains: Chain[] = []
  const strays: Stray[] = []
  const hits: { path: Step[]; effect: Effect }[] = []
  let fires: BattleEventDto[] = []
  /** 今の 1 撃を、護衛が代わりに受けた数（記録は、当たるより先に届く）。 */
  let covered = 0
  let phase: Phase = 'start'
  let when: Cause | null = null
  /** 続けて同じ元から起きた事は、1 本にまとめる。同じ札でも、使い直したら別の 1 本にする。 */
  let open: Chain | null = null
  let key = 0

  const join = (links: Link[], cause: Cause, effect: Effect) => {
    const last = links.at(-1)
    if (last && sameCause(last.cause, cause)) last.effects.push(effect)
    else links.push({ key: ++key, cause, effects: [effect] })
  }

  const write = (event: BattleEventDto) => {
    if (event.kind === 'ResolutionStarted' || event.kind === 'EndTurn' || event.kind === 'TurnStart') {
      phase = event.kind === 'TurnStart' ? 'next' : 'end'
      when = open = null
      return
    }
    if (MARKS.has(event.kind)) {
      when = markOf(event)
      // 攻撃が当たり始めても、同じ札の連撃は 1 本のまま。
      if (event.kind === 'AttackFire') {
        fires.push(event)
        covered = 0
      } else open = null
      return
    }
    if (event.kind === 'ActorDeath') {
      const fatal = hits.findLast(({ effect }) => effect.targetId === event.targetInstanceId)?.effect
      if (fatal?.what.kind === 'hit') fatal.what.down = true
      return
    }
    const targetId = event.targetInstanceId ?? event.casterInstanceId
    const fire = event.kind !== 'DealDamage' || event.note === 'reflect' ? undefined : fires.findLast(other =>
      other.casterInstanceId === event.casterInstanceId && other.targetInstanceId === event.targetInstanceId && other.hitIndex === event.hitIndex)
    if (fire) fires = fires.filter(other => other !== fire)
    const what = whatOf(event, fire?.amount ?? null, fire ? covered : 0)
    if (fire) covered = 0
    if (what?.kind === 'cover') covered += what.amount
    if (!what || !targetId) return
    const effect: Effect = { key: ++key, targetId, what, links: [] }
    const path = pathOf(event)
    const cause = path.at(-1)?.cause
    if (!cause) {
      strays.push({ key: effect.key, phase, when, effect })
      return
    }
    // 吸血は、当てた攻撃と同じ由来で届く。その攻撃の続きとして置く。
    const drained = event.kind === 'Heal' && event.note === 'lifesteal'
    const parent = drained || path.length > 1 ? hits.findLast(hit => samePath(hit.path, drained ? path : path.slice(0, -1))) : undefined
    if (what.kind === 'hit') hits.push({ path, effect })
    if (parent) {
      join(parent.effect.links, drained ? { kind: 'status', id: 'lifesteal', cardId: null, actorId: targetId } : cause, effect)
    } else if (open && open.phase === phase && sameCause(open.cause, cause)) {
      open.effects.push(effect)
    } else {
      open = { key: ++key, phase, cause, effects: [effect] }
      chains.push(open)
    }
  }

  opening.forEach(write)
  phase = 'plan'
  when = open = null
  events.forEach(write)
  return { chains, strays }
}

/** 行動の記録 1 つ分の出来事: AUTO やルームのほかの人が使った札（か、技・品）と、ターンの解決。使った物には、記録に無い「使った」の印を先頭に足す。 */
export function eventsOf(entry: BattleReplayEntryDto): BattleEventDto[] {
  const { stateBefore: before, stateAfter: after, card, ability, actorInstanceId } = entry
  if (!after || !(card || ability || entry.isResolution)) return []
  const events = replayEntryToActionResponse(entry, before ?? after, after).steps.map(({ event }) => event)
  if (entry.isResolution) return events
  const kind = card ? 'PlayCard' : entry.kind === 'usePotion' ? 'UsePotion' : 'UseCharacterSkill'
  if (events.some(event => event.kind === kind)) return events
  const mark: BattleEventDto = {
    kind, order: -1, casterInstanceId: actorInstanceId, targetInstanceId: null, amount: null, cardId: card?.definitionId ?? ability?.definitionId ?? null,
    note: null, blockedAmount: null, hitIndex: null, card,
  }
  return [mark, ...events]
}

// ---------------------------------------------------------------- 1 ターン分を書きとめる

const pilesOf = (state: BattleStateDto): BattleCardInstanceDto[] =>
  [state, ...state.participants ?? []].flatMap(({ hand, drawPile, discardPile, exhaustPile }) => [...hand, ...drawPile, ...discardPile, ...exhaustPile])

/** 今のターンの出来事を書きとめておき、ターンが解決したら記録にする。いつも 1 ターン分しか持たない。 */
export class Diary {
  /** 今書いているターン。 */
  turn = 0
  private opening: BattleEventDto[] = []
  private events: BattleEventDto[] = []
  private cast: Record<string, Cast> = {}
  private upgraded = new Set<string>()
  private gap: Gap | null = null
  /** 記録済みの帯電履歴の通し番号（chargeEvents の差分を取るため）。 */
  private chargeSequence = -1

  /** 新しいターン（か、戦いの始まり・途中からの続き）を書き始める。 */
  begin(state: BattleStateDto, gap: Gap | null = null, opening: readonly BattleEventDto[] = []) {
    this.turn = state.turn
    this.opening = [...opening]
    this.events = []
    this.cast = {}
    this.upgraded = new Set()
    this.gap = gap
    this.chargeSequence = chargeSequenceOf(state)
    this.meet(state)
  }

  write(events: readonly BattleEventDto[], ...states: readonly BattleStateDto[]) {
    this.events.push(...events)
    // 帯電の増減は出来事で届かないので、状態の履歴の差分を表示だけの出来事にして足す（既に入っている時は二重にしない）。
    const already = events.some(event => event.kind.startsWith('Charge'))
    for (const state of states) {
      if (!already) {
        const before = { ...state, chargeEvents: (state.chargeEvents ?? []).filter(one => one.sequence <= this.chargeSequence) }
        this.events.push(...chargeEventsBetween(before, state))
      }
      this.chargeSequence = Math.max(this.chargeSequence, chargeSequenceOf(state))
      this.meet(state)
    }
  }

  /** ターンが解決した。after は、次のターンの始まり。 */
  settle(after: BattleStateDto): TurnRecord {
    const { turn, cast, upgraded, gap } = this
    const record: TurnRecord = { turn, ...arrange(this.events, this.opening), cast, upgraded, gap }
    this.begin(after)
    return record
  }

  /** 通信が途切れて、届かなかった出来事がある。ターンごと飛んだ時は false（前のターンの記録は無い）。 */
  lose(state: BattleStateDto): boolean {
    if (state.turn !== this.turn) {
      this.begin(state)
      return false
    }
    this.gap ??= 'network'
    this.meet(state)
    return true
  }

  private meet(state: BattleStateDto) {
    for (const actor of [...state.allies, ...state.enemies]) {
      const seat = state.participants?.find(participant => participant.actorInstanceId === actor.instanceId)
      this.cast[actor.instanceId] = { actor, characterId: seat?.characterId ?? this.cast[actor.instanceId]?.characterId ?? null }
    }
    for (const card of pilesOf(state)) if (card.isUpgraded) this.upgraded.add(card.instanceId)
  }
}

// ---------------------------------------------------------------- 見たい所だけにする

/** all = 全部、gauge = ゲージ、ほかは、その人の HP・ブロック・状態。 */
export type Topic = 'all' | 'gauge' | { actorId: string }

function trim<T extends Link>(link: T, keep: (effect: Effect) => boolean): T[] {
  const effects = link.effects.flatMap(effect => {
    const links = effect.links.flatMap(next => trim(next, keep))
    return keep(effect) || links.length > 0 ? [{ ...effect, links }] : []
  })
  return effects.length > 0 ? [{ ...link, effects }] : []
}

/** その話に関わる所だけを、元までの道を付けたまま残す。heroId = 操作している主人公（ゲージは、その人の分だけ）。 */
export function about({ chains, strays }: Written, topic: Topic, heroId?: string): Written {
  if (topic === 'all') return { chains, strays }
  const keep = ({ what, targetId }: Effect) => topic === 'gauge'
    ? what.kind === 'gauge' && (heroId === undefined || targetId === heroId) : what.kind !== 'gauge' && targetId === topic.actorId
  return { chains: chains.flatMap(chain => trim(chain, keep)), strays: strays.filter(({ effect }) => keep(effect)) }
}

/** 記録の中の、すべての「起きた事」（枝の先まで）。 */
export function allEffects({ chains, strays }: Written): Effect[] {
  const walk = (link: Link): Effect[] => link.effects.flatMap(effect => [effect, ...effect.links.flatMap(walk)])
  return [...chains.flatMap(walk), ...strays.map(({ effect }) => effect)]
}

/** そのターンの、人ごとの HP の増減。 */
export function hpChanges(record: Written): Record<string, number> {
  const changes: Record<string, number> = {}
  for (const { targetId, what } of allEffects(record)) {
    const delta = what.kind === 'hit' ? -what.lost : what.kind === 'heal' ? what.amount : 0
    if (delta !== 0) changes[targetId] = (changes[targetId] ?? 0) + delta
  }
  return changes
}
