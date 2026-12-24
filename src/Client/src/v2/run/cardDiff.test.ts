// 強化で変わった所の見つけ方。文は、組込カードの強化前後そのまま（サーバーが作る書き方）。
import { describe, expect, it } from 'vitest'
import type { CardCatalog } from '../../api/catalog'
import { diffCardText, diffUpgrade, linesOf, type DiffPart } from './cardDiff'

const show = (part: DiffPart) => part.kind === 'same' ? part.text : part.kind === 'swap' ? `{${part.from}→${part.to}}` : part.kind === 'new' ? `{+${part.text}}` : `{-${part.text}}`
const rows = (before: string, after: string) => diffCardText(before, after).rows.map(row => row.parts.map(show).join(''))
/** 光らせる所の、文。 */
const lit = (before: string, after: string) => {
  const diff = diffCardText(before, after)
  const read = (text: string, spots: typeof diff.before) => spots.map(({ line, from, to }) => from === to ? `(${line}行目の下)` : linesOf(text)[line].slice(from, to))
  return [read(before, diff.before), read(after, diff.after)]
}

describe('強化で変わった所', () => {
  it('数だけが変わった行は、数だけを「前 → 後」にする', () => {
    expect(rows('敵単体に[V:A100|自身のA]アタック。', '敵単体に[V:A130|自身のA×1.3]アタック。')).toEqual(['敵単体に{[V:A100|自身のA]→[V:A130|自身のA×1.3]}アタック。'])
    expect(rows('敵単体に[N:5]アタック。\n自身に[N:4]ブロック。', '敵単体に[N:7]アタック。\n自身に[N:4]ブロック。')).toEqual(['敵単体に{[N:5]→[N:7]}アタック。'])
    expect(lit('敵単体に[N:5]アタック。', '敵単体に[N:7]アタック。')).toEqual([['[N:5]'], ['[N:7]']])
  })

  it('用語の数が変わった時は、用語はそのままで、数だけ', () => {
    expect(rows('自身に[S:vigor][N:1]・[S:strength][N:1]を付与。', '自身に[S:vigor][N:1]・[S:strength][N:2]を付与。')).toEqual(['自身に[S:vigor][N:1]・[S:strength]{[N:1]→[N:2]}を付与。'])
    expect(lit('自身に[S:vigor][N:1]を付与。', '自身に[S:vigor][N:2]を付与。')).toEqual([['[N:1]'], ['[N:2]']])
  })

  it('同じ数の用語が増えた時に、前からある用語や数を、変わったと言わない', () => {
    expect(rows('自身に[S:vigor][N:1]・[S:strength][N:1]を付与。', '自身に[S:vigor][N:1]・[S:strength][N:1]・[S:dexterity][N:1]を付与。')).toEqual(['自身に[S:vigor][N:1]・[S:strength][N:1]{+・[S:dexterity][N:1]}を付与。'])
  })

  it('言葉は、言葉のまとまりで見せる（1 文字だけを変わったと言わない）', () => {
    expect(rows('[K:finisher]/[K:exhaust]\n敵単体に[V:X|除外の数×2]アタック。', '[K:finisher]/[K:exhaust]\n敵全体に[V:X|除外の数×3]アタック。')).toEqual(['敵{単体→全体}に{[V:X|除外の数×2]→[V:X|除外の数×3]}アタック。'])
    expect(rows('手札を[N:1]枚ランダムに除外。', '手札を[N:1]枚選んで除外。')).toEqual(['手札を[N:1]枚{ランダムに→選んで}除外。'])
    expect(rows('捨札のランダムなアタック[N:2]枚に[K:enhance]【[K:bipolar]】する。', '捨札の全アタックに[K:enhance]【[K:bipolar]】する。')).toEqual(['捨札の{ランダムな→全}アタック{-[N:2]枚}に[K:enhance]【[K:bipolar]】する。'])
  })

  it('増えた行は、行ごと。ほかの行は変わったと言わず、前の面では、増える所が光る', () => {
    const before = '自身に[N:6]ブロック。'
    const after = '自身に[N:8]ブロック。\n山札のランダムなアタック[N:1]枚に[K:enhance]【[K:bipolar]】する。'
    expect(rows(before, after)).toEqual(['自身に{[N:6]→[N:8]}ブロック。', '{+山札のランダムなアタック[N:1]枚に[K:enhance]【[K:bipolar]】する。}'])
    expect(lit(before, after)).toEqual([['[N:6]', '(0行目の下)'], ['[N:8]', '山札のランダムなアタック[N:1]枚に[K:enhance]【[K:bipolar]】する。']])
    expect(lit('エナジー+[N:3]。', '[K:superwild]\nエナジー+[N:2]。')).toEqual([['(-1行目の下)', '[N:3]'], ['[K:superwild]', '[N:2]']])
  })

  it('並び順が替わっただけの行は言わない。条件が外れた行は、外れた条件を言う', () => {
    const before = '自身に[S:vigor][N:1]を付与。\n[N:1]枚引く。\n[K:momentum][N:3]：味方全体に[S:resistance][N:1]を付与。'
    const after = '自身に[S:vigor][N:1]を付与。\n味方全体に[S:resistance][N:1]を付与。\n[N:1]枚引く。'
    expect(rows(before, after)).toEqual(['{-[K:momentum][N:3]：}味方全体に[S:resistance][N:1]を付与。'])
    expect(lit(before, after)).toEqual([['[K:momentum][N:3]：'], ['味方全体に[S:resistance][N:1]を付与。']])
  })

  it('キーワードの行は、増えた物・外れた物・置き換わった物だけ', () => {
    expect(rows('[K:wild]\n敵単体に[N:2]アタック。', '[K:superwild]\n敵単体に[N:2]アタック。')).toEqual(['{[K:wild]→[K:superwild]}'])
    expect(rows('[K:exhaust]/[K:wait]\n手札を全て強化。', '[K:wait]\n手札を全て強化。')).toEqual(['{-[K:exhaust]}'])
    expect(rows('[K:finisher]\n敵全体に[N:22]アタック。', '[K:finisher]/[K:bipolar]\n敵全体に[N:22]アタック。')).toEqual(['{+[K:bipolar]}'])
    expect(rows('[K:exhaust]\nエナジー+[N:2]。', 'エナジー+[N:2]。')).toEqual(['{-[K:exhaust]}'])
    expect(lit('[K:exhaust]/[K:wait]\n手札を全て強化。', '[K:wait]\n手札を全て強化。')).toEqual([['[K:exhaust]'], ['[K:wait]']])
    expect(lit('[K:exhaust]\nエナジー+[N:2]。', 'エナジー+[N:2]。')).toEqual([['[K:exhaust]'], []])
  })

  it('使える回数が変わったら、回数だけ（使った数の 0/2 は出さない）', () => {
    expect(rows('ターン中1度だけ使用可能(0/1)。\n[N:1]枚引く。', 'ターン中2度だけ使用可能(0/2)。\n[N:1]枚引く。')).toEqual(['ターン中{1→2}度だけ使用可能。'])
  })

  it('変わらなければ何も返さない。まるで違う文になったら、前の行を消して、新しい行を足す', () => {
    expect(diffCardText('[N:1]枚引く。', '[N:1]枚引く。')).toEqual({ rows: [], before: [], after: [] })
    expect(rows('[N:1]枚引く。', '自身に[N:8]ブロック。')).toEqual(['{+自身に[N:8]ブロック。}', '{-[N:1]枚引く。}'])
  })

  it('コストが変わるカードは、コストを先に言う。刻印のあるカードは、刻印の行を変わったと言わない', () => {
    const catalog = { jab: { id: 'jab', name: '突き', rarity: 1, cardType: 'Attack', cost: 2, upgradedCost: 1, upgradable: true, description: '敵単体に[N:5]アタック。', upgradedDescription: '敵単体に[N:7]アタック。' } } as unknown as CardCatalog
    expect(diffUpgrade(catalog, { id: 'jab' }, {}).rows.map(row => row.parts.map(show).join(''))).toEqual(['コスト{[N:2]→[N:1]}', '敵単体に{[N:5]→[N:7]}アタック。'])
    const engraved = { description: '敵単体に[N:5]アタック。\n[E:+][N:1]枚引く。', upgradedDescription: '敵単体に[N:7]アタック。\n[E:+][N:1]枚引く。' }
    const diff = diffUpgrade(catalog, { id: 'jab', ...engraved }, engraved)
    expect(diff.rows).toHaveLength(2)
    expect(diff.text).toEqual({ before: engraved.description, after: engraved.upgradedDescription })
    expect(diffUpgrade(null, { id: 'jab' }, {}).rows).toEqual([])
  })

  it('どの組でも、つなぎ直すと、前の行と後の行に戻る', () => {
    const texts = [
      '敵単体に[N:5]アタック。\n自身に[N:4]ブロック。\n手札からランダムに[N:1]枚捨てる。', '敵単体に[N:6]アタック。\n自身に[N:5]ブロック。\n手札を選んで[N:1]枚捨てる。',
      '敵単体に[S:weak][N:1]を付与。\n自身に[N:4]ブロック。', '敵単体に[S:weak][N:1]を付与。\n自身に[N:5]ブロック。\n位相を[P:calm]にする。',
      '[K:exhaust]\n[C:curse_severance]を手札に[N:2]枚加える。', 'エナジー+[N:1]。',
    ]
    for (const before of texts) {
      for (const after of texts) {
        for (const { parts } of diffCardText(before, after).rows) {
          const was = parts.map(part => part.kind === 'swap' ? part.from : part.kind === 'new' ? '' : part.text).join('')
          const now = parts.map(part => part.kind === 'swap' ? part.to : part.kind === 'gone' ? '' : part.text).join('')
          if (was) expect(linesOf(before)).toContain(was)
          if (now) expect(linesOf(after)).toContain(now)
        }
      }
    }
  })
})
