// src/Client/src/v2/battle/playback.ts
// サーバーの返事（起きた事の並び）を、画面で見せる「拍」に分ける。
// ゲームの計算はしない。返事に書かれた増減を、見せる順に画面の状態へ足すだけ（最後は必ずサーバーの最終状態になる）。
// 時計も React も無い純粋関数だけを置く。
import type {
  BattleEventDto, BattleEventStepDto, BattlePileSnapshotDto, BattleReplayCardDto, BattleStateDto, CombatActorDto,
} from '../../api/types'
import {
  baseAnimatedBlock, blockAbsorbedOf, consumeAnimatedBlock, displayAnimatedBlock, gainAnimatedBlock, guardResultOf, readAttackAnimationHit,
  type AnimatedBlockState, type GuardResult,
} from '../../screens/battleScreen/attackAnimation'
import { statusAudioCue } from '../../screens/battleScreen/battleAudioCues'
import { chargeEventsBetween, isLightning } from '../../screens/battleScreen/chargeEvents'
import { findCaster, isHeroActor, skillKindOf, skillNameOf, type SkillKind } from '../../screens/battleScreen/skillCaster'
import { resolveFeedbackStatusId } from '../../screens/battleScreen/statusFeedback'
import { parseAddCardNote, type CardSpawnPile } from '../../screens/battleScreen/cardSpawnPlan'
import { STATUS_DEFS } from '../../components/CardDesc'
import type { KvCue } from '../audio/cues'
import { heroCount, heroOf } from './battleModel'
import { guardFloats } from './guard'
import { echoStep, type EchoStep } from './keeps'

// ---------------------------------------------------------------- 画面の状態の変化

export type Change =
  | { kind: 'hp'; actorId: string; delta: number }
  | { kind: 'gainBlock'; actorId: string; amount: number; settled?: boolean }
  | { kind: 'nextAttackUsed'; actorId: string }
  | { kind: 'reserveUsed'; actorId:string; amount:number }
  | { kind: 'preserveBlock'; actorId:string }
  | { kind: 'spendBlock'; actorId: string; amount: number }
  | { kind: 'status'; actorId: string; statusId: string; delta: number; removed: boolean }
  | { kind: 'phase'; actorId: string; phase: 'none' | 'calm' | 'motion' }
  /** 帯電の増減（状態ではないので、statuses には入れない）。 */
  | { kind: 'charge'; actorId: string; delta: number }
  /** 頭上の予告を、最終状態の物に替える（予約が増えた時）。 */
  | { kind: 'intent'; actorId: string }
  /** 頭上の予告を消す（その行動を始めた時）。 */
  | { kind: 'clearIntent'; actorId: string }
  | { kind: 'summon'; actorId: string }
  /** ownerId = ゲージの持ち主（書いていなければ、操作している主人公）。 */
  | { kind: 'gauge'; ownerId: string | null; delta: number }
  | { kind: 'piles'; piles: BattlePileSnapshotDto }
  /** 終撃が攻撃を保存した（残光が再実行する攻撃の記録）。 */
  | { kind: 'record' }
  /** 新しいターン: キャラの HP・状態のほかを、すべて最終状態にする（手札・エナジー・敵の予告など）。 */
  | { kind: 'turn' }

const PHASES = ['none', 'calm', 'motion'] as const

function blockStateOf(actor: CombatActorDto): AnimatedBlockState {
  const dexterity = actor.statuses.dexterity ?? 0
  const addCount = actor.blockAddCount ?? 0
  const fixed = actor.blockFixed ?? 0
  return {
    rawSum: actor.blockRawSum ?? Math.max(0, (actor.blockBase ?? actor.blockDisplay) - fixed - addCount * dexterity),
    addCount,
    dexterity,
    fixed,
    phase: actor.phase === 'calm' || actor.phase === 'motion' ? actor.phase : null,
  }
}

function withBlock(actor: CombatActorDto, block: AnimatedBlockState): CombatActorDto {
  return {
    ...actor,
    blockRawSum: block.rawSum,
    blockAddCount: block.addCount,
    blockFixed: block.fixed ?? 0,
    blockDisplay: displayAnimatedBlock(block),
    blockBase: baseAnimatedBlock(block),
  }
}

/** ブロックの表示を、今の守勢・位相で計算し直す。 */
const refreshBlock = (actor: CombatActorDto, before: AnimatedBlockState): CombatActorDto => {
  const now = blockStateOf(actor)
  return withBlock(actor, { ...before, dexterity: now.dexterity, phase: now.phase })
}

function changeActor(actor: CombatActorDto, change: Change, final: BattleStateDto): CombatActorDto {
  switch (change.kind) {
    case 'hp':
      return { ...actor, currentHp: Math.max(0, Math.min(actor.maxHp, actor.currentHp + change.delta)) }
    case 'gainBlock':
      return withBlock(actor, gainAnimatedBlock(blockStateOf(actor), change.amount, change.settled))
    case 'nextAttackUsed':
      return { ...actor, nextAttackBlockLimit: 0 }
    case 'reserveUsed':
      return { ...actor, blockReserve: Math.max(0,(actor.blockReserve??0)-change.amount) }
    case 'preserveBlock':
      return { ...actor, preserveBlockThisTurn:true }
    case 'spendBlock':
      return withBlock(actor, consumeAnimatedBlock(blockStateOf(actor), change.amount))
    case 'status': {
      const statuses = { ...actor.statuses }
      const value = change.removed ? 0 : (statuses[change.statusId] ?? 0) + change.delta
      if (value === 0) delete statuses[change.statusId]
      else statuses[change.statusId] = value
      const known = actor.statusOrder ?? Object.keys(actor.statuses)
      const statusOrder = value !== 0 && !known.includes(change.statusId) ? [...known, change.statusId] : known
      const next = { ...actor, statuses, statusOrder }
      return change.statusId === 'dexterity' ? refreshBlock(next, blockStateOf(actor)) : next
    }
    case 'phase':
      return refreshBlock({ ...actor, phase: change.phase }, blockStateOf(actor))
    case 'charge':
      return { ...actor, charge: Math.max(0, (actor.charge ?? 0) + change.delta) }
    case 'intent':
      return { ...actor, intent: findActor(final, actor.instanceId)?.intent ?? actor.intent }
    case 'clearIntent':
      return { ...actor, intent: null }
    default:
      return actor
  }
}

