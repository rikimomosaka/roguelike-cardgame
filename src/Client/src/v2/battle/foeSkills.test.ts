// 敵の戦技・奥義（CombatActorDto の gauge / tacticalSkill / ultimateSkill）を、画面に出す形に直す所。
import { describe, expect, it } from 'vitest'
import type { EnemySkillDto } from '../../api/types'
import { foeSkillPage, foeSkillRule, foeSkillsOf, foeSkillState, foeSkillText, turnsLeftText } from './foeSkills'
import { actor } from './testBattle'

const gauge = (over: Partial<EnemySkillDto> = {}): EnemySkillDto => ({
  name: '鈴鳴らし', description: '', triggerKind: 'gauge', triggerText: 'ゲージ5で使用',
  gaugeCost: 5, periodTurns: null, firstTurn: null, effects: [],
  planned: false, ready: false, nextTurn: null, turnsRemaining: null, ...over,
})
const cycle = (over: Partial<EnemySkillDto> = {}): EnemySkillDto => ({
  name: '大嵐', description: '敵全体に12アタック。', triggerKind: 'turnCycle', triggerText: '3ターンごとに使用',
  gaugeCost: null, periodTurns: 3, firstTurn: 3, effects: [],
  planned: false, ready: false, nextTurn: 6, turnsRemaining: 2, ...over,
})
const word = (skill: Parameters<typeof foeSkillState>[0]) => foeSkillState(skill)?.text ?? null

describe('サーバーが送って来ない間', () => {
  it('項目が無い・nullなら、何も出さない', () => {
    expect(foeSkillsOf(actor('e1'), 1)).toEqual([])
    expect(foeSkillsOf(actor('e1', { tacticalSkill: null, ultimateSkill: null, gauge: null, gaugeMax: null }), 1)).toEqual([])
  })

  it('名前の無い物は、読み飛ばす', () => {
    expect(foeSkillsOf(actor('e1', { tacticalSkill: gauge({ name: '' }), gauge: 2, gaugeMax: 10 }), 1)).toEqual([])
  })
})

describe('ゲージ型', () => {
  it('敵の今のゲージと要るゲージ（gaugeCost）を「ゲージ 2/5」で出す', () => {
    const [skill] = foeSkillsOf(actor('e1', { gauge: 2, gaugeMax: 10, tacticalSkill: gauge() }), 1)
    expect(skill).toMatchObject({ id: 'tactical', kind: '戦技', name: '鈴鳴らし', description: '', planned: false, meter: { mode: 'gauge', now: 2, max: 5, filled: 0.4 } })
    expect(foeSkillState(skill)).toEqual({ tone: 'wait', text: 'ゲージ 2/5' })
    expect(foeSkillRule(skill)).toBe('ゲージ5')
    expect(foeSkillText(skill)).toBe('ゲージ 2/5。ゲージ5で使用。')
  })

  it('要る数より多くは出さず、貯まれば金色で「使用できる」', () => {
    const [skill] = foeSkillsOf(actor('e1', { gauge: 9, gaugeMax: 10, tacticalSkill: gauge({ ready: true }) }), 1)
    expect(foeSkillState(skill)).toEqual({ tone: 'now', text: 'ゲージ 5/5' })
    expect(foeSkillText(skill)).toContain('（使用できる）')
  })

  it('要る数が届いていなければ、名前だけ', () => {
    const [skill] = foeSkillsOf(actor('e1', { gauge: 2, tacticalSkill: gauge({ gaugeCost: null }) }), 1)
    expect(skill.meter).toBeNull()
    expect([foeSkillState(skill), foeSkillRule(skill)]).toEqual([null, ''])
  })

  it('planned（予約済み・支払い後でゲージは減っている）は「このターン」と出す', () => {
    const [skill] = foeSkillsOf(actor('e1', { gauge: 0, gaugeMax: 10, tacticalSkill: gauge({ planned: true, ready: false }) }), 1)
    expect(foeSkillState(skill)).toEqual({ tone: 'now', text: 'このターン' })
    expect(foeSkillText(skill)).toBe('このターンに使用する。ゲージ5で使用。')
  })
})

