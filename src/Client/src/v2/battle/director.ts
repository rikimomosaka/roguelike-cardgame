// src/Client/src/v2/battle/director.ts
// 戦闘の進行役。命令を 1 つずつサーバーへ送り、返事を「拍」に分けて流し、画面に出す物（状態・飛ぶ札・数字・幕）を決める。
// ゲームの計算はしない（増減はすべてサーバーの返事から）。React は使わない: 画面は subscribe / getSnapshot で受け取って描くだけ。
// 主人公が何人もいる時は、操作している席の目線（手札・エナジーなどがその人の物）で見せる。サーバーの状態は、届いたまま持っておく。
// ルームでは、ほかの人の行動と、ほかの人の READY で始まった解決を、行動の記録から流す（下の「ルーム」）。
import { ApiError } from '../../api/client'
import {
  advanceBattle, autoPlayBattle, createBattleCommandId, editBattleBackpack, endTurn, finalizeBattle, getBattle, getBattleReplay, playCard, resolveCardChoice,
  setBattleController, setBattleReady, setBattleTarget, startBattle, usePotion, useTacticalSkill, useUltimateSkill,
  type BattleCommandContext,
} from '../../api/battle'
import { getCurrentRun } from '../../api/runs'
import type {
  BattleActionResponseDto, BattleCardInstanceDto, BattleEventDto, BattleEventStepDto, BattleParticipantDto, BattleReplayCardDto, BattleReplayEntryDto, BattleStateDto, PackEdit,
  PackItem, RunResultDto, RunSnapshotDto,
} from '../../api/types'
import { sleepUntilAborted } from '../../screens/battleScreen/abortableSleep'
import { toHandCardDemo } from '../../screens/battleScreen/dtoAdapter'
import { findPrimaryParticipant, replayEntryToActionResponse } from '../../screens/battleScreen/participantPresentation'
import {
  canControl, heroParticipants, isCpuOnlyBattle, isHeroAlive, nextToControl, projectResponseForControl, projectStateForParticipant, unreadyControllable,
} from '../../screens/battleScreen/partyControl'
import {
  canInterruptRemotePlayback, isOtherPlayersAction, isOwnEntry, mergeRemoteState, myActorIds, pendingRemoteSequences, receivedFrom, shouldPlayRemoteEntry,
} from '../../screens/battleScreen/roomBattle'
import type { KvSound } from '../ui/kvHooks'
import { stageNow } from '../ui/useStageSize'
import { fieldView } from './battleField'
import { heroOf } from './battleModel'
import { STOW, brewedSince, castsSkill, stowLead, stowTimes } from './brew'
import { Diary, eventsOf, type NoRecord, type TurnRecord } from './chronicle'
import { CLONE_LEAVE_MS, hasClone, nextAim, type Clone } from './clone'
import { freeSlot, laneOf, rowsOf, type Lane } from './floats'
import { armedTraps, trapsDuring, type EchoStep, type Trap } from './keeps'
import { CARD, centerPose, fanLayout, metricsOf, pilePose, type PileId, type Point, type Pose } from './layout'
import { packItemOf, packPose } from './packRow'
import {
  LEGEND_HOLD_MS, applyChanges, buildBeats, commandBaseline, findActor, quietSkill, type Beat, type BeatContext, type FloatSpec,
} from './playback'

// ---------------------------------------------------------------- 画面に出す物

export type LiveBeat = Beat & { id: number; realMs: number; realContactMs: number; landed: boolean }
/** lane = 出る所、order = その中の何段目か（同じ人の同じ所で、同時に重ならない）。 */
export type LiveFloat = FloatSpec & { key: number; lane: Lane; order: number }

export type FlightFace =
  | { kind: 'card'; card: BattleCardInstanceDto }
  | { kind: 'replay'; card: BattleReplayCardDto; ownerId?: string }
  | { kind: 'catalog'; cardId: string; count: number }
  /** 投げた品（ポーション）。 */
  | { kind: 'item'; definitionId: string }

/** 手札の外を動く札（使った札・手札から離れる札・見せるだけの札）と、投げた品。 */
export type Flight = {
  key: number
  face: FlightFace
  /** 飛んでいる間、手札から隠しておく札。 */
  hides: string | null
  from: Pose
  at: Pose
  /** throw = 投げた品が、弧を描いて相手へ飛ぶ。stow = 作った品が、手元からバックパックの列へ入る。 */
  stage: 'rise' | 'leave' | 'throw' | 'stow'
  ms: number
  delay: number
  /** 除外された札: 行き先へは飛ばず、その場でブロックに崩れて消える。 */
  burn?: boolean
  caption?: string
  /** 残光で、もう一度形になった札。 */
  echo?: boolean
  /** 投げた品の番号（飛んでいる間、バックパックの列から隠す）。 */
  packItem?: number
}

/** 体の動き。同じ key の間は 1 度だけ動かす。 */
export type ActorCue = {
  key: number
  kind: 'attack' | 'brandish' | 'cast' | 'guard' | 'tactical' | 'ultimate' | 'act' | 'hurt' | 'block' | 'arrive'
  ms: number
  contactMs?: number
  heavy?: boolean
  strike?: number
  /** 残光の攻撃: 残像を引いて、相手を突き抜ける。 */
  echo?: boolean
  /** 攻撃の相手（踏み込む先）。 */
  aimId?: string
}
/** 1 人の今の動き。act = 自分からの動き、hit = 受けた時の動き。 */
export type ActorCues = { act: ActorCue | null; hit: ActorCue | null }

/** キャラの横に出す短冊（敵が使っているカード・使った戦技）。text = そのまま出す字（ほかの人の技の名前）。 */
export type ActionNote = { actorId: string; cardId?: string; skill?: 'tactical' | 'ultimate'; text?: string }

/** 手札に加わった時の、来た所。solid = 中央に出ていた札が、そのまま滑り込む（薄れて現れない）。 */
export type Arrival = { from: Pose; delay: number; solid?: boolean }
export type Banner = { key: number; kind: 'start' | 'player' | 'enemy' | 'victory' | 'defeat' }
/** 戦闘の始まりに、場の札を見せる段: wait = まだ出さない（「敵が現れた」の幕が先）、center = 真ん中に大きく出している、settle = 左上のいつもの所へ動いている。 */
export type FieldCall = 'wait' | 'center' | 'settle'
/** own = 自分の命令、turn = ターンの解決、auto = AUTO の札、start = 戦闘の始まり、remote = ルームのほかの人の行動（操作は止めない）。 */
export type Playing = 'own' | 'turn' | 'auto' | 'start' | 'remote'

export type BattleSnapshot = {
  state: BattleStateDto | null
  busy: boolean
  playing: Playing | null
  beat: LiveBeat | null
  cues: Readonly<Record<string, ActorCues>>
  action: ActionNote | null
  floats: readonly LiveFloat[]
  flights: readonly Flight[]
  arrivals: Readonly<Record<string, Arrival>>
  /** 蓄電で、縁に稲妻が走っている札（個体の番号 → その回の番号。続けて 2 つ増えた時は、2 回走る）。 */
  sparks: Readonly<Record<string, number>>
  /** もう手札にあるが、まだ見せていない札（効果で生まれた札。中央で見せてから、手札へ入れる）。 */
  held: ReadonlySet<string>
  /** 残光で、もう一度動いている人（その間、戦場が青く沈む）。 */
  echo: string | null
  /** 残光の分身（セラだけ）。いる間、本人は目を閉じて動かない。 */
  clone: Clone | null
  /** 残光が、保存した攻撃の何枚目を再実行しているか。'spent' = 使い切った（次の命令まで）。 */
  step: EchoStep | 'spent' | null
  /** 仕掛けて待っている伏策。流している間は、発動した物も、裏返って消えるまで残す。 */
  traps: readonly Trap[]
  banner: Banner | null
  /** 場の札（雷雨・サーチライト）を見せる段。null = 左上のいつもの所（続けて入った戦闘は、はじめから null）。 */
  fieldCall: FieldCall | null
  notice: { key: number; text: string } | null
  autoReserved: boolean
  /** 「演出を省略」を押した命令の、残りの間（次の命令が始まるまで）。もう何も見せずに、確定した状態だけを出す。 */
  skipped: boolean
  /** 続けられない時: load = 戦闘を読み込めない、finalize = 結果を受け取れない。 */
  trouble: 'load' | 'finalize' | null
  /** 直前に解決したターンに起きた事の記録（流し終わってから替わる）。無い時は、その理由。 */
  record: TurnRecord | NoRecord
  /** ルーム: ほかの人から受けた物の知らせ（数秒で消える）。 */
  received: readonly { key: number; text: string }[]
  /** ルーム: 行動の記録を見せ直している間に、ターンが解決した（切り上げて、戻って来てもらう）。 */
  called: boolean
}

export type StageFx = {
  beat: (beat: LiveBeat, moment: 'start' | 'contact', state: BattleStateDto) => void
  death: (actorIds: readonly string[]) => void
  /** 除外された札が崩れる所。 */
  burn: (at: Pose) => void
  /** 奥義を放つ瞬間。 */
  release?: (casterId: string) => void
  /** レリックが働いた: 上の帯の絵が跳ねて、光が相手へ飛ぶ（着く頃に、拍の効果が起きる）。 */
  relics?: (relicIds: readonly string[], beat: LiveBeat) => void
  /** 調合できた。 */
  mixed?: () => void
  /** 品を作った（戦技・奥義の試薬、調合でできた物）: 作った人の手元（at）で、薬が泡立つ。 */
  brewed?: (at: Point, definitionIds: readonly string[]) => void
  /** 作った品が、バックパックの列に着いた。 */
  stowed?: (at: Point, definitionId: string) => void
  /** 奥義が使えるようになった（決めるのは画面。battleModel.ts の ultimateNews）。 */
  charged?: () => void
  /** 演出を省略した: 残っている光や粒を、今すぐ全部消す。 */
  stop?: () => void
}

/** ルームの戦闘: 自分の席と、ほかの席の人の呼び方。 */
export type RoomTie = { me: string; nameOf: (memberId: string) => string }

export type DirectorDeps = {
  accountId: string
  sound: Pick<KvSound, 'se' | 'combo' | 'duck' | 'stop'>
  motion: 'full' | 'reduced' | 'off'
  cardInfo: BeatContext['cardInfo']
  skillName?: BeatContext['skillName']
  fx: StageFx | null
  /** キャラの体の真ん中（品を投げる先・仲間の札が出てくる所）。step = 残光の札は、横に残してある印の所から出る。 */
  whereIs?: (actorId: string, step?: EchoStep) => Point | null
  /** キャラの頭の上（ルームのほかの人が使った札を、小さく出す所）。 */
  overHead?: (actorId: string) => Point | null
  /** ルームの戦闘。操作するのは自分の席だけで、ほかの人の行動は記録を取って流す（知らせは signal で受ける）。 */
  room?: RoomTie | null
  /** 1 人で何人も動かす時に、最初に操作する人（地図で見ていた人）。 */
  first?: string | null
  /** 操作する人が決まった・替わった。 */
  onControl?: (participantId: string) => void
  onHp: (hp: { current: number; max: number } | null) => void
  onReady: () => void
  onResolved: (value: RunSnapshotDto | RunResultDto) => void
  /** ルーム: ランごと終わっていて、もう見せる物が無い（結果は、部屋からの知らせで受け取る）。 */
  onGone?: () => void
  /** 練習の戦闘: 決着の幕の後、結果（報酬）は受け取らずに、これを呼んで終わる。 */
  onSettled?: (state: BattleStateDto) => void
}