export function findActor(state: BattleStateDto, actorId: string | null | undefined): CombatActorDto | undefined {
  if (!actorId) return undefined
  return state.allies.find(actor => actor.instanceId === actorId) ?? state.enemies.find(actor => actor.instanceId === actorId)
}

/** 呼ばれたキャラを、最終状態と同じ並びの位置へ加える。 */
function withSummoned(shown: readonly CombatActorDto[], final: readonly CombatActorDto[], actorId: string): CombatActorDto[] {
  const known = new Map(shown.map(actor => [actor.instanceId, actor]))
  if (known.has(actorId)) return [...shown]
  const merged = final.filter(actor => known.has(actor.instanceId) || actor.instanceId === actorId)
    .map(actor => known.get(actor.instanceId) ?? actor)
  return [...merged, ...shown.filter(actor => !final.some(other => other.instanceId === actor.instanceId))]
}

const primaryActorId = (state: BattleStateDto): string | undefined => heroOf(state)?.instanceId

export function applyChange(state: BattleStateDto, change: Change, final: BattleStateDto): BattleStateDto {
  switch (change.kind) {
    case 'gauge':
      // 画面のゲージは、操作している主人公の物。ほかの人（もう 1 人の主人公・呼んだ仲間）の増減は足さない。
      if (change.ownerId !== null && change.ownerId !== primaryActorId(state)) return state
      return { ...state, comboGauge: Math.max(0, Math.min(10, state.comboGauge + change.delta)) }
    case 'record':
      return final.finisherRecord?.savedByFinisher ? { ...state, finisherRecord: final.finisherRecord } : state
    case 'piles': {
      const { ownerInstanceId, ...piles } = change.piles
      return {
        ...state,
        ...(ownerInstanceId === primaryActorId(state) ? piles : {}),
        participants: state.participants?.map(participant =>
          participant.actorInstanceId === ownerInstanceId ? { ...participant, ...piles } : participant),
      }
    }
    case 'summon':
      return {
        ...state,
        allies: withSummoned(state.allies, final.allies, final.allies.some(a => a.instanceId === change.actorId) ? change.actorId : ''),
        enemies: withSummoned(state.enemies, final.enemies, final.enemies.some(a => a.instanceId === change.actorId) ? change.actorId : ''),
      }
    case 'turn': {
      // ブロックと予告は、この時点で次のターンの物になる。HP と状態は、続く拍（毒・再生など）で動かす。
      const settle = (actor: CombatActorDto) => {
        const next = findActor(final, actor.instanceId)
        return next ? {
          ...actor, intent: next.intent, blockDisplay: next.blockDisplay, blockBase: next.blockBase, blockFixed: next.blockFixed,
          blockAddCount: next.blockAddCount, blockRawSum: next.blockRawSum,
          justGuardCount: next.justGuardCount, blockReserve:next.blockReserve, preserveBlockThisTurn:next.preserveBlockThisTurn,
          nextAttackBlockLimit: next.nextAttackBlockLimit,
        } : actor
      }
      return { ...final, allies: state.allies.map(settle), enemies: state.enemies.map(settle) }
    }
    default: {
      const map = (actor: CombatActorDto) => actor.instanceId === change.actorId ? changeActor(actor, change, final) : actor
      return { ...state, allies: state.allies.map(map), enemies: state.enemies.map(map) }
    }
  }
}

export const applyChanges = (state: BattleStateDto, changes: readonly Change[], final: BattleStateDto): BattleStateDto =>
  changes.reduce((current, change) => applyChange(current, change, final), state)

/**
 * 自分の命令（カードを使うなど）の返事を流し始める時の状態。手札・エナジー・コンボはすぐ最終の物にして、
 * キャラの HP・ブロック・状態と、ゲージ・保存した攻撃だけを拍で動かす。
 */
export function commandBaseline(shown: BattleStateDto, final: BattleStateDto): BattleStateDto {
  const known = new Set([...shown.allies, ...shown.enemies].map(actor => actor.instanceId))
  const keep = (actors: readonly CombatActorDto[]) => actors.filter(actor => known.has(actor.instanceId))
    .map(actor => findActor(shown, actor.instanceId) ?? actor)
  return { ...final, allies: keep(final.allies), enemies: keep(final.enemies), comboGauge: shown.comboGauge, finisherRecord: shown.finisherRecord }
}

// ---------------------------------------------------------------- 拍

/** guard = アタックをブロックで全部防いだ（GUARD）、justGuard = ちょうど同じ量のブロックで防いだ（JUST GUARD と、増えたゲージ）。 */
export type FloatTone = 'damage' | 'poison' | 'burn' | 'block' | 'guard' | 'justGuard' | 'heal' | 'buff' | 'debuff' | 'attack' | 'fail' | 'trait' | 'charge'
export type FloatSpec = { actorId: string; tone: FloatTone; text: string; statusId?: string }

/**
 * blocked = ブロックが止めた量（結界の光と、受けの構えに使う。表示のブロックから引く量は、変化の spendBlock が持つ）。
 * cover = かばう・護衛で、代わりに払った分。just = ジャストガードで防いだ（エンジンの blockImpact.kind）。
 */
export type BeatHit = { actorId: string; damage: number; blocked: number; cover?: boolean; just?: boolean }
/** brandish = アタックのカードを使った時の、武器を構える動き（攻撃そのものは、ターンの終わりに飛ぶ）。 */
export type CasterMotion = 'attack' | 'brandish' | 'cast' | 'guard'

