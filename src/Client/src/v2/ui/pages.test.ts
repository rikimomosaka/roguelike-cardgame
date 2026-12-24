import { describe, expect, it } from 'vitest'
import { lineStarts, pageAt, paginate, type Measure } from './pages'

/** 1 行に width 字が入る窓（改行では、必ず折る）。 */
const box = (width: number): Measure => text => {
  const starts = [0]
  for (let i = 0; i < text.length; i++) {
    if (i > 0 && text[i - 1] === '\n') starts.push(i)
    else if (i - starts[starts.length - 1] >= width && text[i] !== '\n') starts.push(i)
  }
  return starts
}
const joined = (text: string, rows: number, width: number) => paginate(text, rows, box(width)).map(page => page.text).join('')

describe('文をページに分ける', () => {
  it('入る文は 1 ページ。折り返す所に改行を入れて出す', () => {
    expect(paginate('あいうえおかき', 3, box(5))).toEqual([{ start: 0, text: 'あいうえおかき', shown: 'あいうえお\nかき' }])
    expect(paginate('', 3, box(5))).toEqual([{ start: 0, text: '', shown: '' }])
  })

  it('入りきらない時は、段落の切れ目で次のページへ送る', () => {
    const text = '一段落めは二行になる。\n二段落めも二行になるよ。'
    expect(paginate(text, 3, box(8)).map(page => page.shown)).toEqual(['一段落めは二行に\nなる。', '二段落めも二行に\nなるよ。'])
  })

  it('長い段落は、文の終わりで送る。かっこを閉じる前や、「！！」の途中では切らない', () => {
    expect(paginate('一つめの文は、ここで終わり。次の文は、とても長くて入りきらない。', 2, box(10)).map(page => page.shown)).toEqual(['一つめの文は、ここで\n終わり。', '次の文は、とても長く\nて入りきらない。'])
    expect(paginate('まずは一つ。それから「はい！！」と言ったら次へ進むからね', 2, box(9)).map(page => page.text)[0]).toBe('まずは一つ。それから「はい！！」と言')
    expect(paginate('それは、ほんとうにわかった！！　つぎは、これをえらんでみて', 2, box(9)).map(page => page.shown)[0]).toBe('それは、ほんとうに\nわかった！！')
    // 1 行めで終わる文では切らない（ほとんど空のページにしない）。
    expect(paginate('はい。次の文は、とても長くて入りきらないよ。', 2, box(10)).map(page => page.shown)[0]).toBe('はい。次の文は、とて\nも長くて入りきらない')
  })

  it('文の終わりが無ければ、入る所まで。1 字だけ越える文も、抜けも重なりもない', () => {
    expect(paginate('あ'.repeat(31), 3, box(10)).map(page => page.text.length)).toEqual([30, 1])
    for (const width of [4, 7, 10, 37]) {
      for (const text of ['一行め\n\n三行めは長いので折り返すはず。終わり', '前の文。 次の文。\n最後の文だよ！', '改行で終わる文\n', 'あ'.repeat(120)]) {
        for (const rows of [1, 2, 3]) {
          expect(joined(text, rows, width)).toBe(text)
          for (const page of paginate(text, rows, box(width))) {
            expect(page.shown.split('\n').length).toBeLessThanOrEqual(rows)
            expect(page.shown.trim()).not.toBe('')
          }
        }
      }
    }
  })

  it('測り直してページの切れ目が変わっても、読んでいた所のページを引ける', () => {
    const pages = paginate('あ'.repeat(50), 2, box(10))
    expect(pages.map(page => page.start)).toEqual([0, 20, 40])
    expect([0, 19, 20, 39, 40, 49, 99].map(at => pageAt(pages, at))).toEqual([0, 0, 1, 1, 2, 2, 2])
  })

  it('字の位置から、行の始まりを読む', () => {
    const node = document.createTextNode('あいう\nえおかき')
    let at = 0
    const row = [0, 0, 0, 0, 1, 1, 2, 2]
    const range = {
      setStart: (_: Node, index: number) => { at = index }, setEnd: () => undefined,
      getClientRects: () => [{ top: row[at] * 20, height: 18 }],
    }
    const original = document.createRange
    document.createRange = () => range as unknown as Range
    expect(lineStarts(node)).toEqual([0, 4, 6])
    document.createRange = original
  })
})
