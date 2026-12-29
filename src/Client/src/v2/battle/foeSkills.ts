// src/Client/src/v2/battle/foeSkills.ts
// 敵の戦技・奥義（CombatActorDto.skills）を、画面に出す形に直す。純粋関数だけ。
// サーバーが送って来ない間（項目が無い・null・空）は、何も返さない（画面は、今までどおり何も出さない）。
import type { CombatActorDto, EnemySkillDto } from '../../api/types'

/** ゲージ型: 今のゲージ／要るゲージ。周期型: 何ターンごとか・次に発動するターン・あと何ターンか（0 = このターン）。 */
export type FoeSkillMeter =
  | { mode: 'gauge'; now: number; max: number; filled: number }
  | { mode: 'cycle'; every: number | null; next: number; left: number }

export type FoeSkill = {
  /** 並びの中での名前（同じ名前の技が 2 つあっても、取り違えない）。 */
  key: string
  /** 味方の戦技・奥義と同じ呼び方（色と印をそろえる）。 */
  id: 'tactical' | 'ultimate'
  /** 戦技・奥義。 */
  kind: string
  name: string
  description: string
  /** 数が届いていない時は null（名前だけ出す）。 */
  meter: FoeSkillMeter | null
}

const count = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : null

function meterOf(skill: EnemySkillDto, turn: number): FoeSkillMeter | null {
  if (skill.mode === 'gauge') {
    const max = count(skill.gaugeMax)
    if (max === null || max <= 0) return null
    const now = Math.min(max, count(skill.gauge) ?? 0)
    return { mode: 'gauge', now, max, filled: now / max }
  }
  if (skill.mode === 'turnCycle') {
    const next = count(skill.nextTurn)
    if (next === null) return null
    const every = count(skill.cycleTurns)
    return { mode: 'cycle', every: every !== null && every > 0 ? every : null, next, left: Math.max(0, next - turn) }
  }
  return null
}

/** その敵の戦技・奥義。戦技、奥義の順（同じ種類の中は、届いた順）。turn = 今のターン（見せている状態の物）。 */
export function foeSkillsOf(actor: Pick<CombatActorDto, 'skills'>, turn: number): FoeSkill[] {
  const list = Array.isArray(actor.skills) ? actor.skills : []
  return list
    .flatMap((skill, index): FoeSkill[] => {
      if (!skill || typeof skill.name !== 'string' || skill.name === '') return []
      // 戦技は、味方の技の呼び方（tactical）で届いても受け取る。
      const id = skill.kind === 'ultimate' ? 'ultimate' : 'tactical'
      return [{ key: `${index}:${skill.name}`, id, kind: id === 'ultimate' ? '奥義' : '戦技', name: skill.name, description: skill.description ?? '', meter: meterOf(skill, turn) }]
    })
    .sort((a, b) => (a.id === b.id ? 0 : a.id === 'tactical' ? -1 : 1))
}

/** 周期型の、あと何ターンか。 */
export const turnsLeftText = (left: number): string => left <= 0 ? 'このターン' : `あと${left}ターン`

/** 戦場の札に添える、短い数（ゲージ型は「2/5」、周期型は「あと2ターン」）。 */
export function meterText(meter: FoeSkillMeter | null): string {
  if (!meter) return ''
  return meter.mode === 'gauge' ? `${meter.now}/${meter.max}` : turnsLeftText(meter.left)
}

/** 行動確認の画面と説明のポップに出す、詳しい 1 行。 */
export function meterLine(meter: FoeSkillMeter | null): string {
  if (!meter) return ''
  if (meter.mode === 'gauge') return `ゲージ ${meter.now}/${meter.max}${meter.now >= meter.max ? '（発動できる）' : ''}。貯まると発動して、ゲージを使う。`
  return `${meter.every ? `${meter.every}ターンごとに発動。` : ''}次はターン${meter.next}（${turnsLeftText(meter.left)}）。`
}

/** 読み上げ用の 1 行（「奥義「業火」 あと2ターン」）。 */
export const foeSkillLabel = (skill: FoeSkill): string => [`${skill.kind}「${skill.name}」`, meterText(skill.meter)].filter(Boolean).join(' ')

/** 並びは毎回作り直されるので、中身で比べる（Actor の描き直しを減らす）。 */
export function sameFoeSkills(a: readonly FoeSkill[] | null | undefined, b: readonly FoeSkill[] | null | undefined): boolean {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return (a?.length ?? 0) === 0 && (b?.length ?? 0) === 0
  return a.every((skill, index) => {
    const other = b[index]
    return skill.key === other.key && skill.id === other.id && skill.description === other.description && meterText(skill.meter) === meterText(other.meter)
      && meterLine(skill.meter) === meterLine(other.meter)
  })
}