const PACE = { full: 1, reduced: 0.6, off: 0.35 } as const
const RISE_MS = 200
const LEAVE_MS = 300
const BURN_MS = 460
const FLOAT_MS = 1300
/** 蓄電の札の縁に、稲妻が走っている長さ（battle.css の kv-spark と同じ）。 */
const SPARK_MS = 420
/** だれも蓄電していない時（同じ物を渡して、手札を描き直さない）。 */
const NO_SPARKS: Readonly<Record<string, number>> = {}
/** 体の動きの長さ（拍より長く、次の拍が始まっても続く）。 */
const POSE_MS = { brandish: 460, cast: 640, guard: 640, tactical: 820, ultimate: 1200, act: 420, hurt: 340, hurtHeavy: 480, block: 260, arrive: 760 } as const
/** 戦闘の始まりに、光のドットが集まり始めるまで（場面転換のブロックが引くのを待つ）と、次の 1 人までの間。 */
const GATHER_AT = 480
const GATHER_STEP = 110
/** 場の札を、真ん中で読ませる間（読む時間なので、動きの量では縮めない）と、左上へ動く長さ（field.css の [data-call='settle'] と同じ）。 */
const FIELD_HOLD_MS = 1300
const FIELD_MOVE_MS = 500
/** 奥義の名乗り（画面いっぱいの絵）が引いて、技を放つまで。 */
export const ULTIMATE_RELEASE_AT = 1420
/** 戦技の、体が動き始めるまで（目元の帯が走った後）。 */
const TACTICAL_POSE_AT = 160
/** 中央に出した新しい札の、並べる間（札の幅の割合）。 */
const SPAWN_STEP = 0.92
/** 残光の札を、左右に少しずつずらして重ねる（何枚目かが分かるように）。 */
const ECHO_SHIFT = [0, -96, 96, -48, 48] as const
const NO_CARDS: ReadonlySet<string> = new Set()
const PACK_ERROR = '整理できません。最新の状態で再度お試しください。'
const READY_ERROR = 'READY にできませんでした。もう一度お試しください。'
/** 操作する人を替えた時に、その人の手札が上がって来る所（舞台の下端より下）。 */
const HAND_BELOW = 140
/** ほかの人が使った札の大きさ。 */
const ASIDE_SCALE = 0.62
/** 作った品が出て来る、体の真ん中から見た手元（主人公は右を向いている）と、出て来た時・列に着いた時の大きさ（列の絵は 32px、飛ぶ絵は 48px）。 */
const HANDS = { x: 26, y: -6 } as const
const STOW_FROM = 0.85
const STOW_AT = 32 / 48
/** 受けた物の知らせを出しておく長さと、同時に並べる数。 */
const RECEIVED_MS = 4200
const RECEIVED_MAX = 3

const EMPTY: BattleSnapshot = {
  state: null, busy: false, playing: null, beat: null, cues: {}, action: null, floats: [], flights: [], arrivals: {}, sparks: NO_SPARKS, held: NO_CARDS, echo: null, clone: null, step: null, traps: [],
  banner: null, fieldCall: null, notice: null, autoReserved: false, skipped: false, trouble: null, record: 'first', received: [], called: false,
}
/** 見せている途中の物が、何も無い（演出を省略した時）。 */
const NOTHING = { beat: null, cues: {}, action: null, floats: [], flights: [], arrivals: {}, sparks: NO_SPARKS, echo: null, clone: null, banner: null, fieldCall: null, received: [] } satisfies Partial<BattleSnapshot>

/** ターンの解決（か決着）を含む返事か。含む時は、手札なども拍の中で変えていく。 */
export function isResolving(shown: BattleStateDto, response: BattleActionResponseDto): boolean {
  return response.state.turn !== shown.turn || response.state.outcome !== 'Pending'
    || response.steps.some(step => step.event.kind === 'ResolutionStarted')
}

/**
 * 主人公は READY 済みなのに、CPU の味方が READY 前のまま残って、誰も進められなくなっているか。
 * AUTO がサモンカードを使うとこうなる（呼ばれた味方の行動を決める前に、返事が返ってくる）。
 */
export function isStalled(state: BattleStateDto): boolean {
  if (state.phase !== 'PlayerInput' || state.outcome !== 'Pending' || state.pendingCardPlay) return false
  const seats = (state.participants ?? []).filter(seat => (findActor(state, seat.actorInstanceId)?.currentHp ?? 0) > 0)
  const waiting = seats.filter(seat => !seat.isReady)
  return waiting.length > 0 && waiting.every(seat => seat.controllerKind === 'Cpu')
    && seats.some(seat => seat.isReady && seat.controllerKind !== 'Cpu')
}

/** 止まっているターンを進めるために、もう一度 READY を送る席。only = ルームの自分の席（ほかの席の分は送れない）。 */
const readySeat = (state: BattleStateDto, only?: string): BattleParticipantDto | undefined => state.participants?.find(seat =>
  seat.isReady && seat.controllerKind !== 'Cpu' && (only === undefined || seat.participantId === only) && (findActor(state, seat.actorInstanceId)?.currentHp ?? 0) > 0)

/** 始まったばかりで、まだ誰も何もしていない（ルームで、ほかの人が先に始めた戦闘へ、続けて入った時）。 */
const untouched = (state: BattleStateDto): boolean => state.turn === 1 && state.phase === 'PlayerInput' && state.outcome === 'Pending'
  && heroParticipants(state).every(hero => !hero.isReady && !hero.playHistoryThisTurn?.length)

/** ほかの人の行動の音は小さく鳴らす（自分の操作の音を埋もれさせない）。コンボの音は、自分の物だけ。 */
const softly = (sound: DirectorDeps['sound']): DirectorDeps['sound'] => ({
  se: (cue, options) => sound.se(cue, { ...options, volume: (options?.volume ?? 1) * 0.55 }), combo: () => {}, duck: sound.duck, stop: sound.stop,
})

/** ほかの人の行動は、画面いっぱいの名乗りを出さない。技は、使った人の頭の上に名前だけを出す。 */
const asideBeats = (beats: readonly Beat[], ability: string | undefined): Beat[] => beats.flatMap((beat): Beat[] =>
  beat.kind === 'legend' ? [] : beat.skill ? [quietSkill(beat, ability)] : [beat])

const isResolution = (entry: BattleReplayEntryDto): boolean => entry.isResolution || entry.viewKind === 'resolution'

/** 使った札の行き先（最終状態で今どこにあるか）。 */
export function destinationOf(state: BattleStateDto, cardInstanceId: string): PileId | 'hand' | 'gone' {
  const has = (cards: readonly BattleCardInstanceDto[]) => cards.some(card => card.instanceId === cardInstanceId)
  if (has(state.discardPile)) return 'discard'
  if (has(state.exhaustPile)) return 'exhaust'
  if (has(state.drawPile)) return 'draw'
  if (has(state.hand)) return 'hand'
  return 'gone'
}

/** 手札に並べて見せる札（飛んでいる札と、まだ見せていない新しい札は除く）。 */
export function handInView(state: BattleStateDto, { flights, held }: Pick<BattleSnapshot, 'flights' | 'held'>): BattleCardInstanceDto[] {
  const hidden = new Set(flights.map(flight => flight.hides))
  return state.hand.filter(card => !hidden.has(card.instanceId) && !held.has(card.instanceId))
}

/** 始まりの記録のうち、画面の状態に既に入っている分: 数字とレリックだけを見せる（増減は足さない）。 */
const shownOnly = (beats: readonly Beat[]): Beat[] =>
  beats.filter(beat => beat.relics || (beat.kind === 'effect' && beat.floats.length > 0)).map(beat => ({ ...beat, changes: [] }))

const eventsIn = ({ steps }: BattleActionResponseDto): BattleEventDto[] => steps.map(({ event }) => event)

/** 残光を終わらせる拍（本人でも、次の行動が始まった時。ほかの人の拍は、どれでも終わらせる）。 */
const ENDS_ECHO: ReadonlySet<Beat['kind']> = new Set(['attack', 'banner', 'enemyCard', 'legend', 'skill', 'potion', 'showCard'])

/** 「カードを使った」の記録（AUTO の記録には入っていない）。 */
const playedStep = (entry: BattleReplayEntryDto, card: BattleReplayCardDto, after: BattleStateDto): BattleEventStepDto => ({
  event: {
    kind: 'PlayCard', order: -1, casterInstanceId: entry.actorInstanceId, targetInstanceId: null, amount: null, cardId: card.definitionId, note: null,
    comboCountAfter: entry.comboCountAfter, blockedAmount: null, hitIndex: null,
  },
  snapshotAfter: after,
})

export class BattleDirector {
  protected snap: BattleSnapshot = EMPTY
  private readonly listeners = new Set<() => void>()
  private deps: DirectorDeps
  /** サーバーの最新の状態（命令の版・参加者はここから取る）。誰の目線にも直していない、届いたままの物。 */
  private server: BattleStateDto | null = null
  /** 操作している席（主人公が 1 人の戦闘では null）。 */
  protected seat: string | null = null
  private locked = false
  private started = false
  protected disposed = false
  private finishing = false
  private abort = new AbortController()
  /** 奥義の名乗りの間、曲を小さくしている。 */
  private ducked = false
  private queued: (() => void) | null = null
  /** 今使っている戦技・奥義（2 度押しは、最初の 1 度だけにする）。 */
  private casting: 'tactical' | 'ultimate' | null = null
  private sequence = 0
  private reshuffled = false
  /** 残光で続けて出した札の数（少しずつずらして見せる）。 */
  private echoes = 0
  /** バックパックから手札へ加えたカードを、手から離した所。 */
  private dropped: Pose | null = null
  private readonly timers = new Set<ReturnType<typeof setTimeout>>()
  /** 届いた出来事の書きとめ（流した演出からではなく、サーバーの返事から）。 */
  private readonly diary = new Diary()
  /** ルーム: 自分が送った命令・最後に見た記録の番号（読めるまでは null）・知らせで届いた番号・状態だけでも合わせ直すか・合わせている最中か。 */
  private readonly sent = new Set<string>()
  private lastSeen: number | null = null
  private wanted = 0
  private stale = false
  private following = false
  /** ほかの人の行動を流している間（音を小さくする）。 */
  private aside = false
  /** 行動の記録を見せ直していて、今の戦いを映していない間と、その間に届いた分があるか。 */
  private lookedAway = false
  private missed = false

  constructor(deps: DirectorDeps) {
    this.deps = deps
  }

  // ------------------------------------------------------------ 画面とのつなぎ

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  readonly getSnapshot = () => this.snap

  configure(deps: Partial<DirectorDeps>) {
    this.deps = { ...this.deps, ...deps }
  }

  /** 画面が付いた。StrictMode で付け直されても、戦闘の開始は 1 度だけ。 */
  attach() {
    this.disposed = false
    if (this.started) return
    this.started = true
    void this.begin()
  }

  detach() {
    this.disposed = true
    this.timers.forEach(timer => clearTimeout(timer))
    this.timers.clear()
  }

  protected patch(next: Partial<BattleSnapshot>) {
    this.snap = { ...this.snap, ...next }
    this.listeners.forEach(listener => listener())
  }

