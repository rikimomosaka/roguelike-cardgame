// 行動確認で見ている人ごとの、手元の道具の姿（主人公・敵向け・呼んだ仲間）と、右下に並べる敵の戦技・奥義。
import { describe, expect, it } from 'vitest'
import type { BattleStateDto, CombatActorDto, EnemySkillDto } from '../../api/types'
import { BASE, FOE, themeOf } from '../ui/heroThemes'
import { deskLookOf, usesGauge, watchedFoeSkills, watchedSkills } from './takeover'
import { actor } from './testBattle'

const UNITS = { wisp: { id: 'wisp' } }

describe('deskLookOf（見ている人の、手元の道具の姿）', () => {
  it('主人公は、そのキャラの姿（表に無いキャラは、元の姿）', () => {
    expect(deskLookOf({ side: 'Ally', definitionId: 'hero' }, 'striker_shion', UNITS)).toEqual({ kind: 'hero', theme: themeOf('striker_shion') })
    expect(deskLookOf({ side: 'Ally', definitionId: 'hero' }, 'someone_new', UNITS)).toEqual({ kind: 'hero', theme: BASE })
  })

  it('敵は、敵向けの姿', () => {
    expect(deskLookOf({ side: 'Enemy', definitionId: 'slime' }, null, UNITS)).toEqual({ kind: 'foe', theme: FOE })
    // 敵と同じ ID の召喚ユニットがいても、敵の側にいれば敵。
    expect(deskLookOf({ side: 'Enemy', definitionId: 'wisp' }, null, UNITS).kind).toBe('foe')
  })

  it('味方にした敵（召喚ユニットの図鑑にいない味方）は、味方の側にいても敵向けの姿', () => {
    expect(deskLookOf({ side: 'Ally', definitionId: 'jaw_worm' }, null, UNITS)).toEqual({ kind: 'foe', theme: FOE })
    // 図鑑がまだ届いていない間も、主人公の姿にはしない。
    expect(deskLookOf({ side: 'Ally', definitionId: 'jaw_worm' }, null, null).kind).toBe('foe')
    expect(deskLookOf({ side: 'Ally', definitionId: '' }, undefined, undefined).kind).toBe('foe')
  })

  it('呼んだ仲間（召喚ユニットの図鑑にいる）は、だれの物でもない元の姿', () => {
    expect(deskLookOf({ side: 'Ally', definitionId: 'wisp' }, null, UNITS)).toEqual({ kind: 'plain', theme: BASE })
  })
})

describe('watchedFoeSkills（敵の画面で、右下に並べる戦技・奥義）', () => {
  const skill = (over: Partial<EnemySkillDto>): EnemySkillDto => ({
    name: '粘液の壁', description: '', triggerKind: 'gauge', triggerText: '', gaugeCost: 5, periodTurns: null, firstTurn: null, effects: [], planned: false, ready: false,
    nextTurn: null, turnsRemaining: null, ...over,
  })
  const foe = (over: Partial<CombatActorDto> = {}) => actor('e1', {
    side: 'Enemy', gauge: 2, gaugeMax: 10, tacticalSkill: skill({}),
    ultimateSkill: skill({ name: '大津波', triggerKind: 'turnCycle', gaugeCost: null, periodTurns: 3, firstTurn: 3, nextTurn: 3, turnsRemaining: 1 }), ...over,
  })

  it('敵の戦技・奥義を、戦技 → 奥義の順に返す（ゲージ型も周期型も）', () => {
    expect(watchedFoeSkills(foe(), 2).map(one => [one.id, one.name])).toEqual([['tactical', '粘液の壁'], ['ultimate', '大津波']])
  })

  it('持たない敵・味方の側の人・見ている人がいない時は、空', () => {
    expect(watchedFoeSkills(foe({ tacticalSkill: null, ultimateSkill: null }), 2)).toEqual([])
    expect(watchedFoeSkills(foe({ side: 'Ally' }), 2)).toEqual([])
    expect(watchedFoeSkills(undefined, 2)).toEqual([])
  })
})

describe('見ている敵の戦技・奥義の札（左下）', () => {
  const skill = (over: Partial<EnemySkillDto>): EnemySkillDto => ({
    name: '技', description: '説明。', triggerKind: 'gauge', triggerText: '', gaugeCost: null, periodTurns: null, firstTurn: null, effects: [],
    planned: false, ready: false, nextTurn: null, turnsRemaining: null, ...over,
  } as EnemySkillDto)
  const foe = (over: Partial<CombatActorDto>) => ({ side: 'Enemy', gauge: 2, gaugeMax: 10, tacticalSkill: null, ultimateSkill: null, ...over }) as CombatActorDto
  const desk = { turn: 2 } as BattleStateDto

  it('周期型（決まったターンごとに使う）も、ゲージ型と同じ札で出す。要るゲージは 0 で、あと何ターンかを添える', () => {
    const views = watchedSkills(desk, foe({
      tacticalSkill: skill({ name: '粘液の壁', triggerText: 'ゲージ5で使用', gaugeCost: 5 }),
      ultimateSkill: skill({ name: '大津波', triggerKind: 'turnCycle', triggerText: '3ターンごとに使用', periodTurns: 3, firstTurn: 3, nextTurn: 3, turnsRemaining: 1 }),
    }), null)
    expect(views.map(view => [view.id, view.name, view.gaugeCost, view.reason, view.note])).toEqual([
      ['tactical', '粘液の壁', 5, 'ゲージ不足 2/5', undefined],
      ['ultimate', '大津波', 0, 'あと1ターン', 'あと1ターン'],
    ])
    expect(views[1].description).toContain('次はターン3（あと1ターン）')
    expect(usesGauge(views)).toBe(true)
  })

  it('このターンに使う周期型は「このターン」。周期型だけの敵は、ゲージを出さない', () => {
    const due = watchedSkills({ turn: 3 } as BattleStateDto, foe({ ultimateSkill: skill({ name: '大津波', triggerKind: 'turnCycle', periodTurns: 3, nextTurn: 3, turnsRemaining: 0, planned: true }) }), null)
    expect(due.map(view => [view.gaugeCost, view.reason, view.note, view.filled])).toEqual([[0, null, 'このターン', 1]])
    expect(usesGauge(due)).toBe(false)
    // あと何ターンかが届いていなくても、次のターンから数える。
    const counted = watchedSkills(desk, foe({ tacticalSkill: skill({ triggerKind: 'turnCycle', nextTurn: 5 }) }), null)
    expect(counted.map(view => [view.gaugeCost, view.note])).toEqual([[0, 'あと3ターン']])
  })

  it('戦技・奥義を持たない敵（弱い敵など）・名前や数が届いていない物は、札を出さない', () => {
    expect(watchedSkills(desk, foe({}), null)).toEqual([])
    expect(watchedSkills(desk, foe({ tacticalSkill: skill({ name: '' }), ultimateSkill: skill({ triggerKind: 'turnCycle', nextTurn: null }) }), null)).toEqual([])
    expect(usesGauge([])).toBe(false)
  })

  it('味方にした敵も、戦技・奥義が届いていれば、同じ札で出す', () => {
    const views = watchedSkills(desk, foe({ side: 'Ally', ultimateSkill: skill({ name: '大津波', triggerKind: 'turnCycle', nextTurn: 4, turnsRemaining: 2 }) }), null)
    expect(views.map(view => [view.name, view.gaugeCost, view.note])).toEqual([['大津波', 0, 'あと2ターン']])
  })
})
