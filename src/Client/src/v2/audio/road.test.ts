import { describe, expect, it } from 'vitest'
import type { RunResultJourneyEntryDto, TileKind } from '../../api/types'
import type { Chord } from './mml'
import { roadCode, stepTimes, weave } from './road'
import { songOf, type Song, type Tone } from './songs'
import type { Voice } from './synth'
import { seededRandom } from './tones'

const BASE = songOf('result')
const BEAT = BASE.barSeconds / 4
const INNER: readonly TileKind[] = ['Enemy', 'Enemy', 'Enemy', 'Elite', 'Rest', 'Merchant', 'Treasure', 'Event', 'Unknown']

const step = (kind: TileKind, resolvedKind: TileKind | null = null, act = 1, nodeId = 0): RunResultJourneyEntryDto => ({ act, nodeId, kind, resolvedKind })
/** 1 層 = 出発点・15 マス・ボス。length マスまで歩いた旅。 */
function wander(seed: number, length: number): RunResultJourneyEntryDto[] {
  const random = seededRandom(seed)
  return Array.from({ length }, (_, i) => {
    const row = i % 17
    const kind = row === 0 ? 'Start' : row === 16 ? 'Boss' : INNER[Math.floor(random() * INNER.length)]
    return step(kind, null, 1 + Math.floor(i / 17), i)
  })
}
const LENGTHS = [1, 2, 5, 8, 9, 16, 17, 18, 25, 33, 34, 40, 50, 51]
const ROADS = LENGTHS.flatMap(length => Array.from({ length: 12 }, (_, i) => roadCode(wander(length * 100 + i, length), i % 3 === 0)))

const RANGE: Partial<Record<Voice | 'drums', readonly [number, number]>> = { musicbox: [65, 100], celesta: [67, 108], horn: [48, 80], harp: [36, 100], timpani: [35, 57], strings: [28, 72] }
const chordAt = (song: Song, at: number): Chord => {
  const bar = Math.min(song.harmony.length - 1, Math.floor(at / song.barSeconds + 1e-6))
  const beat = (at - bar * song.barSeconds) / BEAT
  return [...song.harmony[bar]].reverse().find(entry => entry.at <= beat + 1e-6)!.chord
}
const classesOf = (chord: Chord) => new Set([chord.bass, ...chord.tones.map(tone => (chord.root + tone) % 12)])
/** 元の曲に無い音だけを、曲の頭からの時刻で並べる。 */
const added = (song: Song): Tone[] => song.bars.flatMap((tones, bar) =>
  tones.filter(tone => !BASE.bars[bar].includes(tone)).map(tone => ({ ...tone, at: tone.at + bar * song.barSeconds })))

describe('記録を曲の名前に書く', () => {
  it('通った順に並べ、？のマスは実際の種類を使う。分からない種類も止まらない', () => {
    const log = [step('Start'), step('Enemy'), step('Unknown', 'Merchant'), step('Unknown'), step('Event', 'Treasure'), step('Elite'), step('Rest'), step('Boss'), step('Shrine' as TileKind)]
    expect(roadCode(log, false)).toBe('SEMUTLRBU')
    expect(roadCode(log, true)).toBe('SEMUTLRBUx')
  })

  it('通ったマスが無い記録は、空になる', () => {
    expect([roadCode([], false), roadCode([], true)]).toEqual(['', ''])
    expect(stepTimes(BASE, '')).toEqual([])
  })
})

describe('歩く速さ', () => {
  it('1 マスずつ順に鳴り、いちばん長い旅でも 21 秒までに歩き終える', () => {
    for (const code of ROADS) {
      const times = stepTimes(BASE, code)
      expect(times, code).toHaveLength(code.replace('x', '').length)
      expect(times[0], code).toBeCloseTo(BEAT)
      times.slice(1).forEach((at, i) => { expect(at - times[i], `${code} ${i}`).toBeGreaterThan(0.18) })
      expect(times.at(-1)!, code).toBeLessThan(21)
    }
  })

  it('短い旅ほど、ゆっくり歩く', () => {
    const pace = (length: number) => { const times = stepTimes(BASE, `S${'E'.repeat(length - 1)}`); return times[1] - times[0] }
    expect([5, 17, 51].map(length => Math.round(pace(length) / BEAT * 100) / 100)).toEqual([1, 0.5, 0.33])
  })

  it('ボスは拍の上で鳴り、次の層は、ひと息ついて拍の上から始まる', () => {
    for (const code of ROADS) {
      const times = stepTimes(BASE, code)
      ;[...code].forEach((letter, i) => {
        if (letter !== 'B') return
        expect(Math.abs(times[i] / BEAT - Math.round(times[i] / BEAT)), code).toBeLessThan(1e-6)
        if (times[i + 1] !== undefined) expect(times[i + 1] - times[i], code).toBeCloseTo(BEAT * 2)
      })
    }
  })
})

