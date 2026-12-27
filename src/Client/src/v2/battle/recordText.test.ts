import { describe, expect, it } from 'vitest'
import type { CardCatalog, CharacterCatalog, PotionCatalog, RelicCatalog } from '../../api/catalog'
import type { Cause, Effect, What } from './chronicle'
import { causeWords, effectText, foldEffects, NO_RECORD, strayText, tallyText, type RecordCatalogs } from './recordText'
import { actor } from './testBattle'

const hit = (over: Partial<Extract<What, { kind: 'hit' }>>): What => ({ kind: 'hit', way: 'attack', power: null, covered: 0, guarded: 0, dealt: 0, lost: 0, down: false, ...over })
const effect = (key: number, what: What, targetId = 'hero'): Effect => ({ key, targetId, what, links: [] })
const cause = (over: Partial<Cause>): Cause => ({ kind: 'card', id: 'slash', cardId: null, actorId: 'hero', ...over })

describe('起きた事の文', () => {
  it('防いだ数と、減った HP を順に書く', () => {
    expect(effectText(hit({ power: 17, guarded: 9, dealt: 8, lost: 8 }))).toBe('17のアタックを受けた。ブロックで9を防いだ。HPが8減った。')
    expect(effectText(hit({ power: 4, guarded: 4 }))).toBe('4のアタックを受けた。ブロックで4を防いだ。HPは減っていない。')
  })

  it('本人と護衛のジャストガードでブロックが減っていないことを明記する', () => {
    expect(effectText(hit({ power:9, guarded:9, just:true, preserved:true })))
      .toContain('ジャストガード！ブロックで9を防いだ。ブロックは消費しなかった。')
    expect(effectText({ kind:'cover', just:true, amount:9, preserved:true }))
      .toBe('ジャストガード！味方の代わりに9を防ぎ、ブロックは消費しなかった。')
  })

  it('数が合わない時は、理由を推測せずに、当たった数だけを書く', () => {
    expect(effectText(hit({ power: 24, guarded: 6, dealt: 27, lost: 27 }))).toBe('24のアタックを受けた。ブロックで6を防いだ。残りの18は、27になって当たった。HPが27減った。')
    // 護衛が代わりに受けた数は、確かめられる。
    expect(effectText(hit({ power: 12, covered: 5, guarded: 2, dealt: 5, lost: 5 }))).toBe('12のアタックを受けた。5は、味方が代わりに防いだ。ブロックで2を防いだ。HPが5減った。')
  })

  it('倒れた時は、残っていた分だけが減る', () => {
    expect(effectText(hit({ power: 14, dealt: 14, lost: 3, down: true }))).toBe('14のアタックを受けた。HPが3減って、倒れた。')
  })

  it('反射・毒・火傷などは、それぞれの言い方をする', () => {
    expect(effectText(hit({ way: 'reflect', dealt: 3, lost: 3 }))).toBe('反射で3のダメージを受けた。HPが3減った。')
    expect(effectText(hit({ way: 'poison', dealt: 4, lost: 4 }))).toMatch(/^毒で4のダメージ/)
  })

  it('増減は、正式な用語で書く', () => {
    expect(effectText({ kind: 'gauge', amount: -2, left: 1 })).toBe('ゲージが2減って、1になった。')
    expect(effectText({ kind: 'gauge', amount: 1, left: null })).toBe('ゲージが1増えた。')
    expect(effectText({ kind: 'block', amount: -6 })).toBe('ブロックを6使った。')
    expect(effectText({ kind: 'heal', amount: 4 })).toBe('HPが4回復した。')
    expect(effectText({ kind: 'status', id: 'strength', amount: 2 })).toBe('攻勢を2付与。')
    expect(effectText({ kind: 'cover', amount: 5 })).toBe('味方の代わりに攻撃を受け、ブロックが5減った。')
  })

  it('1 ターンの合計', () => {
    expect(tallyText([effect(1, hit({ guarded: 9, lost: 8 })), effect(2, { kind: 'heal', amount: 2 }), effect(3, hit({ lost: 4 }))])).toBe('合わせて、HPが12減った。HPが2回復した。ブロックで9を防いだ。')
    expect(tallyText([effect(1, { kind: 'status', id: 'strength', amount: 1 })])).toBe('HPは変わっていません。')
  })

  it('元の分からない物は、いつの事かだけを書く', () => {
    expect(strayText('防御の基本', 'plan')).toBe('「防御の基本」を使っている間に起きた事です。何が起こしたかまでは、記録に残っていません。')
    expect(strayText(null, 'next')).toMatch(/^次のターンの始まりに起きた事/)
    expect(NO_RECORD.reload).toContain('読み込み直した')
  })
})

