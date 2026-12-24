// src/Client/src/v2/audio/road.ts
// 歩いた道の曲。旅の記録（journeyLog）のマスを、通った順に 1 つずつ音にして、結果の曲の前半で、オルゴールの旋律の代わりに鳴らす。
// 乱数も、新しい保存も使わない。同じ記録からは、いつも同じ旋律になる。音は必ず、その時の和音に合う高さから選ぶ。
//
// マスの種類が、旋律の動きになる: 戦闘 = 1 段ずつ進む ／ イベント = 向きが変わる ／ 商人 = その場で 2 つ ／ 宝箱 = 跳ね上がって、きらめく ／
// 強敵 = 大きく跳んで、角笛 ／ 休憩所 = 低く下りて、竪琴がほどける（1 つ分長く休む） ／ ボス = 和音と太鼓。次の層は、また低い所から。
import type { RunResultJourneyEntryDto, TileKind } from '../../api/types'
import { ladder, type Chord } from './mml'
import type { Channel, Song, Tone } from './songs'

const LETTER: Readonly<Record<TileKind, string>> = {
  Start: 'S', Enemy: 'E', Elite: 'L', Rest: 'R', Merchant: 'M', Treasure: 'T', Event: 'V', Unknown: 'U', Boss: 'B',
}
const FALLEN = 'x'

/** 記録を、曲の名前に書ける短い字にする。？のマスは、分かった実際の種類で書く。fallen = 途中で終わった旅。マスが無ければ空。 */
export function roadCode(log: readonly RunResultJourneyEntryDto[], fallen: boolean): string {
  const letters = log.map(({ kind, resolvedKind }) => LETTER[resolvedKind ?? kind] ?? LETTER.Unknown).join('')
  return letters && fallen ? letters + FALLEN : letters
}

/** 始まりの 1 拍は竪琴だけ（曲の音量が上がりきるのを待つ）。 */
const LEAD = 1
/** 1 拍に入れるマスの数と、その刻みで歩ける長さ。長い旅ほど細かく刻んで、20 秒ほどに収める。 */
const PACES = [[1, 8], [2, 36], [3, 75], [4, Infinity]] as const

type Step = { letter: string; beat: number }

/** マスを拍に置く。休憩所は 1 つ分長く、ボスは拍の上で 2 拍伸ばす。 */
function walk(code: string): { steps: Step[]; perBeat: number; fallen: boolean } {
  const fallen = code.endsWith(FALLEN)
  const letters = fallen ? code.slice(0, -1) : code
  const laid = PACES.map(([perBeat, room]) => {
    const steps: Step[] = []
    let at = 0
    let last = 0
    for (const letter of letters) {
      if (letter === 'B' || letter === 'S') at = Math.ceil(at / perBeat) * perBeat
      steps.push({ letter, beat: LEAD + at / perBeat })
      last = at
      at += letter === 'B' ? perBeat * 2 : letter === 'R' ? 2 : 1
    }
    return { steps, perBeat, fallen, fits: last <= room }
  })
  return laid.find(({ fits }) => fits)!
}

const beatsPerBar = (song: Song) => song.harmony[0].reduce((sum, { beats }) => sum + beats, 0)

/** マスごとの、曲の頭からの秒。 */
export function stepTimes(song: Song, code: string): number[] {
  const seconds = song.barSeconds / beatsPerBar(song)
  return walk(code).steps.map(({ beat }) => beat * seconds)
}

// ---------------------------------------------------------------- 高さの選び方

/** 旋律が歩く高さの幅。 */
const LOW = 67
const HIGH = 88

type Classes = ReadonlySet<number>
const tonesOf = (chord: Chord): Classes => new Set(chord.tones.map(tone => (chord.root + tone) % 12))
/** 和音の音に、半音でぶつからない 2 つを足した 5 音（短い和音は 4 度と 7 度、ほかは 2 度と 6 度）。拍の間の音は、ここからも選ぶ。 */
const scaleOf = (chord: Chord): Classes =>
  new Set([...tonesOf(chord), ...(chord.tones.includes(3) ? [5, 10] : [2, 9]).map(tone => (chord.root + tone) % 12)])

/** from から way の向きへ、次の音。幅の外なら null。 */
function next(from: number, way: number, classes: Classes, low = LOW, high = HIGH): number | null {
  for (let midi = from + way; way > 0 ? midi <= high : midi >= low; midi += way) if (classes.has(midi % 12)) return midi
  return null
}
/** target にいちばん近い音（同じ近さなら下）。 */
function nearest(target: number, classes: Classes): number {
  for (let off = 0; ; off++) {
    if (classes.has((target - off) % 12)) return target - off
    if (classes.has((target + off) % 12)) return target + off
  }
}

/** 旋律の幅の中で、target にいちばん近い音。 */
const land = (target: number, classes: Classes) => nearest(Math.max(LOW, Math.min(HIGH + 2, target)), classes)

// ---------------------------------------------------------------- 曲に織り込む

const GLITTER: Channel = { voice: 'celesta', level: 0.36, pan: 0.36, echo: 0.4 }
/** 音の数が多い分を引いて、後に続く主題と同じ大きさに聞こえるようにする。 */
const EASE = 0.76

