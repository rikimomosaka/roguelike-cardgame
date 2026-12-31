// 判断支援（案 7）: サーバーの見立て（state.outlook）があればそれを読み、無ければ敵の頭上の数を足すだけ。画面では計算しない。
import { describe, expect, it } from 'vitest'
import type { BattleOutlookAllyDto, BattleOutlookEnemyDto, BattleStateDto } from '../../api/types'
import { projectStateForParticipant } from '../../screens/battleScreen/partyControl'
import { applyChange } from './playback'
import { foeOutlooksOf, outlookLabel, outlookMarks, outlookOf, outlookTip, reservedLossLabel, reservedLossTip, sameFoeOutlook, sameOutlook, trendLine, type Outlook } from './outlook'
import { actor, crew, intent, state } from './testBattle'

const ally = (instanceId: string, over: Partial<BattleOutlookAllyDto> = {}): BattleOutlookAllyDto =>
  ({ instanceId, incomingTotal: 0, incomingRandomTotal: 0, hits: [], hpLossAfterBlock: 0, justGuardShortfall: null, hasUncertain: false, ...over })
const foe = (instanceId: string, over: Partial<BattleOutlookEnemyDto> = {}): BattleOutlookEnemyDto =>
  ({ instanceId, killableByReserved: false, attackTotal: 0, attackBaseTotal: 0, ...over })
/** 敵の頭上の数を足しただけの値（古いサーバー）。 */
const summed = (over: Partial<Outlook> = {}): Outlook =>
  ({ heroId: 'hero', source: 'intents', total: 0, random: 0, hits: 0, hpLoss: null, guardShort: null, ...over })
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
    expect(outlookOf(battle)).toEqual(summed({ total: 24, hits: 6 }))
    expect(foeOutlooksOf(battle).size).toBe(0)
  })

  it('倒れた敵・アタックを予告していない敵は数えない。だれも予告していなければ、何も出さない', () => {
    const quiet = { ...intent(0), attackSingle: null, attackSingleHits: null, attackHits: null, block: 8, hasBuff: true }
    const battle = state({ enemies: [actor('e1', { currentHp: 0, intent: intent(30) }), actor('e2', { slotIndex: 1, intent: quiet })] })
    expect(outlookOf(battle)).toBeNull()
    expect(outlookOf({ ...battle, enemies: [...battle.enemies, actor('e3', { slotIndex: 2, intent: intent(0) })] })).toMatchObject({ total: 0, hits: 1 })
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

  it('説明は、合計と回数だけ（だれに当たるかも、防いだ後の減りも分からないので、確定とは書かない）。札は、赤い合計だけ', () => {
    const one = summed({ total: 24, hits: 6 })
    expect(outlookTip(one, 6)).toEqual({ name: 'ダメージ予告', keepLines: true, desc: 'このターン合計24アタック（6回）の予告。' })
    expect(outlookMarks(one)).toEqual({ tone: 'ruby', extra: 0, note: null })
    expect(outlookLabel(one)).toBe('ダメージ予告 合計24')
  })
})

