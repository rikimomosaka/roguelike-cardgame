// src/Client/src/v2/battle/foeSkills.ts
// 敵の戦技・奥義（CombatActorDto の gauge / gaugeMax / tacticalSkill / ultimateSkill）を、画面に出す形に直す。純粋関数だけ。
// サーバーが送って来ない間（項目が無い・null）は、何も返さない（画面は、今までどおり何も出さない）。
import type { CombatActorDto, EnemySkillDto } from '../../api/types'

/** ゲージ型: 今のゲージ（計画後の残量）／要るゲージ（gaugeCost）。周期型: 何ターンごとか・次に発動するターン・あと何ターンか（0 = このターン）。 */
export type FoeSkillMeter =
  | { mode: 'gauge'; now: number; max: number; filled: number }
  | { mode: 'cycle'; every: number | null; next: number; left: number }

export type FoeSkill = {
  /** 並びの中での名前（戦技・奥義で取り違えない）。 */
  key: string
  /** 味方の戦技・奥義と同じ呼び方（色と印をそろえる）。 */
  id: 'tactical' | 'ultimate'
  /** 戦技・奥義。 */
  kind: string
  name: string
  description: string
  /** 「ゲージ4で使用」「3ターンごとに使用」などの条件文。 */
  triggerText: string
  /** このターンに予約済み（「このターン」と強調して出す）。 */
  planned: boolean
  /** 今のゲージで支払える（周期型は planned と同じ）。 */
  ready: boolean
  /** 数が届いていない時は null（名前だけ出す）。 */
  meter: FoeSkillMeter | null
}

const count = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : null

function meterOf(skill: EnemySkillDto, gauge: number | null | undefined, turn: number): FoeSkillMeter | null {
  if (skill.triggerKind === 'gauge') {
    const max = count(skill.gaugeCost)
    if (max === null || max <= 0) return null
    const now = Math.min(max, count(gauge) ?? 0)
    return { mode: 'gauge', now, max, filled: now / max }
  }
  if (skill.triggerKind === 'turnCycle') {
    const next = count(skill.nextTurn)
    if (next === null) return null
    const every = count(skill.periodTurns)
    const left = count(skill.turnsRemaining) ?? Math.max(0, next - turn)
    return { mode: 'cycle', every: every !== null && every > 0 ? every : null, next, left }
  }
  return null
}

/** その敵の戦技・奥義（戦技、奥義の順）。turn = 今のターン（見せている状態の物）。 */
export function foeSkillsOf(
  actor: Pick<CombatActorDto, 'gauge' | 'gaugeMax' | 'tacticalSkill' | 'ultimateSkill'>,
  turn: number,
): FoeSkill[] {
  const entries = [
    ['tactical', '戦技', actor.tacticalSkill],
    ['ultimate', '奥義', actor.ultimateSkill],
  ] as const
  return entries.flatMap(([id, kind, skill]): FoeSkill[] => {
    if (!skill || typeof skill.name !== 'string' || skill.name === '') return []
    return [{
      key: `${id}:${skill.name}`, id, kind, name: skill.name,
      description: skill.description ?? '', triggerText: skill.triggerText ?? '',
      planned: skill.planned === true, ready: skill.ready === true,
      meter: meterOf(skill, actor.gauge, turn),
    }]
  })
}

/** 周期型の、あと何ターンか。 */
export const turnsLeftText = (left: number): string => left <= 0 ? 'このターン' : `あと${left}ターン`

/** 戦場の札に添える、短い数（予約済みは「このターン」、ゲージ型は「2/5」、周期型は「あと2ターン」）。 */
export function meterText(skill: Pick<FoeSkill, 'meter' | 'planned'>): string {
  if (skill.planned) return 'このターン'
  const meter = skill.meter
  if (!meter) return ''
  return meter.mode === 'gauge' ? `${meter.now}/${meter.max}` : turnsLeftText(meter.left)
}

/** 行動確認の画面と説明のポップに出す、詳しい 1 行。 */
export function meterLine(skill: Pick<FoeSkill, 'meter' | 'planned' | 'ready' | 'triggerText'>): string {
  const trigger = skill.triggerText ? `${skill.triggerText}。` : ''
  if (skill.planned) return `このターン発動する。${trigger}`
  const meter = skill.meter
  if (!meter) return trigger
  if (meter.mode === 'gauge') {
    return `ゲージ ${meter.now}/${meter.max}${skill.ready || meter.now >= meter.max ? '（発動できる）' : ''}。${trigger || '貯まると発動して、ゲージを使う。'}`
  }
  return `${meter.every ? `${meter.every}ターンごとに発動。` : trigger}次はターン${meter.next}（${turnsLeftText(meter.left)}）。`
}

/** 読み上げ用の 1 行（「奥義「業火」 このターン」）。 */
export const foeSkillLabel = (skill: FoeSkill): string => [`${skill.kind}「${skill.name}」`, meterText(skill)].filter(Boolean).join(' ')

/** 並びは毎回作り直されるので、中身で比べる（Actor の描き直しを減らす）。 */
export function sameFoeSkills(a: readonly FoeSkill[] | null | undefined, b: readonly FoeSkill[] | null | undefined): boolean {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return (a?.length ?? 0) === 0 && (b?.length ?? 0) === 0
  return a.every((skill, index) => {
    const other = b[index]
    return skill.key === other.key && skill.id === other.id && skill.description === other.description
      && skill.planned === other.planned && skill.ready === other.ready
      && meterText(skill) === meterText(other) && meterLine(skill) === meterLine(other)
  })
}
