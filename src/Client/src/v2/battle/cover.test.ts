// かばう（ガーディアンのクラス特性）の読み取り: かばう相手は、ガーディアンを動かす人が選択状態にしている味方。
import { describe, expect, it } from 'vitest'
import type { CharacterCatalog } from '../../api/catalog'
import type { BattleStateDto } from '../../api/types'
import { coverLinks, coversByTarget, isGuardianSeat } from './cover'
import { actor, crew, type Seat } from './testBattle'

const CHARACTERS = {
  mire: { characterClass: 'Guardian' }, baldo: { characterClass: 'Guardian' }, sera: { characterClass: 'Striker' }, yuno: { characterClass: 'Tactician' },
} as unknown as CharacterCatalog

/** 味方の並び: 0 = h-g（ミレイユ）、1 = h-s（セラ）、2 = h-b（バルド）…の順。呼んだ仲間（pet）は最後で、席を持たない。 */
function party(seats: Record<string, Seat>, over: Partial<BattleStateDto> = {}, pet = true): BattleStateDto {
  const base = crew(seats, over)
  return { ...base, allies: pet ? [...base.allies, actor('pet', { slotIndex: 9 })] : base.allies }
}
const pairs = (state: BattleStateDto) => coverLinks(state, CHARACTERS).map(link => [link.characterId, link.targetId])

describe('かばっている組', () => {
  it('手動のガーディアンは、選択状態にしている味方をかばう。動かしている席は直下の選択、ほかの席は席の選択から読む', () => {
    // 直下は 1 人目（g）の物。g はセラ（1）を選び、2 人目のガーディアン（b）は呼んだ仲間（3）を選んでいる。
    const state = party({ g: { characterId: 'mire', targetAllyIndex: 0 }, s: { characterId: 'sera', targetAllyIndex: 0 }, b: { characterId: 'baldo', targetAllyIndex: 3 } }, { targetAllyIndex: 1 })
    expect(coverLinks(state, CHARACTERS)).toEqual([
      { seatId: 'g', guardianId: 'h-g', characterId: 'mire', targetId: 'h-s' },
      { seatId: 'b', guardianId: 'h-b', characterId: 'baldo', targetId: 'pet' },
    ])
    // ほかの人の画面（セラを動かしている）: g の選択は、席の欄から読む。
    const seen = party({ g: { characterId: 'mire', targetAllyIndex: 1 }, s: { characterId: 'sera', targetAllyIndex: 0 }, b: { characterId: 'baldo', targetAllyIndex: 2 } }, { controlledParticipantId: 's', targetAllyIndex: 0 })
    expect(pairs(seen)).toEqual([['mire', 'h-s']])
  })

  it('選択を替えると、印の相手もすぐ替わる（返事を待たずに直下だけが変わった時）', () => {
    const state = party({ g: { characterId: 'mire', targetAllyIndex: 1 }, s: { characterId: 'sera' } }, { targetAllyIndex: 1 })
    expect(pairs(state)).toEqual([['mire', 'h-s']])
    expect(pairs({ ...state, targetAllyIndex: 2 })).toEqual([['mire', 'pet']])
  })

  it('自分自身か、ほかのガーディアンを選んでいる間は、かばわない', () => {
    const seats = { g: { characterId: 'mire' }, s: { characterId: 'sera' }, b: { characterId: 'baldo', targetAllyIndex: 2 } }
    expect(pairs(party(seats, { targetAllyIndex: 0 }))).toEqual([])
    expect(pairs(party(seats, { targetAllyIndex: 2 }))).toEqual([])
    expect(pairs(party(seats, { targetAllyIndex: null }))).toEqual([])
  })

  it('ガーディアンではない人の選択は、かばう相手にならない', () => {
    const state = party({ s: { characterId: 'sera' }, y: { characterId: 'yuno', targetAllyIndex: 0 } }, { targetAllyIndex: 1 })
    expect(pairs(state)).toEqual([])
  })

  it('何人ものガーディアンが、同じ人をかばえる（席の順に並ぶ）', () => {
    const state = party({ g: { characterId: 'mire' }, s: { characterId: 'sera' }, b: { characterId: 'baldo', targetAllyIndex: 1 } }, { targetAllyIndex: 1 })
    expect(pairs(state)).toEqual([['mire', 'h-s'], ['baldo', 'h-s']])
    expect([...coversByTarget(coverLinks(state, CHARACTERS))].map(([target, links]) => [target, links.map(link => link.seatId)])).toEqual([['h-s', ['g', 'b']]])
  })

  it('かばう側か相手が倒れている・場にいない時は、印を出さない', () => {
    expect(pairs(party({ g: { characterId: 'mire', hp: 0 }, s: { characterId: 'sera' } }, { targetAllyIndex: 1 }))).toEqual([])
    expect(pairs(party({ g: { characterId: 'mire' }, s: { characterId: 'sera', hp: 0 } }, { targetAllyIndex: 1 }))).toEqual([])
    expect(pairs(party({ g: { characterId: 'mire' }, s: { characterId: 'sera' } }, { targetAllyIndex: 7 }))).toEqual([])
  })

  it('CPU が動かす席は、エンジンが決めた相手（guardTargetInstanceId）。届いていなければ、その席の選択中の味方', () => {
    const cpu = (guard: string | null | undefined, targetAllyIndex: number) =>
      party({ s: { characterId: 'sera' }, g: { characterId: 'mire', controllerKind: 'Cpu', guardTargetInstanceId: guard, targetAllyIndex } })
    expect(pairs(cpu('pet', 1))).toEqual([['mire', 'pet']])
    expect(pairs(cpu(null, 0))).toEqual([['mire', 'h-s']])
    expect(pairs(cpu(undefined, 1))).toEqual([])
    // 手動の席は、古い欄が残っていても、選択中の味方だけを見る。
    const manual = party({ s: { characterId: 'sera' }, g: { characterId: 'mire', guardTargetInstanceId: 'pet', targetAllyIndex: 0 } })
    expect(pairs(manual)).toEqual([['mire', 'h-s']])
  })

  it('席の無い古い状態・図鑑がまだ無い時でも、落ちない', () => {
    const { participants: _none, ...old } = party({ g: { characterId: 'mire' }, s: { characterId: 'sera' } }, { targetAllyIndex: 1 })
    void _none
    expect(coverLinks(old, CHARACTERS)).toEqual([])
    expect(coverLinks(party({ g: { characterId: 'mire' }, s: { characterId: 'sera' } }, { targetAllyIndex: 1 }), null)).toEqual([])
  })
})

describe('ガーディアンの席', () => {
  it('ガーディアンかどうかは、キャラクターのクラスで決める', () => {
    expect(isGuardianSeat({ characterId: 'mire' }, CHARACTERS)).toBe(true)
    expect(isGuardianSeat({ characterId: 'sera' }, CHARACTERS)).toBe(false)
    expect(isGuardianSeat({ characterId: 'mire' }, null)).toBe(false)
    expect(isGuardianSeat(null, CHARACTERS)).toBe(false)
  })
})