/** song の前半の旋律（オルゴール）を、歩いた道に置き替えた曲を返す。歩き終えた次の小節から、元の旋律に戻る。 */
export function weave(song: Song, code: string): Song {
  const { steps, perBeat, fallen } = walk(code)
  if (steps.length === 0) return song
  const perBar = beatsPerBar(song)
  const seconds = song.barSeconds / perBar
  const played: { channel: string; beat: number; beats: number; midi: number; vel: number }[] = []
  const play = (channel: string, midi: number, vel: number, beat: number, beats: number) => { played.push({ channel, midi, vel: vel * EASE, beat, beats }) }
  const chordAt = (beat: number): Chord => {
    const bar = song.harmony[Math.min(song.harmony.length - 1, Math.floor(beat / perBar))]
    return ([...bar].reverse().find(({ at }) => at <= beat % perBar + 1e-6) ?? bar[0]).chord
  }

  let height = LOW
  let way = 1
  const one = 1 / perBeat
  steps.forEach(({ letter, beat }, index) => {
    const chord = chordAt(beat)
    const own = tonesOf(chord)
    const firm = Math.abs(beat - Math.round(beat)) < 1e-6
    const classes = firm ? own : scaleOf(chord)
    const plain = firm ? 0.86 : 0.7
    const go = () => {
      if (next(height, way, classes) === null) way = -way
      height = next(height, way, classes) ?? land(height, classes)
    }
    if (fallen && index === steps.length - 1) {
      // 倒れた所: 太鼓が遠くで 1 つ鳴り、旋律が 3 段沈む。
      height = land(Math.max(LOW + 9, Math.min(height, HIGH - 4)), own)
      play('timpani', ladder(chord, 36, 1)[0], 0.5, beat, 2)
      play('box', height, 0.72, beat, 1)
      let down = height
      ;[0.75, 2].forEach((later, i) => {
        down = land(down - 4, tonesOf(chordAt(beat + later)))
        play('box', down, 0.56 - i * 0.14, beat + later, 2)
      })
      return
    }
    switch (letter) {
      case 'S':
        height = land(LOW + 2, own)
        way = 1
        play('box', height, plain, beat, 1)
        break
      case 'V':
      case 'U':
        way = -way
        go()
        play('box', height, plain, beat, one * 1.5)
        break
      case 'M':
        height = land(height, classes)
        play('box', height, 0.84, beat, one)
        play('box', next(height, 1, own, LOW, HIGH + 8) ?? height, 0.6, beat + one / 2, one)
        break
      case 'T': {
        height = land(Math.min(height + 7, HIGH), classes)
        way = 1
        play('box', height, 0.92, beat, one * 2)
        let spark = height + 5
        for (let i = 1; i <= 4; i++) {
          spark = next(spark, 1, tonesOf(chordAt(beat + i / 8)), LOW, 108) ?? spark
          play('glitter', spark, 0.74 - i * 0.08, beat + i / 8, 0.5)
        }
        break
      }
      case 'L':
        height = land(height + 8, own)
        way = -1
        play('box', height, 1, beat, one * 2)
        play('horn', nearest(57, own), 0.95, beat, 0.8)
        play('timpani', ladder(chord, 36, 1)[0], 0.4, beat, 1)
        break
      case 'R':
        height = land(LOW + 1, own)
        way = 1
        play('box', height, 0.7, beat, one * 2)
        // 次の和音へまたがる時は、そちらに合う音だけを残す。
        ladder(chord, 45, 6).forEach((midi, i) => {
          if (tonesOf(chordAt(beat + i * 0.07)).has(midi % 12)) play('harp', midi, 0.62 - i * 0.03, beat + i * 0.07, 2)
        })
        break
      case 'B': {
        let note = land(HIGH - 2, own)
        height = note
        for (let i = 0; i < 3; i++) {
          play('box', note, 1 - i * 0.12, beat, 2)
          note = land(note - 4, own)
        }
        for (const low of [53, 60]) play('horn', nearest(low, own), 0.95, beat, 1.8)
        play('timpani', ladder(chord, 36, 1)[0], 0.95, beat, 2)
        way = 1
        break
      }
      default:
        go()
        play('box', height, plain, beat, one * 1.5)
    }
  })

  const end = steps[steps.length - 1]
  const back = Math.floor((end.beat + (fallen || end.letter === 'B' ? 2 : 1)) / perBar) + 1
  const bars = song.bars.map((tones, bar) => bar < back ? tones.filter(({ channel }) => channel !== 'box') : [...tones])
  for (const { channel, beat, beats, midi, vel } of played) {
    const bar = Math.min(bars.length - 1, Math.floor(beat / perBar + 1e-9))
    bars[bar].push({ channel, at: (beat - bar * perBar) * seconds, seconds: beats * seconds, midi, vel } satisfies Tone)
  }
  // 3 つ割りで歩く時もずれないよう、こだまは 1 拍ごとに返す。
  return { ...song, bars, channels: { ...song.channels, glitter: GLITTER }, echoSeconds: seconds }
}