  private later(ms: number, run: () => void) {
    const timer = setTimeout(() => {
      this.timers.delete(timer)
      run()
    }, ms)
    this.timers.add(timer)
  }

  /** 新しい命令を始める前に、打ち切りと省略を元へ戻す。 */
  protected renew() {
    this.abort = new AbortController()
    if (this.snap.skipped) this.patch({ skipped: false })
  }

  private get sound(): DirectorDeps['sound'] { return this.aside ? softly(this.deps.sound) : this.deps.sound }
  private get pace() { return PACE[this.deps.motion] }
  private wait(ms: number) { return sleepUntilAborted(ms * this.pace, this.abort.signal) }

  readonly say = (text: string) => {
    this.patch({ notice: { key: ++this.sequence, text } })
  }
  readonly clearNotice = () => { this.patch({ notice: null }) }

  // ------------------------------------------------------------ 誰の目線で見るか

  /** 操作している席の目線の状態（直下の手札・エナジー・対象などが、その人の物になる）。直してある物は、そのまま返る。 */
  protected view(state: BattleStateDto): BattleStateDto { return projectStateForParticipant(state, this.seat) }
  private get mine(): BattleStateDto | null { return this.server && this.view(this.server) }
  /** サーバーの最新の状態（届いたまま。誰の目線にも直していない）。行動確認で、ほかの人の目線に直して映す時の元にする（読むだけ）。 */
  get latest(): BattleStateDto | null { return this.server }
  /** 見せ直す札を、手札の並びから出すか（手札ごと、その人の物を映している時。projector.ts）。ふだんは、使った本人の体から出す。 */
  protected handShown(): boolean { return false }

  /** 操作する席。ルームは自分の席。1 人で何人も動かす時は、今の人を動かせなければ、動かせる最初の人。 */
  private seatFor(state: BattleStateDto): string | null {
    if (this.deps.room) return this.deps.room.me
    const heroes = heroParticipants(state)
    if (heroes.length < 2) return null
    const now = heroes.find(hero => hero.participantId === (this.seat ?? this.deps.first))
    return (now && canControl(state, now) ? now : heroes.find(hero => canControl(state, hero)) ?? now ?? heroes[0]).participantId
  }

  /** 戦闘を見せる前に、席に着く。 */
  private sit(state: BattleStateDto) {
    const next = this.seatFor(state)
    if (next === this.seat) return
    this.seat = next
    if (next) this.deps.onControl?.(next)
  }

  /** 操作していた人が倒れた・CPU に替わった時は、動かせる人へ替わる。 */
  private reseat() {
    if (!this.server || this.disposed || this.seat === null || this.deps.room) return
    const next = this.seatFor(this.server)
    if (next) this.turnTo(next)
  }

  /** 操作する人を替える。その人の手札が、下からそろって上がって来る。 */
  private turnTo(seat: string) {
    if (!this.server || seat === this.seat) return
    this.seat = seat
    const next = this.view(this.server)
    const stage = stageNow()
    const poses = fanLayout(next.hand.length, stage)
    this.patch({
      state: next, traps: armedTraps(next), step: null, held: NO_CARDS, flights: [],
      arrivals: Object.fromEntries(next.hand.map((card, order) => [card.instanceId, { from: { ...poses[order], y: stage.height + HAND_BELOW }, delay: order * 26 * this.pace }])),
    })
    this.tellHp(next)
    this.deps.onControl?.(seat)
  }

  private tellHp(state: BattleStateDto) {
    const hero = heroOf(state)
    if (hero) this.deps.onHp({ current: hero.currentHp, max: hero.maxHp })
  }

  // ------------------------------------------------------------ 状態を出す

  /** midway = 記録を流している途中（発動した伏策は、まだ消さない）。 */
  private show(state: BattleStateDto, midway = false) {
    const previous = this.snap.state
    const next = this.view(state)
    const moved = previous && previous.hand !== next.hand && !this.snap.skipped ? this.moveHand(previous, next) : null
    this.patch({ state: next, traps: midway ? trapsDuring(this.snap.traps, next) : armedTraps(next), ...moved })
    this.tellHp(next)
  }

  /** 手札の出入りを、札の動き（山から来る・捨札へ飛ぶ）に直す。 */
  private moveHand(previous: BattleStateDto, next: BattleStateDto): Partial<BattleSnapshot> | null {
    const stage = stageNow()
    const visible = handInView(previous, this.snap)
    const poses = fanLayout(visible.length, stage)
    const stays = new Set(next.hand.map(card => card.instanceId))
    const was = new Set(previous.hand.map(card => card.instanceId))
    const leaving = visible.flatMap((card, index): Flight[] => {
      if (stays.has(card.instanceId)) return []
      const place = destinationOf(next, card.instanceId)
      return [{
        key: ++this.sequence, face: { kind: 'card', card }, hides: null, from: poses[index], at: this.destinationPose(place, poses[index]), stage: 'leave',
        ms: this.leaveMs(place), delay: 0, burn: place === 'exhaust',
      }]
    })
    leaving.forEach((flight, order) => {
      flight.delay = order * 34 * this.pace
      if (flight.burn) this.later(flight.delay, () => this.deps.fx?.burn(flight.at))
      this.later(flight.delay + flight.ms + 40, () => this.removeFlight(flight.key))
    })
    const from = (card: BattleCardInstanceDto): Pose => {
      const place = destinationOf(previous, card.instanceId)
      if (place === 'exhaust' || (place === 'discard' && !this.reshuffled)) return pilePose(stage, place)
      if (place !== 'gone') return pilePose(stage, 'draw')
      const packed = packItemOf(previous.backpack, card)
      if (packed !== undefined && !next.backpack.items.some(item => item.id === packed)) return this.dropped ?? packPose(previous.backpack, packed, stage)
      return { ...centerPose(stage), s: 0.6 }
    }
    const arrivals = { ...this.snap.arrivals }
    next.hand.filter(card => !was.has(card.instanceId) && !this.snap.held.has(card.instanceId)).forEach((card, order) => {
      arrivals[card.instanceId] = { from: from(card), delay: order * 62 * this.pace }
    })
    return { arrivals, flights: leaving.length > 0 ? [...this.snap.flights, ...leaving] : this.snap.flights }
  }

  private destinationPose(place: PileId | 'hand' | 'gone', from: Pose): Pose {
    const stage = stageNow()
    if (place === 'hand') return { x: stage.width / 2, y: stage.height - 60, r: 0, s: 1 }
    if (place === 'gone') return { x: from.x, y: from.y - 60, r: 0, s: from.s * 0.7 }
    if (place === 'exhaust') return { x: from.x, y: from.y - 36, r: 0, s: from.s }
    return pilePose(stage, place)
  }

  private leaveMs(place: PileId | 'hand' | 'gone') { return (place === 'exhaust' ? BURN_MS : LEAVE_MS) * this.pace }

  private launch(flight: Omit<Flight, 'key' | 'stage' | 'ms' | 'delay'> & { ms?: number; delay?: number }): number {
    const key = ++this.sequence
    this.patch({ flights: [...this.snap.flights, { stage: 'rise', ...flight, ms: (flight.ms ?? RISE_MS) * this.pace, delay: (flight.delay ?? 0) * this.pace, key }] })
    return key
  }

  /** 中央の札を、行き先へ送り出す。quiet = 残光の札（音を重ねない）。 */
  private sendOff(key: number, place: PileId | 'hand' | 'gone', quiet = false) {
    const flight = this.snap.flights.find(candidate => candidate.key === key)
    if (!flight) return
    const at = this.destinationPose(place, flight.at)
    const ms = this.leaveMs(place)
    const burn = place === 'exhaust'
    this.patch({ flights: this.snap.flights.map(f => f.key === key ? { ...f, at, ms, burn, stage: 'leave' } : f) })
    if (burn) this.deps.fx?.burn(at)
    if (!quiet && (place === 'exhaust' || place === 'gone')) this.sound.se('remove', { volume: 0.6 })
    this.later(ms + 40, () => this.removeFlight(key))
  }

  private removeFlight(key: number) {
    if (!this.snap.flights.some(flight => flight.key === key)) return
    this.patch({ flights: this.snap.flights.filter(flight => flight.key !== key) })
  }

  /** 手札の札が、今どこに並んでいるか。 */
  private poseInHand(state: BattleStateDto, cardInstanceId: string): Pose {
    const visible = handInView(state, this.snap)
    const index = visible.findIndex(card => card.instanceId === cardInstanceId)
    const stage = stageNow()
    return fanLayout(visible.length, stage)[index] ?? { ...centerPose(stage), y: stage.height }
  }

  private float(specs: readonly FloatSpec[]) {
    if (specs.length === 0) return
    const added = specs.map((spec): LiveFloat => ({ ...spec, key: ++this.sequence, lane: laneOf(spec), order: 0 }))
    let floats = [...this.snap.floats]
    for (const item of added) {
      if (item.lane !== 'plan') {
        const beside = floats.filter(other => other.actorId === item.actorId && other.lane === item.lane)
        // ジャストガードの大きな字は 2 段使う（上の段に、ほかの字を重ねない）。
        item.order = freeSlot(beside.flatMap(other => Array.from({ length: rowsOf(other) }, (_unused, i) => other.order + i)), rowsOf(item))
        // 段が全部ふさがっていた時は、いちばん古い物と入れ替わる。
        floats = floats.filter(other => !beside.includes(other) || other.order !== item.order)
      }
      floats.push(item)
    }
    this.patch({ floats })
    const keys = new Set(added.map(item => item.key))
    this.later(FLOAT_MS, () => this.patch({ floats: this.snap.floats.filter(item => !keys.has(item.key)) }))
  }

  /** 体を 1 度動かす。終わったら待機へ戻す（途中で次の動きが始まっていれば、そのまま）。 */
  private pose(actorId: string, slot: keyof ActorCues, cue: Omit<ActorCue, 'key'>, delay = 0) {
    if (delay > 0) {
      this.later(delay, () => this.pose(actorId, slot, cue))
      return
    }
    const key = ++this.sequence
    const now = (id: string): ActorCues => this.snap.cues[id] ?? { act: null, hit: null }
    this.patch({ cues: { ...this.snap.cues, [actorId]: { ...now(actorId), [slot]: { ...cue, key } } } })
    this.later(cue.ms, () => {
      if (now(actorId)[slot]?.key === key) this.patch({ cues: { ...this.snap.cues, [actorId]: { ...now(actorId), [slot]: null } } })
    })
  }

  /** 拍の始まりに、動く本人の体を動かす。 */
  private poseCaster(beat: LiveBeat) {
    const id = beat.casterId
    if (!id) return
    if (beat.motion === 'attack') {
      this.pose(id, 'act', {
        kind: 'attack', ms: beat.realMs, contactMs: beat.realContactMs, heavy: beat.heavy, strike: beat.strike, echo: beat.echo, aimId: beat.hits[0]?.actorId,
      })
    } else if (beat.motion) {
      this.pose(id, 'act', { kind: beat.motion, ms: POSE_MS[beat.motion] * this.pace })
    } else if (beat.kind === 'showCard' && beat.echo && !beat.aims && this.snap.clone) {
      // 攻撃しない札は、分身がその場で構える。
      this.pose(id, 'act', { kind: 'cast', ms: POSE_MS.cast * this.pace })
    } else if (beat.skill) {
      this.pose(id, 'act', { kind: beat.skill, ms: POSE_MS[beat.skill] * this.pace }, (beat.skill === 'ultimate' ? ULTIMATE_RELEASE_AT - 140 : TACTICAL_POSE_AT) * this.pace)
    } else if (beat.kind === 'enemyCard' || beat.kind === 'potion') {
      this.pose(id, 'act', { kind: 'act', ms: POSE_MS.act * this.pace })
    }
  }

