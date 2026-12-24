import { describe, expect, it } from 'vitest'
import type { BattleReplayEntryDto } from '../../api/types'
import { deedIcon, deedsOf, stateAt } from './deeds'
import { entryOf, state, usedCard } from './testBattle'

const me = { participantId: 'p1', actorInstanceId: 'hero' }
const at = (turn: number) => state({ turn })
const ability = (definitionId: string, displayName: string): BattleReplayEntryDto['ability'] =>
  ({ definitionId, displayName, kind: 'characterSkill', description: `${displayName}の文`, energyCost: 0, comboGaugeCost: 3, usesBefore: 0, usesPerTurn: 1 })
const names = (entries: BattleReplayEntryDto[]) => deedsOf(entries, me).map(({ kind, name }) => `${kind}:${name}`)

describe('行動を並べる', () => {
  it('番号の順に並べる。READY・ターンの解決・持ち物の整理・ほかの人の行動は、入れない', () => {
    expect(names([
      entryOf(5, { kind: 'usePotion', card: null, ability: ability('fire', '火炎瓶') }),
      entryOf(1),
      entryOf(2, { kind: 'backpack', card: null }),
      entryOf(3, { kind: 'useCharacterSkill', card: null, ability: ability('tactical', '瞬歩') }),
      entryOf(4, { participantId: 'p2' }),
      entryOf(6, { kind: 'useCharacterSkill', card: null, ability: ability('ultimate', '残光乱舞') }),
      entryOf(7, { kind: 'ready', viewKind: 'feedState', card: null }),
      entryOf(8, { kind: 'resolveTurn', viewKind: 'resolution', isResolution: true, participantId: null, card: null }),
    ])).toEqual(['card:斬撃', 'tactical:瞬歩', 'potion:火炎瓶', 'ultimate:残光乱舞'])
  })

  it('強化したカードには + を付け、その時の文を持つ', () => {
    expect(deedsOf([entryOf(1, { card: usedCard('strike', '斬撃', { isUpgraded: true, description: '敵単体に[V:9]アタック。' }) })], me)).toMatchObject([{ name: '斬撃+', text: '敵単体に[V:9]アタック。' }])
  })

  it('カードの途中で選んだ続きは、そのカードにまとめる。間に受けた効果には、まとめない', () => {
    const received = entryOf(2, { viewKind: 'externalEffect', participantId: 'p1', actorInstanceId: 'h2', card: null, source: { actorInstanceId: 'h2', actorDisplayName: '仲間', actionKind: 'playCard', actionDefinitionId: 'x', actionDisplayName: '励起波' } })
    const deeds = deedsOf([entryOf(1), received, entryOf(3, { kind: 'resolveCardChoice' })], me)
    expect(deeds.map(({ kind, name, entries }) => [kind, name, entries.map(({ sequence }) => sequence)])).toEqual([['card', '斬撃', [1, 3]], ['received', '励起波', [2]]])
  })

  it('続きだけが届いても、壊れない。前と後の状態が無い記録は、見せられないので入れない', () => {
    expect(names([entryOf(1, { kind: 'resolveCardChoice' }), entryOf(2, { stateAfter: null })])).toEqual([])
  })
})

describe('見せ直す時点', () => {
  const deeds = deedsOf([entryOf(1, { stateBefore: at(11), stateAfter: at(12) }), entryOf(2, { stateBefore: at(12), stateAfter: at(13) }), entryOf(3, { kind: 'resolveCardChoice', stateBefore: at(13), stateAfter: at(14) })], me)

  it('0 は最初の行動の前、n は n 件目の後（続きがあれば、その後）', () => {
    expect([0, 1, 2].map(count => stateAt(deeds, count)?.turn)).toEqual([11, 12, 14])
  })

  it('行動が無ければ、見せる物も無い', () => {
    expect(stateAt([], 0)).toBeNull()
  })
})

describe('絵の無いカードの印', () => {
  const foe = { participantId: 'enemy:e1', actorInstanceId: 'e1' } as const
  const plan = (kind: 'attack' | 'block', scope: 'single' | 'random' | 'all' | 'self'): BattleReplayEntryDto['intents'] => [{ kind, scope, amount: 5, hits: 1, targetParticipantId: null, targetActorInstanceId: null }]

  it('攻撃は、当たる範囲で分ける。予告の無い攻撃のカードも、攻撃の印', () => {
    expect((['single', 'all', 'random'] as const).map(scope => deedIcon(entryOf(1, { ...foe, intents: plan('attack', scope) })))).toEqual(['attack', 'attack_all', 'attack_random'])
    expect(deedIcon(entryOf(1, { ...foe, card: usedCard('bite', '噛みつき', { cardType: 'Attack' }) }))).toBe('attack')
  })

  it('ブロック、相手に掛ける物、味方に掛ける物', () => {
    expect(deedIcon(entryOf(1, { ...foe, intents: plan('block', 'self') }))).toBe('block')
    expect(deedIcon(entryOf(1, { ...foe, targetActorInstanceIds: ['hero'] }))).toBe('debuff')
    expect(deedIcon(entryOf(1, { ...foe, targetActorInstanceIds: ['e2'] }))).toBe('buff')
    expect(deedIcon(entryOf(1, { targetActorInstanceIds: ['e1'] }))).toBe('debuff')
  })
})
