import { describe, expect, it, vi } from 'vitest'
import { lineStarts, pageAt, paginate, phraseStarts, type Measure } from './pages'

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

  /** 字ごとの箱（[行, 幅]。Safari は、行の頭の字に、前の行の終わりの幅 0 の箱を足して返す事がある）を決めて、行の始まりを読む。 */
  const startsWith = (text: string, boxes: (index: number) => [row: number, width: number][]) => {
    let at = 0
    const range = {
      setStart: (_: Node, index: number) => { at = index }, setEnd: () => undefined,
      getClientRects: () => boxes(at).map(([row, width]) => ({ top: row * 20, height: 18, width })),
    }
    const made = vi.spyOn(document, 'createRange').mockReturnValue(range as unknown as Range)
    try {
      return lineStarts(document.createTextNode(text))
    } finally {
      made.mockRestore()
    }
  }

  it('字の位置から、行の始まりを読む', () => {
    const row = [0, 0, 0, 0, 1, 1, 2, 2]
    expect(startsWith('あいう\nえおかき', at => [[row[at], 16]])).toEqual([0, 4, 6])
  })

  it('行の頭の字に、前の行の幅 0 の箱が付いていても、その字は新しい行にあると読む（「今」と「回は」の間で折らない）', () => {
    const relic = '選べるよ。\n今回は、これ'
    expect(startsWith(relic, at => at === 6 ? [[0, 0], [1, 16]] : [[at < 6 ? 0 : 1, 16]])).toEqual([0, 6])
    // 自然な折り返しの頭でも同じ（1 字だけ、前の行に残さない）。
    expect(startsWith('あいうえおか', at => at === 3 ? [[0, 0], [1, 16]] : [[at < 3 ? 0 : 1, 16]])).toEqual([0, 3])
    // 折り返しで消えた空白（幅 0 の箱だけ）は、行の始まりにしない。
    expect(startsWith('あい うえ', at => at === 2 ? [[0, 0], [1, 0]] : [[at < 2 ? 0 : 1, 16]])).toEqual([0, 3])
  })
})

describe('語の途中で折らない', () => {
  const rowsOf = (text: string, width: number) => phraseStarts(text, box(width)).map((at, index, all) => text.slice(at, all[index + 1]).trimEnd())

  it('語の途中で折れる所は、文節の頭まで戻す', () => {
    expect(rowsOf('得意なことも戦い方も、みんなぜんぜん違うんだ～！', 13)).toEqual(['得意なことも戦い方も、', 'みんなぜんぜん違うんだ～！'])
    expect(rowsOf('このままだと受けちゃう……。そんなときは「ブロック」！', 24)).toEqual(['このままだと受けちゃう……。そんなときは', '「ブロック」！'])
    expect(rowsOf('盾はブロックの予定値！今回は６アタック＆３ブロックだね！', 26)).toEqual(['盾はブロックの予定値！今回は', '６アタック＆３ブロックだね！'])
    expect(rowsOf('サモンカードは、コレクションとして持ち帰れるんだよ～！', 12)).toEqual(['サモンカードは、', 'コレクションとして', '持ち帰れるんだよ～！'])
    expect(rowsOf('そのあとは、順にアタックカードをつないでみて。', 15)).toEqual(['そのあとは、順に', 'アタックカードをつないでみて。'])
    // 数と、その数え方の間でも折らない（空白が挟まっていても）。
    expect(rowsOf('守りも大事だからね。もう 1 枚使えば 8 ブロックで防げるね。', 24)).toEqual(['守りも大事だからね。もう 1 枚使えば', '8 ブロックで防げるね。'])
  })

  it('文節で折り返せるブラウザーでは、数と数え方の間と、最後の行が 2 字以下になる所だけを直す', () => {
    const rows = (text: string, width: number) => phraseStarts(text, box(width), true).map((at, index, all) => text.slice(at, all[index + 1]).trimEnd())
    expect(rows('ダメージが増えるよ。カードも 1 枚増えたね。', 16)).toEqual(['ダメージが増えるよ。カードも', '1 枚増えたね。'])
    expect(rows('このレリックは、カード報酬の候補を１枚増やしてくれるよ。', 26)).toEqual(['このレリックは、カード報酬の候補を', '１枚増やしてくれるよ。'])
    expect(rows('冒険では、得意なことも戦い方も、みんなぜんぜん違うんだ～！\nあ', 27)).toEqual(['冒険では、得意なことも戦い方も、みんなぜんぜん', '違うんだ～！', 'あ'])
    // ほかの所は、ブラウザーが折った所のまま。
    expect(rows('コンボを使うと、コンボがつながるよ。', 12)).toEqual(['コンボを使うと、コンボが', 'つながるよ。'])
  })

  it('原文の改行はそのまま。戻る所が近くに無ければ、入る所まで', () => {
    expect(rowsOf('選べるよ。\n今回は、これ', 20)).toEqual(['選べるよ。', '今回は、これ'])
    expect(phraseStarts('一行め\n\n三行め\n', box(20))).toEqual(box(20)('一行め\n\n三行め\n'))
    expect(rowsOf('あ'.repeat(25), 10)).toEqual(['あ'.repeat(10), 'あ'.repeat(10), 'あ'.repeat(5)])
    expect(phraseStarts('', box(5))).toEqual([0])
  })

  it('ページに分けても、抜けも重なりもない', () => {
    const text = '冒険の前には、まずキャラクターを選ぶよ。得意なことも戦い方も、みんなぜんぜん違うんだ～！\n今日はわたし、「歌言つかさ」が主人公！'
    for (const width of [3, 7, 12, 34]) {
      for (const rows of [1, 2, 3]) {
        const pages = paginate(text, rows, part => phraseStarts(part, box(width)))
        expect(pages.map(page => page.text).join('')).toBe(text)
        for (const page of pages) expect(page.shown.split('\n').length).toBeLessThanOrEqual(rows)
      }
    }
  })
})