  /** 当たった瞬間に、受けた側の体を動かす。 */
  private poseTargets(beat: Beat) {
    for (const hit of beat.hits) {
      if (hit.damage > 0) this.pose(hit.actorId, 'hit', { kind: 'hurt', ms: (beat.heavy ? POSE_MS.hurtHeavy : POSE_MS.hurt) * this.pace, heavy: beat.heavy })
      else if (hit.blocked > 0) this.pose(hit.actorId, 'hit', { kind: 'block', ms: POSE_MS.block * this.pace })
    }
    for (const change of beat.changes) {
      if (change.kind === 'summon') this.pose(change.actorId, 'hit', { kind: 'arrive', ms: POSE_MS.arrive * this.pace })
    }
  }

  private curtain(kind: Banner['kind'], ms: number) {
    const key = ++this.sequence
    this.patch({ banner: { key, kind } })
    if (kind === 'victory' || kind === 'defeat') return
    this.later(ms * this.pace, () => { if (this.snap.banner?.key === key) this.patch({ banner: null }) })
  }

  // ------------------------------------------------------------ 残光

  /** 残光の始まり・続き・終わり。セラは、その間だけ、1 体の分身が代わりに動く。 */
  private followEcho(beat: Beat) {
    const { echo, clone, state } = this.snap
    if (!beat.echo) {
      if (echo !== null && (ENDS_ECHO.has(beat.kind) || (beat.kind !== 'quiet' && beat.casterId !== echo))) this.endEcho()
      return
    }
    const actorId = beat.casterId ?? ''
    const standing = clone && !clone.leaving && clone.actorId === actorId ? clone : null
    const aimId = nextAim(beat.aims ?? beat.hits.map(hit => hit.actorId), standing?.aimId ?? null)
    const next = !state || !hasClone(state, actorId) ? clone
      : !standing ? { key: ++this.sequence, actorId, aimId, fromId: null, leaving: false }
        : standing.aimId === aimId ? standing : { ...standing, aimId, fromId: standing.aimId }
    if (echo !== actorId || next !== clone) this.patch({ echo: actorId, clone: next })
  }

  /** 残光を終える。分身は光の粒に散る（決着した時は、その場で消す）。 */
  private endEcho(settled = false) {
    const { echo, clone, step } = this.snap
    if (echo === null) return
    this.patch({ echo: null, step: step && 'spent', clone: clone && !settled ? { ...clone, leaving: true } : null })
    if (clone && !settled) this.later(CLONE_LEAVE_MS, () => { if (this.snap.clone?.key === clone.key) this.patch({ clone: null }) })
  }

  // ------------------------------------------------------------ 拍を流す

  private async roll(beats: readonly Beat[], final: BattleStateDto, playing: Playing) {
    if (beats.length > 0) await this.rollAll(beats, final, playing)
    // カードを選ぶ所で止まっている間は、残光も分身もそのまま待つ（選んだ後に、続きを動く）。
    if (!final.pendingCardPlay) this.endEcho(final.outcome !== 'Pending')
  }

  private async rollAll(beats: readonly Beat[], final: BattleStateDto, playing: Playing) {
    this.echoes = 0
    this.patch({ playing })
    // 次の操作がもう押されている: 自分の札の見せ場は、数字だけ出して切り上げる。
    if ((playing === 'own' || playing === 'remote') && this.queued) this.abort.abort()
    const { signal } = this.abort
    for (const beat of beats) {
      if (this.disposed) return
      if (signal.aborted) {
        if (playing === 'own') this.float(beat.floats)
        continue
      }
      await this.playBeat(beat, final)
    }
    if (this.snap.beat || this.snap.action) this.patch({ beat: null, action: null })
  }

  private async playBeat(beat: Beat, final: BattleStateDto) {
    const { sound } = this
    const pan = this.panOf(beat)
    beat.startCues.forEach(cue => sound.se(cue, { pan }))
    const quiet = beat.kind === 'quiet' && !beat.motion
    const live: LiveBeat = {
      ...beat, id: ++this.sequence, realMs: beat.ms * this.pace, realContactMs: beat.contactMs * this.pace, landed: beat.contactMs === 0,
    }
    if (beat.sparks) this.spark(beat.sparks)
    this.followEcho(beat)
    if (beat.step) this.patch({ step: beat.step })
    if (beat.sprung) this.patch({ traps: this.snap.traps.map(trap => trap.id === beat.sprung ? { ...trap, sprung: true } : trap) })
    if (beat.banner) {
      this.curtain(beat.banner, beat.ms + 260)
      this.patch({ action: null })
    }
    if (beat.casterId && (beat.kind === 'enemyCard' || beat.skill || beat.say)) {
      this.patch({ action: { actorId: beat.casterId, cardId: beat.cardId, skill: beat.skill, text: beat.say } })
    }
    this.poseCaster(live)
    if (beat.relics) this.deps.fx?.relics?.(beat.relics, live)
    if (beat.skill === 'ultimate') {
      sound.duck(0.35, 120)
      this.ducked = true
      this.later(beat.ms * this.pace, () => {
        this.ducked = false
        sound.duck(1, 600)
      })
      this.later(ULTIMATE_RELEASE_AT * this.pace, () => {
        sound.se('release', { pan })
        if (beat.casterId) this.deps.fx?.release?.(beat.casterId)
      })
    }
    const putAway = this.presentCard(beat, final)
    if (!quiet) {
      this.patch({ beat: live })
      if (this.snap.state) this.deps.fx?.beat(live, 'start', this.snap.state)
      if (!live.landed) await this.wait(beat.contactMs)
    }
    if (this.disposed || this.snap.skipped) return
    const before = this.snap.state
    if (before && beat.changes.length > 0) this.show(applyChanges(before, beat.changes, final), true)
    this.poseTargets(beat)
    const died = before ? this.diedSince(before) : []
    if (!quiet) {
      if (!live.landed) this.patch({ beat: { ...live, landed: true } })
      if (this.snap.state) this.deps.fx?.beat({ ...live, landed: true }, 'contact', this.snap.state)
    }
    this.float(beat.floats)
    beat.cues.forEach(cue => sound.se(cue, { pan, volume: beat.strike ? Math.max(0.7, 1 - beat.strike * 0.06) : undefined }))
    if (died.length > 0) {
      sound.se('death', { pan })
      this.deps.fx?.death(died)
    }
    await this.wait(beat.ms - beat.contactMs + (died.length > 0 ? 420 : 0))
    if (!this.snap.skipped) putAway?.()
  }

  /** 蓄電の札の縁に、短く稲妻を走らせる（動きの量は、CSS と Hand.tsx が見る）。 */
  private spark(cardInstanceId: string) {
    const key = ++this.sequence
    this.patch({ sparks: { ...this.snap.sparks, [cardInstanceId]: key } })
    this.later(SPARK_MS, () => {
      if (this.snap.sparks[cardInstanceId] !== key) return
      const rest = { ...this.snap.sparks }
      delete rest[cardInstanceId]
      this.patch({ sparks: Object.keys(rest).length > 0 ? rest : NO_SPARKS })
    })
  }

  /** 中央に札を出す拍（再実行・伏策・生まれた札）と、品を投げる拍。返すのは、拍の終わりに片付ける処理。 */
  private presentCard(beat: Beat, final: BattleStateDto): (() => void) | null {
    const stage = stageNow()
    const center = centerPose(stage)
    const from: Pose = { ...center, y: center.y + 26, s: 0.72 }
    if (beat.kind === 'showCard' && beat.card) {
      const at = beat.echo ? { ...center, x: center.x + ECHO_SHIFT[this.echoes++ % ECHO_SHIFT.length] } : center
      const body = beat.echo && beat.casterId ? this.deps.whereIs?.(beat.casterId, beat.step) : null
      const key = this.launch({
        face: { kind: 'replay', card: beat.card, ownerId: beat.casterId }, hides: null, from: body ? { ...body, r: -8, s: 0.4 } : from, at,
        caption: beat.caption, echo: beat.echo, ms: beat.echo ? Math.min(RISE_MS, beat.ms * 0.6) : undefined,
      })
      return () => this.sendOff(key, 'gone', beat.echo)
    }
    if (beat.kind === 'potion') return this.throwItem(beat)
    if (beat.kind !== 'spawn' || !beat.spawn) return null
    const { cardId, pile, amount, ids } = beat.spawn
    const at: Pose = { ...center, s: center.s * 0.88 }
    if (pile !== 'hand') {
      const key = this.launch({ face: { kind: 'catalog', cardId, count: amount }, hides: null, from, at })
      return () => this.sendOff(key, pile)
    }
    // 手札に加わった札は、中央に 1 枚ずつ並べ、そのままの姿で手札へ滑り込ませる（手札がいっぱいで捨札へ行く分は、別に送る）。
    const cards = ids.flatMap(id => final.hand.find(card => card.instanceId === id) ?? [])
    const lost = amount - cards.length
    const total = cards.length + (lost > 0 ? 1 : 0)
    const step = Math.min(CARD.width * center.s * SPAWN_STEP, (stage.width - 520) / Math.max(1, total))
    const spot = (index: number): Pose => ({ ...at, x: center.x + (index - (total - 1) / 2) * step })
    const poses = cards.map((_, index) => spot(index))
    const keys = cards.map((card, index) => this.launch({ face: { kind: 'card', card }, hides: null, from: { ...from, x: poses[index].x }, at: poses[index], delay: index * 50 }))
    const extra = lost > 0 ? this.launch({ face: { kind: 'catalog', cardId, count: lost }, hides: null, from: { ...from, x: spot(total - 1).x }, at: spot(total - 1) }) : null
    return () => {
      this.reveal(cards, poses, keys)
      if (extra !== null) this.sendOff(extra, 'discard')
    }
  }

  /** 中央に出していた札を、手札に並べる。飛んでいる札を消すのと同時に行い、2 枚に見える瞬間を作らない。 */
  private reveal(cards: readonly BattleCardInstanceDto[], poses: readonly Pose[], keys: readonly number[]) {
    const { state, held, arrivals, flights } = this.snap
    if (!state || cards.length === 0) return
    const shown = new Set(cards.map(card => card.instanceId))
    const missing = cards.filter(card => !state.hand.some(other => other.instanceId === card.instanceId))
    this.patch({
      state: missing.length > 0 ? { ...state, hand: [...state.hand, ...missing] } : state,
      held: new Set([...held].filter(id => !shown.has(id))),
      flights: flights.filter(flight => !keys.includes(flight.key)),
      arrivals: {
        ...arrivals,
        ...Object.fromEntries(cards.map((card, index) => [card.instanceId, { from: poses[index], delay: index * 62 * this.pace, solid: true }])),
      },
    })
    this.sound.se('draw')
  }

  /** この返事で手札に生まれる札は、中央で見せ終わるまで、手札に出さない。 */
  private hold(beats: readonly Beat[]) {
    const ids = beats.flatMap(beat => beat.spawn?.ids ?? [])
    if (ids.length > 0) this.patch({ held: new Set([...this.snap.held, ...ids]) })
  }

