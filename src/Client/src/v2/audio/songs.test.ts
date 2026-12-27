import { describe, expect, it } from 'vitest'
import type { Voice } from './synth'
import { KV_TRACKS, barAt, isKvTrack, kvTrack, levelIn, songOf, type KvTrack, type Tone } from './songs'

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const nameOf = (midi: number) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`

/** 楽器ごとの、無理なく鳴る高さ。 */
const RANGE: Partial<Record<Voice, readonly [number, number]>> = {
  flute: [60, 94], ocarina: [64, 91], violin: [55, 94], horn: [48, 80], brass: [38, 86], pulse: [57, 96], choir: [54, 88],
  organ: [40, 90], harp: [36, 100], bass: [26, 60], pizz: [31, 76], celesta: [67, 108], musicbox: [65, 100], timpani: [35, 57], gong: [40, 60],
  strings: [28, 72], spiccato: [40, 88],
}
/** 旋律を受け持つ楽器。伴奏と半音でぶつかると、いちばん目立つ。 */
const TUNES = new Set<Voice>(['flute', 'ocarina', 'violin', 'horn', 'brass', 'pulse', 'celesta', 'musicbox'])

type Heard = Tone & { voice: Voice; bar: number }
const heard = (track: KvTrack): Heard[] => {
  const song = songOf(track)
  return song.bars.flatMap((tones, bar) => tones.flatMap(tone => {
    const { voice } = song.channels[tone.channel]
    return voice === 'drums' ? [] : [{ ...tone, voice, bar }]
  }))
}

describe.each(KV_TRACKS)('曲 %s', (track) => {
  const song = songOf(track)
  const beat = song.barSeconds / (track === 'rest' ? 3 : 4)

  it('どの小節にも音があり、どの楽器も出番がある', () => {
    expect(song.bars.length).toBeGreaterThanOrEqual(16)
    song.bars.forEach((tones, bar) => { expect(tones.length, `${bar + 1} 小節`).toBeGreaterThan(1) })
    const used = new Set(song.bars.flat().map(tone => tone.channel))
    expect(Object.keys(song.channels).filter(channel => !used.has(channel))).toEqual([])
  })

  it('どの音も、その楽器で無理なく鳴る高さにある', () => {
    const outside = heard(track).flatMap(({ voice, midi, bar, channel }) => {
      const range = RANGE[voice]
      return range && (midi < range[0] || midi > range[1]) ? [`${bar + 1} 小節 ${channel} ${nameOf(midi)}`] : []
    })
    expect([...new Set(outside)]).toEqual([])
  })

  it('強い拍で伸ばす旋律は、和音と半音でぶつからない', () => {
    const harsh: string[] = []
    for (const { voice, midi, at, seconds, bar, channel } of heard(track)) {
      if (!TUNES.has(voice) || seconds < beat * 0.95) continue
      const onBeat = Math.round(at / beat)
      if (Math.abs(at / beat - onBeat) > 0.05 || onBeat % 2 === 1) continue
      const chord = [...song.harmony[bar]].reverse().find(entry => entry.at <= onBeat + 1e-6)!.chord
      const classes = new Set([chord.bass, ...chord.tones.map(tone => (chord.root + tone) % 12)])
      if (classes.has(midi % 12)) continue
      if (classes.has((midi + 1) % 12) || classes.has((midi + 11) % 12)) harsh.push(`${bar + 1} 小節 ${channel} ${nameOf(midi)}（${chord.name}）`)
    }
    expect(harsh).toEqual([])
  })

  it('いっしょに伸びる音どうしは、和音に含まれる時のほかは半音でぶつからない', () => {
    const harsh = new Set<string>()
    song.bars.forEach((_, bar) => {
      const long = heard(track).filter(tone => tone.bar === bar && tone.seconds >= beat * 0.95)
      for (const a of long) {
        for (const b of long) {
          if (a.midi >= b.midi || (b.midi - a.midi) % 12 !== 1 && (b.midi - a.midi) % 12 !== 11) continue
          const from = Math.max(a.at, b.at)
          if (Math.min(a.at + a.seconds, b.at + b.seconds) - from < beat * 0.95) continue
          const chord = [...song.harmony[bar]].reverse().find(entry => entry.at <= from / beat + 0.05)!.chord
          const classes = new Set([chord.bass, ...chord.tones.map(tone => (chord.root + tone) % 12)])
          if (!(classes.has(a.midi % 12) && classes.has(b.midi % 12))) harsh.add(`${bar + 1} 小節 ${a.channel} ${nameOf(a.midi)} と ${b.channel} ${nameOf(b.midi)}（${chord.name}）`)
        }
      }
    })
    expect([...harsh]).toEqual([])
  })
})

describe('曲の並び', () => {
  it.each([...KV_TRACKS, 'result#SEEMRLTB' as const])('%s は前奏を一度だけ通り、終止部の前で小節頭へ戻る', id => {
    const song = songOf(id)
    const { loopFrom, loopEnd, bars, harmony } = song
    expect(kvTrack(id).loop).toBe(true)
    expect(Number.isInteger(loopFrom) && Number.isInteger(loopEnd)).toBe(true)
    expect(loopFrom).toBeGreaterThanOrEqual(0)
    expect(loopEnd).toBeGreaterThan(loopFrom)
    expect(loopEnd).toBeLessThanOrEqual(bars.length)
    const expected = Array.from({ length: loopEnd }, (_, i) => i)
    const cycle = expected.slice(loopFrom)
    expect(Array.from({ length: loopEnd + cycle.length * 2 }, (_, i) => barAt(song, i)))
      .toEqual([...expected, ...cycle, ...cycle])
    const seam = harmony[loopEnd - 1].at(-1)!.chord.name + '→' + harmony[loopFrom][0].chord.name
    expect(seam).toBe(({ title: 'Bb→C', map: 'A→Dm', battle: 'E→Am', elite: 'B→Em', boss: 'A→Dm',
      shop: 'C7→F', rest: 'D7→G', event: 'E→Amadd9', result: 'Bb→C' })[id.split('#')[0] as KvTrack])
  })

  it('同じ曲は、いつも同じ楽譜になる', () => {
    expect(songOf('map')).toBe(songOf('map'))
    expect([isKvTrack('boss'), isKvTrack('crystal')]).toEqual([true, false])
    expect(kvTrack('map')).toMatchObject({ id: 'kv:map', src: 'kv:map' })
  })

  const FIGHTS: readonly KvTrack[] = ['battle', 'elite', 'boss']
  const THINKING = { acting: false, danger: false }
  const ACTING = { acting: true, danger: false }

  it('場面で変わるのは、戦闘の曲だけ', () => {
    for (const track of KV_TRACKS) {
      expect(Object.values(songOf(track).channels).some(channel => channel.layers), track).toBe(FIGHTS.includes(track))
    }
  })

  it.each(FIGHTS)('%s: 考えている間は太鼓が 1 つも鳴らず、こもらずに手前で鳴る音も、考えている間だけ足す音も無い。旋律と低音は、どの小節でも残る', (track) => {
    const { channels, bars, loopFrom } = songOf(track)
    const ratio = (name: string, mood: typeof THINKING) => levelIn(channels[name], mood) / channels[name].level
    expect([ratio('drums', THINKING), ratio('drums', ACTING)]).toEqual([0, 1])
    // こもった小さな曲の上で、高い音だけが浮かないように（前は時計の音が浮いていた）。手前で鳴るのは、HP が残り少ない間の鼓動と弦だけ。
    const names = Object.keys(channels)
    expect(names.filter(name => channels[name].near && ratio(name, THINKING) > 0)).toEqual([])
    expect(names.filter(name => ratio(name, ACTING) === 0 && ratio(name, THINKING) > 0)).toEqual([])
    for (const mood of [THINKING, ACTING, { acting: false, danger: true }, { acting: true, danger: true }]) {
      expect([ratio('heart', mood) > 0, ratio('shiver', mood) > 0]).toEqual([mood.danger, mood.danger])
      bars.slice(loopFrom).forEach((tones, bar) => {
        const left = new Set(tones.filter(({ channel }) => ratio(channel, mood) >= 0.4).map(({ channel }) => channels[channel].voice))
        const tune = [...left].some(voice => voice === 'choir' || voice === 'organ' || (voice !== 'drums' && TUNES.has(voice)))
        expect([left.has('bass'), tune], `${bar + 1} 小節`).toEqual([true, true])
      })
    }
  })
})
