// 帯電の札と、落雷の見込み（純粋関数）。帯電が状態に混ざらないことも、ここで確かめる。
import { describe, expect, it } from 'vitest'
import type { BattleOutlookDto, BattleStateDto, CombatActorDto } from '../../api/types'
import { cardDescPlainText, extractCardDescRefs, FIELD_DEFS, STATUS_DEFS } from '../../components/CardDesc'
import { toBuffs } from '../../screens/battleScreen/dtoAdapter'
import { chargeLabel, chargeTags, chargeTip, sameCharge, strikeSpan, strikeWarning } from './charge'
import { chargeSpot } from './places'
import { actor, state } from './testBattle'

const STORM = 'thunderstorm'
const hero = (over: Partial<CombatActorDto> = {}) => actor('hero', { definitionId: 'hero', ...over })
const storm = (over: Partial<BattleStateDto> = {}) => state({ fieldId: STORM, ...over })
const outlook = (hpLossAfterBlock: number, incomingTotal: number, foes: { instanceId: string; reservedHpLoss: number }[] = []) =>
  ({ allies: [{ instanceId: 'hero', hpLossAfterBlock, incomingTotal }], enemies: foes }) as unknown as BattleOutlookDto

describe('帯電は、状態とは別枠', () => {
  it('帯電があっても、状態の印の列・状態の一覧の元（toBuffs）には入らない', () => {
    expect(toBuffs(hero({ charge: 7 }))).toEqual([])
    expect(toBuffs(hero({ charge: 7, statuses: { strength: 2 } })).map(buff => buff.name)).toEqual(['攻勢'])
  })

  it('状態の定義の表にも、帯電は無い', () => {
    expect(Object.keys(STATUS_DEFS)).not.toContain('charge')
    expect(Object.values(STATUS_DEFS).map(status => status.name)).not.toContain('帯電')
  })
})

describe('札を出す人', () => {
  it('場が無い時は、帯電のある人だけ。項目が届かない・0・倒れている人には出さない', () => {
    const tags = chargeTags(state({ allies: [hero({ charge: 3 })], enemies: [actor('e1'), actor('e2', { charge: 0 }), actor('e3', { charge: 2, currentHp: 0 })] }))
    expect([...tags]).toEqual([['hero', { value: 3, storm: false, loss: 0, before: 0, lethal: false }]])
    expect(chargeTags(state()).size).toBe(0)
  })

  it('雷雨の間は、帯電 0 の人にも「0」を出す（サモン・味方にした敵も同じ）', () => {
    const tags = chargeTags(storm({ allies: [hero(), actor('friend', { charge: 1 })], enemies: [actor('e1', { charge: 0 })] }))
    expect([...tags.keys()]).toEqual(['hero', 'friend', 'e1'])
    expect(tags.get('hero')).toMatchObject({ value: 0, storm: true, loss: 0 })
  })

  it('サーチライトの間は、落雷の見込みを出さない', () => {
    expect(chargeTags(state({ fieldId: 'searchlight', allies: [hero({ charge: 9 })] })).get('hero')).toMatchObject({ storm: false, loss: 0 })
  })
})

describe('落雷で減る HP の見込み', () => {
  it('落雷 = 今の帯電。ブロックが防ぐ', () => {
    expect(chargeTags(storm({ allies: [hero({ charge: 5 })] })).get('hero')).toMatchObject({ loss: 5, lethal: false })
    expect(chargeTags(storm({ allies: [hero({ charge: 5, blockDisplay: 3 })] })).get('hero')?.loss).toBe(2)
    expect(chargeTags(storm({ allies: [hero({ charge: 5, blockDisplay: 9 })] })).get('hero')?.loss).toBe(0)
  })

  it('ブロックは、先にアタックを受けて残った分だけ', () => {
    const one = storm({ allies: [hero({ charge: 5, blockDisplay: 9 })], outlook: outlook(0, 6) })
    expect(chargeTags(one).get('hero')).toMatchObject({ loss: 2, before: 0 })
    const two = storm({ allies: [hero({ charge: 5, blockDisplay: 9 })], outlook: outlook(4, 13) })
    expect(chargeTags(two).get('hero')).toMatchObject({ loss: 5, before: 4 })
  })

  it('バリアがあれば、ブロックを通った分も HP は減らない', () => {
    expect(chargeTags(storm({ allies: [hero({ charge: 5, statuses: { barrier: 1 } })] })).get('hero')?.loss).toBe(0)
    expect(chargeTags(storm({ allies: [hero({ charge: 5, blockDisplay: 5, statuses: { barrier: 1 } })] })).get('hero')?.loss).toBe(0)
  })

  it('敵が全滅する見込みなら、味方には落ちない。1 体でも残れば落ちる', () => {
    const foes = (left: number) => storm({ allies: [hero({ charge: 5 })], enemies: [actor('e1', { currentHp: 10 }), actor('e2', { currentHp: left })],
      outlook: outlook(0, 0, [{ instanceId: 'e1', reservedHpLoss: 10 }, { instanceId: 'e2', reservedHpLoss: 8 }]) })
    expect(chargeTags(foes(8)).get('hero')?.loss).toBe(0)
    expect(chargeTags(foes(9)).get('hero')?.loss).toBe(5)
  })

  it('アタックは耐えて、落雷でダウンする時だけ lethal', () => {
    const at = (currentHp: number, taken: number) => chargeTags(storm({ allies: [hero({ charge: 5, currentHp })], outlook: outlook(taken, taken) })).get('hero')
    expect(at(6, 0)?.lethal).toBe(false)
    expect(at(5, 0)?.lethal).toBe(true)
    expect(at(12, 7)).toMatchObject({ lethal: true, before: 7, loss: 5 })
    // アタックで先に倒れるなら、落雷のせいではない。
    expect(at(7, 7)?.lethal).toBe(false)
  })

  it('ターンの解決を流している間・決着の後は、見込みを出さない（数だけ）', () => {
    const fight = storm({ allies: [hero({ charge: 5, currentHp: 3 })] })
    expect(chargeTags(fight, false).get('hero')).toEqual({ value: 5, storm: true, loss: 0, before: 0, lethal: false })
    expect(chargeTags({ ...fight, outcome: 'Victory' }).get('hero')?.loss).toBe(0)
  })
})