  /** 演出を省略して、見せないまま残った札を手札に出す。 */
  protected releaseHeld() {
    if (this.snap.held.size > 0) this.patch({ held: NO_CARDS })
  }

  /** 品を投げる。手を離した所（AUTO は、しまってあった所）から相手へ飛んで、当たると砕ける。 */
  private throwItem(beat: Beat): (() => void) | null {
    const target = beat.aimId ? this.deps.whereIs?.(beat.aimId) : null
    if (!target || !beat.itemId) return null
    const { packItem } = beat
    const flying = this.snap.flights.find(flight => flight.packItem !== undefined && flight.packItem === packItem)
    const { state } = this.snap
    // ほかの主人公が投げた品は、その人の所から飛ぶ。
    const thrower = state && beat.casterId && beat.casterId !== heroOf(state)?.instanceId ? this.deps.whereIs?.(beat.casterId) : null
    const start = thrower ? { ...thrower, r: 0, s: 0.6 } : state ? packPose(state.backpack, packItem, stageNow()) : { ...target, r: 0, s: 1 }
    const at: Pose = { ...target, r: 0, s: 1 }
    const ms = beat.contactMs * this.pace
    const key = flying?.key ?? ++this.sequence
    const flight: Flight = {
      ...(flying ?? { face: { kind: 'item', definitionId: beat.itemId }, hides: null, from: start, delay: 0, packItem }), key, at, ms, stage: 'throw',
    }
    this.patch({ flights: [...this.snap.flights.filter(other => other.key !== key), flight] })
    this.sound.se('throw')
    this.later(ms, () => {
      this.removeFlight(key)
      this.sound.se('shatter')
    })
    return () => this.removeFlight(key)
  }

  /**
   * 作った品（戦技・奥義の試薬、調合でできた物）を、作った人の手元からバックパックの列へ入れる。
   * 体の動きは 1 回だけ（戦技・奥義はその技の動き、調合は薬を混ぜる動き）。品は、手札に札が並ぶ時と同じに、1 つずつ続けて入る。操作は止めない。
   */
  private stow(made: readonly PackItem[], beats: readonly Beat[], final: BattleStateDto) {
    if (!made.length || this.snap.skipped) return 0
    const heroId = heroOf(final)?.instanceId
    const body = heroId ? this.deps.whereIs?.(heroId) : null
    if (!heroId || !body) return 0
    const stage = stageNow()
    if (!castsSkill(beats, heroId)) this.pose(heroId, 'act', { kind: 'tactical', ms: POSE_MS.tactical * this.pace })
    const lead = stowLead(beats, heroId)
    const from: Pose = { x: body.x + HANDS.x, y: body.y + HANDS.y, r: 0, s: STOW_FROM }
    const flights = made.map((item, index): Flight => ({
      key: ++this.sequence, face: { kind: 'item', definitionId: item.definitionId }, hides: null, packItem: item.id, stage: 'stow', from,
      at: { ...packPose(final.backpack, item.id, stage), s: STOW_AT * metricsOf(stage).ui },
      ms: STOW.fly * this.pace, delay: stowTimes(lead, index).leave * this.pace,
    }))
    this.patch({ flights: [...this.snap.flights, ...flights] })
    const flying = (key: number) => this.snap.flights.some(flight => flight.key === key)
    this.later(lead * this.pace, () => { if (flying(flights[0].key)) this.deps.fx?.brewed?.(from, made.map(item => item.definitionId)) })
    flights.forEach((flight, index) => {
      this.later(flight.delay, () => { if (flying(flight.key)) this.sound.se('draw', { volume: 0.45 }) })
      this.later(flight.delay + flight.ms, () => {
        if (!flying(flight.key)) return
        this.removeFlight(flight.key)
        this.deps.fx?.stowed?.(flight.at, made[index].definitionId)
      })
    })
    return stowTimes(lead, made.length - 1).land
  }

  private diedSince(before: BattleStateDto): string[] {
    const now = this.snap.state
    if (!now) return []
    return [...before.allies, ...before.enemies]
      .filter(actor => actor.currentHp > 0 && (findActor(now, actor.instanceId)?.currentHp ?? 1) <= 0)
      .map(actor => actor.instanceId)
  }

  private panOf(beat: Beat): number {
    const actorId = beat.hits[0]?.actorId ?? beat.floats[0]?.actorId ?? beat.casterId
    const state = this.snap.state
    if (!state || !actorId) return 0
    return state.enemies.some(actor => actor.instanceId === actorId) ? 0.3 : state.allies.some(actor => actor.instanceId === actorId) ? -0.3 : 0
  }

  /** 返事を流して、最後にサーバーの状態へ合わせる。 */
  private async perform(answer: BattleActionResponseDto, playing: Playing = 'own') {
    const response = projectResponseForControl(answer, this.seat)
    const shown = this.snap.state ?? response.state
    this.server = answer.state
    this.reshuffled = response.steps.some(step => step.event.kind === 'Shuffle')
    const resolving = isResolving(shown, response)
    const record = this.jot(response)
    const beats = buildBeats(response.steps, { before: shown, after: response.state, cardInfo: this.deps.cardInfo, skillName: this.deps.skillName, echoing: this.snap.echo ?? undefined })
    this.hold(beats)
    if (!resolving) {
      this.show(commandBaseline(shown, response.state), true)
      this.stow(brewedSince(shown.backpack, response.state.backpack), beats, response.state)
    }
    await this.roll(beats, response.state, resolving ? 'turn' : playing)
    if (this.disposed) return
    this.releaseHeld()
    this.show(response.state)
    if (record) this.patch({ record })
    if (response.state.outcome !== 'Pending') await this.finish(response.state)
    else this.reseat()
  }

  /** 返事に入っていた出来事を書きとめる。ターンが解決していたら、できあがった記録を返す。 */
  private jot(response: BattleActionResponseDto): TurnRecord | null {
    const { state } = response
    this.diary.write(eventsIn(response), state)
    return state.outcome === 'Pending' && state.turn !== this.diary.turn ? this.diary.settle(state) : null
  }

  // ------------------------------------------------------------ 始まりと終わり

  private async begin() {
    this.locked = true
    this.renew()
    this.patch({ busy: true, trouble: null, fieldCall: null })
    const { accountId, room } = this.deps
    try {
      // ルーム: ここまでの行動の番号を覚える（これより後に届いた分だけを流す）。
      if (room && this.lastSeen === null) {
        this.lastSeen = await getBattleReplay(accountId, { afterSequence: Number.MAX_SAFE_INTEGER }).then(head => head.latestSequence, () => 0)
      }
      const existing = await getBattle(accountId)
      if (this.disposed) return
      if (existing && room && untouched(existing)) {
        await this.open({ state: existing, steps: [] })
      } else if (existing) {
        this.server = existing
        this.sit(existing)
        this.diary.begin(existing, 'reload')
        this.patch({ record: existing.turn > 1 ? 'reload' : 'first' })
        this.show(existing)
        this.deps.onReady()
        if (existing.outcome !== 'Pending') await this.finish(existing)
        else if (!room && isStalled(existing)) this.queued = () => void this.command(() => this.carryOn(), 'ターンを進められませんでした。READY を解除して、もう一度お試しください。')
      } else {
        const response = await startBattle(accountId)
        if (!this.disposed) await this.open(response)
      }
    } catch {
      if (this.disposed) return
      this.patch({ trouble: 'load' })
      this.deps.onReady()
    } finally {
      this.unlock()
    }
    // 読み込みの間に届いていた知らせの分を流す。
    void this.follow()
  }

  /** 読み込めなかった・結果を受け取れなかった時の、やり直し。 */
  readonly retry = () => {
    const { trouble, state } = this.snap
    if (this.locked || !trouble) return
    if (trouble === 'load') void this.begin()
    else if (state) {
      this.patch({ trouble: null })
      void this.finish(state)
    }
  }

  /** 戦闘の始まりから書きとめる。前の戦闘の記録は捨てる。 */
  private jotStart(response: BattleActionResponseDto) {
    this.diary.begin(response.initialState ?? response.state, null, eventsIn(response))
    this.diary.write([], response.state)
    this.patch({ record: 'first' })
  }

  private async open(answer: BattleActionResponseDto) {
    this.sit(answer.state)
    const response = projectResponseForControl(answer, this.seat)
    const first = response.initialState ?? response.state
    this.server = answer.state
    this.jotStart(response)
    const field = fieldView(first.fieldId, first.fieldDescription)
    this.patch({ playing: 'start', fieldCall: field && 'wait' })
    // 何も無い所に光のドットが集まって、1 人ずつ姿になる（最初の描画から隠しておくため、状態より先に決める）。
    ;[...first.allies, ...first.enemies].filter(actor => actor.currentHp > 0).forEach((actor, order) => {
      const contactMs = (GATHER_AT + order * GATHER_STEP) * this.pace
      this.pose(actor.instanceId, 'hit', { kind: 'arrive', ms: contactMs + POSE_MS.arrive * this.pace, contactMs })
    })
    this.show({ ...first, hand: [], drawPile: [...first.drawPile, ...first.hand] })
    this.deps.onReady()
    this.sound.se('gather')
    // 場面転換のブロックが引いて、相手の姿が見え始めてから名乗りを上げる。
    await this.wait(460)
    this.sound.se('turn')
    this.curtain('start', 1350)
    await this.wait(980)
    this.sound.se('draw')
    this.show(first)
    await this.wait(420)
    const at = response.initialState ? response.steps.findIndex(step => step.event.kind === 'OpeningAction') : -1
    const known = shownOnly(buildBeats(at < 0 ? response.steps : response.steps.slice(0, at), { before: first, after: first }))
    const opening = at < 0 ? [] : buildBeats(response.steps.slice(at), { before: first, after: response.state, cardInfo: this.deps.cardInfo, skillName: this.deps.skillName }).filter(beat => beat.kind !== 'banner')
    if (field) await this.callField(known.length + opening.length > 0)
    await this.roll(known, first, 'start')
    if (at >= 0) await this.roll(opening, response.state, 'start')
    if (this.disposed) return
    this.show(response.state)
    if (response.state.outcome !== 'Pending') await this.finish(response.state)
  }

  /**
   * 場の名前と効果を、真ん中に大きく出してから、左上のいつもの所へ動かす（出すのは同じ 1 枚の札。FieldWeather.tsx の FieldCard）。
   * 待つのは、すぐ後に見せる物（帯電・標的・登場時行動）がある時に、読む間だけ。左上へ動いている間と、見せる物が無い時は、操作も演出も止めない。
   */
  private async callField(more: boolean) {
    if (this.disposed || this.snap.skipped) return
    this.patch({ fieldCall: 'center' })
    this.later(FIELD_HOLD_MS, () => this.patch({ fieldCall: 'settle' }))
    this.later(FIELD_HOLD_MS + FIELD_MOVE_MS, () => this.patch({ fieldCall: null }))
    if (more) await sleepUntilAborted(FIELD_HOLD_MS, this.abort.signal)
  }

