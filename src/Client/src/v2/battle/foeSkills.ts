// src/Client/src/v2/battle/foeSkills.ts
// 敵（と、味方にした敵）の戦技・奥義（CombatActorDto の gauge / gaugeMax / tacticalSkill / ultimateSkill）を、画面に出す形に直す。純粋関数だけ。
// サーバーが送って来ない間（項目が無い・null）は、何も返さない（画面は、今までどおり何も出さない）。
// 出す所は、行動確認の右下の一覧（checkBoard.ts・FoeSkillBoard.tsx）と、左下の札（takeover.ts の watchedSkills）、図鑑（FoePage.tsx）。戦場の頭上には出さない。
// 「nターンごとに使用」は、2026-12-31 から「nターンに1度だけ使用可能」と書く（カード・主人公と同じ書き方。文は components/skillUsage.ts）。
import type { CombatActorDto, EnemySkillDto } from '../../api/types'
import { periodNow, periodRule } from '../../components/skillUsage'

/** ゲージ型: 今のゲージ（計画後の残量）／要るゲージ（gaugeCost）。周期型: 何ターンに1度か・次に使えるターン・あと何ターンか（0 = このターン）。 */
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
  /** 「ゲージ4で使用」（ゲージ型の、サーバーの文）。周期型は「3ターンに1度だけ使用可能。初回は3ターン目。」。 */
  triggerText: string
  /** 周期型（nターンに1度）か。 */
  cyclic: boolean
  /** このターンに予約済み（「このターン」と強調して出す）。 */
  planned: boolean
  /** 今のゲージで支払える（周期型は planned と同じ）。 */
  ready: boolean
  /** 封印などで使えない。 */
  sealed: boolean
  /** 「条件：〇〇。」を満たさない理由。 */
  unmet: string | null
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

/**
 * いつ使うかの文。サーバーの triggerText がそのまま正（「ゲージ4で使用」「3ターンに1度だけ使用可能。初回は3ターン目。」
 * と、条件があれば「条件：〇〇。」の行）。周期の分からない古い文だけ、数から組み立てる。
 */
export function foeTrigger(skill: Pick<EnemySkillDto, 'triggerKind' | 'triggerText' | 'periodTurns' | 'firstTurn'>): string {
  // 古いサーバーの「nターンごとに使用」は、今の書き方に直す（条件の行は、そのまま残す）。
  if (skill.triggerText && !/^\d+ターンごとに使用/.test(skill.triggerText)) return skill.triggerText
  return skill.triggerKind === 'turnCycle' && skill.periodTurns
    ? `${skill.periodTurns}ターンに1度だけ使用可能。${(skill.firstTurn ?? skill.periodTurns) > 1 ? `初回は${skill.firstTurn ?? skill.periodTurns}ターン目。` : ''}`
    : ''
}

/** 図鑑に出す、技の見出しの横の字（ゲージ型だけ）と文。周期型は、使用制限の行を、文の先頭に書く。 */
export function foeSkillPage({ cyclic, triggerText, description }: Pick<FoeSkill, 'cyclic' | 'triggerText' | 'description'>): { cost: string | undefined; text: string } {
  if (cyclic) return { cost: undefined, text: [triggerText, description].filter(Boolean).join('\n') }
  const [cost, ...conditions] = triggerText.split('\n')
  return { cost: cost || undefined, text: [...conditions, description].filter(Boolean).join('\n') }
}

/** その人の戦技・奥義（戦技、奥義の順）。turn = 今のターン（見せている状態の物）。 */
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
      description: skill.description ?? '', triggerText: foeTrigger(skill), cyclic: skill.triggerKind === 'turnCycle',
      planned: skill.planned === true, ready: skill.ready === true,
      sealed: /封印|休眠/.test(skill.unavailableReason ?? ''),
      unmet: skill.unavailableReason && !/封印|休眠/.test(skill.unavailableReason) ? skill.unavailableReason : null,
      meter: meterOf(skill, actor.gauge, turn),
    }]
  })
}

/** 周期型の、あと何ターンか。 */
export const turnsLeftText = (left: number): string => left <= 0 ? 'このターン' : `あと${left}ターン`

/** 右の欄に出す、今の様子。now = 金色（このターンに使う・使える）、lit = 放電できる、wait = 待っている、unmet = 条件に足りない（灰色）、sealed = 封印中。 */
export type CheckState = { tone: 'now' | 'lit' | 'wait' | 'unmet' | 'sealed'; text: string }

/** その技の、今の様子（数が届いていなければ null）。予約 → 封印 → 回数待ち → ゲージ待ち → 条件 の順に、最初に当たる物。 */
export function foeSkillState({ planned, sealed, unmet, ready, meter }: Pick<FoeSkill, 'planned' | 'sealed' | 'unmet' | 'ready' | 'meter'>): CheckState | null {
  if (planned) return { tone: 'now', text: 'このターン' }
  if (sealed) return { tone: 'sealed', text: '封印中' }
  if (meter?.mode === 'cycle' && meter.left > 0) return { tone: 'wait', text: turnsLeftText(meter.left) }
  if (meter?.mode === 'gauge' && meter.now < meter.max && !ready) return { tone: 'wait', text: `ゲージ ${meter.now}/${meter.max}` }
  if (unmet) return { tone: 'unmet', text: unmet }
  if (!meter) return null
  return { tone: 'now', text: meter.mode === 'gauge' ? `ゲージ ${meter.max}/${meter.max}` : turnsLeftText(0) }
}

/** 一覧に出す、使用制限の短い形（「3ターンに1度」「ゲージ5」）。 */
export const foeSkillRule = ({ meter }: Pick<FoeSkill, 'meter'>): string =>
  !meter ? '' : meter.mode === 'gauge' ? `ゲージ${meter.max}` : meter.every ? periodRule(meter.every) : ''

/** 説明のポップに出す文。使用制限の行（周期型）→ 効果 → いつ使うか の順。 */
export function foeSkillText(skill: Pick<FoeSkill, 'description' | 'meter' | 'planned' | 'ready' | 'triggerText' | 'cyclic'>): string {
  const { meter, planned, triggerText } = skill
  const lines = [skill.description]
  // 条件の行は triggerText の中にある（周期の行は、今の待ちで書き直すので除く）。
  const conditions = triggerText.split('\n').filter(line => line.startsWith('条件：'))
  if (meter?.mode === 'cycle') {
    lines.unshift(...conditions)
    lines.unshift(meter.every ? periodNow(meter.every, planned ? 0 : meter.left) : triggerText)
    lines.push(planned ? 'このターンに使用する。' : `次に使用できるのは、ターン${meter.next}。`)
  } else if (meter) {
    lines.unshift(...conditions)
    lines.push(planned ? `このターンに使用する。${triggerText ? `${triggerText.split('\n')[0]}。` : ''}`
      : `ゲージ ${meter.now}/${meter.max}${skill.ready || meter.now >= meter.max ? '（使用できる）' : ''}。${triggerText ? `${triggerText.split('\n')[0]}。` : ''}`)
  } else if (skill.cyclic) lines.unshift(triggerText)
  else if (triggerText) lines.push(`${triggerText}。`)
  return lines.filter(Boolean).join('\n')
}