export type Beat = {
  kind: 'attack' | 'effect' | 'enemyCard' | 'showCard' | 'spawn' | 'skill' | 'potion' | 'banner' | 'legend' | 'quiet'
  /** 拍の長さと、変化・数字を出す瞬間（動き「標準」の時の ms）。 */
  ms: number
  contactMs: number
  casterId?: string
  motion?: CasterMotion
  hits: BeatHit[]
  changes: Change[]
  floats: FloatSpec[]
  /** 拍の始まりに鳴らす音と、当たった瞬間の音。 */
  startCues: KvCue[]
  cues: KvCue[]
  /** 連続する攻撃の何撃目か（音と揺れを変える）。 */
  strike?: number
  heavy?: boolean
  banner?: 'player' | 'enemy'
  skill?: 'tactical' | 'ultimate'
  cardId?: string
  /** 中央に見せるカード（再実行・伏策・登場時行動）。 */
  card?: BattleReplayCardDto
  /** 中央に見せるカードに添える字。 */
  caption?: string
  /** 生まれた札。ids は、手札に加わった札（この拍が終わるまで、手札には出さない）。 */
  spawn?: { cardId: string; pile: CardSpawnPile; amount: number; ids: string[] }
  /** 使ったポーションの種類・バックパックの中の番号・向かう相手。 */
  itemId?: string
  packItem?: number
  aimId?: string
  /** 残光による、もう一度の行動（札を見せる拍と、その後の攻撃）。 */
  echo?: boolean
  /** 残光の札が、この後で最初に当てる相手（分身が先に向かう）。攻撃しない札には無い。 */
  aims?: string[]
  /** 残光の札が、全部で何枚のうちの何枚目か。 */
  step?: EchoStep
  /** この拍の効果を起こしたレリック（上の帯の絵が跳ねて、光が飛ぶ）。 */
  relics?: string[]
  /** 働いた特性の ID。 */
  trait?: string
  /** 回復のもとになった、HP を減らした相手（吸い取った光が、ここから飛ぶ）。 */
  drain?: string[]
  /** 発動した伏策（仕掛けてあった、どの札か）。 */
  sprung?: string
  /** 使った人の頭の上に出す字（敵・呼んだ仲間・ルームのほかの人の、技の名前）。 */
  say?: string
  /** 蓄電で、縁に稲妻が走る札（手札の個体の番号）。 */
  sparks?: string
  /** 落雷が落ちた側（敵への落雷と、味方への落雷は、別の拍にする）。 */
  thunder?: 'Ally' | 'Enemy'
}

const MS = {
  attack: 460, multi: 270, heavy: 560, effect: 240, quick: 150, poison: 420, enemyCard: 560, showCard: 980, spawn: 620,
  tactical: 880, ultimate: 2300, banner: 780, legend: 1080, summon: 420, fail: 460, echo: 760, echoLast: 250, echoAttack: 380, potion: 480, potionFly: 320,
  /** 名乗りを出さない技（敵・呼んだ仲間・ルームのほかの人）の名前を、頭の上に出しておく長さ。 */
  quietSkill: 620,
  /** レリックの光が、上の帯から相手へ着くまでと、次のレリックが動き出すまで（いくつも続く時に、間延びさせない）。 */
  relicFly: 190, relicStep: 280,
  /** 主人公ごとの反応がある特性と、吸い取った光が飛び始めるまで・着くまで。 */
  trait: 240, drainStart: 60, drainFly: 230, drain: 350,
  /** 蓄電 1 つぶん。続くほど短くして、手札が全部蓄電でも、全部で 0.7 秒ほどに収める（数字は、重なって別々に出る）。 */
  charge: 150, chargeLeast: 50, thunder: 460, thunderFall: 120,
} as const

/** 主人公ごとの反応（heroSigns.ts）がある特性の音。 */
const TRAIT_CUE: Readonly<Record<string, KvCue>> = { afterimage_trail: 'seal', severing_scythe: 'shatter', circle_of_applause: 'flip' }
/** 与えたダメージで回復する特性。 */
const DRAINING = 'soul_share'

/** レジェンダリーを使った時に、札を中央に残しておく長さ（名乗りが終わるまで）。 */
export const LEGEND_HOLD_MS = MS.legend + 130

const SCOPE_LABEL: Readonly<Record<string, string>> = { single: '単体予約', random: 'ランダム予約', all: '全体予約' }

function reserveText(scope: string | null | undefined, amount: number): string {
  return `${SCOPE_LABEL[scope?.split(';', 1)[0]?.trim().toLowerCase() ?? ''] ?? '予約'} +${amount}`
}

export function statusFloat(actorId: string, note: string | null | undefined, amount: number, removed: boolean): FloatSpec {
  const id = resolveFeedbackStatusId(note)
  const name = id ? STATUS_DEFS[id]?.name ?? '状態' : '状態'
  const text = removed ? `${name} 解除` : `${name} ${amount < 0 ? `−${-amount}` : `+${amount}`}`
  const bad = !removed && statusAudioCue(id, amount) === 'debuff'
  // 状態が減っただけの時（ターンの終わりの −1 など）は、良し悪しの色を付けない。
  return { actorId, tone: removed || (amount < 0 && id !== 'strength' && id !== 'dexterity') ? 'trait' : bad ? 'debuff' : 'buff', text, statusId: id ?? undefined }
}

function statusCue(note: string | null | undefined, amount: number, removed: boolean): KvCue | null {
  if (removed || amount === 0) return null
  const id = resolveFeedbackStatusId(note)
  if (id === 'poison' && amount > 0) return 'poison'
  if (amount < 0 && id !== 'strength' && id !== 'dexterity') return null
  return statusAudioCue(id, amount)
}

export function parsePhaseNote(note: string | null | undefined): 'none' | 'calm' | 'motion' | null {
  const next = note?.split(':', 1)[0]?.split('->')[1]?.trim()
  return PHASES.find(phase => phase === next) ?? null
}

/** 残光が札をもう一度使う時の拍の長さ。何枚も続く時は、だんだん速くなる。 */
export function echoMs(note: string | null | undefined): number {
  const index = echoStep(note)?.at ?? 1
  return Math.max(MS.echoLast, Math.round(MS.echo * 0.76 ** (index - 1)))
}

/** この出来事を起こしたレリック（レリックが起こした事でなければ null）。由来が書き付けにしか残っていない出来事もある。 */
export const relicOf = (event: BattleEventDto): string | null =>
  /(?:^|;)relic:([^;]+)/.exec(event.note ?? '')?.[1] ?? (event.source?.kind === 'RelicEffect' ? event.source.definitionId : null)

const CONTINGENCY_END: Readonly<Record<string, string>> = { exhaust: '除外へ', draw: '山札へ', hand: '手札へ', discard: '捨札へ' }