  /** given = 結果を、もう受け取っている（ルームで、ほかの人が先に決着を受け取っていた時の、その後のラン）。 */
  private async finish(state: BattleStateDto, given: RunSnapshotDto | null = null) {
    if (this.finishing || this.disposed) return
    this.finishing = true
    this.queued = null
    this.renew()
    this.patch({ playing: null, beat: null, autoReserved: false, record: 'first' })
    const won = state.outcome === 'Victory'
    await this.wait(won ? 460 : 1000)
    if (this.disposed) return
    this.sound.stop(500)
    this.sound.se(won ? 'victory' : 'defeat')
    this.curtain(won ? 'victory' : 'defeat', 0)
    const { onSettled } = this.deps
    const [result] = await Promise.all([onSettled ? null : given ?? this.collect(), this.wait(won ? 1900 : 2300)])
    if (this.disposed) return
    if (onSettled) {
      this.patch({ banner: null })
      onSettled(state)
      return
    }
    // ルームのランごと終わった（全滅）: 結果は部屋から知らせが来る。幕を出したまま待つ。
    if (result === 'elsewhere') {
      this.deps.onGone?.()
      return
    }
    if (result) this.deps.onResolved(result)
    else {
      this.finishing = false
      this.patch({ trouble: 'finalize', banner: null })
    }
  }

  /** 戦闘の結果を受け取る。サーバーの一時的な失敗（5xx）は、間を置いて 2 度までやり直す。 */
  private async collect(): Promise<RunSnapshotDto | RunResultDto | 'elsewhere' | null> {
    for (const pause of [0, 500, 1500]) {
      if (pause > 0) await sleepUntilAborted(pause)
      try {
        return await finalizeBattle(this.deps.accountId)
      } catch (error) {
        if (!(error instanceof ApiError)) return null
        // ルーム: ほかの人が先に受け取っていた。
        if (error.status < 500) return this.deps.room ? await this.runAfter() ?? 'elsewhere' : null
      }
    }
    return null
  }

  /** ルーム: ほかの人が決着を受け取った後のラン。ランごと終わっていたら null。 */
  private async runAfter(): Promise<RunSnapshotDto | null> {
    const after = await getCurrentRun(this.deps.accountId).catch(() => null)
    return after && !after.run.activeBattle ? after : null
  }

  // ------------------------------------------------------------ ルーム: ほかの人の行動

  /** ほかの人が何かした（sequence = 行動の記録の番号）。つなぎ直した時などは、番号なしで呼ぶ。 */
  readonly signal = (sequence?: number) => {
    if (!this.deps.room || this.disposed) return
    this.stale = true
    this.wanted = Math.max(this.wanted, sequence ?? (this.lastSeen ?? 0) + 1)
    if (this.lookedAway) {
      this.missed = true
      void this.glance()
    } else void this.follow()
  }

  /** 行動の記録を見せ直し始めた: 流している途中の行動は切り上げ、戻って来るまで、ほかの人の行動は流さない。 */
  readonly lookAway = () => {
    this.lookedAway = true
    if (this.snap.playing === 'own' || this.snap.playing === 'remote') this.abort.abort()
  }

  /** 戻って来た: 見ていない間の行動は流さずに、最新の状態へ進める（ターンの解決だけは流す）。 */
  readonly lookBack = () => {
    this.lookedAway = false
    if (this.snap.called) this.patch({ called: false })
    void this.follow()
  }

  /** 見せ直している間は、流さずに状態だけを合わせる（READY などの印が古いまま残らないように）。ターンが解決していたら、知らせる。 */
  private async glance() {
    const now = await getBattle(this.deps.accountId).catch(() => undefined)
    if (now === undefined || this.disposed || !this.lookedAway) return
    if (!now || now.outcome !== 'Pending' || now.turn !== this.server?.turn) this.patch({ called: true })
    else if (!this.locked) this.accept(mergeRemoteState(this.server, now))
  }

  /**
   * 見た番号より後の記録を取り、ほかの人の行動とターンの解決を順に流してから、サーバーの状態に合わせる。同時に 1 本だけ動く。
   * 流すのは、自分の操作と演出が終わってから。ほかの人のカードなどだけの間は操作を止めず、押されたら打ち切って先に通す（request）。
   */
  private async follow() {
    const { room, accountId } = this.deps
    if (!room || this.following) return
    this.following = true
    /** 取ってきた状態が、見た記録より先へ進んでいた: 記録を取り直す（そのまま受け取ると、後から届く記録が流れない）。 */
    let recheck = false
    try {
      while (!this.disposed && !this.finishing && !this.lookedAway && this.lastSeen !== null) {
        const rechecking = recheck
        recheck = false
        const range = pendingRemoteSequences(this.lastSeen, this.wanted) ?? (rechecking ? { afterSequence: this.lastSeen } : null)
        // 番号が進んでいない知らせ（操作の切り替えなど）は、状態だけ合わせる。
        if (!range && !this.stale) break
        this.stale = false
        let entries: BattleReplayEntryDto[] = []
        if (range) {
          const replay = await getBattleReplay(accountId, range)
          if (this.disposed) return
          this.lastSeen = Math.max(this.lastSeen, this.wanted, replay.latestSequence)
          entries = replay.entries.filter(entry => entry.sequence > range.afterSequence).sort((a, b) => a.sequence - b.sequence)
        }
        this.receive(entries, room)
        const record = this.jotOthers(entries, room)
        if (this.lookedAway) {
          this.missed = true
          if (entries.some(isResolution)) this.patch({ called: true })
        }
        while ((this.locked || this.lookedAway) && !this.disposed) await sleepUntilAborted(50)
        if (this.disposed || this.finishing) return
        const { missed } = this
        this.missed = false
        recheck = await this.catchUp(missed ? 'resolution' : 'all', entries, room, rechecking)
        if (recheck) this.stale = true
        if (record) this.patch({ record })
      }
    } catch (error) {
      // 通信の一時的な失敗は、次の知らせでやり直す。戦闘がもう無ければ、ほかの人が決着を受け取っている。
      if (error instanceof ApiError && error.status === 404) await this.leaveBehind()
    } finally {
      this.following = false
    }
  }

  /** 記録を流して（resolution = ターンの解決だけ）、状態を合わせる。返すのは、記録を取り直してから、もう一度行うか。 */
  private async catchUp(what: 'all' | 'resolution', entries: readonly BattleReplayEntryDto[], room: RoomTie, rechecking: boolean): Promise<boolean> {
    // 手元の状態に既に入っている分（自分の命令の返事の方が後だった）は、流し直さない。
    const news = entries.filter(entry => shouldPlayRemoteEntry(entry, room.me, this.sent) && entry.revisionAfter > (this.server?.actionRevision ?? -1)
      && (what === 'all' || isResolution(entry)))
    this.locked = true
    this.renew()
    try {
      // 流す行動がある時だけ、流している見た目にする（状態を合わせるだけでボタンを止めると、点滅して見える）。
      if (news.length > 0) this.patch(canInterruptRemotePlayback(news, room.me) ? { playing: 'remote' } : { playing: 'turn', busy: true })
      for (const entry of news) {
        if (this.disposed) return false
        if (this.abort.signal.aborted) break
        await this.watch(entry, room)
      }
      if (this.disposed) return false
      if (this.abort.signal.aborted) {
        // 自分の操作（か、演出の省略）で打ち切った: 残りは流さず、取ってある記録の最後の状態へ進める。突き合わせは、次の周で行う。
        const newest = news.at(-1)?.stateAfter
        if (newest) this.accept(mergeRemoteState(this.server, newest))
        this.stale = true
        return false
      }
      const fetched = await getBattle(this.deps.accountId)
      if (this.disposed) return false
      if (!fetched) {
        await this.leaveBehind()
        return false
      }
      const known = entries.reduce((max, entry) => Math.max(max, entry.revisionAfter), this.server?.actionRevision ?? -1)
      if ((fetched.actionRevision ?? -1) > known && (!rechecking || entries.length > 0)) return true
      const latest = mergeRemoteState(this.server, fetched)
      this.accept(latest)
      if (latest.outcome !== 'Pending') await this.finish(this.view(latest))
      return false
    } finally {
      this.unlock()
    }
  }

  /** 流し終わった（か、打ち切った）所の状態を受け取る。 */
  private accept(state: BattleStateDto) {
    this.server = state
    this.releaseHeld()
    this.show(state)
  }

  /** 戦闘がもう無い: ほかの人が決着を受け取った。勝っていれば、幕を出してから先へ進む（ランごと終わった時は、部屋から知らせが来る）。 */
  private async leaveBehind() {
    const after = await this.runAfter()
    const { state } = this.snap
    if (this.disposed) return
    if (after && state) await this.finish({ ...state, outcome: 'Victory' }, after)
    else if (!after) this.deps.onGone?.()
  }

  /** ほかの人の行動 1 つか、ターンの解決を、記録の前の状態から後の状態へ流す。 */
  private async watch(entry: BattleReplayEntryDto, room: RoomTie) {
    if (!entry.stateBefore || !entry.stateAfter) return
    const [before, after] = [this.view(entry.stateBefore), this.view(entry.stateAfter)]
    const { card, actorInstanceId } = entry
    const effects = replayEntryToActionResponse(entry, before, after).steps
    const beats = buildBeats(card ? [playedStep(entry, card, after), ...effects] : effects, { before, after, cardInfo: this.deps.cardInfo, skillName: this.deps.skillName })
    this.reshuffled = effects.some(step => step.event.kind === 'Shuffle')
    this.show(before)
    this.hold(beats)
    if (isResolution(entry)) await this.roll(beats, after, 'turn')
    else {
      // 使った札は、使った人の頭の上に小さく出す（真ん中に出すと、自分の操作の邪魔になる）。
      this.aside = true
      try {
        const spot = actorInstanceId ? this.deps.overHead?.(actorInstanceId) : null
        const at: Pose = spot ? { ...spot, r: 0, s: ASIDE_SCALE } : { ...centerPose(stageNow()), s: ASIDE_SCALE }
        const flight = card && this.launch({
          face: { kind: 'replay', card, ownerId: actorInstanceId ?? undefined }, hides: null, from: { ...at, y: at.y + 22, s: at.s * 0.7 }, at,
          caption: entry.participantId ? room.nameOf(entry.participantId) : undefined,
        })
        if (card) {
          this.sound.se('cardPlay')
          await this.wait(RISE_MS)
        }
        this.show(commandBaseline(before, after), true)
        await this.roll(asideBeats(beats, entry.ability?.displayName), after, 'remote')
        // 効果がその場で起きない札も、何を使ったか読める間を置く。
        if (card) await this.wait(effects.length === 0 ? 420 : 160)
        if (flight !== null && this.abort.signal.aborted) this.removeFlight(flight)
        else if (flight !== null) this.sendOff(flight, 'gone', true)
      } finally {
        this.aside = false
      }
    }
    if (this.disposed) return
    this.accept(entry.stateAfter)
  }

  /** 自分（か、自分が呼んだ仲間）が受けた物を、すぐに知らせる。 */
  private receive(entries: readonly BattleReplayEntryDto[], room: RoomTie) {
    for (const entry of entries) {
      const reference = entry.stateBefore ?? this.server
      if (!reference || isOwnEntry(entry, this.sent) || !isOtherPlayersAction(entry, room.me)) continue
      const received = receivedFrom(entry, entry.stateBefore, entry.stateAfter, myActorIds(reference, room.me))
      if (!received) continue
      const key = ++this.sequence
      this.patch({ received: [...this.snap.received, { key, text: `${room.nameOf(received.sourceMemberId)}の「${received.name}」を受けた` }].slice(-RECEIVED_MAX) })
      this.deps.sound.se('buff', { volume: 0.7 })
      this.later(RECEIVED_MS, () => this.patch({ received: this.snap.received.filter(item => item.key !== key) }))
    }
  }

