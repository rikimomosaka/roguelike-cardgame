// src/Client/src/v2/battle/keeps.ts
// 主人公の横に残る物: 残光が再実行する攻撃（終撃で保存した物など）と、仕掛けて待っている伏策。
// どちらも、サーバーの状態と記録に書いてある物だけを出す（画面では数え直さない）。純粋関数だけ。
import type { BattleStateDto, FinisherRecordDto } from '../../api/types'
import { toIntentDemos } from '../../screens/battleScreen/dtoAdapter'
import { toAttackIntentSummarySegments, type AttackIntentScope } from '../../screens/battleScreen/intentSummary'
import { heroOf } from './battleModel'
import type { Point } from './layout'
import type { Place } from './places'

// ---------------------------------------------------------------- 保存した攻撃

/** 残光の再実行が、全部で of 枚のうちの何枚目か（1 から）。 */
export type EchoStep = { at: number; of: number }

/** 記録の書き付けから、何枚目かを読む。残光の再実行でなければ null。 */
export function echoStep(note: string | null | undefined): EchoStep | null {
  const found = /afterimage:(\d+)\/(\d+)/.exec(note ?? '')
  return found && { at: Number(found[1]), of: Number(found[2]) }
}

/** 残光が再実行する攻撃の記録: 終撃で保存した物と、残光がある間の物。 */
export function savedRecord(state: BattleStateDto): FinisherRecordDto | null {
  const record = state.finisherRecord
  if (!record || record.cards.length === 0) return null
  return record.savedByFinisher || (record.afterimageStacks ?? heroOf(state)?.statuses.afterimage ?? 0) > 0 ? record : null
}

/** at = 元の並びで何枚目か（使った物が消えても、残りの場所は動かない）。hot = 今、再実行している。 */
export type Keep = { id: string; at: number; hot: boolean }

/** 横に並ぶ印。残光は頭から 1 枚ずつ再実行するので、最後の 1 巡で、使った物から消えていく。step = 今の 1 枚（'spent' = 使い切った）。 */
export function savedKeeps(state: BattleStateDto, step: EchoStep | 'spent' | null): Keep[] {
  const cards = step === 'spent' ? [] : savedRecord(state)?.cards ?? []
  const running = step === 'spent' ? null : step
  const now = running ? (running.at - 1) % cards.length : -1
  const last = running !== null && running.at > running.of - cards.length
  return cards.map((card, at) => ({ id: String(card.playSequence), at, hot: at === now })).filter(keep => !last || keep.at >= now)
}

export const savedText = ({ afterimageStacks, cards }: FinisherRecordDto): string => afterimageStacks > 0
  ? `残光${afterimageStacks}。攻撃終了時に、${cards.length}枚を番号順に${afterimageStacks}回ずつ再実行します。`
  : '残光を得ると、攻撃終了時に番号順に再実行します。'

const SCOPE: Readonly<Record<AttackIntentScope, string>> = { single: '単体', random: 'ランダム', all: '全体' }

/** 残光で予定しているアタックの値（サーバーが計算した物）。値が届いていない時（残光が無い時など）は null。 */
export function plannedText({ plannedAfterimageIntent: intent, isPlannedAfterimageIntentAvailable: known }: FinisherRecordDto): string | null {
  if (known === false) return '後続の効果により、残光の予定アタック値を算出できません。'
  const attack = intent ? toIntentDemos(intent).find(demo => demo.attack)?.attack : undefined
  const values = attack ? toAttackIntentSummarySegments(attack).map(({ scope, total, hits }) => `${SCOPE[scope]} ${total}${hits > 1 ? `（${hits}回）` : ''}`) : []
  if (values.length > 0) return `残光の予定アタック値: ${values.join('・')}`
  return known ? '現在の状態では、残光の予定アタックはありません。' : null
}

// ---------------------------------------------------------------- 仕掛けた伏策

/** sprung = 発動した（裏返って消えていく）。 */
export type Trap = { id: string; cardId: string; when: string; sprung: boolean }

export const armedTraps = (state: BattleStateDto): Trap[] => state.exhaustPile.filter(card => card.isContingencyArmed)
  .map(card => ({ id: card.instanceId, cardId: card.cardDefinitionId, when: card.contingencyTriggerText ?? '', sprung: false }))

/** 流している間に見せる伏策: 山から先に消えた物も、発動する所を見せるまで残す。新しく仕掛けた物は、後ろに加える。 */
export function trapsDuring(shown: readonly Trap[], state: BattleStateDto): readonly Trap[] {
  const fresh = armedTraps(state).filter(trap => !shown.some(other => other.id === trap.id))
  return fresh.length > 0 ? [...shown, ...fresh] : shown
}

// ---------------------------------------------------------------- 並べる所

/** 印の大きさと、重ねずに並べる時の間。room = 並びの高さ（頭より下に収まるように、多い時は詰める）。 */
export const KEEP = { width: 20, height: 26, step: 28, room: 140 } as const
export const keepStep = (count: number): number => count <= 1 ? KEEP.step : Math.min(KEEP.step, Math.floor((KEEP.room - KEEP.height) / (count - 1)))
/** 並びの右下の角（主人公の体の、すぐ左の足元）。 */
export const keepCorner = ({ bodyX, bodyWidth, ground, tag }: Place): Point => ({ x: Math.round(bodyX - bodyWidth / 2 - 6 * tag), y: Math.round(ground - 4 * tag) })
/** 上から at 枚目の印の、真ん中。 */
export function keepAt(place: Place, at: number, count: number): Point {
  const { x, y } = keepCorner(place)
  return { x: x - KEEP.width / 2 * place.tag, y: y - ((count - 1 - at) * keepStep(count) + KEEP.height / 2) * place.tag }
}
