// カードの文の行ごとの見え方（使い切った制限・満たしていない条件・払える放電）と、蓄電の刻印の見え方。
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CardConditionProvider } from './cardConditions'
import { CardDesc } from './CardDesc'
import { isUsageLimitReached, lineLooks, withWait, type CardConditionView } from './cardLines'

const tones = (lines: string[], view: CardConditionView | null) => lineLooks(lines, view).map(look => look.short > 0 ? `${look.tone}${look.short}` : look.tone)

describe('放電の行', () => {
  const two = ['[K:discharge|2]：敵に[N:6]アタック。', '[K:discharge|3]：[N:1]枚引く。']

  it('払えれば点灯、足りなければその行だけ暗くして、足りない数を書く', () => {
    expect(tones(['敵に[N:4]アタック。', two[0]], { charge: 2, unmet: false })).toEqual([null, 'lit'])
    expect(tones(['敵に[N:4]アタック。', two[0]], { charge: 1, unmet: false })).toEqual([null, 'dim1'])
  })

  it('2 つ並ぶ時は、上から順に、払った残りで判定する。足りなかった分は払わない', () => {
    expect(tones(two, { charge: 5, unmet: false })).toEqual(['lit', 'lit'])
    expect(tones(two, { charge: 4, unmet: false })).toEqual(['lit', 'dim1'])
    expect(tones([...two].reverse(), { charge: 2, unmet: false })).toEqual(['dim1', 'lit'])
  })

  it('戦闘の外（帯電の分からない所）では、色を変えない', () => {
    expect(tones(two, null)).toEqual([null, null])
    expect(tones(two, { charge: null, unmet: false })).toEqual([null, null])
  })
})

describe('条件の行・使用制限の行', () => {
  it('満たしていない時だけ、条件の行だけが赤くなる', () => {
    const lines = ['ターン中1度だけ使用可能(0/1)。', '[K:condition]：エナジーが[N:3]以上。', '敵に[N:20]アタック。']
    expect(tones(lines, { charge: 0, unmet: true })).toEqual([null, 'unmet', null])
    expect(tones(lines, { charge: 0, unmet: false })).toEqual([null, null, null])
  })

  it('「nターンに1度」も、使い切ると赤くなる', () => {
    expect(isUsageLimitReached('3ターンに1度だけ使用可能(0/1)。')).toBe(false)
    expect(isUsageLimitReached('3ターンに1度だけ使用可能(1/1)。')).toBe(true)
    expect(isUsageLimitReached('3ターンに1度だけ使用可能(あと2ターン)。')).toBe(true)
    expect(isUsageLimitReached('ターン中2度だけ使用可能(1/2)。')).toBe(false)
  })

  it('待っている間は、「(0/1)」を「(あとNターン)」に直す', () => {
    const text = '3ターンに1度だけ使用可能(0/1)。\n敵に[N:9]アタック。'
    expect(withWait(text, 2)).toBe('3ターンに1度だけ使用可能(あと2ターン)。\n敵に[N:9]アタック。')
    expect(withWait(text, 0)).toBe(text)
    expect(withWait(text, undefined)).toBe(text)
    // 図鑑の書き方で届いた文は、戦闘中だけ直す。
    const codex = '3ターンに1度だけ使用可能。初回は3ターン目。\n敵に[N:9]アタック。'
    expect(withWait(codex, 1)).toBe('3ターンに1度だけ使用可能(あと1ターン)。\n敵に[N:9]アタック。')
    expect(withWait(codex, 0)).toBe(text)
    expect(withWait(codex, null)).toBe(codex)
    // 「ターン中1度」の方は、待つ物ではないので直さない。
    expect(withWait('ターン中1度だけ使用可能(1/1)。', 2)).toBe('ターン中1度だけ使用可能(1/1)。')
  })
})

describe('画面に出る形', () => {
  const show = (text: string, view: CardConditionView | null) =>
    render(<CardConditionProvider view={view}><CardDesc text={text} compress={false} /></CardConditionProvider>).container

  it('暗いのは足りない放電の行だけで、理由はその行に付く', () => {
    const box = show('敵に[N:4]アタック。\n[K:discharge|3]：敵に[N:12]アタック。', { charge: 1, unmet: false })
    expect(box.querySelectorAll('.card-desc-line--dim')).toHaveLength(1)
    expect(box.querySelector('.card-desc-line--dim')?.textContent).toContain('帯電があと2足りない')
    expect(box.querySelectorAll('.card-desc-line--unmet, .card-desc-line--lit')).toHaveLength(0)
  })

  it('刻印の蓄電は、元の蓄電とは別の語で、紫のフチ。2 つ以上は「蓄電×2」', () => {
    const words = (text: string) => [...show(text, null).querySelectorAll('.card-desc-keyword')].map(node => [node.textContent, node.classList.contains('card-desc-keyword--enhanced')])
    expect(words('[K:accumulate]／[K:accumulate|+1]')).toEqual([['蓄電', false], ['蓄電', true]])
    expect(words('[K:accumulate]／[K:accumulate|+2]')).toEqual([['蓄電', false], ['蓄電×2', true]])
  })
})