describe('周期型（nターンに1度）', () => {
  it('turnsRemaining を「あとNターン」で出す。0 は「このターン」', () => {
    const at = (turnsRemaining: number, nextTurn: number) =>
      foeSkillsOf(actor('e1', { ultimateSkill: cycle({ turnsRemaining, nextTurn }) }), 6 - turnsRemaining)[0]
    expect([at(2, 6), at(1, 6), at(0, 6)].map(word)).toEqual(['あと2ターン', 'あと1ターン', 'このターン'])
    expect(turnsLeftText(0)).toBe('このターン')
  })

  it('詳しい文は、カードと同じ「3ターンに1度だけ使用可能(あとNターン)。」で始まる。古い「ごとに使用」は出さない', () => {
    const [skill] = foeSkillsOf(actor('e1', { ultimateSkill: cycle() }), 4)
    expect(skill).toMatchObject({ id: 'ultimate', kind: '奥義', description: '敵全体に12アタック。', triggerText: '3ターンに1度だけ使用可能。初回は3ターン目。' })
    expect(foeSkillText(skill)).toBe('3ターンに1度だけ使用可能(あと2ターン)。\n敵全体に12アタック。\n次に使用できるのは、ターン6。')
    expect(foeSkillRule(skill)).toBe('3ターンに1度')
  })

  it('planned は周期型でも「このターン」と強調する', () => {
    const [skill] = foeSkillsOf(actor('e1', { ultimateSkill: cycle({ planned: true, ready: true, nextTurn: 6, turnsRemaining: 0 }) }), 6)
    expect(foeSkillState(skill)).toEqual({ tone: 'now', text: 'このターン' })
    expect(foeSkillText(skill)).toBe('3ターンに1度だけ使用可能(0/1)。\n敵全体に12アタック。\nこのターンに使用する。')
  })

  it('次のターンが届いていなければ、名前だけ（文には、使用制限を書く）', () => {
    const [skill] = foeSkillsOf(actor('e1', { ultimateSkill: cycle({ nextTurn: null, turnsRemaining: null }) }), 4)
    expect([skill.meter, foeSkillState(skill)]).toEqual([null, null])
    expect(foeSkillText(skill)).toBe('3ターンに1度だけ使用可能。初回は3ターン目。\n敵全体に12アタック。')
  })
})

describe('図鑑の文', () => {
  const page = (skill: EnemySkillDto) => foeSkillPage(foeSkillsOf(actor('e1', { tacticalSkill: skill }), 0)[0])

  it('周期型は、文の先頭に使用制限。初回が 1 ターン目なら、後ろの文は出さない。初回が書いていなければ、周期と同じ', () => {
    expect(page(cycle())).toEqual({ cost: undefined, text: '3ターンに1度だけ使用可能。初回は3ターン目。\n敵全体に12アタック。' })
    expect(page(cycle({ periodTurns: 4, firstTurn: 1 })).text).toBe('4ターンに1度だけ使用可能。\n敵全体に12アタック。')
    expect(page(cycle({ firstTurn: null })).text).toContain('初回は3ターン目。')
  })

  it('ゲージ型は、見出しの横に「ゲージ5で使用」のまま', () => {
    expect(page(gauge({ description: '1枚引く。' }))).toEqual({ cost: 'ゲージ5で使用', text: '1枚引く。' })
  })
})

describe('並び', () => {
  it('ボスは両方持てる。戦技、奥義の順に並べる', () => {
    const skills = foeSkillsOf(actor('e1', { gauge: 2, gaugeMax: 10, tacticalSkill: gauge(), ultimateSkill: cycle() }), 4)
    expect(skills.map(skill => skill.kind)).toEqual(['戦技', '奥義'])
  })
})
