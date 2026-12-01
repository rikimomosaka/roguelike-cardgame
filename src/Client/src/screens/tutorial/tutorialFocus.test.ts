import { describe, expect, it } from 'vitest'
import {
  TUTORIAL_BATTLE_ROWS,
  TUTORIAL_WAITS,
  tutorialReaction,
  tutorialSegments,
} from '../../dialogue/scripts/tutorialBattle'
import { focusSelector } from './tutorialFocus'

describe('チュートリアルの台本と操作待ち', () => {
  it('帯のある行と待つ操作が 1 対 1 で対応する', () => {
    const bandRows = TUTORIAL_BATTLE_ROWS.filter(row => row.band).map(row => row.id)
    expect(Object.keys(TUTORIAL_WAITS).sort()).toEqual([...bandRows].sort())
  })

  it('戦闘の部分（1-1〜3-7）は帯のある行で区切られ、最後は READY で終わる', () => {
    const segments = tutorialSegments('1-1', '3-7')
    expect(segments).toHaveLength(19)
    expect(segments.every(segment => segment.wait !== null)).toBe(true)
    expect(segments[segments.length - 1].wait?.kind).toBe('ready')
    expect(segments[0].rows.map(row => row.id)).toEqual(['1-1', '1-2', '1-3', '1-4', '1-5'])
  })

  it('台本の注目はすべて画面の部品に結び付く', () => {
    const missing = TUTORIAL_BATTLE_ROWS
      .filter(row => row.focus && !focusSelector(row.focus))
      .map(row => `${row.id}: ${row.focus}`)
    expect(missing).toEqual([])
    expect(focusSelector('手札の防御の基本（2 枚目）')).toBe('.hand [data-card-def="striker_basic_defense"]')
  })

  it('指示以外の操作への反応（§6.5）', () => {
    const jab = TUTORIAL_WAITS['1-5']
    expect(tutorialReaction(jab, 'card', 0)).toBe('そのカードはまた今度！ 今は「小突き」を使ってみて。')
    // 2 回目以降は 2 種類の怒る台詞を交互に。
    expect(tutorialReaction(jab, 'card', 1)).toBe('もうっ、「小突き」だってば〜！')
    expect(tutorialReaction(jab, 'card', 2)).toBe('ちがうちがう〜！ 「小突き」を使ってってば！')
    expect(tutorialReaction(jab, 'card', 3)).toBe('もうっ、「小突き」だってば〜！')
    expect(tutorialReaction(jab, 'ready', 0)).toBe('まだ終わらないで〜！ 先に「小突き」を使おう。')
    expect(tutorialReaction(jab, 'skill', 0)).toBe('それはもうちょっと後で使うよ。')
    expect(tutorialReaction(TUTORIAL_WAITS['1-15'], 'card', 0)).toBe('そのカードはまた今度！ 今は「READY」を押してね。')
  })
})