describe('サーバーの見立て（state.outlook）', () => {
  /** 敵 2 体がアタックを予告していて、主人公に 12（2 回）・ランダム 9 が向かう。 */
  const battle = (mine: Partial<BattleOutlookAllyDto> = {}, foes: BattleOutlookEnemyDto[] = [foe('e1', { attackTotal: 18, attackBaseTotal: 18 }), foe('e2', { attackTotal: 9, attackBaseTotal: 9 })]): BattleStateDto => state({
    allies: [actor('hero', { definitionId: 'hero', blockDisplay: 8 }), actor('pet', { slotIndex: 1 })],
    enemies: [actor('e1', { intent: intent(18) }), actor('e2', { slotIndex: 1, intent: { ...intent(0), attackSingle: null, attackRandom: 9 } })],
    outlook: { allies: [ally('pet', { incomingTotal: 6, hits: [6], hpLossAfterBlock: 6 }), ally('hero', { incomingTotal: 12, incomingRandomTotal: 9, hits: [8, 4], hpLossAfterBlock: 4, justGuardShortfall: 4, ...mine })], enemies: foes },
  })

  it('操作している主人公の値を、そのまま使う（敵の頭上の数を足し直さない。かばう・護衛の肩代わりは、もう入っている）', () => {
    expect(outlookOf(battle())).toEqual(solved({ total: 12, random: 9, hits: 2, hpLoss: 4, guardShort: 4 }))
  })

  it('受けるアタックが無ければ、何も出さない。見立てに自分がいなければ、敵の頭上の数で代わりにする', () => {
    expect(outlookOf(battle({ incomingTotal: 0, incomingRandomTotal: 0, hits: [], hpLossAfterBlock: 0 }))).toBeNull()
    // ランダムの分だけでも、出す。
    expect(outlookOf(battle({ incomingTotal: 0, hits: [], hpLossAfterBlock: 0, justGuardShortfall: null }))).toEqual(solved({ random: 9 }))
    const lone = battle()
    expect(outlookOf({ ...lone, outlook: { allies: [], enemies: lone.outlook!.enemies } })).toMatchObject({ source: 'intents', total: 27 })
    expect(outlookOf({ ...lone, outlook: null })).toMatchObject({ source: 'intents', total: 27 })
  })

  it('何人かで戦う時は、動かしている人の値', () => {
    const base = crew({ a: {}, b: {} })
    const party = { ...base, enemies: [actor('e1', { intent: intent(10) })], outlook: { allies: [ally('h-a', { incomingTotal: 10, hits: [10], hpLossAfterBlock: 10 }), ally('h-b', { incomingTotal: 3, hits: [3] })], enemies: [foe('e1', { attackTotal: 10, attackBaseTotal: 10 })] } }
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
    expect(outlookLabel(solved({ total: 12, random: 9, hits: 2, hpLoss: 4 }))).toBe('ダメージ予告 合計12、ランダム9、HPが4減る見込み')
    expect(outlookLabel(solved({ total: 12, hits: 1, guardShort: 0 }))).toBe('ダメージ予告 合計12、ジャストガード可能')
  })

  describe('説明（文面と改行は、オーナーの指定のまま）', () => {
    const tip = (over: Partial<BattleOutlookAllyDto>, block: number) => outlookTip(outlookOf(battle(over))!, block)

    it('合計・回数・今のブロック・HP の減り・ジャストガードまでの不足を、4 行で言う。回数は、1 撃ずつの値の数', () => {
      expect(tip({ incomingTotal: 17, hits: [11, 6], hpLossAfterBlock: 13, justGuardShortfall: 7 }, 4)).toEqual({
        name: 'ダメージ予告', keepLines: true,
        desc: 'このターン合計17アタック（2回）が確定。\n現在の4ブロック等を差引いて、アタック後のHPは合計13減少予定。\n次のジャストガードまで7ブロック必要。',
      })
      // 1 回だけの時も、「7（7回）」にならない。
      expect(tip({ incomingTotal: 7, hits: [7], hpLossAfterBlock: 7, justGuardShortfall: 7 }, 0).desc).toContain('このターン合計7アタック（1回）が確定。')
    })

    it('もうジャストガードになる時は 0、HP が減らない時も 0 と出す（行は省かない）', () => {
      expect(tip({ incomingTotal: 8, hits: [8], hpLossAfterBlock: 0, justGuardShortfall: 0 }, 8).desc)
        .toBe('このターン合計8アタック（1回）が確定。\n現在の8ブロック等を差引いて、アタック後のHPは合計0減少予定。\n次のジャストガードまで0ブロック必要。')
    })

    it('ブロックを足しても届かない時（余っている・ランダムだけ）は、ジャストガードの行だけを省く', () => {
      expect(tip({ incomingTotal: 8, hits: [8], hpLossAfterBlock: 0, justGuardShortfall: null }, 20).desc)
        .toBe('このターン合計8アタック（1回）が確定。\n現在の20ブロック等を差引いて、アタック後のHPは合計0減少予定。')
      expect(tip({ incomingTotal: 0, hits: [], hpLossAfterBlock: 0, justGuardShortfall: null }, 0).desc)
        .toBe('このターン合計0アタック（0回）が確定。\n現在の0ブロック等を差引いて、アタック後のHPは合計0減少予定。')
    })
  })

  it('敵: 予告が補正で増えている（▲）・減っている（▼）印。印の無い敵は入れない', () => {
    const marks = foeOutlooksOf(battle({}, [
      foe('e1', { attackTotal: 18, attackBaseTotal: 12 }),
      foe('e2', { attackTotal: 9, attackBaseTotal: 13 }),
      foe('e3', { attackTotal: 0, attackBaseTotal: 0 }),
    ]))
    expect([...marks.keys()]).toEqual(['e1', 'e2'])
    expect(marks.get('e1')).toEqual({ loss: 0, lethal: false, trend: 'up', total: 18, base: 12 })
    expect(marks.get('e2')).toEqual({ loss: 0, lethal: false, trend: 'down', total: 9, base: 13 })
    expect(trendLine(marks.get('e1')!)).toBe('▲ 攻勢・萎縮・手薄・位相などの補正で、もとの 12 から 18 に増えている。')
    expect(trendLine(marks.get('e2')!)).toBe('▼ 攻勢・萎縮・手薄・位相などの補正で、もとの 13 から 9 に減っている。')
    expect(trendLine({ loss: 5, lethal: true, trend: null, total: 5, base: 5 })).toBeNull()
    expect(foeOutlooksOf(battle()).size).toBe(0)
  })

  describe('敵: 自分が予約しているアタックで減る HP（reservedHpLoss）', () => {
    /** e1 = HP 40、e2 = HP 12。予告の補正は無い（▲／▼ は出ない）。 */
    const reserved = (first: Partial<BattleOutlookEnemyDto>, second: Partial<BattleOutlookEnemyDto> = {}): BattleStateDto => {
      const made = battle({}, [foe('e1', { attackTotal: 18, attackBaseTotal: 18, ...first }), foe('e2', { attackTotal: 9, attackBaseTotal: 9, ...second })])
      return { ...made, enemies: made.enemies.map(one => one.instanceId === 'e2' ? { ...one, currentHp: 12 } : one) }
    }

    it('0 より大きい敵の全部に出す（どの敵を狙っているかは見ない）', () => {
      for (const targetEnemyIndex of [0, 1, null]) {
        const marks = foeOutlooksOf({ ...reserved({ reservedHpLoss: 5 }, { reservedHpLoss: 7 }), targetEnemyIndex })
        expect(marks.get('e1')).toEqual({ loss: 5, lethal: false, trend: null, total: 18, base: 18 })
        expect(marks.get('e2')).toEqual({ loss: 7, lethal: false, trend: null, total: 9, base: 9 })
      }
    })

    it('今の HP 以上なら、HP を 0 にできそう（lethal）。1 足りなければ、違う', () => {
      const marks = foeOutlooksOf(reserved({ reservedHpLoss: 39 }, { reservedHpLoss: 12 }))
      expect(marks.get('e1')).toMatchObject({ loss: 39, lethal: false })
      expect(marks.get('e2')).toMatchObject({ loss: 12, lethal: true })
      // 今の HP を超える値が届いても（上限を掛けていないサーバー）、同じ扱い。
      expect(foeOutlooksOf(reserved({ reservedHpLoss: 99 })).get('e1')).toMatchObject({ loss: 99, lethal: true })
    })

    it('0・無い（古いサーバーの応答）・数でない時は、出さない。印の無い敵は入れない', () => {
      expect(foeOutlooksOf(reserved({ reservedHpLoss: 0 }, { reservedHpLoss: 3 })).has('e1')).toBe(false)
      expect(foeOutlooksOf(reserved({}, {})).size).toBe(0)
      expect(foeOutlooksOf(reserved({ reservedHpLoss: undefined }, { reservedHpLoss: null as unknown as number })).size).toBe(0)
      expect(foeOutlooksOf(reserved({ reservedHpLoss: -4 }, { reservedHpLoss: '6' as unknown as number })).size).toBe(0)
      expect(foeOutlooksOf(reserved({ reservedHpLoss: Number.NaN })).size).toBe(0)
    })

    it('killableByReserved は見ない（true でも、減る HP が無ければ出さない。false でも、今の HP 以上なら色を変える）', () => {
      expect(foeOutlooksOf(reserved({ killableByReserved: true })).size).toBe(0)
      expect(foeOutlooksOf(reserved({ killableByReserved: true, reservedHpLoss: 5 })).get('e1')).toMatchObject({ loss: 5, lethal: false })
      expect(foeOutlooksOf(reserved({}, { killableByReserved: false, reservedHpLoss: 12 })).get('e2')).toMatchObject({ loss: 12, lethal: true })
    })

    it('予告の増減と一緒に出る。倒れている敵には出さない', () => {
      const both = foeOutlooksOf(reserved({ reservedHpLoss: 5, attackBaseTotal: 12 }))
      expect(both.get('e1')).toEqual({ loss: 5, lethal: false, trend: 'up', total: 18, base: 12 })
      const alive = reserved({ reservedHpLoss: 5 }, { reservedHpLoss: 7, attackTotal: 0, attackBaseTotal: 0 })
      const fallen = { ...alive, enemies: alive.enemies.map(one => one.instanceId === 'e2' ? { ...one, currentHp: 0 } : one) }
      expect([...foeOutlooksOf(fallen).keys()]).toEqual(['e1'])
    })

    it('予約がもう解決に入っている間（ターンの解決を流している間・前の行動の記録）は、減る HP を出さない。予告の増減は出す', () => {
      const marks = foeOutlooksOf(reserved({ reservedHpLoss: 5, attackBaseTotal: 12 }, { reservedHpLoss: 7 }), false)
      expect([...marks.keys()]).toEqual(['e1'])
      expect(marks.get('e1')).toEqual({ loss: 0, lethal: false, trend: 'up', total: 18, base: 12 })
    })

    it('読み上げと説明: 減る HP を言い、HP を 0 にできそうな時は、そう言う。入っていない物（ほかの人の予約・ランダム）を言い切る', () => {
      expect(reservedLossLabel({ loss: 5, lethal: false })).toBe('予約したアタックでHPが5減る見込み')
      expect(reservedLossLabel({ loss: 12, lethal: true })).toBe('予約したアタックでHPが12減る見込み、HPを0にできる見込み')
      const plain = reservedLossTip({ loss: 5, lethal: false })
      expect(plain.name).toBe('予約したアタックで減るHP')
      expect(plain.desc).toContain('この敵のHPは 5 減る見込み')
      expect(plain.desc).toContain('ほかの人が予約しているアタック')
      expect(plain.desc).toContain('ランダムなアタックは含まない')
      expect(plain.desc).not.toContain('HPを0にできる')
      expect(reservedLossTip({ loss: 12, lethal: true }).desc).toContain('この敵のHPを0にできる見込み')
    })
  })

  it('ターンの解決を流している間（敵が動いて、予告が消えた後）は、古い見立てを使わない。残っている予告の合計に戻り、敵の印は消す', () => {
    const before = battle({}, [foe('e1', { reservedHpLoss: 5, attackTotal: 18, attackBaseTotal: 12 }), foe('e2', { attackTotal: 9, attackBaseTotal: 9 })])
    expect(foeOutlooksOf(before).get('e1')).toMatchObject({ loss: 5, trend: 'up' })
    expect(outlookOf(before)?.source).toBe('solved')
    const midway = applyChange(before, { kind: 'clearIntent', actorId: 'e1' }, before)
    expect(outlookOf(midway)).toEqual(summed({ total: 9, hits: 1 }))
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
    const one = summed({ total: 7, hits: 1 })
    expect(sameOutlook(one, { ...one })).toBe(true)
    expect(sameOutlook(one, { ...one, total: 8 })).toBe(false)
    expect(sameOutlook(one, { ...one, source: 'solved', hpLoss: 0 })).toBe(false)
    expect(sameOutlook(null, undefined)).toBe(false)
    expect(sameOutlook(null, null)).toBe(true)
    const mark = { loss: 5, lethal: false, trend: 'up' as const, total: 9, base: 6 }
    expect(sameFoeOutlook(mark, { ...mark })).toBe(true)
    expect(sameFoeOutlook(mark, { ...mark, loss: 6 })).toBe(false)
    expect(sameFoeOutlook(mark, { ...mark, lethal: true })).toBe(false)
    expect(sameFoeOutlook(null, null)).toBe(true)
    expect(sameFoeOutlook(mark, null)).toBe(false)
  })
})
