import { describe, expect, it } from 'vitest'
import { arpeggio, groove, hits, hold, ladder, line, readChord, readChords, readMml, strike, voicing } from './mml'

describe('旋律（MML）', () => {
  it('高さ・長さ・付点・休み・強さを読む', () => {
    expect(readMml('o4 v15 c4. d8 r4 v3 f+4', 4)).toEqual([[
      { at: 0, beats: 1.5, midi: 60, vel: 1 },
      { at: 1.5, beats: 0.5, midi: 62, vel: 1 },
      { at: 3, beats: 1, midi: 66, vel: 0.2 },
    ]])
    expect(readMml('l8 a > c < a b- a4 g..^32', 4)[0].map(note => [note.midi, note.beats])).toEqual([[81, 0.5], [84, 0.5], [81, 0.5], [82, 0.5], [81, 1], [79, 1]])
  })

  it('小節をまたいで延ばせる。終わりの | はあってもなくてもよい', () => {
    const [first, second] = readMml('c2. d4 | ^4 e2. |', 4)
    expect(first[1]).toMatchObject({ at: 3, beats: 2, midi: 74 })
    expect(second).toHaveLength(1)
    expect(readMml('c1 | d1', 4)).toHaveLength(2)
  })

  it('小節の長さが合わない時や、読めない文字は、場所を添えて断る', () => {
    expect(() => readMml('c1 | c2', 4)).toThrow('2 小節目: 2 拍しかない')
    expect(() => readMml('c1 d4', 4)).toThrow('1 小節目: 5 拍ある')
    expect(() => readMml('c2 h2', 4)).toThrow('読めない文字「h2」')
    expect(() => readMml('^4 c2.', 4)).toThrow('延ばす音が無い')
  })
})

describe('和音', () => {
  it('種類と低音を読む', () => {
    expect(readChord('Am7')).toMatchObject({ root: 9, bass: 9, tones: [0, 3, 7, 10] })
    expect(readChord('Bb/D')).toMatchObject({ root: 10, bass: 2, tones: [0, 4, 7] })
    expect(() => readChord('Hm')).toThrow('読めない和音')
    expect(() => readChord('Cxyz')).toThrow('読めない和音')
  })

  it('1 小節に 2 つ書くと半分ずつになる', () => {
    expect(readChords('C | F G', 4).map(bar => bar.map(({ at, beats, chord }) => [chord.name, at, beats]))).toEqual([[['C', 0, 4]], [['F', 0, 2], ['G', 2, 2]]])
  })

  it('梯子は低音から和音の音だけを上る。置き方は中心の近くにまとまる', () => {
    expect(ladder(readChord('C/E'), 48, 5)).toEqual([52, 55, 60, 64, 67])
    for (const name of ['C', 'G/B', 'Am7', 'F', 'Bb', 'Ebmaj7']) {
      const notes = voicing(readChord(name), 60)
      expect(Math.min(...notes)).toBeGreaterThanOrEqual(54)
      expect(Math.max(...notes)).toBeLessThan(66)
    }
  })
})

describe('伴奏の型', () => {
  const bars = readChords('C | F G', 4)
  it('分散和音は、途中で和音が変わったらそこから新しい和音を弾く', () => {
    const notes = arpeggio('0 1 2 1', { low: 48 })(bars, 4)
    expect(notes[0].map(note => note.midi)).toEqual([48, 52, 55, 52])
    expect(notes[1].map(note => note.midi)).toEqual([53, 57, 62, 59])
  })
  it('低音・刻み・延ばしを、文字の通りに置く', () => {
    expect(groove('R-5.O...', 36)(bars, 4)[0].map(note => [note.at, note.midi])).toEqual([[0, 36], [1, 43], [2, 48]])
    expect(hits('x-.X | o...', 0, 4)).toEqual([{ at: 0, beats: 2, vel: 0.75 }, { at: 3, beats: 1, vel: 1 }])
    expect(hits('x-.X | o...', 1, 4)).toEqual([{ at: 0, beats: 1, vel: 0.4 }])
    expect(hold(60)(bars, 4)[1]).toHaveLength(6)
    expect(strike('x...', 60)(bars, 4)[0].every(note => note.at === 0)).toBe(true)
  })
  it('旋律と和音の小節の数が違えば断る', () => {
    expect(() => line('c1')(bars, 4)).toThrow('旋律は 1 小節、和音は 2 小節')
    expect(line('c1 | o4 c1', { up: 2, vel: 0.5 })(bars, 4).flat().map(note => note.midi)).toEqual([74, 62])
  })
})
