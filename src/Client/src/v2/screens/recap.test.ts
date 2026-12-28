// 旅の振り返りと、キャラクターごとの通算: 旅の記録に載っている物を数えるだけ。
import { describe, expect, it } from 'vitest'
import type { RunResultDto, RunResultJourneyEntryDto, TileKind } from '../../api/types'
import { heroTallies, recapOf } from './recap'

const step = (act: number, kind: TileKind, resolvedKind: TileKind | null = null): RunResultJourneyEntryDto => ({ act, nodeId: 0, kind, resolvedKind })
const record = (over: Partial<RunResultDto> = {}) => ({
  runId: 'r1', outcome: 'Cleared', actReached: 1, nodesVisited: 0, playSeconds: 0, characterId: 'default', finalHp: 1, finalMaxHp: 80, finalGold: 0,
  finalDeck: [], finalRelics: [], acquiredRelicIds: [], acquiredPotionIds: [], encounteredEnemyIds: [], endedAtUtc: '2026-12-24T00:00:00Z', journeyLog: [], ...over,
}) as RunResultDto

describe('旅の振り返り', () => {
  it('踏んだマスを種類ごとに数える（出発点は数えない。「不明」のマスは、開けた中身で数える）', () => {
    const recap = recapOf(record({
      journeyLog: [step(1, 'Start'), step(1, 'Enemy'), step(1, 'Unknown', 'Enemy'), step(1, 'Unknown', 'Event'), step(1, 'Rest'), step(1, 'Elite'), step(1, 'Boss'), step(2, 'Start'), step(2, 'Enemy')],
    }))
    expect(recap.tiles.map(tile => `${tile.name}${tile.count}`)).toEqual(['戦闘3', '強敵1', 'ボス1', 'イベント1', '休憩所1'])
  })

  it('途中で終わった旅だけ、最後にいたマスを出す', () => {
    const journeyLog = [step(1, 'Start'), step(1, 'Enemy'), step(2, 'Start'), step(2, 'Unknown', 'Elite')]
    expect(recapOf(record({ outcome: 'GameOver', journeyLog })).last).toEqual({ act: 2, name: '強敵' })
    expect(recapOf(record({ outcome: 'Abandoned', journeyLog })).last).toEqual({ act: 2, name: '強敵' })
    expect(recapOf(record({ outcome: 'Cleared', journeyLog })).last).toBeNull()
    expect(recapOf(record({ outcome: 'Returned', journeyLog })).last).toBeNull()
    // 歩いた道の記録が無い古い旅。
    expect(recapOf(record({ outcome: 'GameOver' })).last).toBeNull()
  })

  it('出会った敵・手に入れたレリック・強化したカードを数える。項目の無い古い記録は 0', () => {
    const recap = recapOf(record({
      encounteredEnemyIds: ['a', 'b', 'c'], acquiredRelicIds: ['x'],
      finalDeck: [{ id: 'jab', upgraded: true }, { id: 'jab', upgraded: false }, { id: 'guard', upgraded: true }],
    }))
    expect(recap).toMatchObject({ foes: 3, relics: 1, upgraded: 2 })
    expect(recapOf({ ...record(), encounteredEnemyIds: undefined, acquiredRelicIds: undefined, journeyLog: undefined } as unknown as RunResultDto))
      .toMatchObject({ foes: 0, relics: 0, upgraded: 0, tiles: [], last: null })
  })
})

describe('キャラクターごとの通算', () => {
  it('旅の回数・踏破・帰還・いちばん奥の層を、キャラクターごとに数える。旅の多い順に並べる', () => {
    const runs = [
      record({ characterId: 'striker_shion', outcome: 'GameOver', actReached: 2 }),
      record({ characterId: 'default', outcome: 'Cleared', actReached: 3 }),
      record({ characterId: 'default', outcome: 'Returned', actReached: 1 }),
      record({ characterId: 'default', outcome: 'Abandoned', actReached: 2 }),
      record({ characterId: 'striker_cain', outcome: 'Returned', actReached: 1 }),
    ]
    expect(heroTallies(runs)).toEqual([
      { characterId: 'default', runs: 3, cleared: 1, returned: 1, bestAct: 3 },
      { characterId: 'striker_shion', runs: 1, cleared: 0, returned: 0, bestAct: 2 },
      { characterId: 'striker_cain', runs: 1, cleared: 0, returned: 1, bestAct: 1 },
    ])
    expect(heroTallies([])).toEqual([])
  })
})