describe('元になった物の名前', () => {
  const catalogs: RecordCatalogs = {
    cards: { slash: { name: 'スラッシュ', displayName: '斬撃', cardType: 'Attack', rarity: 0, cost: 1, description: '[N:6]アタック。', upgradedDescription: '[N:9]アタック。' } } as unknown as CardCatalog,
    relics: { bell: { name: '鈴', effectText: '毎ターン、ブロックを得る。', description: '長い文' } } as unknown as RelicCatalog,
    potions: { tonic: { name: '薬', description: 'HPを回復。' } } as unknown as PotionCatalog,
    characters: { cain: { skills: [{ id: 'tactical', name: '断罪', description: '戦技の文' }], traitName: '断絶', traitEffects: '特性の文', classTraitName: '先駆け', classTraitEffects: 'クラスの文' } } as unknown as CharacterCatalog,
  }
  const record = { cast: { hero: { actor: actor('hero'), characterId: 'cain' }, e1: { actor: actor('e1'), characterId: null } }, upgraded: new Set(['inst_1']) }
  const words = (over: Partial<Cause>) => causeWords(cause(over), record, catalogs)

  it('強化したカードは、強化後の名前と文になる', () => {
    expect(words({ cardId: 'inst_1' })).toEqual({ kind: 'カード', name: '斬撃+', text: '[N:9]アタック。' })
    expect(words({ cardId: 'inst_2' })).toEqual({ kind: 'カード', name: '斬撃', text: '[N:6]アタック。' })
  })

  it('レリック・ポーション・状態・戦技・特性', () => {
    expect(words({ kind: 'relic', id: 'bell' })).toEqual({ kind: 'レリック', name: '鈴', text: '毎ターン、ブロックを得る。' })
    expect(words({ kind: 'potion', id: 'tonic' }).name).toBe('薬')
    expect(words({ kind: 'status', id: 'reflect' }).name).toBe('反射')
    expect(words({ kind: 'skill', id: 'tactical' })).toEqual({ kind: '戦技', name: '断罪', text: '戦技の文' })
    expect(words({ kind: 'skill', id: 'ultimate' })).toMatchObject({ kind: '奥義', name: '奥義' })
    expect(words({ kind: 'trait', id: 'severing_scythe' })).toEqual({ kind: '特性', name: '断絶', text: '特性の文' })
    expect(words({ kind: 'trait', id: 'class_vanguard' })).toEqual({ kind: 'クラス特性', name: '先駆け', text: 'クラスの文' })
  })
})

describe('同じ出来事をまとめる', () => {
  it('続けて起きた同じ物だけを数える。相手・数が違う物や、続きがある物は分ける', () => {
    const seven = hit({ power: 7, dealt: 7, lost: 7 })
    const tail: Effect = { ...effect(6, seven), links: [{ key: 9, cause: cause({ kind: 'status', id: 'reflect' }), effects: [effect(10, hit({ way: 'reflect', dealt: 3, lost: 3 }), 'e1')] }] }
    const rows = foldEffects([effect(1, hit({ power: 7, guarded: 6, dealt: 1, lost: 1 })), effect(2, seven), effect(3, seven), effect(4, seven, 'ally'), effect(5, seven), tail, effect(7, seven)])
    expect(rows.map(row => [row.effect.key, row.times])).toEqual([[1, 1], [2, 2], [4, 1], [5, 1], [6, 1], [7, 1]])
  })
})
