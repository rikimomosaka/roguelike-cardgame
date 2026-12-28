// 判断支援（案 7 の 1 段目）: 受けるアタックの予告の合計は、敵の頭上の数（Core が解決した値）を足すだけ。
import { describe, expect, it } from 'vitest'
import { projectStateForParticipant } from '../../screens/battleScreen/partyControl'
import { outlookOf, outlookTip, sameOutlook } from './outlook'
import { actor, crew, intent, state } from './testBattle'

describe('受けるアタックの予告の合計', () => {
  it('敵の頭上の単体・ランダム・全体の数を、そのまま足す（位相や手薄を、画面で掛け直さない）', () => {
    const battle = state({
      allies: [actor('hero', { definitionId: 'hero', blockDisplay: 6, statuses: { vulnerable: 2 }, phase: 'motion' })],
      enemies: [
        actor('e1', { intent: { ...intent(11), attackHits: 2, attackSingleHits: 2 } }),
        actor('e2', { slotIndex: 1, intent: { ...intent(0), attackSingle: null, attackSingleHits: null, attackRandom: 9, attackRandomHits: 3, attackAll: 4, attackAllHits: 1, attackHits: 4 } }),
      ],
    })
    expect(outlookOf(battle)).toEqual({ heroId: 'hero', total: 24, single: 11, random: 9, all: 4, hits: 6, foes: 2 })
  })

  it('倒れた敵・アタックを予告していない敵は数えない。だれも予告していなければ、何も出さない', () => {
    const quiet = { ...intent(0), attackSingle: null, attackSingleHits: null, attackHits: null, block: 8, hasBuff: true }
    const battle = state({ enemies: [actor('e1', { currentHp: 0, intent: intent(30) }), actor('e2', { slotIndex: 1, intent: quiet })] })
    expect(outlookOf(battle)).toBeNull()
    expect(outlookOf({ ...battle, enemies: [...battle.enemies, actor('e3', { slotIndex: 2, intent: intent(0) })] })).toMatchObject({ total: 0, foes: 1 })
  })

  it('戦いが終わった後と、操作している主人公が倒れている間は出さない', () => {
    const battle = state({ enemies: [actor('e1', { intent: intent(7) })] })
    expect(outlookOf(battle)?.total).toBe(7)
    expect(outlookOf({ ...battle, outcome: 'Victory' })).toBeNull()
    expect(outlookOf({ ...battle, allies: [actor('hero', { definitionId: 'hero', currentHp: 0 })] })).toBeNull()
  })

  it('何人かで戦う時は、動かしている人の分（サーバーが、その人に合わせて求めた予告）を足す', () => {
    const base = crew({ a: {}, b: {} })
    const battle = { ...base, enemies: [actor('e1', { intent: intent(10), intentByMember: { a: intent(10), b: intent(15) } }), actor('e2', { slotIndex: 1, intent: intent(4) })] }
    expect(outlookOf(projectStateForParticipant(battle, 'a'))).toMatchObject({ heroId: 'h-a', total: 14 })
    expect(outlookOf(projectStateForParticipant(battle, 'b'))).toMatchObject({ heroId: 'h-b', total: 19 })
  })

  it('説明には、内訳と今のブロック、入っていない物（これから引くカード・ランダムな効果・かばう・護衛）を書く', () => {
    const tip = outlookTip({ heroId: 'hero', total: 24, single: 11, random: 9, all: 4, hits: 6, foes: 2 }, 6)
    expect(tip.name).toBe('受けるアタックの予告')
    expect(tip.desc).toContain('単体 11・ランダム 9・全体 4、合わせて6回')
    expect(tip.desc).toContain('今のブロックは 6')
    for (const word of ['ブロックやバリアで防ぐ前', '全部この人に向かうもの', 'これから引くカード', 'ランダムな効果', 'かばう・護衛']) expect(tip.desc).toContain(word)
  })

  it('中身が同じなら、同じ物として扱う（描き直さない）', () => {
    const one = { heroId: 'hero', total: 7, single: 7, random: 0, all: 0, hits: 1, foes: 1 }
    expect(sameOutlook(one, { ...one })).toBe(true)
    expect(sameOutlook(one, { ...one, total: 8, single: 8 })).toBe(false)
    expect(sameOutlook(null, undefined)).toBe(false)
    expect(sameOutlook(null, null)).toBe(true)
  })
})
