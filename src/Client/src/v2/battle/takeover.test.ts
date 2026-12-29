// 行動確認で見ている人ごとの、手元の道具の姿（主人公・敵向け・呼んだ仲間）と、右下に並べる敵の戦技・奥義。
import { describe, expect, it } from 'vitest'
import type { CombatActorDto, EnemySkillDto } from '../../api/types'
import { BASE, FOE, themeOf } from '../ui/heroThemes'
import { deskLookOf, watchedFoeSkills } from './takeover'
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
