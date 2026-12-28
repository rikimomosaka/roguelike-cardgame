// 判断支援（案 7）: サーバーの見立て（state.outlook）があればそれを読み、無ければ敵の頭上の数を足すだけ。画面では計算しない。
import { describe, expect, it } from 'vitest'
import type { BattleOutlookAllyDto, BattleOutlookEnemyDto, BattleStateDto } from '../../api/types'
import { projectStateForParticipant } from '../../screens/battleScreen/partyControl'
import { applyChange } from './playback'
import { foeOutlooksOf, outlookLabel, outlookMarks, outlookOf, outlookTip, sameFoeOutlook, sameOutlook, trendLine, type Outlook } from './outlook'
import { actor, crew, intent, state } from './testBattle'

const ally = (instanceId: string, over: Partial<BattleOutlookAllyDto> = {}): BattleOutlookAllyDto =>
  ({ instanceId, incomingTotal: 0, incomingRandomTotal: 0, hits: 0, hpLossAfterBlock: 0, justGuardShortfall: null, hasUncertain: false, ...over })
const foe = (instanceId: string, over: Partial<BattleOutlookEnemyDto> = {}): BattleOutlookEnemyDto =>
  ({ instanceId, killableByReserved: false, attackTotal: 0, attackBaseTotal: 0, ...over })
/** 敵の頭上の数を足しただけの値（古いサーバー）。 */
const summed = (over: Partial<Outlook> = {}): Outlook =>
  ({ heroId: 'hero', source: 'intents', total: 0, random: 0, hits: 0, single: 0, all: 0, foes: 0, hpLoss: null, guardShort: null, uncertain: false, ...over })
/** サーバーの見立て。 */
const solved = (over: Partial<Outlook> = {}): Outlook => summed({ source: 'solved', hpLoss: 0, ...over })