describe('棒の縞・説明・警告', () => {
  const tag = { value: 5, storm: true, loss: 5, before: 7, lethal: false }

  it('縞は、アタックで減る所の左どなり', () => {
    expect(strikeSpan(tag, 40, 40)).toEqual({ from: 28 / 40, width: 5 / 40 })
    expect(strikeSpan({ ...tag, before: 0 }, 3, 40)).toEqual({ from: 0, width: 3 / 40 })
    expect(strikeSpan({ ...tag, loss: 0 }, 40, 40)).toBeNull()
  })

  it.each([0, 1, 5, 99])('帯電%dを札・場・カードの用語で同じ文にする', value => {
    const desc = chargeTip({ ...tag, value }).desc
    expect(cardDescPlainText(desc)).toBe(`現在の帯電は${value}。蓄電で増加し、放電で減少する。`)
    for (const text of [FIELD_DEFS.thunderstorm.desc, '[K:storeCharge]', '放電3：敵全体にアタック。', '放電X(Xは自身の帯電):敵全体に(X×自身のA)ダメージ。']) {
      const refs = extractCardDescRefs(text, {}, {}, value)
      expect(refs.find(ref => ref.id === 'electricity')).toMatchObject({ desc })
    }
  })

  it('標的のダメージ増加率には個数の50倍を出す', () => {
    const [mark] = toBuffs(hero({ statuses: { marked: 3 } }))
    expect(cardDescPlainText(mark.desc)).toBe('アタックによって受けるダメージが150%増加する(Xは標的×50)。アタックを受けたターン終了時、標的が全て消滅する。')
  })

  it('読み上げには落雷の見込みを残す', () => {
    expect(chargeLabel(tag)).toBe('帯電 5、落雷でHPが5減る見込み')
  })

  it('READY の上の警告は、味方が落雷でダウンする見込みの時だけ', () => {
    const fight = (hp: number, friend: number) => storm({ allies: [hero({ charge: 5, currentHp: hp }), actor('friend', { charge: 5, currentHp: friend })], enemies: [actor('e1', { charge: 9, currentHp: 1 })] })
    const warn = (one: BattleStateDto) => strikeWarning(one, chargeTags(one), 'hero', () => 'ウィスプ')
    expect(warn(fight(30, 30))).toBeNull()
    expect(warn(fight(4, 30))).toBe('落雷でダウンする見込み')
    expect(warn(fight(30, 4))).toBe('落雷でウィスプがダウンする見込み')
  })

  it('中身が同じなら、同じ札とみなす', () => {
    expect(sameCharge(tag, { ...tag })).toBe(true)
    expect(sameCharge(tag, { ...tag, value: 6 })).toBe(false)
    expect(sameCharge(null, undefined)).toBe(false)
    expect(sameCharge(null, null)).toBe(true)
  })
})

describe('札の置き方', () => {
  const place = (room: number, bodyWidth = 110) => ({ bodyWidth, room, tag: 1 })

  it('広ければ棒の右の端に、数に掛かる時は棒の上へ上げる', () => {
    expect(chargeSpot(place(240, 180), 70, 5).raised).toBe(false)
    expect(chargeSpot(place(110, 90), 300, 12).raised).toBe(true)
  })

  it('外へ出す幅は、隣の人との間に収める', () => {
    expect(chargeSpot(place(400, 180), 70, 5).out).toBe(20)
    expect(chargeSpot(place(120, 180), 70, 5).out).toBe(5)
    // 呼んだ仲間は、斜め前の主人公の方へ出しすぎない（位相の印に掛かる）。
    expect(chargeSpot({ ...place(400, 150), beside: 145 }, 70, 5)).toMatchObject({ out: 5, raised: false })
  })
})
