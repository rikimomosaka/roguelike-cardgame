// 行動確認の画面に出す物を、サーバーの状態から決める所。
import { describe, expect, it } from 'vitest'
import type { CharacterSkillCatalogEntryDto } from '../../api/types'
import { actorCheckOf, deckCards, orderPile, seatSkills } from './checkModel'
import { actor, card, crew, participant, state } from './testBattle'

const skill = (over: Partial<CharacterSkillCatalogEntryDto>): CharacterSkillCatalogEntryDto => ({
  id: 'tactical', name: '瞬歩', energyCost: 0, comboGaugeCost: 3, oncePerTurn: true, description: '1枚引く。', requiresCardsInHand: false, ...over,
})

describe('味方', () => {
  it('操作している主人公は、直下に写してある手元の物を見せる', () => {
    const base = state({ hand: [card('h1')], drawPile: [card('d1'), card('d2')], discardPile: [card('x1')], energy: 2, comboGauge: 4 })
    // 席の写しが古くても（手元で先に進めた分）、直下の物を使う。
    const now = { ...base, participants: [participant(base, { hand: [], energy: 3, comboGauge: 0, drawPerTurn: 5 })] }
    const check = actorCheckOf(now, 'hero')
    expect(check?.doer).toEqual({ participantId: 'p1', actorInstanceId: 'hero' })
    expect(check?.foe).toBeNull()
    expect(check?.seat).toMatchObject({ energy: 2, energyPerTurn: 3, drawPerTurn: 5, gauge: 4 })
    expect(check?.seat?.piles.map(pile => `${pile.label}${pile.cards.length}`)).toEqual(['手札1', '山札2', '捨札1', '除外0'])
  })

  it('ほかの主人公は、その人の席の物を見せる', () => {
    const now = crew({ a: { hand: ['a1'], comboGauge: 1 }, b: { hand: ['b1', 'b2'], discard: ['b3'], comboGauge: 7, energy: 1 } })
    const check = actorCheckOf(now, 'h-b')
    expect(check?.doer?.participantId).toBe('b')
    expect(check?.seat).toMatchObject({ gauge: 7, energy: 1 })
    expect(check?.seat?.piles.find(pile => pile.id === 'hand')?.cards.map(one => one.instanceId)).toEqual(['b1', 'b2'])
    expect(check?.seat?.piles.find(pile => pile.id === 'discard')?.cards.map(one => one.instanceId)).toEqual(['b3'])
  })

  it('アーツは、続いている物がある時だけ並べる', () => {
    const base = state({ powerCards: [card('p1')] })
    const check = actorCheckOf({ ...base, participants: [participant(base)] }, 'hero')
    expect(check?.seat?.piles.at(-1)).toMatchObject({ id: 'powers', label: 'アーツ' })
  })

  it('山札は名前の順（引く順番を見せない）。ほかは届いた順', () => {
    const cards = [{ name: 'うた' }, { name: 'あめ' }, { name: 'いし' }]
    expect(orderPile('draw', cards).map(one => one.name)).toEqual(['あめ', 'いし', 'うた'])
    expect(orderPile('discard', cards).map(one => one.name)).toEqual(['うた', 'あめ', 'いし'])
  })

  it('戦技・奥義は、要るゲージに届いているかを付ける', () => {
    const skills = seatSkills([skill({}), skill({ id: 'ultimate', name: '残光乱舞', comboGaugeCost: 6, energyCost: 1 }), skill({ id: 'other' })], { gauge: 4, skillUses: {} })
    expect(skills.map(({ kind, name, gaugeCost, energyCost, charged }) => [kind, name, gaugeCost, energyCost, charged]))
      .toEqual([['戦技', '瞬歩', 3, 0, true], ['奥義', '残光乱舞', 6, 1, false]])
    expect(seatSkills(undefined, { gauge: 4, skillUses: {} })).toEqual([])
  })
})

describe('敵', () => {
  const foe = { participantId: 'enemy:e1', actorInstanceId: 'e1', energy: 1, handCount: 2, drawPileCount: 3, discardPileCount: 4, exhaustPileCount: 0, energyPerTurn: 2, drawPerTurn: 2 }

  it('今の状態には枚数しか届かないので、枚数だけを見せる（中身は作らない）', () => {
    const check = actorCheckOf(state({ enemyParticipants: [foe] }), 'e1')
    expect(check?.seat).toBeNull()
    expect(check?.doer).toEqual({ participantId: 'enemy:e1', actorInstanceId: 'e1' })
    expect(check?.foe).toMatchObject({ energy: 1, energyPerTurn: 2, drawPerTurn: 2 })
    expect(check?.foe?.counts).toEqual([{ label: '手札', count: 2 }, { label: '山札', count: 3 }, { label: '捨札', count: 4 }, { label: '除外', count: 0 }])
  })

  it('席の無い敵は、今の様子だけ（行動の記録は読まない）', () => {
    expect(actorCheckOf(state(), 'e2')).toMatchObject({ actor: { instanceId: 'e2' }, doer: null, seat: null, foe: null })
  })

  it('戦場にいない人は、出さない', () => {
    expect(actorCheckOf(state({ enemies: [actor('e1')] }), 'e9')).toBeNull()
  })

  it('行動デッキは、同じカードを 1 枚にまとめて枚数を添える', () => {
    const deck = [
      { cardId: 'enemy_slam', count: 2, upgraded: false, priority: 0 }, { cardId: 'enemy_guard', count: 1, upgraded: false, priority: 0 },
      { cardId: 'enemy_slam', count: 3, upgraded: false, priority: 1 }, { cardId: 'enemy_slam', count: 1, upgraded: true, priority: 0 }, { cardId: 'enemy_none', count: 0, upgraded: false, priority: 0 },
    ]
    expect(deckCards(deck)).toEqual([
      { cardId: 'enemy_slam', upgraded: false, count: 5 }, { cardId: 'enemy_guard', upgraded: false, count: 1 }, { cardId: 'enemy_slam', upgraded: true, count: 1 },
    ])
    expect(deckCards(null)).toEqual([])
  })
})
