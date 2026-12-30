// 戦いの場（雷雨・サーチライト）の名前と文、次に標的が付く相手。
import { describe, expect, it } from 'vitest'
import type { BattleStateDto } from '../../api/types'
import { cardDescPlainText } from '../../components/CardDesc'
import { fieldView, litSide, nextLine, spotlightOf, stormy } from './battleField'
import { actor, state } from './testBattle'

describe('場の札', () => {
  it('場の無い戦い・まだ届かない時は、何も出さない', () => {
    expect(fieldView(undefined)).toBeNull()
    expect(fieldView(null)).toBeNull()
    expect(stormy(state())).toBe(false)
    expect(spotlightOf(state())).toBeNull()
  })

  it('雷雨は、決まった文と、放電の話の入った詳しい文', () => {
    const view = fieldView({ id: 'thunderstorm' })
    expect(view).toMatchObject({ known: 'thunderstorm', name: '雷雨' })
    expect(view?.desc).toContain('ターン開始時、全キャラに')
    expect(cardDescPlainText(view?.detail ?? '')).toContain('放電すると落雷が軽くなる')
    expect(stormy(state({ field: { id: 'thunderstorm' } }))).toBe(true)
  })

  it('知らない場は、サーバーの名前と文をそのまま出す。名前も無ければ出さない', () => {
    expect(fieldView({ id: 'fog', name: '濃霧', description: '見えない。' })).toEqual({ id: 'fog', known: null, name: '濃霧', desc: '見えない。', detail: null })
    expect(fieldView({ id: 'fog' })).toBeNull()
    // もともと JavaScript にある名前を、知っている場と間違えない。
    expect(fieldView({ id: 'constructor' })).toBeNull()
  })
})

describe('サーチライト', () => {
  const light = (over: Partial<BattleStateDto>) => spotlightOf(state({ field: { id: 'searchlight' }, ...over }))!
  const foes = [actor('e1', { currentHp: 30 }), actor('e2', { currentHp: 30, slotIndex: 1 }), actor('e3', { currentHp: 12, slotIndex: 2 })]

  it('奇数ターンは敵、偶数ターンは味方を照らす', () => {
    expect([1, 2, 3, 4].map(litSide)).toEqual(['Enemy', 'Ally', 'Enemy', 'Ally'])
  })

  it('次は、照らす側で現在 HP が最も多い全員（同率は全員。最大 HP では見ない）', () => {
    expect(light({ turn: 2, enemies: foes })).toMatchObject({ next: ['e1', 'e2'], side: 'Enemy' })
    expect(light({ turn: 1, allies: [actor('hero', { currentHp: 20, maxHp: 90 }), actor('friend', { currentHp: 21, maxHp: 21 })] })).toMatchObject({ next: ['friend'], side: 'Ally' })
  })

  it('倒れている人は数えない', () => {
    expect(light({ turn: 2, enemies: [actor('e1', { currentHp: 0 }), actor('e2', { currentHp: 5 })] }).next).toEqual(['e2'])
  })

  it('サーバーが相手を書いていれば、それを使う', () => {
    expect(light({ turn: 2, enemies: foes, field: { id: 'searchlight', nextTargetInstanceIds: ['e3', 'gone'] } }).next).toEqual(['e3'])
  })

  it('今照らされているのは、照らす側で標的の付いている人だけ', () => {
    const marked = { statuses: { marked: 1 } }
    const fight = { allies: [actor('hero', marked)], enemies: [actor('e1', marked), actor('e2')] }
    expect(light({ turn: 1, ...fight }).lit).toEqual(['e1'])
    expect(light({ turn: 2, ...fight }).lit).toEqual(['hero'])
  })

  it('次の相手の 1 行。同じ名前は数でまとめ、大勢は「たち」', () => {
    const name = (id: string) => ({ e1: '監視蜘蛛', e2: '監視蜘蛛', hero: 'セラ' })[id] ?? id
    expect(nextLine({ lit: [], next: ['e1'], side: 'Enemy' }, name)).toBe('次は敵: 監視蜘蛛')
    expect(nextLine({ lit: [], next: ['e1', 'e2'], side: 'Enemy' }, name)).toBe('次は敵: 監視蜘蛛2体')
    expect(nextLine({ lit: [], next: ['hero'], side: 'Ally' }, name)).toBe('次は味方: セラ')
    expect(nextLine({ lit: [], next: ['x', 'y', 'z'], side: 'Enemy' }, name)).toBe('次は敵: xたち3体')
    expect(nextLine({ lit: [], next: [], side: 'Enemy' }, name)).toBeNull()
  })
})
