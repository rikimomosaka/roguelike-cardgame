// src/Client/src/v2/audio/mml.ts
// 楽譜の書き方。昔のゲーム機の曲と同じように、旋律は文字の並び（MML）、和音は記号、伴奏は型で書く。音は鳴らさない。
//
// 旋律: c d e f g a b（+ で半音上、- で半音下）、r は休み。数字は長さ（4 = 四分音符、. で 1.5 倍）。
//       o5 で高さ、> と < でオクターブを上下、l8 で長さの既定、v0〜15 で強さ、^ は前の音を延ばす、| は小節の終わり。
// 和音: 「Am | F G/B」。1 小節に複数書くと、同じ長さで分ける。/ の後は低音。

/** 1 つの音。at は小節の頭からの拍、beats は長さ（小節をまたいでもよい）。vel は 0〜1。 */
export type Note = { at: number; beats: number; midi: number; vel: number }
/** 和音。tones は根音からの半音数、bass は低音の音名（0〜11）。 */
export type Chord = { name: string; root: number; bass: number; tones: readonly number[] }
export type ChordAt = { at: number; beats: number; chord: Chord }

const LETTERS: Readonly<Record<string, number>> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
const EPS = 1e-6

const QUALITIES: Readonly<Record<string, readonly number[]>> = {
  '': [0, 4, 7], m: [0, 3, 7], 5: [0, 7, 12], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9],
  7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14],
  add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], sus4: [0, 5, 7], sus2: [0, 2, 7], '7sus4': [0, 5, 7, 10], dim: [0, 3, 6], aug: [0, 4, 8],
}

/** 旋律を小節ごとの音にする。小節の長さが合わない・知らない文字がある時は、場所を添えて投げる。 */
export function readMml(text: string, beatsPerBar: number): Note[][] {
  const bars: Note[][] = [[]]
  let octave = 5
  let length = 1
  let vel = 0.8
  let at = 0
  let last: Note | null = null
  const token = /\s+|\||([a-gr^])([+-]?)(\d*)(\.*)|o(\d)|([<>])|l(\d+)(\.*)|v(\d+)/gy
  const beatsOf = (digits: string, dots: string) => {
    let beats = digits ? 4 / Number(digits) : length
    let add = beats / 2
    for (let i = 0; i < dots.length; i++) { beats += add; add /= 2 }
    return beats
  }
  const fail = (why: string): never => { throw new Error(`${bars.length} 小節目: ${why}`) }
  while (token.lastIndex < text.length) {
    const from = token.lastIndex
    const found = token.exec(text)
    if (!found) return fail(`読めない文字「${text.slice(from, from + 6)}」`)
    const [whole, letter, sharp, digits, dots, height, step, long, longDots, strength] = found
    if (whole === '|') {
      if (Math.abs(at - beatsPerBar) > EPS) fail(`${at} 拍しかない（${beatsPerBar} 拍のはず）`)
      bars.push([])
      at = 0
    } else if (letter) {
      const beats = beatsOf(digits, dots)
      if (letter === '^') {
        if (!last) return fail('延ばす音が無い')
        last.beats += beats
      } else if (letter === 'r') {
        last = null
      } else {
        last = { at, beats, midi: 12 * (octave + 1) + LETTERS[letter] + (sharp === '+' ? 1 : sharp === '-' ? -1 : 0), vel }
        bars[bars.length - 1].push(last)
      }
      at += beats
      if (at > beatsPerBar + EPS) fail(`${at} 拍ある（${beatsPerBar} 拍のはず）`)
    } else if (height) octave = Number(height)
    else if (step) octave += step === '>' ? 1 : -1
    else if (long) { length = 1; length = beatsOf(long, longDots) }
    else if (strength) vel = Number(strength) / 15
  }
  // 終わりの | は書いても書かなくてもよい。
  if (at === 0 && bars.length > 1) bars.pop()
  else if (Math.abs(at - beatsPerBar) > EPS) fail(`${at} 拍しかない（${beatsPerBar} 拍のはず）`)
  return bars
}

function pitchClass(text: string, whole: string): number {
  const base = LETTERS[text[0].toLowerCase()]
  if (base === undefined) throw new Error(`読めない和音「${whole}」`)
  return (base + (text[1] === '#' ? 1 : text[1] === 'b' ? 11 : 0)) % 12
}

export function readChord(name: string): Chord {
  const found = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(name)
  const tones = found ? QUALITIES[found[2]] : undefined
  if (!found || !tones) throw new Error(`読めない和音「${name}」`)
  const root = pitchClass(found[1], name)
  return { name, root, tones, bass: found[3] ? pitchClass(found[3], name) : root }
}

/** 和音の並びを小節ごとにする。 */
export function readChords(text: string, beatsPerBar: number): ChordAt[][] {
  return text.split('|').map(bar => {
    const names = bar.trim().split(/\s+/)
    const beats = beatsPerBar / names.length
    return names.map((name, i) => ({ at: i * beats, beats, chord: readChord(name) }))
  })
}

/** low 以上で、いちばん低いその音名の高さ。 */
const above = (pitch: number, low: number) => low + ((pitch - low) % 12 + 12) % 12

/** 低音から、和音の音を上へ並べた梯子（分散和音に使う）。0 段目が低音。 */
export function ladder(chord: Chord, low: number, steps: number): number[] {
  const bass = above(chord.bass, low)
  const classes = new Set(chord.tones.map(tone => (chord.root + tone) % 12))
  const rungs = [bass]
  for (let midi = bass + 1; rungs.length < steps; midi++) if (classes.has(midi % 12)) rungs.push(midi)
  return rungs
}

