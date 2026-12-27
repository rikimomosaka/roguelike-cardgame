// 戦技・奥義の「ターン中N度だけ使用可能(使った回数/N)。」の行は、1 か所（skillUsage.ts）で書き、
// キャラ選択（旧 UI・新しい画面）・戦闘・記録の窓が、同じ文を出す。
import { describe, expect, it } from 'vitest'
import type { CardCatalog, CharacterCatalog } from '../api/catalog'
import { toArchiveCharacter } from '../screens/characterPickCatalog'
import { causeWords } from '../v2/battle/recordText'
import { actor } from '../v2/battle/testBattle'
import * as labels from '../v2/ui/labels'
import { skillLimit, skillText, skillUsageLine } from './skillUsage'

/** バルドの戦技・テオの戦技と同じ形（1 ターンに 1 回）。カタログの文には、回数の行は入っていない。 */
const TACTICAL = { id: 'tactical', name: '空中継ぎ', description: '[N:1]枚引く。', energyCost: 0, comboGaugeCost: 3, oncePerTurn: true, usesPerTurn: 1 }
const FREE = { id: 'ultimate', name: '大技', description: '全体に[N:9]アタック。', energyCost: 0, comboGaugeCost: 7, oncePerTurn: false, usesPerTurn: 0 }

describe('使える回数の行', () => {
  it('カードの文と同じ書き方。使った回数は、渡した数', () => {
    expect(skillUsageLine(1)).toBe('ターン中1度だけ使用可能(0/1)。')
    expect(skillUsageLine(2, 1)).toBe('ターン中2度だけ使用可能(1/2)。')
  })

  it('回数は usesPerTurn から。無い古いデータは、oncePerTurn で決める', () => {
    expect(skillLimit({ usesPerTurn: 2, oncePerTurn: true })).toBe(2)
    expect(skillLimit({ oncePerTurn: true })).toBe(1)
    expect(skillLimit({})).toBe(0)
  })

  it('限りがある時だけ、効果の前に 1 行足す', () => {
    expect(skillText(TACTICAL)).toBe('ターン中1度だけ使用可能(0/1)。\n[N:1]枚引く。')
    expect(skillText(TACTICAL, 1)).toBe('ターン中1度だけ使用可能(1/1)。\n[N:1]枚引く。')
    expect(skillText(FREE)).toBe('全体に[N:9]アタック。')
  })
})

describe('同じ文を出す画面', () => {
  const hero = { id: 'theo', name: 'テオ', maxHp: 80, skills: [TACTICAL, FREE] } as unknown as CharacterCatalog[string]

  it('新しい画面の部品（ui/labels）は、同じ関数をそのまま使う', () => {
    expect(labels.skillText).toBe(skillText)
    expect(labels.skillLimit).toBe(skillLimit)
  })

  it('旧 UI のキャラ選択: 戦技・奥義の文に、図鑑と同じく回数の行が付く', () => {
    expect(toArchiveCharacter(hero).actions.map(action => [action.category, action.description])).toEqual([
      ['戦技', 'ターン中1度だけ使用可能(0/1)。\n[N:1]枚引く。'],
      ['奥義', '全体に[N:9]アタック。'],
    ])
  })

  it('記録の窓: 戦技の文は、回数の行から書く', () => {
    const record = { cast: { hero: { actor: actor('hero'), characterId: 'theo' } }, upgraded: new Set<string>() }
    const catalogs = { cards: {} as CardCatalog, relics: null, potions: null, characters: { theo: hero } as CharacterCatalog }
    const cause = { kind: 'skill' as const, id: 'tactical', cardId: null, actorId: 'hero' }
    expect(causeWords(cause as Parameters<typeof causeWords>[0], record, catalogs)).toEqual({ kind: '戦技', name: '空中継ぎ', text: 'ターン中1度だけ使用可能(0/1)。\n[N:1]枚引く。' })
  })
})