describe('道の旋律', () => {
  it('同じ記録からは、いつも同じ曲になる。歩き方が違えば、違う曲になる', () => {
    const [one, other] = [roadCode(wander(7, 51), false), roadCode(wander(8, 51), false)]
    expect(weave(BASE, one)).toEqual(weave(BASE, one))
    expect(added(weave(BASE, one)).map(tone => tone.midi)).not.toEqual(added(weave(BASE, other)).map(tone => tone.midi))
  })

  it('マスを踏むたびに、その時刻にオルゴールが鳴る', () => {
    for (const code of ROADS) {
      const box = added(weave(BASE, code)).filter(tone => tone.channel === 'box')
      for (const at of stepTimes(BASE, code)) expect(box.some(tone => Math.abs(tone.at - at) < 1e-6), code).toBe(true)
    }
  })

  it('どの音も楽器で無理なく鳴る高さにあり、拍の上は和音の音、間の音も和音と半音でぶつからない', () => {
    const wrong = new Set<string>()
    for (const code of ROADS) {
      const song = weave(BASE, code)
      for (const { channel, midi, at } of added(song)) {
        const { voice } = song.channels[channel]
        const range = RANGE[voice]!
        const chord = chordAt(song, at)
        const classes = classesOf(chord)
        const beat = at / BEAT
        if (midi < range[0] || midi > range[1]) wrong.add(`${channel} ${midi} が楽器の外`)
        if (classes.has(midi % 12)) continue
        if (Math.abs(beat - Math.round(beat)) < 1e-6) wrong.add(`${channel} ${midi} が ${chord.name} の拍の上`)
        if (classes.has((midi + 1) % 12) || classes.has((midi + 11) % 12)) wrong.add(`${channel} ${midi} が ${chord.name} とぶつかる`)
      }
    }
    expect([...wrong]).toEqual([])
  })

  it('戦闘とイベントのマスでは、旋律が必ず動く（同じ高さで止まり続けない）', () => {
    for (const code of ROADS) {
      const song = weave(BASE, code)
      const tune = stepTimes(BASE, code).map(at => added(song).find(tone => tone.channel === 'box' && Math.abs(tone.at - at) < 1e-6)!.midi)
      ;[...code].forEach((letter, i) => { if ('EVU'.includes(letter) && i > 0 && code[i + 1] !== 'x') expect(tune[i], `${code} ${i}`).not.toBe(tune[i - 1]) })
    }
  })

  it('歩いている間は元のオルゴールが休み、歩き終えた次の小節から戻る。ほかの楽器はそのまま', () => {
    for (const code of ROADS) {
      const song = weave(BASE, code)
      const last = Math.floor(stepTimes(BASE, code).at(-1)! / BASE.barSeconds)
      song.bars.forEach((tones, bar) => {
        const kept = BASE.bars[bar].filter(tone => tones.includes(tone))
        const box = (list: readonly Tone[]) => list.filter(tone => tone.channel === 'box').length
        expect(kept.length - box(kept), code).toBe(BASE.bars[bar].length - box(BASE.bars[bar]))
        if (bar <= last) expect(box(kept), code).toBe(0)
        if (bar > last + 1) expect(box(kept), code).toBe(box(BASE.bars[bar]))
      })
    }
  })

  it('途中で終わった旅は、最後の音が沈んでいく', () => {
    const fall = added(weave(BASE, 'SEEEEx')).filter(tone => tone.channel === 'box').slice(-3).map(tone => tone.midi)
    expect(fall[0]).toBeGreaterThan(fall[1])
    expect(fall[1]).toBeGreaterThan(fall[2])
  })
})
