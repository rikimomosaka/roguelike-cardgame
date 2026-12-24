// 主人公の横に残る物: 残光が再実行する攻撃の印と、仕掛けて待っている伏策。どちらも、サーバーの状態に書いてある物だけ。
import { describe, expect, it } from 'vitest'
import type { BattleReplayCardDto, BattleStateDto, FinisherRecordDto } from '../../api/types'
import { armedTraps, echoStep, plannedText, savedKeeps } from './keeps'
import { actor, card, intent, state } from './testBattle'

const record = (over: Partial<FinisherRecordDto> = {}, count = 3): FinisherRecordDto => ({
  afterimageStacks: 2, plannedAfterimageIntent: null, isPlannedAfterimageIntentAvailable: true, savedByFinisher: true,
  cards: Array.from({ length: count }, (_, index) => ({ playSequence: index + 10, card: { cardInstanceId: `c${index}`, definitionId: 'slash' } as BattleReplayCardDto })),
  ...over,
})
const saved = (over?: Partial<FinisherRecordDto>, count?: number): BattleStateDto => state({ finisherRecord: record(over, count) })

describe('保存された攻撃の印', () => {
  it('使った順に並ぶ。終撃で保存した物は残光が無くても出し、ふつうの記録は残光がある時だけ出す', () => {
    expect(savedKeeps(saved(), null)).toEqual([{ id: '10', at: 0, hot: false }, { id: '11', at: 1, hot: false }, { id: '12', at: 2, hot: false }])
    expect(savedKeeps(saved({ afterimageStacks: 0 }), null)).toHaveLength(3)
    expect(savedKeeps(saved({ savedByFinisher: false }), null)).toHaveLength(3)
    expect(savedKeeps(saved({ savedByFinisher: false, afterimageStacks: 0 }), null)).toEqual([])
    expect(savedKeeps(state(), null)).toEqual([])
  })

  it('残光は、頭から 1 つずつ使う。何巡もする時は、最後の 1 巡で、使った物から消える', () => {
    const steps = [1, 2, 3, 4, 5, 6].map(at => savedKeeps(saved(), { at, of: 6 }))
    expect(steps.map(keeps => keeps.map(keep => `${keep.at}${keep.hot ? '!' : ''}`).join(''))).toEqual(['0!12', '01!2', '012!', '0!12', '1!2', '2!'])
    expect(savedKeeps(saved(), 'spent')).toEqual([])
  })

  it('何枚目かは、サーバーの記録から読む', () => {
    expect(echoStep('afterimage:4/6')).toEqual({ at: 4, of: 6 })
    expect(echoStep('afterimage:continued')).toBeNull()
    expect(echoStep('reprise')).toBeNull()
  })

  it('予定のアタックは、サーバーが計算した値をそのまま書く。計算できない時は、そう書く', () => {
    expect(plannedText(record({ plannedAfterimageIntent: { ...intent(12), attackSingleHits: 2, attackAll: 5, attackAllHits: 1 } }))).toBe('残光の予定アタック値: 単体 12（2回）・全体 5')
    expect(plannedText(record({ isPlannedAfterimageIntentAvailable: false }))).toBe('後続の効果により、残光の予定アタック値を算出できません。')
    expect(plannedText(record())).toBe('現在の状態では、残光の予定アタックはありません。')
    expect(plannedText(record({ isPlannedAfterimageIntentAvailable: null }))).toBeNull()
  })
})

describe('仕掛けた伏策', () => {
  it('除外の中で、発動を待っている札だけ', () => {
    const now = state({
      allies: [actor('hero', { definitionId: 'hero' })],
      exhaustPile: [card('x'), card('trap', { cardDefinitionId: 'snare', isContingencyArmed: true, contingencyTriggerText: '敵の攻撃を受けた時' }), card('old', { isContingencyArmed: false })],
    })
    expect(armedTraps(now)).toEqual([{ id: 'trap', cardId: 'snare', when: '敵の攻撃を受けた時', sprung: false }])
  })
})
