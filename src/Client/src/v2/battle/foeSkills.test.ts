// 敵の戦技・奥義（CombatActorDto の gauge / tacticalSkill / ultimateSkill）を、画面に出す形に直す所。
import { describe, expect, it } from 'vitest'
import type { EnemySkillDto } from '../../api/types'
import { foeSkillLabel, foeSkillsOf, meterLine, meterText, sameFoeSkills, turnsLeftText } from './foeSkills'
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
  it('敵の今のゲージと要るゲージ（gaugeCost）を「2/5」で出す', () => {
    const [skill] = foeSkillsOf(actor('e1', { gauge: 2, gaugeMax: 10, tacticalSkill: gauge() }), 1)
    expect(skill).toMatchObject({ id: 'tactical', kind: '戦技', name: '鈴鳴らし', description: '', planned: false, meter: { mode: 'gauge', now: 2, max: 5, filled: 0.4 } })
    expect(meterText(skill)).toBe('2/5')
    expect(foeSkillLabel(skill)).toBe('戦技「鈴鳴らし」 2/5')
    expect(meterLine(skill)).toBe('ゲージ 2/5。ゲージ5で使用。')
  })

  it('要る数より多くは出さず、ready なら「発動できる」と書く', () => {
    const [skill] = foeSkillsOf(actor('e1', { gauge: 9, gaugeMax: 10, tacticalSkill: gauge({ ready: true }) }), 1)
    expect(meterText(skill)).toBe('5/5')
    expect(meterLine(skill)).toContain('（発動できる）')
  })

  it('要る数が届いていなければ、名前だけ', () => {
    const [skill] = foeSkillsOf(actor('e1', { gauge: 2, tacticalSkill: gauge({ gaugeCost: null }) }), 1)
    expect(skill.meter).toBeNull()
    expect(foeSkillLabel(skill)).toBe('戦技「鈴鳴らし」')
  })

  it('planned（予約済み・支払い後でゲージは減っている）は「このターン」と出す', () => {
    const [skill] = foeSkillsOf(actor('e1', { gauge: 0, gaugeMax: 10, tacticalSkill: gauge({ planned: true, ready: false }) }), 1)
    expect(skill.planned).toBe(true)
    expect(meterText(skill)).toBe('このターン')
    expect(foeSkillLabel(skill)).toBe('戦技「鈴鳴らし」 このターン')
    expect(meterLine(skill)).toBe('このターン発動する。ゲージ5で使用。')
  })
})

describe('周期型', () => {
  it('turnsRemaining を「あとNターン」で出す。0 は「このターン」', () => {
    const at = (turnsRemaining: number, nextTurn: number) =>
      foeSkillsOf(actor('e1', { ultimateSkill: cycle({ turnsRemaining, nextTurn }) }), 6 - turnsRemaining)[0]
    expect(meterText(at(2, 6))).toBe('あと2ターン')
    expect(meterText(at(1, 6))).toBe('あと1ターン')
    expect(meterText(at(0, 6))).toBe('このターン')
    expect(turnsLeftText(0)).toBe('このターン')
  })

  it('詳しい 1 行には、周期と、次のターンの番号も書く', () => {
    const [skill] = foeSkillsOf(actor('e1', { ultimateSkill: cycle() }), 4)
    expect(skill).toMatchObject({ id: 'ultimate', kind: '奥義', description: '敵全体に12アタック。' })
    expect(meterLine(skill)).toBe('3ターンごとに発動。次はターン6（あと2ターン）。')
  })

  it('planned は周期型でも「このターン」と強調する', () => {
    const [skill] = foeSkillsOf(actor('e1', { ultimateSkill: cycle({ planned: true, ready: true, nextTurn: 6, turnsRemaining: 0 }) }), 6)
    expect(meterText(skill)).toBe('このターン')
    expect(meterLine(skill)).toBe('このターン発動する。3ターンごとに使用。')
  })

  it('次のターンが届いていなければ、名前だけ', () => {
    expect(foeSkillsOf(actor('e1', { ultimateSkill: cycle({ nextTurn: null, turnsRemaining: null }) }), 4)[0].meter).toBeNull()
  })
})

describe('並び', () => {
  it('ボスは両方持てる。戦技、奥義の順に並べる', () => {
    const skills = foeSkillsOf(actor('e1', { gauge: 2, gaugeMax: 10, tacticalSkill: gauge(), ultimateSkill: cycle() }), 4)
    expect(skills.map(skill => skill.kind)).toEqual(['戦技', '奥義'])
  })

  it('中身が同じなら、作り直した並びも同じとみなす（数や planned が変われば違う）', () => {
    const of = (gaugeNow: number, over: Partial<EnemySkillDto> = {}) =>
      foeSkillsOf(actor('e1', { gauge: gaugeNow, gaugeMax: 10, tacticalSkill: gauge(over), ultimateSkill: cycle() }), 4)
    expect(sameFoeSkills(of(2), of(2))).toBe(true)
    expect(sameFoeSkills(of(2), of(3))).toBe(false)
    expect(sameFoeSkills(of(2), of(2, { planned: true }))).toBe(false)
    expect(sameFoeSkills(null, [])).toBe(true)
    expect(sameFoeSkills(null, of(2))).toBe(false)
  })
})