/** 中心の高さにいちばん近い形で、和音の音を置く。中心が同じなら、和音が変わっても各声はあまり動かない。 */
export function voicing(chord: Chord, center: number): number[] {
  const notes = new Set(chord.tones.map(tone => above(chord.root + tone, center - 6)))
  return [...notes].sort((a, b) => a - b)
}

// ---------------------------------------------------------------- 伴奏の型（和音から音を作る）

/** 1 つの区間を弾く人。和音の並びを受け取って、小節ごとの音を返す。 */
export type Player = (bars: readonly ChordAt[][], beatsPerBar: number) => Note[][]

const chordNow = (bar: readonly ChordAt[], at: number) => [...bar].reverse().find(entry => entry.at <= at + EPS) ?? bar[0]

/** 書いた旋律をそのまま弾く。up は移調（半音）、gate は音の長さのうち鳴らす割合。 */
export function line(text: string, { up = 0, vel = 1, gate = 1 }: { up?: number; vel?: number; gate?: number } = {}): Player {
  return (bars, beats) => {
    const written = readMml(text, beats)
    if (written.length !== bars.length) throw new Error(`旋律は ${written.length} 小節、和音は ${bars.length} 小節`)
    return written.map(bar => bar.map(note => ({ ...note, midi: note.midi + up, vel: note.vel * vel, beats: note.beats * gate })))
  }
}

/** 分散和音。steps は梯子の段の並びで、1 小節を等分する。「.」は休み。 */
export function arpeggio(steps: string, { low, vel = 0.7, ring = 1 }: { low: number; vel?: number; ring?: number }): Player {
  const pattern = steps.trim().split(/\s+/)
  const top = Math.max(...pattern.map(step => step === '.' ? 0 : Number(step)))
  return (bars, beats) => bars.map(bar => {
    const step = beats / pattern.length
    return pattern.flatMap((rung, i) => {
      if (rung === '.') return []
      const at = i * step
      // 小節の頭と真ん中を少し強く弾く。
      const accent = i === 0 ? 1 : i * 2 === pattern.length ? 0.92 : 0.8
      return [{ at, beats: step * ring, midi: ladder(chordNow(bar, at).chord, low, top + 1)[Number(rung)], vel: vel * accent }]
    })
  })
}

/** 和音を延ばす。 */
export function hold(center: number, { vel = 0.7, gate = 1 }: { vel?: number; gate?: number } = {}): Player {
  return bars => bars.map(bar => bar.flatMap(({ at, beats, chord }) => voicing(chord, center).map(midi => ({ at, beats: beats * gate, midi, vel }))))
}

/** 和音を刻む。x = 鳴らす、X = 強く、- = 延ばす、. = 休み。1 小節を文字の数で等分する。 */
export function strike(rhythm: string, center: number, { vel = 0.7, gate = 0.8 }: { vel?: number; gate?: number } = {}): Player {
  return (bars, beats) => bars.map((bar, index) => hits(rhythm, index, beats).flatMap(({ at, beats: long, vel: strength }) =>
    voicing(chordNow(bar, at).chord, center).map(midi => ({ at, beats: long * gate, midi, vel: vel * strength }))))
}

/** 低音。R = 根音（分数和音なら低音）、O = その 1 オクターブ上、5 = 五度、3 = 三度、7 = 七度（六度上の音）、- = 延ばす、. = 休み。 */
export function groove(pattern: string, low: number, { vel = 0.9, gate = 0.92 }: { vel?: number; gate?: number } = {}): Player {
  const shapes = pattern.split('|').map(shape => shape.trim())
  return (bars, beats) => bars.map((bar, index) => {
    const shape = shapes[index % shapes.length]
    const step = beats / shape.length
    const notes: Note[] = []
    for (let i = 0; i < shape.length; i++) {
      const at = i * step
      if (shape[i] === '-') { const last = notes.at(-1); if (last) last.beats += step * gate; continue }
      if (shape[i] === '.') continue
      const { chord } = chordNow(bar, at)
      const bass = above(chord.bass, low)
      const third = chord.tones.find(tone => tone === 3 || tone === 4) ?? 5
      const midi = shape[i] === 'O' ? bass + 12 : shape[i] === '5' ? above(chord.root + 7, bass) : shape[i] === '3' ? above(chord.root + third, bass) : shape[i] === '7' ? above(chord.root + 10, bass) : bass
      notes.push({ at, beats: step * gate, midi, vel: vel * (i === 0 ? 1 : 0.88) })
    }
    return notes
  })
}

type Hit = { at: number; beats: number; vel: number }
/** 刻みの文字を読む。| で区切ると、小節ごとに順に使う。 */
export function hits(rhythm: string, bar: number, beats: number): Hit[] {
  const shapes = rhythm.split('|').map(shape => shape.replace(/\s/g, ''))
  const shape = shapes[bar % shapes.length]
  const step = beats / shape.length
  const found: Hit[] = []
  for (let i = 0; i < shape.length; i++) {
    if (shape[i] === '-') { const last = found.at(-1); if (last) last.beats += step }
    else if (shape[i] !== '.') found.push({ at: i * step, beats: step, vel: shape[i] === 'X' ? 1 : shape[i] === 'o' ? 0.4 : 0.75 })
  }
  return found
}