const blank = (kind: Beat['kind'], ms: number, contactMs = 0): Beat =>
  ({ kind, ms, contactMs, hits: [], changes: [], floats: [], startCues: [], cues: [] })

/** 戦技・奥義の拍を、画面いっぱいの名乗りの代わりに、使った人の頭の上へ名前を出すだけの拍にする。 */
export const quietSkill = (beat: Beat, say: string | undefined): Beat =>
  ({ ...beat, kind: 'effect', skill: undefined, ms: MS.quietSkill, contactMs: 0, motion: 'cast', startCues: ['skill'], say })

export type BeatContext = {
  before: BattleStateDto
  after: BattleStateDto
  /** カードの種類（小文字）と、レジェンダリーか。使った時の動きに使う。 */
  cardInfo?: (cardId: string) => { type: string; legendary: boolean } | undefined
  /** 呼んだ仲間の戦技・奥義の名前（出来事には ID しか無いので、図鑑から引く）。 */
  skillName?: (definitionId: string, skill: SkillKind) => string | undefined
  /** 前の返事で、残光の途中（カードを選ぶ所）で止まっていた人。 */
  echoing?: string
}

/** 使ったカードの効果が、自分のブロックを含むか（次のカードを使うまでを見る）。 */
function gainsOwnBlock(steps: readonly BattleEventStepDto[], from: number, casterId: string): boolean {
  for (let i = from + 1; i < steps.length; i++) {
    const event = steps[i].event
    if (event.kind === 'PlayCard' || event.kind === 'AttackFire' || event.kind === 'TurnStart') return false
    if (event.kind === 'GainBlock' && event.targetInstanceId === casterId && (event.amount ?? 0) > 0) return true
  }
  return false
}

/** ポーションが向かう相手（この後で、最初に何かが起きる人）。 */
function potionTarget(steps: readonly BattleEventStepDto[], from: number): string | undefined {
  for (let i = from + 1; i < steps.length; i++) {
    const { kind, targetInstanceId } = steps[i].event
    if (kind === 'PlayCard' || kind === 'UsePotion') return undefined
    if (targetInstanceId) return targetInstanceId
  }
  return undefined
}

/** 残光の札が、最初に当てる相手（全体攻撃なら全員）。次の札までに攻撃しなければ、無し。 */
function echoAims(steps: readonly BattleEventStepDto[], from: number, casterId: string | null | undefined): string[] | undefined {
  for (let i = from + 1; i < steps.length; i++) {
    const { kind, casterInstanceId } = steps[i].event
    if (kind === 'ReenactCardEffects' || kind === 'PlayCard' || kind === 'EnemyCardAction' || kind === 'TurnStart') return undefined
    if (kind === 'AttackFire') return casterInstanceId === casterId ? readAttackAnimationHit(steps, i)?.targets.map(target => target.targetId) : undefined
  }
  return undefined
}

