// 敵の戦技・奥義（CombatActorDto.skills）を、画面に出す形に直す所。
import { describe, expect, it } from 'vitest'
import type { EnemySkillDto } from '../../api/types'
import { foeSkillLabel, foeSkillsOf, meterLine, meterText, sameFoeSkills, turnsLeftText } from './foeSkills'
import { actor } from './testBattle'

const gauge = (over: Partial<EnemySkillDto> = {}): EnemySkillDto => ({ kind: 'technique', name: '鈴鳴らし', mode: 'gauge', gauge: 2, gaugeMax: 5, ...over })
const cycle = (over: Partial<EnemySkillDto> = {}): EnemySkillDto => ({ kind: 'ultimate', name: '大嵐', description: '敵全体に12アタック。', mode: 'turnCycle', cycleTurns: 3, nextTurn: 6, ...over })

describe('サーバーが送って来ない間', () => {
  it('項目が無い・null・空なら、何も出さない', () => {
    expect(foeSkillsOf(actor('e1'), 1)).toEqual([])
    expect(foeSkillsOf(actor('e1', { skills: null }), 1)).toEqual([])
    expect(foeSkillsOf(actor('e1', { skills: [] }), 1)).toEqual([])
  })

  it('名前の無い物・配列でない物は、読み飛ばす', () => {
    expect(foeSkillsOf(actor('e1', { skills: [gauge({ name: '' })] }), 1)).toEqual([])
    expect(foeSkillsOf({ skills: 'x' as unknown as EnemySkillDto[] }, 1)).toEqual([])
  })
})

describe('ゲージ型', () => {
  it('今のゲージと要るゲージを「2/5」で出す', () => {
    const [skill] = foeSkillsOf(actor('e1', { skills: [gauge()] }), 1)
    expect(skill).toMatchObject({ id: 'tactical', kind: '戦技', name: '鈴鳴らし', description: '', meter: { mode: 'gauge', now: 2, max: 5, filled: 0.4 } })
    expect(meterText(skill.meter)).toBe('2/5')
    expect(foeSkillLabel(skill)).toBe('戦技「鈴鳴らし」 2/5')
    expect(meterLine(skill.meter)).toBe('ゲージ 2/5。貯まると発動して、ゲージを使う。')
  })

  it('要る数より多くは出さず、貯まったら「発動できる」と書く', () => {
    const [skill] = foeSkillsOf(actor('e1', { skills: [gauge({ gauge: 9 })] }), 1)
    expect(meterText(skill.meter)).toBe('5/5')
    expect(meterLine(skill.meter)).toContain('（発動できる）')
  })

  it('要る数が届いていなければ、名前だけ', () => {
    const [skill] = foeSkillsOf(actor('e1', { skills: [gauge({ gaugeMax: null })] }), 1)
    expect(skill.meter).toBeNull()
    expect(foeSkillLabel(skill)).toBe('戦技「鈴鳴らし」')
  })
})

describe('周期型', () => {
  it('次に発動するターンまでを「あとNターン」で出す。そのターンは「このターン」', () => {
    const at = (turn: number) => foeSkillsOf(actor('e1', { skills: [cycle()] }), turn)[0]
    expect(meterText(at(4).meter)).toBe('あと2ターン')
    expect(meterText(at(5).meter)).toBe('あと1ターン')
    expect(meterText(at(6).meter)).toBe('このターン')
    // 次のターンの番号が古いまま届いても、負の数にはしない。
    expect(meterText(at(7).meter)).toBe('このターン')
    expect(turnsLeftText(0)).toBe('このターン')
  })

  it('詳しい 1 行には、周期と、次のターンの番号も書く', () => {
    const [skill] = foeSkillsOf(actor('e1', { skills: [cycle()] }), 4)
    expect(skill).toMatchObject({ id: 'ultimate', kind: '奥義', description: '敵全体に12アタック。' })
    expect(meterLine(skill.meter)).toBe('3ターンごとに発動。次はターン6（あと2ターン）。')
    expect(meterLine(foeSkillsOf(actor('e1', { skills: [cycle({ cycleTurns: null })] }), 4)[0].meter)).toBe('次はターン6（あと2ターン）。')
  })

  it('次のターンが届いていなければ、名前だけ', () => {
    expect(foeSkillsOf(actor('e1', { skills: [cycle({ nextTurn: undefined })] }), 4)[0].meter).toBeNull()
  })
})

describe('並び', () => {
  it('ボスは両方持てる。戦技、奥義の順に並べる', () => {
    const skills = foeSkillsOf(actor('e1', { skills: [cycle(), gauge()] }), 1)
    expect(skills.map(skill => skill.kind)).toEqual(['戦技', '奥義'])
  })

  it('戦技は、味方の技の呼び方（tactical）で届いても受け取る', () => {
    const [skill] = foeSkillsOf(actor('e1', { skills: [gauge({ kind: 'tactical' as EnemySkillDto['kind'] })] }), 1)
    expect(skill.kind).toBe('戦技')
  })

  it('中身が同じなら、作り直した並びも同じとみなす（数が変われば違う）', () => {
    const of = (turn: number, over: Partial<EnemySkillDto> = {}) => foeSkillsOf(actor('e1', { skills: [gauge(over), cycle()] }), turn)
    expect(sameFoeSkills(of(1), of(1))).toBe(true)
    expect(sameFoeSkills(of(1), of(2))).toBe(false)
    expect(sameFoeSkills(of(1), of(1, { gauge: 3 }))).toBe(false)
    expect(sameFoeSkills(null, [])).toBe(true)
    expect(sameFoeSkills(null, of(1))).toBe(false)
  })
})