  /** ほかの人の行動と、ほかの人の READY で解決したターンを書きとめる。ターンが解決していたら、できあがった記録を返す。 */
  private jotOthers(entries: readonly BattleReplayEntryDto[], room: RoomTie): TurnRecord | null {
    let record: TurnRecord | null = null
    for (const entry of entries) {
      const after = entry.stateAfter
      if (!after || entry.turn !== this.diary.turn || !shouldPlayRemoteEntry(entry, room.me, this.sent)) continue
      this.diary.write(eventsOf(entry), after)
      if (after.outcome === 'Pending' && after.turn !== this.diary.turn) record = this.diary.settle(after)
    }
    return record
  }

  // ------------------------------------------------------------ 命令

  /** 命令の ID。ルームでは覚えておく（届いた記録のうち、自分の分は返事でもう流している）。 */
  private commandId(kind: string): string {
    const id = createBattleCommandId(kind)
    if (this.deps.room) this.sent.add(id)
    return id
  }

  private context(kind: string, seat = this.seat): BattleCommandContext {
    const state = this.server && projectStateForParticipant(this.server, seat)
    const participant = state ? findPrimaryParticipant(state) : null
    return {
      commandId: this.commandId(kind),
      ...(participant ? { participantId: participant.participantId, actorInstanceId: participant.actorInstanceId } : {}),
      // ルームでは、ほかの人の行動で版が進んでいても、自分の席の操作は受け付けてもらう。
      ...(state?.actionRevision !== undefined && !this.deps.room ? { expectedRevision: state.actionRevision } : {}),
    }
  }

  private async command(run: () => Promise<void>, errorText: string | null, quiet = false): Promise<boolean> {
    if (this.disposed || this.locked || this.finishing) return false
    this.locked = true
    this.renew()
    // 使い切った印は、次の命令からは、状態のとおりに出す。
    if (!quiet) this.patch({ busy: true, step: this.snap.step === 'spent' ? null : this.snap.step })
    let done = true
    try {
      await run()
    } catch {
      done = false
      this.queued = null
      if (!this.disposed) await this.recover(errorText)
    } finally {
      this.unlock()
    }
    return done
  }

  private unlock() {
    this.locked = false
    if (this.disposed) return
    this.patch({ busy: false, playing: null, beat: null, action: null })
    const next = this.queued
    this.queued = null
    if (next) {
      next()
    } else if (this.snap.autoReserved) {
      this.patch({ autoReserved: false })
      if (this.canAct()) void this.runAuto()
    }
  }

  /** 失敗した時: 知らせを出して、サーバーの状態を取り直す。 */
  private async recover(text: string | null) {
    this.sound.se('error')
    if (text) this.say(text)
    this.patch({ flights: [], held: NO_CARDS, echo: null, clone: null, step: null })
    try {
      const state = await getBattle(this.deps.accountId)
      if (this.disposed) return
      if (!state) {
        if (this.deps.room) {
          await this.leaveBehind()
          return
        }
        // サーバーが戦闘を忘れていた（再起動など）: 始め直す。
        const response = await startBattle(this.deps.accountId)
        this.server = response.state
        this.jotStart(response)
        this.show(response.state)
        return
      }
      // 断られただけなら何も起きていない。状態の版が進んでいたら、届かなかった出来事がある（ルームのほかの人の分は、記録で届く）。
      if (!this.deps.room && state.actionRevision !== this.server?.actionRevision && !this.diary.lose(state)) this.patch({ record: 'network' })
      this.server = state
      this.show(state)
      if (state.outcome !== 'Pending') await this.finish(this.view(state))
      else this.reseat()
    } catch {
      // 通信が切れている間は、今の画面のまま次の操作を待つ。
    }
  }

  /** 操作の入口。自分の札の見せ場や、ルームのほかの人の行動を流している最中なら、切り上げてから続けて実行する。 */
  private request(action: () => void) {
    if (!this.locked) {
      action()
      return
    }
    const { playing } = this.snap
    if (playing === 'turn' || playing === 'auto' || playing === 'start') return
    this.queued = action
    if (playing === 'own' || playing === 'remote') this.abort.abort()
  }

  /** 今、自分の番で操作できるか。 */
  canAct(): boolean {
    const state = this.snap.state
    if (!state || this.finishing || state.phase !== 'PlayerInput' || state.outcome !== 'Pending' || state.pendingCardPlay) return false
    if ((heroOf(state)?.currentHp ?? 1) <= 0) return false
    const participant = findPrimaryParticipant(state)
    return participant?.isReady !== true && participant?.controllerKind !== 'Cpu'
  }

  /** 「演出を省略」: 見せている途中の物を全部止めて、確定した状態へ直ちに進む。 */
  readonly skip = () => {
    if (this.snap.playing && !this.snap.skipped) this.cut()
  }

  /** 飛んでいる札・数字・動き・幕・光と、これから鳴るはずだった音を、全部止める。 */
  protected cut() {
    this.timers.forEach(timer => clearTimeout(timer))
    this.timers.clear()
    this.deps.fx?.stop?.()
    if (this.ducked) {
      this.ducked = false
      this.sound.duck(1, 160)
    }
    this.patch({ ...NOTHING, step: this.snap.step && 'spent', skipped: true })
    this.abort.abort()
  }

  play(cardInstanceId: string, options: { from?: Pose; targetId?: string | null } = {}) {
    this.request(() => void this.runPlay(cardInstanceId, options))
  }

  private async runPlay(cardInstanceId: string, { from, targetId }: { from?: Pose; targetId?: string | null }) {
    const state = this.snap.state
    if (!state || !this.canAct()) return
    const card = state.hand.find(candidate => candidate.instanceId === cardInstanceId)
    if (!card) return
    const { playable, unavailableReason } = toHandCardDemo(card, null, state.energy)
    if (!playable) {
      this.sound.se('error')
      this.say(unavailableReason ?? '現在使用できません')
      return
    }
    await this.command(async () => {
      const start = from ?? this.poseInHand(state, cardInstanceId)
      const flight = this.launch({ face: { kind: 'card', card }, hides: cardInstanceId, from: start, at: centerPose(stageNow()) })
      this.sound.se('cardPlay')
      const send = async () => {
        if (targetId && findActor(state, targetId)) await this.aim(targetId)
        const hand = this.mine?.hand ?? state.hand
        return playCard(this.deps.accountId, {
          handIndex: hand.findIndex(candidate => candidate.instanceId === cardInstanceId), cardInstanceId, ...this.context('play-card'),
        })
      }
      const [response] = await Promise.all([send(), this.wait(RISE_MS)])
      if (this.disposed) return
      const combo = response.steps.find(step => step.event.kind === 'PlayCard')?.event.comboCountAfter
      if (combo) this.sound.combo(combo)
      // レジェンダリーは、名乗りの間だけ中央に残す。
      const hold = this.deps.cardInfo?.(card.cardDefinitionId)?.legendary ? LEGEND_HOLD_MS : 210
      const leave = this.wait(hold).then(() => this.sendOff(flight, destinationOf(this.view(response.state), cardInstanceId)))
      await this.perform(response)
      await leave
    }, 'カードを使えませんでした。最新の状態に戻しました。')
  }

  toggleReady() {
    this.request(() => {
      const state = this.mine
      const { seat } = this
      if (!state || state.phase !== 'PlayerInput' || state.outcome !== 'Pending' || state.pendingCardPlay) return
      const participant = findPrimaryParticipant(state)
      this.sound.se(participant?.isReady ? 'back' : 'ready')
      void this.command(async () => {
        const context = this.context('ready')
        const response = participant
          ? await setBattleReady(this.deps.accountId, { ...context, participantId: participant.participantId, isReady: !participant.isReady })
          : await endTurn(this.deps.accountId, { commandId: this.commandId('end-turn'), expectedRevision: state.actionRevision ?? 0 })
        if (this.disposed) return
        await this.perform(response)
        await this.carryOn()
        if (!participant?.isReady) this.passOn(seat)
      }, READY_ERROR)
    })
  }

  /** 1 人で何人も動かす時: READY の後、まだ READY でない人へ操作を替える。 */
  private passOn(from: string | null) {
    const state = this.server
    if (!state || this.disposed || this.deps.room || this.finishing || state.phase !== 'PlayerInput' || state.outcome !== 'Pending' || from !== this.seat) return
    if (!heroParticipants(state).find(hero => hero.participantId === from)?.isReady) return
    const next = nextToControl(state, from)
    if (next) this.turnTo(next)
  }

  /** 操作できる全員を READY にする。今の人を最後に送る（ターンの解決は、最後の人の返事に入って来る）。 */
  readyAll() {
    this.request(() => {
      const state = this.server
      if (!state || state.phase !== 'PlayerInput' || state.outcome !== 'Pending' || this.mine?.pendingCardPlay) return
      const left = unreadyControllable(state)
      if (left.length === 0) return
      this.sound.se('ready')
      void this.command(async () => {
        for (const participantId of [...left.filter(id => id !== this.seat), ...left.filter(id => id === this.seat)]) {
          const response = await setBattleReady(this.deps.accountId, { ...this.context('ready', participantId), participantId, isReady: true })
          if (this.disposed) return
          await this.perform(response)
          if (response.state.turn !== state.turn || response.state.outcome !== 'Pending') return
        }
        await this.carryOn()
      }, READY_ERROR)
    })
  }

  /** 生きている主人公が、全員 CPU の時: ターンを進める。 */
  advance() {
    this.request(() => {
      if (!this.server || !isCpuOnlyBattle(this.server) || this.server.phase !== 'PlayerInput' || this.server.outcome !== 'Pending') return
      this.sound.se('ready')
      void this.command(async () => {
        const response = await advanceBattle(this.deps.accountId)
        if (!this.disposed) await this.perform(response)
      }, 'ターンを進められませんでした。もう一度お試しください。')
    })
  }

  /** 操作する人を替える（1 人で何人も動かす時）。CPU に任せている人なら、手動に戻してから替わる。 */
  control(participantId: string) {
    if (this.deps.room || participantId === this.seat) return
    this.request(() => {
      const state = this.server
      const hero = state && heroParticipants(state).find(({ participantId: id }) => id === participantId)
      if (!state || !hero || this.finishing || !isHeroAlive(state, hero) || this.mine?.pendingCardPlay) return
      if (!canControl(state, hero)) {
        this.takeBack(participantId)
        return
      }
      this.sound.se('flip')
      this.turnTo(participantId)
    })
  }

  /** 味方の CPU だけが残って止まっていたら、もう一度 READY を送る（サーバーは、残った味方の行動を決めてからターンを解決する）。 */
  private async carryOn() {
    for (let tries = 0; tries < 3; tries++) {
      const state = this.disposed ? null : this.server
      const seat = state && isStalled(state) ? readySeat(state, this.deps.room?.me) : undefined
      if (!state || !seat) return
      // 版を付けて送る（ルームで、ほかの人が先に進めていたら、次のターンの READY にならないように）。
      const response = await setBattleReady(this.deps.accountId, {
        ...this.context('ready', seat.participantId), expectedRevision: state.actionRevision, participantId: seat.participantId, isReady: true,
      })
      if (!this.disposed) await this.perform(response, 'auto')
    }
  }