export function buildBeats(steps: readonly BattleEventStepDto[], context: BeatContext): Beat[] {
  const { before, after, cardInfo, skillName } = context
  // 帯電の増減は出来事では届かず、状態の chargeEvents に溜まる。前の状態との差分から表示だけの出来事を作って差し込む
  // （chargeEvents.ts。既に出来事で入っている時は、二重にしない）。置く場所は近似: ターンの解決ではターン開始の直後、
  // 自分の行動では札を使った直後、それ以外は最後。敵の放電・刻印は予約時に払い済みなので、ターン開始で見せるのが実態に合う。
  if (!steps.some(step => step.event.kind.startsWith('Charge'))) {
    const made = chargeEventsBetween(before, after)
    if (made.length > 0) {
      const at = steps.findIndex(step => step.event.kind === 'TurnStart' || step.event.kind === 'ResolutionStarted')
      const played = steps.map(step => step.event.kind).lastIndexOf('PlayCard')
      const cut = at >= 0 ? at + 1 : played >= 0 ? played + 1 : steps.length
      steps = [...steps.slice(0, cut),
        ...made.map(event => ({ event, snapshotAfter: after })), ...steps.slice(cut)]
    }
  }
  const beats: Beat[] = []
  const isEnemy = (id: string | null | undefined) => !!id
    && (before.enemies.some(actor => actor.instanceId === id) || after.enemies.some(actor => actor.instanceId === id))
  const resolving = steps.some(step => step.event.kind === 'TurnStart' || step.event.kind === 'ResolutionStarted' || step.event.kind === 'EndTurn')
  let enemyBannerShown = !resolving
  let turned = false
  let previousAttacker: string | undefined
  let strike = 0
  /** 残光で動いている人（その人の、この後の攻撃は残光の攻撃）。 */
  let echoing = context.echoing
  /** 続けて起きた蓄電の数（拍をだんだん短くする）。 */
  let charged = 0
  /** 最後の一撃で HP が減った相手と、今、その分を吸い取って回復している相手。 */
  let wounded: string[] = []
  let drain: string[] | undefined

  const push = (beat: Beat) => { beats.push(beat); return beat }
  /** 直前の拍と同じ人・同じ種類の効果は、1 つの拍で同時に見せる（同じ対象へ重なる時は分ける）。 */
  const effect = (event: BattleEventDto, targetId: string, ms: number = MS.effect): Beat => {
    const last = beats.at(-1)
    // レリックが起こした効果と、吸い取った回復は、光が着いてから起きる。ほかの物の効果とは混ぜない。
    const relic = relicOf(event)
    const length = relic ? Math.max(ms, MS.relicStep) : drain ? MS.drain : ms
    if (last?.kind === 'effect' && last.casterId === (event.casterInstanceId ?? undefined) && last.ms === length
      && last.relics?.[0] === (relic ?? undefined) && last.drain === drain
      && last.floats.every(float => float.actorId !== targetId) && last.floats.length > 0) return last
    const beat = push(blank('effect', length, relic ? MS.relicFly : drain ? MS.drainFly : 0))
    beat.casterId = event.casterInstanceId ?? undefined
    if (relic) beat.relics = [relic]
    if (drain) beat.drain = drain
    return beat
  }
  /** 落雷: 同じ側の全員へ、同時に落ちる。敵への分が見終わってから、味方へ落ちる。 */
  const thunder = (targetId: string): Beat => {
    const side = isEnemy(targetId) ? 'Enemy' : 'Ally'
    const last = beats.at(-1)
    if (last?.thunder === side && last.hits.every(hit => hit.actorId !== targetId)) return last
    return push({ ...blank('effect', MS.thunder, MS.thunderFall), thunder: side, startCues: ['shatter'] })
  }
  const addCue = (beat: Beat, cue: KvCue | null) => { if (cue && !beat.cues.includes(cue)) beat.cues.push(cue) }
  const addRelic = (beat: Beat, relicId: string) => { beat.relics = [...beat.relics ?? [], relicId] }
  const mine = heroOf(after)?.instanceId
  /** ほかの味方（もう 1 人の主人公・呼んだ仲間）が自分の札やエナジーを動かしただけの出来事は、操作している人の手元には見せない。 */
  const foreign = (id: string | null | undefined) => !!id && id !== mine && after.allies.some(actor => actor.instanceId === id)
  /** 主人公が何人もいる時の「カードを加える」には、誰に加えたかが書かれていない。操作している人の札に増えた時だけ見せる。 */
  const joined = (cardId: string): boolean => {
    const known = new Set([...before.hand, ...before.drawPile, ...before.discardPile, ...before.exhaustPile].map(card => card.instanceId))
    return [...after.hand, ...after.drawPile, ...after.discardPile, ...after.exhaustPile].some(card => card.cardDefinitionId === cardId && !known.has(card.instanceId))
  }
  const together = heroCount(after) > 1
  const claimed = new Set(before.hand.map(card => card.instanceId))
  /** 「手札に加える」で生まれた札が、この後の手札のどれか。どの山にも無かった札を先に、無ければ山札から探し出された札。 */
  const claim = (cardId: string, amount: number): string[] => {
    const known = new Set([...before.drawPile, ...before.discardPile, ...before.exhaustPile].map(card => card.instanceId))
    const fresh = after.hand.filter(card => card.cardDefinitionId === cardId && !claimed.has(card.instanceId))
    const ids = [...fresh.filter(card => !known.has(card.instanceId)), ...resolving ? [] : fresh.filter(card => known.has(card.instanceId))]
      .slice(0, amount).map(card => card.instanceId)
    ids.forEach(id => claimed.add(id))
    return ids
  }

  for (let i = 0; i < steps.length; i++) {
    const { event } = steps[i]
    const from = beats.length
    const target = event.targetInstanceId ?? event.casterInstanceId ?? undefined
    const amount = event.amount ?? 0
    if (event.kind !== 'Heal') drain = undefined
    if (event.kind !== 'ChargeGained' && event.kind !== 'Draw') charged = 0

    if (!enemyBannerShown && (event.kind === 'EnemyCardAction' || event.kind === 'AttackFire') && isEnemy(event.casterInstanceId)) {
      enemyBannerShown = true
      push({ ...blank('banner', MS.banner), banner: 'enemy', startCues: ['turn'] })
    }

    if (event.kind === 'AttackFire') {
      const hit = readAttackAnimationHit(steps, i)
      if (!hit) continue
      strike = previousAttacker === hit.casterId ? strike + 1 : 0
      previousAttacker = hit.casterId
      const total = hit.targets.reduce((sum, t) => sum + t.damage, 0)
      wounded = hit.targets.filter(t => t.damage > 0).map(t => t.targetId)
      const heavy = hit.targets.some(t => t.damage >= 18 || t.damage >= (findActor(before, t.targetId)?.maxHp ?? Infinity) * 0.3)
      // 防いだ音は、ブロックが止めた時に鳴らす（消費しない時も、止めている）。
      const blocked = hit.targets.some(t => blockAbsorbedOf(t) > 0)
      if (echoing !== hit.casterId) echoing = undefined
      const echo = echoing !== undefined
      const ms = heavy ? MS.heavy : strike > 0 ? MS.multi : echo ? MS.echoAttack : MS.attack
      const beat = push({ ...blank('attack', ms, Math.round(ms * 0.42)), casterId: hit.casterId, motion: 'attack', strike, heavy, ...(echo ? { echo } : {}) })
      beat.startCues.push('swing')
      if (hit.casterId) beat.changes.push({ kind: 'clearIntent', actorId: hit.casterId })
      // ヒットの中で増減したゲージは、当たった瞬間に動かす（新しいターンに入った後は、「turn」の変化で最終の値になっている）。
      if (!turned) for (const change of hit.gaugeChanges) beat.changes.push({ kind: 'gauge', ownerId: change.ownerId, delta: change.delta })
      // 防いだ時の字（GUARD / JUST GUARD）は、エンジンの判定（blockImpact.kind）のとおりに出す。同じ一撃の中では 1 人に 1 回で、
      // 自分への分と、かばって払った分の両方で防いだ時は、強い方（ジャストガード）を出す。
      const guardWords = new Map<string, GuardResult>()
      for (const t of hit.targets) {
        const result = guardResultOf(t)
        if (result && guardWords.get(t.targetId) !== 'JustGuard') guardWords.set(t.targetId, result)
      }
      /** ジャストガードで増えた、その人のゲージ（満タン・停滞で増えなかった時は 0。JUST GUARD の字だけを出す）。 */
      const justGauge = (id: string) => hit.gaugeChanges.reduce((sum, change) =>
        change.ownerId === id && change.sourceKind === 'JustGuard' ? sum + Math.max(0, change.delta) : sum, 0)
      for (const t of hit.targets) {
        const result = guardResultOf(t)
        const just = result === 'JustGuard'
        beat.hits.push({ actorId: t.targetId, damage: t.damage, blocked: blockAbsorbedOf(t), cover: t.coverPayment, ...(just ? { just } : {}) })
        if (t.supplementalBlock) {
          beat.changes.push({ kind: 'gainBlock', actorId: t.targetId, amount: t.supplementalBlock, settled: true })
          beat.floats.push({ actorId: t.targetId, tone: 'block', text: `盾 +${t.supplementalBlock}` })
        }
        // 表示のブロックから引くのは、実際に消費した分だけ（ブロックを消費しない時は、止めていても減らさない）。
        if (t.blockConsumed > 0) {
          beat.changes.push({ kind: 'spendBlock', actorId: t.targetId, amount: t.blockConsumed })
          beat.floats.push({ actorId: t.targetId, tone: 'block', text: `盾 −${t.blockConsumed}` })
        }
        if (t.damage > 0) {
          beat.changes.push({ kind: 'hp', actorId: t.targetId, delta: -t.damage })
          beat.floats.push({ actorId: t.targetId, tone: 'damage', text: String(t.damage) })
        } else if (result) {
          const word = guardWords.get(t.targetId)
          if (word) {
            guardWords.delete(t.targetId)
            beat.floats.push(...guardFloats(t.targetId, word === 'JustGuard', justGauge(t.targetId)))
          }
        } else if (!t.coverPayment && t.blockConsumed <= 0) {
          beat.floats.push({ actorId: t.targetId, tone: 'guard', text: '0' })
        }
      }
      if (total > 0) addCue(beat, heavy ? 'hitHeavy' : 'hit')
      if (blocked) addCue(beat, 'blocked')
      // ジャストガード: 防いだ音に、ゲージが増える音を重ねる（ゲージが満タンで増えなかった時も、ジャストガードの合図として鳴らす）。
      if (beat.hits.some(target => target.just)) addCue(beat, 'energy')
      for (const notice of hit.classTraits) {
        beat.floats.push({ actorId: notice.actorId, tone: 'trait', text: notice.text.split('\n')[0] })
      }
      for (const change of hit.stateChanges) {
        if (change.hpDelta !== 0) {
          beat.changes.push({ kind: 'hp', actorId: change.targetId, delta: change.hpDelta })
          beat.floats.push({ actorId: change.targetId, tone: change.hpDelta > 0 ? 'heal' : 'damage', text: change.hpDelta > 0 ? `+${change.hpDelta}` : String(-change.hpDelta) })
          addCue(beat, change.hpDelta > 0 ? 'heal' : 'hit')
        }
        if (change.gainsBlock) {
          beat.changes.push({ kind: 'gainBlock', actorId: change.targetId, amount: change.blockDelta })
          if (change.blockDelta > 0) beat.floats.push({ actorId: change.targetId, tone: 'block', text: `盾 +${change.blockDelta}` })
        } else if (change.consumesBlock) {
          const spent = Math.max(0, -change.blockDelta)
          beat.changes.push({ kind: 'spendBlock', actorId: change.targetId, amount: spent })
          if (spent > 0) beat.floats.push({ actorId: change.targetId, tone: 'block', text: `盾 −${spent}` })
        }
        if (change.statusId) {
          const id = resolveFeedbackStatusId(change.statusId)
          if (id) beat.changes.push({ kind: 'status', actorId: change.targetId, statusId: id, delta: change.statusDelta ?? 0, removed: change.statusRemoved === true })
          beat.floats.push(statusFloat(change.targetId, change.statusId, change.statusDelta ?? 0, change.statusRemoved === true))
          addCue(beat, statusCue(change.statusId, change.statusDelta ?? 0, change.statusRemoved === true))
        }
        if ((change.attackGainAmount ?? 0) > 0) {
          beat.floats.push({ actorId: change.targetId, tone: 'attack', text: reserveText(change.attackGainScope, change.attackGainAmount ?? 0) })
        }
      }
      for (const other of steps.slice(i, hit.nextStepIndex)) {
        const {kind,note,casterInstanceId,targetInstanceId,amount}=other.event
        // 補充が不要でも、本人への最初の正のアタックで枠を使い切る。
        if (kind === 'AttackFire' && (amount ?? 0) > 0 && targetInstanceId
          && (other.event.damageType == null || other.event.damageType === 'Attack')
          && findActor(before, targetInstanceId)?.nextAttackBlockLimit)
          beat.changes.push({ kind: 'nextAttackUsed', actorId: targetInstanceId })
        if(kind==='GainBlock' && note==='blockReserve' && targetInstanceId)
          beat.changes.push({kind:'reserveUsed',actorId:targetInstanceId,amount:amount??0})
        if(kind==='CharacterTraitTriggered' && note==='return_stance' && casterInstanceId)
          beat.changes.push({kind:'preserveBlock',actorId:casterInstanceId})
        const relic = relicOf(other.event)
        if (relic && !beat.relics?.includes(relic)) addRelic(beat, relic)
      }
      i = hit.nextStepIndex - 1
      continue
    }
    if (event.kind !== 'ActorDeath') previousAttacker = undefined

    if (event.piles) {
      const beat = push(blank('quiet', event.kind === 'HandDiscarded' ? MS.effect : MS.quick))
      beat.changes.push({ kind: 'piles', piles: event.piles })
      if (event.kind === 'HandDiscarded') {
        beat.startCues.push('draw')
        continue
      }
    }

    switch (event.kind) {
      case 'TurnStart': {
        turned = true
        push({ ...blank('banner', MS.banner), banner: 'player', startCues: ['turn'], cues: ['draw'], changes: [{ kind: 'turn' }] })
        break
      }
      case 'ResolutionStarted':
        push({ ...blank('quiet', MS.quick), startCues: ['seal'] })
        break
      case 'PlayCard': {
        const info = event.cardId ? cardInfo?.(event.cardId) : undefined
        if (info?.legendary && event.cardId) {
          push({ ...blank('legend', MS.legend), cardId: event.cardId, casterId: event.casterInstanceId ?? undefined, startCues: ['reveal3'] })
        }
        const caster = event.casterInstanceId ?? undefined
        echoing = undefined
        // 静のキャラは、アタックのほかのカードを使っても構えを崩さない（v1 と同じ）。
        if (caster && info && (info.type === 'attack' || findActor(before, caster)?.phase !== 'calm')) {
          push(info.type === 'attack'
            ? { ...blank('quiet', MS.quick), casterId: caster, motion: 'brandish', startCues: ['brandish'] }
            : { ...blank('quiet', MS.quick), casterId: caster, motion: gainsOwnBlock(steps, i, caster) ? 'guard' : 'cast' })
        }
        break
      }
      case 'EnemyCardAction': {
        const beat = push({ ...blank('enemyCard', MS.enemyCard), casterId: event.casterInstanceId ?? undefined, cardId: event.cardId ?? undefined, startCues: ['reveal0'] })
        if (event.casterInstanceId) beat.changes.push({ kind: 'clearIntent', actorId: event.casterInstanceId })
        break
      }
      case 'ReenactCardEffects':
      case 'OpeningAction': {
        const echo = event.kind === 'ReenactCardEffects' && /afterimage|残光/i.test(event.note ?? '')
        if (echo) echoing = event.casterInstanceId ?? undefined
        if (event.card) {
          push({
            ...blank('showCard', echo ? echoMs(event.note) : MS.showCard), casterId: event.casterInstanceId ?? undefined, card: event.card,
            caption: event.kind === 'OpeningAction' ? '登場時行動' : echo ? '残光' : '再実行',
            startCues: [echo ? 'echo' : 'reveal1'], ...(echo ? { echo, aims: echoAims(steps, i, event.casterInstanceId), step: echoStep(event.note) ?? undefined } : {}),
          })
        }
        break
      }
      case 'ContingencyTriggered':
        if (event.card) {
          push({ ...blank('showCard', MS.showCard), casterId: event.casterInstanceId ?? undefined, card: event.card, caption: '伏策 発動', startCues: ['reveal2'], sprung: event.card.cardInstanceId })
        }
        break
      case 'ContingencyResolved':
        if (event.card && event.note && CONTINGENCY_END[event.note]) push({ ...blank('quiet', MS.quick), startCues: ['draw'] })
        break
      case 'ContingencyArmed':
        push({ ...blank('quiet', MS.quick), casterId: event.casterInstanceId ?? undefined, motion: 'cast', startCues: ['seal'] })
        break
      case 'UseCharacterSkill': {
        const skill = skillKindOf(event)
        const caster = findCaster(event.casterInstanceId, before, after)
        const named: Beat = { ...blank('skill', MS[skill]), skill, casterId: event.casterInstanceId ?? undefined, startCues: skill === 'ultimate' ? ['ultimate'] : ['cutin', 'skill'] }
        // 画面いっぱいの名乗りは、主人公の技だけ。敵・呼んだ仲間の技は、本人の頭の上に名前を出す。
        push(isHeroActor(caster) ? named : quietSkill(named, skillNameOf(event, caster, caster && skillName?.(caster.definitionId, skill))))
        break
      }
      case 'UsePotion':
        push({ ...blank('potion', MS.potion, MS.potionFly), casterId: event.casterInstanceId ?? undefined, itemId: event.cardId ?? undefined, packItem: amount || undefined, aimId: potionTarget(steps, i) ?? event.casterInstanceId ?? undefined, startCues: ['reveal1'] })
        break
      case 'PoisonTick':
      case 'DealDamage': {
        if (!target) break
        const loss = Math.max(0, event.actualHpLoss ?? amount)
        // 表示の盾から引くのは実際に消費した分（反射もブロックで防げる。2026-12-29〜）。
        const blocked = Math.max(0, event.blockImpact?.consumed ?? event.blockedAmount ?? 0)
        const poison = event.kind === 'PoisonTick' || event.damageType === 'Poison'
        const burn = event.note === 'burn'
        const bolt = isLightning(event)
        const beat = bolt ? thunder(target) : effect(event, target, poison || burn ? MS.poison : MS.effect)
        beat.hits.push({ actorId: target, damage: loss, blocked })
        if (loss > 0) {
          beat.changes.push({ kind: 'hp', actorId: target, delta: -loss })
          beat.floats.push({ actorId: target, tone: poison ? 'poison' : burn ? 'burn' : 'damage', text: String(loss) })
          addCue(beat, poison ? 'poison' : 'hit')
        }
        if (blocked > 0) {
          if (event.damageType === 'Attack' || event.damageType === 'Reflected' || bolt) beat.changes.push({ kind: 'spendBlock', actorId: target, amount: blocked })
          beat.floats.push({ actorId: target, tone: 'block', text: `盾 −${blocked}` })
          addCue(beat, 'blocked')
        }
        if (loss === 0 && blocked === 0) beat.floats.push({ actorId: target, tone: 'guard', text: '0' })
        break
      }
      case 'Heal': {
        if (!target || amount <= 0) break
        const beat = effect(event, target)
        beat.changes.push({ kind: 'hp', actorId: target, delta: amount })
        beat.floats.push({ actorId: target, tone: 'heal', text: `+${amount}` })
        addCue(beat, 'heal')
        break
      }
      case 'GainBlock': {
        if (!target) break
        const beat = effect(event, target)
        // 新しいターンに入った後のブロックは、「turn」の変化で最終の値になっている。
        if (!turned) beat.changes.push({ kind: 'gainBlock', actorId: target, amount })
        if (amount > 0) {
          beat.floats.push({ actorId: target, tone: 'block', text: `盾 +${amount}` })
          addCue(beat, 'block')
        }
        break
      }
      case 'BlockSpent':
        if (target && !turned) push({ ...blank('quiet', 0), changes: [{ kind: 'spendBlock', actorId: target, amount }] })
        break
      case 'GainAttack': {
        const owner = event.casterInstanceId ?? target
        if (!owner || amount <= 0) break
        const beat = effect(event, owner)
        beat.changes.push({ kind: 'intent', actorId: owner })
        beat.floats.push({ actorId: owner, tone: 'attack', text: reserveText(event.note, amount) })
        break
      }
      case 'ApplyStatus':
      case 'RemoveStatus': {
        if (!target || !event.note) break
        const removed = event.kind === 'RemoveStatus'
        const id = resolveFeedbackStatusId(event.note)
        const beat = effect(event, target)
        if (id) beat.changes.push({ kind: 'status', actorId: target, statusId: id, delta: amount, removed })
        beat.floats.push(statusFloat(target, event.note, amount, removed))
        addCue(beat, statusCue(event.note, amount, removed))
        break
      }
      case 'ChargeGained': {
        if (!target || amount <= 0) break
        // 場（雷雨）の分は、全員に同時に付く。札の蓄電は 1 つずつ（刻印の分も、元の分と別に「+1」と出す。まとめて「+2」にしない）。
        const field = event.source?.kind === 'Field'
        const first = charged === 0
        const beat = field ? effect(event, target, MS.effect)
          : push({ ...blank('effect', Math.max(MS.chargeLeast, MS.charge - 20 * charged++)), casterId: event.casterInstanceId ?? target, sparks: event.source?.instanceId ?? undefined })
        beat.changes.push({ kind: 'charge', actorId: target, delta: amount })
        beat.floats.push({ actorId: target, tone: 'charge', text: `+${amount}` })
        // 続けて増える時は、最初の 1 つだけ鳴らす。
        if (first) addCue(beat, 'energy')
        break
      }
      case 'ChargeSpent': {
        // 足りずに不発だった放電（amount = 0）は、戦場には何も出さない。記録にだけ残す（chronicle.ts）。
        if (!target || amount <= 0) break
        const beat = effect(event, target, MS.quick)
        beat.changes.push({ kind: 'charge', actorId: target, delta: -amount })
        beat.floats.push({ actorId: target, tone: 'charge', text: `−${amount}` })
        break
      }
      case 'ChargeEngraved': {
        const owner = event.casterInstanceId ?? target
        if (!owner || amount <= 0) break
        const beat = effect(event, owner)
        beat.floats.push({ actorId: owner, tone: 'charge', text: `蓄電を刻印 ×${amount}` })
        addCue(beat, 'seal')
        break
      }
      case 'PhaseChanged': {
        const phase = parsePhaseNote(event.note)
        if (!target || !phase) break
        const beat = effect(event, target)
        beat.changes.push({ kind: 'phase', actorId: target, phase })
        // 位相に入った時は、字を出さない（水面の輪か炎が足元に立ち、そのまま残る）。
        if (phase === 'none') beat.floats.push({ actorId: target, tone: 'trait', text: '位相 解除' })
        addCue(beat, 'seal')
        break
      }
      case 'ActionFailed':
        if (event.casterInstanceId) {
          push({ ...blank('effect', MS.fail), casterId: event.casterInstanceId, floats: [{ actorId: event.casterInstanceId, tone: 'fail', text: '失敗！' }], cues: ['error'] })
        }
        break
      case 'CharacterTraitTriggered': {
        // 吸い取る特性は、すぐ後の回復の光が主役なので、間を置かない。
        if (event.note === DRAINING && wounded.length > 0) drain = wounded
        if (event.casterInstanceId) {
          const cue = TRAIT_CUE[event.note ?? '']
          push({
            ...blank('effect', drain ? MS.drainStart : cue ? MS.trait : MS.quick), casterId: event.casterInstanceId, trait: event.note ?? undefined,
            floats: [{ actorId: event.casterInstanceId, tone: 'trait', text: '特性' }], cues: cue ? [cue] : [], changes: [{ kind: 'record' }],
          })
        }
        break
      }
      case 'SacrificePaid':
        if (event.casterInstanceId) {
          push({ ...blank('effect', MS.quick), casterId: event.casterInstanceId, floats: [{ actorId: event.casterInstanceId, tone: 'debuff', text: '代償' }], cues: ['remove'] })
        }
        break
      case 'ComboReset':
        if (event.casterInstanceId) {
          push({ ...blank('effect', MS.quick), casterId: event.casterInstanceId, floats: [{ actorId: event.casterInstanceId, tone: 'debuff', text: '断絶' }], cues: ['debuff'] })
        }
        break
      case 'ComboGaugeChanged': {
        const beat = push({ ...blank('quiet', 0), changes: turned ? [] : [{ kind: 'gauge', ownerId: target ?? null, delta: amount }] })
        if (amount < 0 && event.note?.includes(';drained') && target) {
          beat.floats.push({ actorId: target, tone: 'debuff', text: `ゲージ −${-amount}` })
        }
        break
      }
      case 'Summon': {
        const id = event.targetInstanceId ?? event.casterInstanceId
        const summoned = id && !findActor(before, id) ? id
          : [...after.allies, ...after.enemies].find(actor => !findActor(before, actor.instanceId))?.instanceId
        if (summoned) push({ ...blank('effect', MS.summon), casterId: event.casterInstanceId ?? undefined, changes: [{ kind: 'summon', actorId: summoned }], cues: ['summon'] })
        break
      }
      case 'AddCard': {
        const parsed = parseAddCardNote(event.note)
        if (parsed && amount > 0 && (event.casterInstanceId === mine || (together ? joined(parsed.cardId) : !foreign(event.casterInstanceId)))) {
          push({ ...blank('spawn', MS.spawn), spawn: { ...parsed, amount, ids: parsed.pile === 'hand' ? claim(parsed.cardId, amount) : [] }, startCues: ['reveal0'] })
        }
        break
      }
      case 'GainEnergy':
      case 'GainMaxEnergy':
        if (amount > 0 && !foreign(event.casterInstanceId)) push({ ...blank('quiet', MS.quick), cues: ['energy'] })
        break
      case 'Upgrade':
      case 'CardAugmented':
        if (beats.at(-1)?.cues[0] !== 'upgrade' && !foreign(event.casterInstanceId)) push({ ...blank('quiet', MS.quick), cues: ['upgrade'] })
        break
      case 'Shuffle':
        if (!foreign(event.casterInstanceId)) push({ ...blank('quiet', MS.quick), startCues: ['shuffle'] })
        break
      case 'Draw':
        if (!turned && beats.at(-1)?.startCues[0] !== 'draw' && !foreign(event.casterInstanceId)) push({ ...blank('quiet', 60), startCues: ['draw'] })
        break
      case 'Exhaust':
        if (beats.at(-1)?.startCues[0] !== 'remove' && !foreign(event.casterInstanceId)) push({ ...blank('quiet', 60), startCues: ['remove'] })
        break
      default:
        break
    }

    // 目に見える変化が無い効果（引く枚数など）でも、レリックが働いたことは見せる。同じ物が続く時は 1 度だけ。
    const relic = relicOf(event)
    if (!relic || beats.at(-1)?.relics?.includes(relic)) continue
    const beat = beats.length > from ? beats[beats.length - 1] : push(blank('quiet', MS.quick))
    beat.casterId ??= event.casterInstanceId ?? undefined
    addRelic(beat, relic)
  }
  return beats
}
