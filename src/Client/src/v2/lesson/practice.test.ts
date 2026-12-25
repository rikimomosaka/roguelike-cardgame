// 地図・レリック・報酬の練習に使う、その場だけの旅。
import { describe, expect, it } from 'vitest'
import type { RunSnapshotDto, TileKind } from '../../api/types'
import { actor, state } from '../battle/testBattle'
import { LENS, LESSON_REWARD, afterBattle, atElite, eliteOf, receive, setOut, withLens } from './practice'

const node = (id: number, kind: TileKind, column: number, outgoingNodeIds: number[]) => ({ id, kind, row: 0, column, outgoingNodeIds })
const FIGHT = { encounterId: 'hobgoblin' }

/** サーバーが返す、練習の始まり。もう強敵のマスで戦っている。 */
const started = {
  run: {
    characterId: 'tutorial_tsukasa', currentAct: 1, currentNodeId: 3, visitedNodeIds: [1, 3], currentHp: 80, maxHp: 80, gold: 1000, deck: [{ id: 'universal_common_jab', upgraded: false }],
    relics: [LENS], activeBattle: FIGHT, backpack: { width: 4, height: 3, items: [{ id: 1, definitionId: 'health_potion', position: { x: 0, y: 0 }, shape: '#/#', origin: 'Stored', consumable: true }] },
  },
  map: { startNodeId: 1, bossNodeId: 9, nodes: [node(1, 'Start', 0, [2, 3, 4]), node(2, 'Enemy', 0, []), node(3, 'Enemy', 1, []), node(4, 'Event', 2, [])] },
} as unknown as RunSnapshotDto

describe('練習の旅', () => {
  it('旅立ちの前は、出発点に立ち、レリックも戦闘も無い。真ん中の道の先が強敵になる', () => {
    expect(eliteOf(started)).toBe(3)
    const trip = setOut(started)
    expect(trip.run).toMatchObject({ currentNodeId: 1, visitedNodeIds: [], relics: [], activeBattle: null, gold: 1000 })
    expect(trip.map.nodes.map(({ kind }) => kind)).toEqual(['Start', 'Enemy', 'Elite', 'Event'])
    // 元の物は書き替えない。
    expect(started.map.nodes[2].kind).toBe('Enemy')
    expect(started.run.relics).toEqual([LENS])
  })

  it('道の無い地図では、始めずに断る', () => {
    const closed = { ...started, map: { ...started.map, nodes: started.map.nodes.map(entry => ({ ...entry, outgoingNodeIds: [] })) } }
    expect(() => setOut(closed)).toThrow('no road')
  })

  it('レリックを選ぶと道が開き、強敵のマスへ進むと戦いが始まる', () => {
    const open = withLens(setOut(started))
    expect(open.run).toMatchObject({ relics: [LENS], currentNodeId: 1, visitedNodeIds: [1], activeBattle: null })
    expect(atElite(open, started).run).toMatchObject({ relics: [LENS], currentNodeId: 3, visitedNodeIds: [1, 3], activeBattle: FIGHT })
  })

  it('戦いの後は、残った HP と荷物を引き継ぐ', () => {
    const fighting = atElite(withLens(setOut(started)), started)
    const bag = { width: 4, height: 3, items: [] }
    const after = afterBattle(fighting, state({ allies: [actor('a1', { definitionId: 'hero', currentHp: 71, maxHp: 80 })], backpack: bag }))
    expect(after.run).toMatchObject({ currentHp: 71, maxHp: 80, backpack: bag, activeBattle: null, currentNodeId: 3 })
  })
})

describe('報酬を受け取る', () => {
  const trip = withLens(setOut(started))

  it('ゴールドは増え、ポーションはバックパックの空いた所に入る', () => {
    const gold = receive(LESSON_REWARD, trip, 'gold')
    expect(gold.reward.goldClaimed).toBe(true)
    expect(gold.trip.run.gold).toBe(1300)

    const potion = receive(gold.reward, gold.trip, 'potion')
    expect(potion.reward).toMatchObject({ goldClaimed: true, potionClaimed: true })
    const { items } = potion.trip.run.backpack
    expect(items).toHaveLength(2)
    expect(items[1]).toMatchObject({ id: 2, definitionId: 'health_potion', position: { x: 1, y: 0 }, origin: 'Stored' })
  })

  it('空きの無いバックパックには、何も起きない（練習は止まらない）', () => {
    const full = { ...trip, run: { ...trip.run, backpack: { width: 1, height: 1, items: [] } } }
    const after = receive(LESSON_REWARD, full, 'potion')
    expect(after.reward.potionClaimed).toBe(true)
    expect(after.trip.run.backpack.items).toEqual([])
  })

  it('選んだカードとサモンカードは、デッキに入る', () => {
    const card = receive(LESSON_REWARD, trip, { card: LESSON_REWARD.cardChoices[3] })
    expect(card.reward.cardStatus).toBe('Claimed')
    const summon = receive(card.reward, card.trip, 'summon')
    expect(summon.reward.summonCardClaimed).toBe(true)
    expect(summon.trip.run.deck.map(({ id }) => id)).toEqual(['universal_common_jab', 'universal_epic_whirlwind', LESSON_REWARD.summonCardId])
    // 練習の中身は、次の時のために元のまま残る。
    expect(LESSON_REWARD).toMatchObject({ cardStatus: 'Pending', summonCardClaimed: false, goldClaimed: false })
  })
})