  /** AUTO。ターンの解決を流している間は予約だけして、流し終わってから実行する。 */
  auto() {
    const { playing } = this.snap
    if (this.locked && playing !== 'own' && playing !== 'remote') {
      if (playing === 'turn') this.patch({ autoReserved: !this.snap.autoReserved })
      return
    }
    this.request(() => void this.runAuto())
  }

  private async runAuto() {
    const { mine, seat } = this
    const participant = mine ? findPrimaryParticipant(mine) : null
    if (!participant || !this.canAct()) return
    await this.command(async () => {
      this.patch({ playing: 'auto' })
      const response = await autoPlayBattle(this.deps.accountId, {
        participantId: participant.participantId, commandId: this.commandId('auto'),
      })
      this.server = response.state
      // 使った札は、流す前に書きとめる（途中で省略しても欠けない）。ターンの解決の分は perform が続けて書く。
      this.diary.write((response.autoEntries ?? []).flatMap(eventsOf), response.state)
      for (const entry of response.autoEntries ?? []) {
        if (this.disposed) return
        if (this.abort.signal.aborted) break
        await this.replay(entry)
      }
      if (this.disposed) return
      await this.perform(response, 'auto')
      await this.carryOn()
      this.passOn(seat)
    }, 'AUTO を始められませんでした。もう一度お試しください。')
  }

  /** 記録にある札（か、技・品）を 1 つ見せる。again = 前に使った物の見せ直し: 使った本人から札を出し、画面いっぱいの名乗りは出さない。 */
  protected async replay(entry: BattleReplayEntryDto, again = false) {
    const { card, ability, actorInstanceId } = entry
    if (!entry.stateBefore || !entry.stateAfter) return
    const [before, after] = [this.view(entry.stateBefore), this.view(entry.stateAfter)]
    // AUTO は合成後すぐ使うことがある。最後の応答ではなく、各操作の前後で作った品を探す。
    const made = !again && (!actorInstanceId || actorInstanceId === heroOf(after)?.instanceId)
      ? brewedSince(before.backpack, after.backpack) : []
    if (!card && !ability && !(again && entry.effects.length > 0)) {
      // 行動確認では、対象変更や効果のない選択も前後の状態を映す。
      if (entry.kind !== 'backpack' && !this.handShown()) return
      this.show(before)
      if (entry.kind === 'backpack' && !made.length) this.sound.se('draw') // 収納カードを手札へ
      this.show(after)
      await this.wait(this.stow(made, [], after) || 460)
      return
    }
    this.show(before)
    let flight: number | null = null
    if (card) {
      const mine = (!again || this.handShown()) && before.hand.some(candidate => candidate.instanceId === card.cardInstanceId)
      const owner = actorInstanceId ? this.deps.whereIs?.(actorInstanceId) : null
      const from = mine ? this.poseInHand(before, card.cardInstanceId) : owner ? { ...owner, r: 0, s: 0.4 } : pilePose(stageNow(), 'draw')
      flight = this.launch({ face: { kind: 'replay', card, ownerId: actorInstanceId ?? undefined }, hides: card.cardInstanceId, from, at: centerPose(stageNow()) })
      this.sound.se('cardPlay')
      await this.wait(RISE_MS + 40)
      if (this.snap.skipped) return
    }
    if (entry.comboCountAfter) this.sound.combo(entry.comboCountAfter)
    // 記録には「カードを使った」が入っていないので、足してから拍に分ける（使った人の動きとレジェンダリーの名乗りは、これで決まる）。
    const played = card ? [playedStep(entry, card, after)] : []
    const steps = [...played, ...replayEntryToActionResponse(entry, before, after).steps]
    const all = buildBeats(steps, { before, after, cardInfo: this.deps.cardInfo, skillName: this.deps.skillName })
    const beats = again ? asideBeats(all, ability?.displayName) : all
    this.reshuffled = steps.some(step => step.event.kind === 'Shuffle')
    this.hold(beats)
    this.show(commandBaseline(before, after), true)
    // 技の動きと並行して飛ばし、最後の品が着くまで次の操作へ進めない。
    const landing = this.stow(made, beats, after)
    await Promise.all([this.roll(beats, after, 'auto'), landing && this.wait(landing)])
    await this.wait(steps.length === played.length ? 420 : 160)
    if (this.disposed || this.snap.skipped) return
    this.releaseHeld()
    if (flight !== null && card) this.sendOff(flight, destinationOf(after, card.cardInstanceId))
    this.show(after)
    await this.wait(120)
  }

  /** CPU に任せていた操作を、手動に戻す。participantId = 今の人でなければ、戻した後、その人の操作に替わる。 */
  takeBack(participantId?: string) {
    this.request(() => {
      const id = participantId ?? (this.mine ? findPrimaryParticipant(this.mine)?.participantId : undefined)
      if (!id) return
      void this.command(async () => {
        const response = await setBattleController(this.deps.accountId, { participantId: id, controllerKind: 'Human', commandId: this.commandId('controller') })
        if (this.disposed) return
        await this.perform(response)
        const hero = heroParticipants(response.state).find(seat => seat.participantId === participantId)
        if (hero && canControl(response.state, hero)) this.turnTo(hero.participantId)
      }, '手動に戻せませんでした。もう一度お試しください。')
    })
  }

  /** blocked は、その状態で使えない理由。押してから送るまでに状況が変わることがある（直前のカードでゲージが動くなど）ので、送る時に確かめる。 */
  skill(id: 'tactical' | 'ultimate', blocked?: (state: BattleStateDto) => string | null) {
    if (this.casting === id) return
    this.request(() => {
      const { state } = this.snap
      if (!state || !this.canAct()) return
      const reason = blocked?.(state)
      if (reason) {
        this.sound.se('error')
        this.say(reason)
        return
      }
      const use = id === 'ultimate' ? useUltimateSkill : useTacticalSkill
      this.casting = id
      void this.command(async () => {
        const response = await use(this.deps.accountId, this.context(`use-${id}-skill`))
        if (!this.disposed) await this.perform(response)
      }, `${id === 'ultimate' ? '奥義' : '戦技'}を使えませんでした。`).finally(() => { if (this.casting === id) this.casting = null })
    })
  }

  /** from = つかんでいた品を、手から離した所。 */
  potion(itemId: number, targetId: string | null = null, from?: Pose) {
    this.request(() => {
      const state = this.snap.state
      const item = state?.backpack.items.find(candidate => candidate.id === itemId)
      if (!state || !item || !this.canAct()) return
      const enemy = state.enemies.findIndex(actor => actor.instanceId === targetId)
      const ally = state.allies.findIndex(actor => actor.instanceId === targetId)
      void this.command(async () => {
        const start = from ?? packPose(state.backpack, itemId, stageNow())
        const flight = this.launch({ face: { kind: 'item', definitionId: item.definitionId }, hides: null, packItem: itemId, from: start, at: { ...start, s: 1 }, ms: 90 })
        const response = await usePotion(this.deps.accountId, {
          itemId, potionId: item.definitionId, targetEnemyIndex: enemy >= 0 ? enemy : undefined, targetAllyIndex: ally >= 0 ? ally : undefined,
          ...this.context('use-potion'),
        })
        if (!this.disposed) await this.perform(response)
        this.removeFlight(flight)
      }, '使えませんでした。最新の状態に戻しました。')
    })
  }

  choose(selectedInstanceIds: string[]) {
    const { mine } = this
    const pending = mine ? findPrimaryParticipant(mine)?.pendingCardPlay ?? mine.pendingCardPlay : null
    if (!pending) return
    void this.command(async () => {
      const response = await resolveCardChoice(this.deps.accountId, {
        selectedInstanceIds, pendingCardInstanceId: pending.cardInstanceId, ...this.context('resolve-card-choice'),
      })
      if (this.disposed) return
      // 選ぶ窓は、確定したらすぐ閉じる（続きを流し終わるまで開いたままにしない）。
      const state = this.snap.state
      if (state) this.show({ ...state, pendingCardPlay: null, participants: state.participants?.map(p => ({ ...p, pendingCardPlay: null })) })
      await this.perform(response)
    }, 'カード選択の確定に失敗しました。再度お試しください。')
  }

  /** バックパックの整理・調合。失敗は投げる（窓の中に理由を出す）。 */
  readonly editPack = async (edit: PackEdit): Promise<void> => {
    if (!await this.pack(edit, null)) throw new Error(PACK_ERROR)
  }

  private pack(edit: PackEdit, errorText: string | null): Promise<boolean> {
    return this.command(async () => {
      const response = await editBattleBackpack(this.deps.accountId, { ...edit, ...this.context('backpack') })
      if (this.disposed) return
      if (edit.action === 'mix') {
        this.sound.se('mix')
        this.deps.fx?.mixed?.()
      }
      if (edit.action === 'addToHand') this.sound.se('draw')
      await this.perform(response)
    }, errorText)
  }

  /** しまってあるカードを、手札へ加える。from = 手を離した所。 */
  takeCard(itemId: number, from?: Pose) {
    this.request(() => {
      if (!this.canAct()) return
      this.dropped = from ?? null
      void this.pack({ action: 'addToHand', itemId }, '手札に加えられませんでした。最新の状態に戻しました。').finally(() => { this.dropped = null })
    })
  }

  /** 品を重ねて調合する（baseId が 1 本目）。調合できたら done を呼ぶ。 */
  mix(baseId: number, itemId: number, done?: () => void) {
    this.request(() => {
      if (!this.canAct()) return
      void this.pack({ action: 'mix', itemId: baseId, secondItemId: itemId }, '調合できませんでした。最新の状態に戻しました。').then(ok => { if (ok) done?.() })
    })
  }

  /**
   * 対象（敵・味方）を選び直す。ガーディアンのかばう相手は、ここで選んだ味方がそのまま相手になる
   * （専用の命令は送らない。印は、選択中の味方から読む。決まりは cover.ts）。
   */
  target(actorId: string) {
    const state = this.snap.state
    const actor = state ? findActor(state, actorId) : undefined
    if (!state || !actor || actor.currentHp <= 0 || state.outcome !== 'Pending') return
    if (this.locked) {
      this.request(() => this.target(actorId))
      return
    }
    const enemy = state.enemies.findIndex(candidate => candidate.instanceId === actorId)
    const ally = state.allies.findIndex(candidate => candidate.instanceId === actorId)
    if (enemy >= 0 ? state.targetEnemyIndex === enemy : state.targetAllyIndex === ally) return
    this.sound.se('target')
    // 返事を待たずに印を動かす（すぐ手応えが出るように）。
    this.show(enemy >= 0 ? { ...state, targetEnemyIndex: enemy } : { ...state, targetAllyIndex: ally })
    void this.command(() => this.aim(actorId), '対象を変えられませんでした。', true)
  }

  private async aim(actorId: string) {
    const state = this.mine
    if (!state) return
    const enemy = state.enemies.findIndex(candidate => candidate.instanceId === actorId)
    const slotIndex = enemy >= 0 ? enemy : state.allies.findIndex(candidate => candidate.instanceId === actorId)
    if (slotIndex < 0 || (enemy >= 0 ? state.targetEnemyIndex : state.targetAllyIndex) === slotIndex) return
    const next = await setBattleTarget(this.deps.accountId, { side: enemy >= 0 ? 'Enemy' : 'Ally', slotIndex, ...this.context('set-target') })
    this.server = next
    if (!this.disposed) this.show(next)
  }
}