describe('見立ての無いサーバー: 敵の頭上の予告の合計', () => {
  it('敵の頭上の単体・ランダム・全体の数を、そのまま足す（位相や手薄を、画面で掛け直さない）', () => {
    const battle = state({
      allies: [actor('hero', { definitionId: 'hero', blockDisplay: 6, statuses: { vulnerable: 2 }, phase: 'motion' })],
      enemies: [
        actor('e1', { intent: { ...intent(11), attackHits: 2, attackSingleHits: 2 } }),
        actor('e2', { slotIndex: 1, intent: { ...intent(0), attackSingle: null, attackSingleHits: null, attackRandom: 9, attackRandomHits: 3, attackAll: 4, attackAllHits: 1, attackHits: 4 } }),
      ],
    })
    expect(outlookOf(battle)).toEqual(summed({ total: 24, single: 11, random: 9, all: 4, hits: 6, foes: 2 }))
    expect(foeOutlooksOf(battle).size).toBe(0)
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

  it('説明には、内訳と今のブロック、入っていない物（これから引くカード・ランダムな効果・かばう・護衛）を書く。札は、赤い合計だけ', () => {
    const one = summed({ total: 24, single: 11, random: 9, all: 4, hits: 6, foes: 2 })
    const tip = outlookTip(one, 6)
    expect(tip.name).toBe('受けるアタックの予告')
    expect(tip.desc).toContain('単体 11・ランダム 9・全体 4、合わせて6回')
    expect(tip.desc).toContain('今のブロックは 6')
    for (const word of ['ブロックやバリアで防ぐ前', '全部この人に向かうもの', 'これから引くカード', 'ランダムな効果', 'かばう・護衛']) expect(tip.desc).toContain(word)
    // 予告のランダムは、もう合計に入っているので、分けて出さない。防いだ後の減りは、分からないので出さない。
    expect(outlookMarks(one)).toEqual({ tone: 'ruby', extra: 0, note: null })
    expect(outlookLabel(one)).toBe('受けるアタックの予告 合計24')
  })
})

describe('サーバーの見立て（state.outlook）', () => {
  /** 敵 2 体がアタックを予告していて、主人公に 12（2 回）・ランダム 9 が向かう。 */
  const battle = (mine: Partial<BattleOutlookAllyDto> = {}, foes: BattleOutlookEnemyDto[] = [foe('e1', { attackTotal: 18, attackBaseTotal: 18 }), foe('e2', { attackTotal: 9, attackBaseTotal: 9 })]): BattleStateDto => state({
    allies: [actor('hero', { definitionId: 'hero', blockDisplay: 8 }), actor('pet', { slotIndex: 1 })],
    enemies: [actor('e1', { intent: intent(18) }), actor('e2', { slotIndex: 1, intent: { ...intent(0), attackSingle: null, attackRandom: 9 } })],
    outlook: { allies: [ally('pet', { incomingTotal: 6, hits: 1, hpLossAfterBlock: 6 }), ally('hero', { incomingTotal: 12, incomingRandomTotal: 9, hits: 2, hpLossAfterBlock: 4, justGuardShortfall: 4, ...mine })], enemies: foes },
  })

  it('操作している主人公の値を、そのまま使う（敵の頭上の数を足し直さない。かばう・護衛の肩代わりは、もう入っている）', () => {
    expect(outlookOf(battle())).toEqual(solved({ total: 12, random: 9, hits: 2, hpLoss: 4, guardShort: 4 }))
  })

  it('受けるアタックが無ければ、何も出さない。見立てに自分がいなければ、敵の頭上の数で代わりにする', () => {
    expect(outlookOf(battle({ incomingTotal: 0, incomingRandomTotal: 0, hits: 0, hpLossAfterBlock: 0 }))).toBeNull()
    // ランダムの分だけでも、出す。
    expect(outlookOf(battle({ incomingTotal: 0, hits: 0, hpLossAfterBlock: 0, justGuardShortfall: null }))).toEqual(solved({ random: 9 }))
    const lone = battle()
    expect(outlookOf({ ...lone, outlook: { allies: [], enemies: lone.outlook!.enemies } })).toMatchObject({ source: 'intents', total: 27 })
    expect(outlookOf({ ...lone, outlook: null })).toMatchObject({ source: 'intents', total: 27 })
  })

  it('何人かで戦う時は、動かしている人の値', () => {
    const base = crew({ a: {}, b: {} })
    const party = { ...base, enemies: [actor('e1', { intent: intent(10) })], outlook: { allies: [ally('h-a', { incomingTotal: 10, hits: 1, hpLossAfterBlock: 10 }), ally('h-b', { incomingTotal: 3, hits: 1 })], enemies: [foe('e1', { attackTotal: 10, attackBaseTotal: 10 })] } }
    expect(outlookOf(projectStateForParticipant(party, 'a'))).toMatchObject({ heroId: 'h-a', source: 'solved', total: 10, hpLoss: 10 })
    expect(outlookOf(projectStateForParticipant(party, 'b'))).toMatchObject({ heroId: 'h-b', source: 'solved', total: 3, hpLoss: 0 })
  })

  it('ジャストガードまでの不足は、0 以上の数だけを使う（無い・負の数は、出さない）', () => {
    expect(outlookOf(battle({ justGuardShortfall: 0 }))?.guardShort).toBe(0)
    expect(outlookOf(battle({ justGuardShortfall: null }))?.guardShort).toBeNull()
    expect(outlookOf(battle({ justGuardShortfall: undefined }))?.guardShort).toBeNull()
    expect(outlookOf(battle({ justGuardShortfall: -3 }))?.guardShort).toBeNull()
  })

  it('札: ランダムの分は「+?N」で分ける。HP が減るなら「HP-N」、減らないなら合計を青にして、ジャストガードできるなら「JG」', () => {
    expect(outlookMarks(solved({ total: 12, random: 9, hits: 2, hpLoss: 4, guardShort: 4 }))).toEqual({ tone: 'ruby', extra: 9, note: { kind: 'loss', value: 4 } })
    expect(outlookMarks(solved({ total: 12, hits: 1, hpLoss: 0, guardShort: 0 }))).toEqual({ tone: 'crystal', extra: 0, note: { kind: 'just' } })
    expect(outlookMarks(solved({ total: 12, hits: 1, hpLoss: 0, guardShort: null }))).toEqual({ tone: 'crystal', extra: 0, note: null })
    // HP が減る時は、そちらを先に出す。
    expect(outlookMarks(solved({ total: 12, hits: 2, hpLoss: 5, guardShort: 0 })).note).toEqual({ kind: 'loss', value: 5 })
    expect(outlookLabel(solved({ total: 12, random: 9, hits: 2, hpLoss: 4 }))).toBe('受けるアタックの予告 合計12、ランダム9、HPが4減る見込み')
    expect(outlookLabel(solved({ total: 12, hits: 1, guardShort: 0 }))).toBe('受けるアタックの予告 合計12、ジャストガード可能')
  })

  it('説明: かばう・護衛を入れた後の値である事、分けたランダム、防いだ後の減り、ジャストガードまでの差、確定ではない事を書く', () => {
    const tip = outlookTip(solved({ total: 12, random: 9, hits: 2, hpLoss: 4, guardShort: 4, uncertain: true }), 8)
    expect(tip.name).toBe('受けるアタックの予告')
    for (const word of ['合計は 12（2回）', 'かばう・護衛による肩代わりを入れた後', '防ぐ前', 'ランダムなアタックの分（+?9）', '合計に入れずに分けて',
      '今のブロック（8）とバリアで防いだ後、HPは 4 減る見込み', 'あと4でジャストガード', '確定ではない', 'これから引くカード', 'ランダムな効果']) expect(tip.desc).toContain(word)
    // 足した数ではないので、「全部この人に向かうもの」とは書かない。
    expect(tip.desc).not.toContain('全部この人に向かう')

    const safe = outlookTip(solved({ total: 8, hits: 1, hpLoss: 0, guardShort: 0 }), 8).desc
    expect(safe).toContain('HPは減らない見込み')
    expect(safe).toContain('ジャストガード可能')
    for (const word of ['ランダムなアタックの分', '確定ではない', 'でジャストガード（']) expect(safe).not.toContain(word)
    expect(outlookTip(solved({ total: 8, hits: 1, hpLoss: 0 }), 20).desc).not.toContain('ジャストガード')
  })

  it('敵: 予約したアタックで倒せる印と、予告が補正で増えている（▲）・減っている（▼）印。印の無い敵は入れない', () => {
    const marks = foeOutlooksOf(battle({}, [
      foe('e1', { killableByReserved: true, attackTotal: 18, attackBaseTotal: 12 }),
      foe('e2', { attackTotal: 9, attackBaseTotal: 13 }),
      foe('e3', { attackTotal: 0, attackBaseTotal: 0 }),
    ]))
    expect([...marks.keys()]).toEqual(['e1', 'e2'])
    expect(marks.get('e1')).toEqual({ killable: true, trend: 'up', total: 18, base: 12 })
    expect(marks.get('e2')).toEqual({ killable: false, trend: 'down', total: 9, base: 13 })
    expect(trendLine(marks.get('e1')!)).toBe('▲ 攻勢・萎縮・手薄・位相などの補正で、もとの 12 から 18 に増えている。')
    expect(trendLine(marks.get('e2')!)).toBe('▼ 攻勢・萎縮・手薄・位相などの補正で、もとの 13 から 9 に減っている。')
    expect(trendLine({ killable: true, trend: null, total: 5, base: 5 })).toBeNull()
    expect(foeOutlooksOf(battle()).size).toBe(0)
  })

  it('ターンの解決を流している間（敵が動いて、予告が消えた後）は、古い見立てを使わない。残っている予告の合計に戻り、敵の印は消す', () => {
    const before = battle({}, [foe('e1', { killableByReserved: true, attackTotal: 18, attackBaseTotal: 12 }), foe('e2', { attackTotal: 9, attackBaseTotal: 9 })])
    expect(outlookOf(before)?.source).toBe('solved')
    const midway = applyChange(before, { kind: 'clearIntent', actorId: 'e1' }, before)
    expect(outlookOf(midway)).toEqual(summed({ total: 9, random: 9, hits: 1, foes: 1 }))
    expect(foeOutlooksOf(midway).size).toBe(0)
    // 見立てがアタックを数えた敵が倒れた後も、同じ。
    const fallen = { ...before, enemies: before.enemies.map(one => one.instanceId === 'e1' ? { ...one, currentHp: 0 } : one) }
    expect(outlookOf(fallen)?.source).toBe('intents')
    expect(foeOutlooksOf(fallen).size).toBe(0)
    // 戦いが終わった後は、何も出さない。
    expect(outlookOf({ ...before, outcome: 'Victory' })).toBeNull()
    expect(foeOutlooksOf({ ...before, outcome: 'Victory' }).size).toBe(0)
  })
})

describe('描き直しを減らす', () => {
  it('中身が同じなら、同じ物として扱う', () => {
    const one = summed({ total: 7, single: 7, hits: 1, foes: 1 })
    expect(sameOutlook(one, { ...one })).toBe(true)
    expect(sameOutlook(one, { ...one, total: 8, single: 8 })).toBe(false)
    expect(sameOutlook(one, { ...one, source: 'solved', hpLoss: 0 })).toBe(false)
    expect(sameOutlook(null, undefined)).toBe(false)
    expect(sameOutlook(null, null)).toBe(true)
    const mark = { killable: true, trend: 'up' as const, total: 9, base: 6 }
    expect(sameFoeOutlook(mark, { ...mark })).toBe(true)
    expect(sameFoeOutlook(mark, { ...mark, killable: false })).toBe(false)
    expect(sameFoeOutlook(null, null)).toBe(true)
    expect(sameFoeOutlook(mark, null)).toBe(false)
  })
})
