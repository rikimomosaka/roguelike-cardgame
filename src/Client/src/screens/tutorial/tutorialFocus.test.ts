import { describe, expect, it } from 'vitest'
import {
  TUTORIAL_BATTLE_ROWS,
  TUTORIAL_WAITS,
  TUTORIAL_SHOUT,
  tutorialReaction,
  tutorialSegments,
  usedLaterInScript,
} from '../../dialogue/scripts/tutorialBattle'
import { focusSelector } from './tutorialFocus'

describe('チュートリアルの台本と操作待ち', () => {
  it('帯のある行と待つ操作が 1 対 1 で対応する', () => {
    const bandRows = TUTORIAL_BATTLE_ROWS.filter(row => row.band).map(row => row.id)
    expect(Object.keys(TUTORIAL_WAITS).sort()).toEqual([...bandRows].sort())
  })

  it('戦闘の部分（1-1〜3-7）は帯のある行で区切られ、最後は READY で終わる', () => {
    const segments = tutorialSegments('1-1', '3-7')
    expect(segments).toHaveLength(20)
    expect(segments.every(segment => segment.wait !== null)).toBe(true)
    expect(segments[segments.length - 1].wait?.kind).toBe('ready')
    expect(segments[0].rows.map(row => row.id)).toEqual(['1-1', '1-2a', '1-2b', '1-3', '1-4', '1-4a', '1-5'])
  })

  it('予約・ワイルド・被ダメージは同じ場所に注目したまま２ページに分け、操作待ちを増やさない', () => {
    const [reservation] = tutorialSegments('1-6', '1-8')
    expect(reservation.rows.slice(0, 2)).toMatchObject([
      { expression: 'surprise', text: '……あれ、まだ当たってない？\nなーんて！', band: null },
      { expression: 'proud', text: '実はアタックはここに予約されて、ターンの最後にまとめて当たるんだ！', band: null },
    ])
    const [wild] = tutorialSegments('2-8', '2-10')
    expect(wild.rows.slice(-2)).toMatchObject([
      { expression: 'thinking', text: 'コンボするなら次はコスト３……でも、手札にないね。', band: null },
      { expression: 'proud', text: 'そんなときは「ワイルド」！\n元のコストに関係なく、前後のカードとコンボをつなげられるよ。\n「即応」はコスト０のワイルドカードで、ブロックも得られるの！' },
    ])
    expect(wild.wait).toEqual(TUTORIAL_WAITS['2-10'])
    const [damage] = tutorialSegments('2-18', '3-0b')
    expect(damage.rows.slice(0, 2)).toMatchObject([
      { expression: 'talk', text: '手薄の1.5倍、効いたね！', band: null },
      { expression: 'sad', text: '……いたた、こっちもHPが５減ったよ。', band: null },
    ])
    for (const pair of [reservation.rows, wild.rows.slice(-2), damage.rows]) {
      expect(pair[0].focus).toBe(pair[1].focus)
    }
  })

  it('台本の注目はすべて画面の部品に結び付く', () => {
    const missing = TUTORIAL_BATTLE_ROWS
      .filter(row => row.focus && !focusSelector(row.focus))
      .map(row => `${row.id}: ${row.focus}`)
    expect(missing).toEqual([])
    expect(focusSelector('手札の防御の基本（2 枚目）')).toBe('.hand [data-card-def="universal_basic_defense"]')
  })

  it('指示以外の操作への反応（§6.5）', () => {
    const jab = TUTORIAL_WAITS['1-5']
    const at = (mistakesHere: number, mistakesTotal = mistakesHere, skillLater = false) => ({ mistakesHere, mistakesTotal, skillLater })
    expect(tutorialReaction(jab, 'card', at(0)).text).toBe('そのカードはまた今度！ 今は「小突き」を使ってみて。')
    // 2 回目以降は 2 種類の怒る台詞を交互に。
    expect(tutorialReaction(jab, 'card', at(1)).text).toBe('もうっ、「小突き」だってば〜！')
    expect(tutorialReaction(jab, 'card', at(2)).text).toBe('ちがうちがう〜！ 「小突き」を使ってってば！')
    expect(tutorialReaction(jab, 'card', at(3)).text).toBe('もうっ、「小突き」だってば〜！')
    expect(tutorialReaction(jab, 'ready', at(0)).text).toBe('まだ終わらないで〜！ 先に「小突き」を使おう。')
    expect(tutorialReaction(TUTORIAL_WAITS['1-15'], 'card', at(0)).text).toBe('そのカードはまた今度！ 今は「READY」を押してね。')
  })

  it('5 回目の間違いから、大きな「こら～！！！」を含む 3 種類で回す', () => {
    const jab = TUTORIAL_WAITS['1-5']
    const texts = [4, 5, 6, 7].map(n => tutorialReaction(jab, 'card', { mistakesHere: n, mistakesTotal: n, skillLater: false }))
    expect(texts.map(r => r.text)).toEqual([
      TUTORIAL_SHOUT,
      'もうっ、「小突き」だってば〜！',
      'ちがうちがう〜！ 「小突き」を使ってってば！',
      TUTORIAL_SHOUT,
    ])
    expect(texts[0].shout).toBe(true)
  })

  it('戦技・奥義を早く押した時は、この後で使う時だけ「後で使う」と言う', () => {
    // 1 ターン目: 戦技は 2 ターン目、奥義は 3 ターン目に使う。
    expect(usedLaterInScript('1-5', 'tactical')).toBe(true)
    expect(usedLaterInScript('1-5', 'ultimate')).toBe(true)
    // 3 ターン目: 戦技はもう使わない。
    expect(usedLaterInScript('3-4', 'tactical')).toBe(false)
    const jab3 = TUTORIAL_WAITS['3-4']
    expect(tutorialReaction(jab3, 'tactical', { mistakesHere: 0, mistakesTotal: 0, skillLater: false }).text)
      .toBe('今回は戦技の出番はもう終わり！ 今は「小突き」を使ってみて。')
    expect(tutorialReaction(jab3, 'ultimate', { mistakesHere: 0, mistakesTotal: 0, skillLater: true }).text)
      .toBe('それはまたあとでねっ！')
  })
  it('ポーションの使い方（3-0b）: ヘルスポーションを待ち、ほかの操作には一言返す。ポーションの枠に注目する', () => {
    const wait = TUTORIAL_WAITS['3-0b']
    expect(wait).toEqual({ kind: 'potion', potionId: 'health_potion', label: 'ヘルスポーション' })
    const first = { mistakesHere: 0, mistakesTotal: 0, skillLater: true }
    expect(tutorialReaction(wait, 'card', first).text).toContain('左下のバックパック')
    expect(tutorialReaction(TUTORIAL_WAITS['1-5'], 'potion', first).text).toBe('ポーションはまだ取っておこう！ 今は「小突き」を使ってみて。')
    expect(focusSelector('ポーション')).toBe('.pack-button--battle')
    expect(focusSelector('手札の即応')).toBe('.hand [data-card-def="universal_common_immediate_response"]')
  })
  it('ポーションを捨てようとすると、注意 → 別の言い方の注意 →「こら～！！！」の順で返す', () => {
    const wait = TUTORIAL_WAITS['3-0b']
    const at = (discardAttempts: number) => ({ mistakesHere: 0, mistakesTotal: 0, skillLater: false, discardAttempts })
    const first = tutorialReaction(wait, 'discard-potion', at(0))
    const second = tutorialReaction(wait, 'discard-potion', at(1))
    const third = tutorialReaction(wait, 'discard-potion', at(2))
    expect(first.text).toContain('捨てちゃだめ')
    expect(second.text).toBe('もうっ、捨てないで〜！ 大事なのっ！')
    expect(second.text).not.toBe(first.text)
    expect(third).toEqual({ text: TUTORIAL_SHOUT, shout: true })
    // 4 回目からはまた最初から回す。ほかの操作待ちの時（カードを使う所）でも同じ台詞。
    expect(tutorialReaction(TUTORIAL_WAITS['1-5'], 'discard-potion', at(3))).toEqual(first)
  })
})
