// src/Client/src/v2/audio/samples.ts
// 楽器のもとになる短い波。録音は使わない。16 ビット機の音源と同じ作りで、波を 1 つ書いて、速さを変えて使い回す。
// ここは計算だけ（ブラウザーの音の機能は使わない）。鳴らし方は synth.ts。
import { midiToFreq, seededRandom } from './tones'

/** 波を書く細かさ。16 ビット機の音源と同じ 32 kHz。 */
export const RATE = 32000

export type Sample = {
  data: Float32Array<ArrayBuffer>
  /** 速さを変えずに鳴らした時の高さ（MIDI 番号）。 */
  midi: number
  /** 切れ目なくくり返せる波か。 */
  loop: boolean
}

// ---------------------------------------------------------------- 倍音の形

const lowpass = (hz: number, cut: number, slope: number) => 1 / Math.sqrt(1 + Math.pow(hz / cut, 2 * slope))
const bump = (hz: number, center: number, width: number) => Math.exp(-(((hz - center) / width) ** 2))
const listed = (levels: readonly number[]) => (_hz: number, n: number) => levels[n - 1] ?? 0

/** 倍音の強さ。hz はその倍音の高さ、n は何番目か。 */
type Spectrum = (hz: number, n: number) => number
/** 大勢で弾く時の 1 人。shift は高さのずれ（およそ 5 セント単位）、sway は揺らす速さ（Hz）。 */
type Member = { shift: number; sway: number; level: number }

type Sustained = { kind: 'sustained'; spectrum: Spectrum; members: readonly Member[]; /** 揺らす幅（セント）。 */ depth: number; /** 息の混ざり具合。 */ breath?: number; /** 1 オクターブ下から倍音を数える（オルガン）。 */ sub?: boolean }
type Plucked = { kind: 'plucked'; seconds: number; bright: number }
/** 打った音。partials は [高さの比, 強さ, 消えるまでの秒]。 */
type Struck = { kind: 'struck'; seconds: number; partials: ReadonlyArray<readonly [number, number, number]>; thud?: number }
type Bass = { kind: 'bass'; seconds: number }

const SECTION: readonly Member[] = [
  { shift: 0, sway: 5.4, level: 1 }, { shift: 1, sway: 4.6, level: 0.8 }, { shift: -1, sway: 6.1, level: 0.8 }, { shift: 2, sway: 5.1, level: 0.55 }, { shift: -2, sway: 5.8, level: 0.55 },
]
const PAIR: readonly Member[] = [{ shift: 0, sway: 0, level: 1 }, { shift: 1, sway: 0, level: 0.45 }]
const SOLO: readonly Member[] = [{ shift: 0, sway: 0, level: 1 }]

export type ToneId = keyof typeof TONES

const TONES = {
  strings: { kind: 'sustained', members: SECTION, depth: 9, spectrum: (hz, n) => (1 / n) * lowpass(hz, 2400, 1.3) * (1 + 0.5 * bump(hz, 290, 130) + 0.45 * bump(hz, 560, 170) + 0.5 * bump(hz, 1250, 420)) },
  violin: { kind: 'sustained', members: PAIR, depth: 0, spectrum: (hz, n) => (1 / n) * lowpass(hz, 3400, 1.4) * (1 + 0.6 * bump(hz, 480, 150) + 0.5 * bump(hz, 1100, 300) + 0.7 * bump(hz, 2500, 700)) },
  horn: { kind: 'sustained', members: PAIR, depth: 0, spectrum: (hz, n) => Math.pow(n, -0.5) * lowpass(hz, 780, 1.7) },
  brass: { kind: 'sustained', members: [SECTION[0], SECTION[1], SECTION[2]], depth: 5, spectrum: (hz, n) => Math.pow(n, -0.45) * lowpass(hz, 2600, 1.7) * (1 + 0.8 * bump(hz, 1300, 500)) },
  flute: { kind: 'sustained', members: SOLO, depth: 0, breath: 0.05, spectrum: listed([1, 0.3, 0.13, 0.05, 0.025]) },
  ocarina: { kind: 'sustained', members: SOLO, depth: 0, breath: 0.035, spectrum: listed([1, 0.05, 0.11, 0.015, 0.02]) },
  /** 昔のゲーム機の矩形波（25%）。少しずらした 2 本を重ねて太くする。 */
  pulse: { kind: 'sustained', members: PAIR, depth: 0, spectrum: (hz, n) => (Math.sin(Math.PI * n * 0.25) / n) * lowpass(hz, 5200, 1) },
  choir: { kind: 'sustained', members: SECTION, depth: 14, spectrum: (hz, n) => (1 / n) * (0.05 + bump(hz, 780, 210) + 0.62 * bump(hz, 1180, 240) + 0.3 * bump(hz, 2750, 420) + 0.14 * bump(hz, 3500, 500)) + (n === 1 ? 0.12 : 0) },
  organ: { kind: 'sustained', members: PAIR, depth: 0, sub: true, spectrum: listed([0.5, 1, 0.3, 0.7, 0, 0.32, 0, 0.42, 0, 0.12, 0, 0.18, 0, 0, 0, 0.16]) },
  harp: { kind: 'plucked', seconds: 3, bright: 0.34 },
  pizz: { kind: 'plucked', seconds: 0.7, bright: 0.24 },
  bass: { kind: 'bass', seconds: 1.8 },
  celesta: { kind: 'struck', seconds: 1.9, partials: [[1, 1, 1.8], [2, 0.1, 0.9], [4, 0.24, 0.5], [9.2, 0.05, 0.08]] },
  musicbox: { kind: 'struck', seconds: 2.1, partials: [[1, 1, 2], [2, 0.07, 1], [3, 0.1, 0.6], [6.27, 0.13, 0.16]] },
  bell: { kind: 'struck', seconds: 2.4, partials: [[1, 1, 2.3], [2.756, 0.4, 1], [5.404, 0.18, 0.4], [8.93, 0.07, 0.2]] },
  gong: { kind: 'struck', seconds: 4.5, partials: [[0.5, 0.35, 4.4], [1, 1, 3.8], [2.01, 0.5, 2.2], [3.03, 0.28, 1.3], [4.17, 0.18, 0.8], [5.43, 0.12, 0.5]] },
  timpani: { kind: 'struck', seconds: 1.7, thud: 0.5, partials: [[1, 1, 1.5], [1.504, 0.55, 0.9], [1.742, 0.25, 0.5], [2, 0.35, 0.7], [2.245, 0.14, 0.4]] },
} satisfies Record<string, Sustained | Plucked | Struck | Bass>

/** 波を書き分ける間隔（半音）。間の高さは、近い波の速さを変えて出す。 */
const EVERY: Readonly<Record<(typeof TONES)[ToneId]['kind'], number>> = { sustained: 4, plucked: 2, struck: 4, bass: 4 }
export const baseMidi = (tone: ToneId, midi: number): number => {
  const every = EVERY[TONES[tone].kind]
  return Math.round(midi / every) * every
}

// ---------------------------------------------------------------- 波を書く

const TABLE = 2048
const TAU = Math.PI * 2

/** 倍音を足して 1 周ぶんの波にする。位相をずらして、山が 1 か所に集まらないようにする。 */
function oneCycle(spectrum: Spectrum, freq: number): Float32Array {
  const table = new Float32Array(TABLE + 1)
  // 半音 2 つ上げて鳴らしても、出せない高さの倍音が出ないようにする。
  const count = Math.max(1, Math.min(64, Math.floor(RATE * 0.44 / (freq * 1.125))))
  for (let n = 1; n <= count; n++) {
    const level = spectrum(n * freq, n)
    if (Math.abs(level) < 0.0005) continue
    const phase = -Math.PI * n * (n - 1) / count
    for (let i = 0; i <= TABLE; i++) table[i] += level * Math.sin(TAU * n * i / TABLE + phase)
  }
  return table
}

const SINE = Float32Array.from({ length: TABLE + 1 }, (_, i) => Math.sin(TAU * i / TABLE))
/** 表を、周の位置（1 = 1 周）で読む。 */
const read = (table: Float32Array, turns: number) => {
  const x = (turns - Math.floor(turns)) * TABLE
  const i = x | 0
  return table[i] + (table[i + 1] - table[i]) * (x - i)
}

/** 大勢で弾いた波。1 人ずつの周の数を整数にそろえるので、切れ目なくくり返せる。 */
function sustained(tone: Sustained, midi: number): Float32Array<ArrayBuffer> {
  const freq = midiToFreq(midi) / (tone.sub ? 2 : 1)
  const seconds = Math.max(1.25, 110 / freq)
  const cycles = Math.round(freq * seconds)
  const length = Math.round(RATE * cycles / freq)
  const table = oneCycle(tone.spectrum, freq)
  const data = new Float32Array(length)
  const random = seededRandom(midi * 31 + 7)
  const spread = Math.max(1, Math.round(cycles * 0.0029))
  for (const { shift, sway, level } of tone.members) {
    const turns = cycles + shift * spread
    const from = random()
    const waves = Math.round(sway * length / RATE)
    // 高さの揺れ幅（セント）を、周の位置のずれに直す。
    const swing = waves ? turns * (Math.pow(2, tone.depth / 1200) - 1) / (TAU * waves) : 0
    const swayFrom = random()
    for (let i = 0; i < length; i++) {
      const u = i / length
      data[i] += level * read(table, turns * u + from + (swing ? swing * read(SINE, waves * u + swayFrom) : 0))
    }
  }
  if (tone.breath) {
    let low = 0
    let lower = 0
    const cut = Math.min(0.6, TAU * freq * 2.4 / RATE)
    const ring = loudness(data) * tone.breath * 6
    for (let i = 0; i < length; i++) {
      low += cut * (random() * 2 - 1 - low)
      lower += cut * 0.4 * (low - lower)
      data[i] += (low - lower) * ring
    }
  }
  return level(data, 0.2)
}

/** 弦の輪の長さ（サンプル数）。次のサンプルとの平均を書き戻すので、1 周は輪より半サンプル短い。 */
const stringPeriod = (freq: number) => Math.max(2, Math.round(RATE / freq + 0.5))

/** はじいた弦（Karplus-Strong）。 */
function plucked({ seconds, bright }: Plucked, midi: number): Float32Array<ArrayBuffer> {
  const freq = midiToFreq(midi)
  const period = stringPeriod(freq)
  const ring = new Float32Array(period)
  const random = seededRandom(midi * 101 + 3)
  let smooth = 0
  let mean = 0
  for (let i = 0; i < period; i++) {
    smooth += bright * (random() * 2 - 1 - smooth)
    ring[i] = smooth
    mean += smooth / period
  }
  for (let i = 0; i < period; i++) ring[i] -= mean
  const data = new Float32Array(Math.floor(RATE * seconds))
  const decay = Math.exp(Math.log(0.001) / (freq * seconds * 0.9))
  for (let i = 0, at = 0; i < data.length; i++) {
    const next = at + 1 === period ? 0 : at + 1
    data[i] = ring[at]
    ring[at] = decay * 0.5 * (ring[at] + ring[next])
    at = next
  }
  // はじいた瞬間だけ飛び出す山を、丸めて抑える。
  level(fadeEnd(data), 0.2, 0.25)
  for (let i = 0; i < RATE * 0.1; i++) data[i] = Math.tanh(data[i])
  return data
}

function struck({ seconds, partials, thud = 0 }: Struck, midi: number): Float32Array<ArrayBuffer> {
  const freq = midiToFreq(midi)
  const data = new Float32Array(Math.floor(RATE * seconds))
  const random = seededRandom(midi * 13 + 5)
  for (const [ratio, strength, life] of partials) {
    if (freq * ratio > RATE * 0.42) continue
    const turn = TAU * freq * ratio / RATE
    const fall = Math.exp(-6.9 / (life * RATE))
    const from = random() * TAU
    let size = strength
    for (let i = 0; i < data.length && size > 0.0002; i++, size *= fall) data[i] += size * Math.sin(turn * i + from) * Math.min(1, i / 48)
  }
  if (thud) {
    let low = 0
    for (let i = 0; i < RATE * 0.09; i++) {
      low += 0.12 * (random() * 2 - 1 - low)
      data[i] += low * thud * 5 * Math.exp(-i / (RATE * 0.018))
    }
  }
  return level(fadeEnd(data), 0.2, 0.25)
}

/** はじいた低音。高い倍音ほど早く消える。 */
function bass({ seconds }: Bass, midi: number): Float32Array<ArrayBuffer> {
  const freq = midiToFreq(midi)
  const data = new Float32Array(Math.floor(RATE * seconds))
  for (let n = 1; n <= 14 && n * freq < 4200; n++) {
    const strength = (n === 1 ? 1 : 0.9 / n) * lowpass(n * freq, 1500, 1) * (n % 4 === 0 ? 0.4 : 1)
    const fall = Math.exp(-6.9 / (RATE * 2.6 / (1 + 0.6 * (n - 1))))
    const turn = TAU * n * freq / RATE
    let size = strength
    for (let i = 0; i < data.length && size > 0.0002; i++, size *= fall) data[i] += size * Math.sin(turn * i) * Math.min(1, i / 40)
  }
  return level(fadeEnd(data), 0.2, 0.25)
}

export function toneSample(tone: ToneId, midi: number): Sample {
  const made: Sustained | Plucked | Struck | Bass = TONES[tone]
  switch (made.kind) {
    case 'sustained': return { data: sustained(made, midi), midi, loop: true }
    case 'struck': return { data: struck(made, midi), midi, loop: false }
    case 'bass': return { data: bass(made, midi), midi, loop: false }
    case 'plucked': {
      // 輪の長さは整数にしかできないので、残りのずれは「この波の本当の高さ」として伝える。
      const freq = RATE / (stringPeriod(midiToFreq(midi)) - 0.5)
      return { data: plucked(made, midi), midi: 69 + 12 * Math.log2(freq / 440), loop: false }
    }
  }
}

// ---------------------------------------------------------------- 太鼓とシンバル

export type Drum = 'kick' | 'snare' | 'brush' | 'hat' | 'open' | 'crash' | 'tom' | 'wood' | 'shaker' | 'lub' | 'dub'
type Hit = (at: number, random: () => number) => number

/** 高い所だけ残した雑音。keep が小さいほど、低い所を多く削る。 */
function hiss(keep: number): Hit {
  let low = 0
  return (_at, random) => {
    const white = random() * 2 - 1
    low += keep * (white - low)
    return white - low
  }
}
const sweep = (from: number, to: number, fall: number) => {
  let turns = 0
  return (at: number) => {
    turns += (to + (from - to) * Math.exp(-at / fall)) / RATE
    return Math.sin(TAU * turns)
  }
}
/**
 * 鼓動の 1 打。低い音の出ない小さなスピーカーでも聞こえるよう、胸を叩くような、中くらいの高さの音を重ねる。
 * さらに、打った瞬間だけ、1〜2 kHz の短い当たり（knock）を足す（スマホのスピーカーがいちばんよく鳴らす高さ）。
 */
const beat = (from: number, to: number, life: number): Hit => {
  const body = sweep(from, to, 0.03)
  const chest = sweep(from * 4.2, from * 2.8, 0.02)
  const knock = sweep(from * 11, from * 7, 0.008)
  return at => Math.tanh(body(at) * 3.2 * Math.exp(-at / life)) + 0.95 * chest(at) * Math.exp(-at / 0.03) + 0.55 * knock(at) * Math.exp(-at / 0.011)
}

const DRUMS: Readonly<Record<Drum, { seconds: number; make: () => Hit }>> = {
  kick: { seconds: 0.42, make: () => { const body = sweep(168, 46, 0.035); const click = hiss(0.3); return (at, random) => Math.tanh(body(at) * 1.7 * Math.exp(-at / 0.11)) + click(at, random) * 0.3 * Math.exp(-at / 0.004) } },
  // 雑音を短く保ってから切る（16 ビット機の、部屋の響きを切ったようなスネア）。
  snare: { seconds: 0.34, make: () => { const body = sweep(235, 172, 0.03); const wires = hiss(0.34); return (at, random) => body(at) * 0.75 * Math.exp(-at / 0.055) + wires(at, random) * 0.85 * (at < 0.07 ? 1 : Math.exp(-(at - 0.07) / 0.045)) } },
  brush: { seconds: 0.2, make: () => { const wires = hiss(0.5); return (at, random) => wires(at, random) * Math.min(1, at / 0.012) * Math.exp(-at / 0.045) } },
  hat: { seconds: 0.07, make: () => { const metal = hiss(0.86); return (at, random) => metal(at, random) * Math.exp(-at / 0.014) } },
  open: { seconds: 0.36, make: () => { const metal = hiss(0.84); return (at, random) => metal(at, random) * Math.exp(-at / 0.1) } },
  crash: { seconds: 1.9, make: () => { const metal = hiss(0.72); return (at, random) => metal(at, random) * (0.35 + 0.65 * Math.exp(-at / 0.05)) * Math.exp(-at / 0.5) } },
  tom: { seconds: 0.5, make: () => { const body = sweep(190, 104, 0.06); const skin = hiss(0.2); return (at, random) => body(at) * Math.exp(-at / 0.14) + skin(at, random) * 0.18 * Math.exp(-at / 0.012) } },
  wood: { seconds: 0.12, make: () => (at) => (Math.sin(TAU * 1080 * at) + 0.5 * Math.sin(TAU * 2710 * at)) * Math.exp(-at / 0.018) },
  shaker: { seconds: 0.12, make: () => { const beads = hiss(0.7); return (at, random) => beads(at, random) * Math.min(1, at / 0.02) * Math.exp(-at / 0.026) } },
  lub: { seconds: 0.34, make: () => beat(150, 58, 0.075) },
  dub: { seconds: 0.26, make: () => beat(196, 84, 0.05) },
}

export function drumSample(kind: Drum): Sample {
  const { seconds, make } = DRUMS[kind]
  const random = seededRandom(kind.length * 977 + kind.charCodeAt(0))
  const hit = make()
  const data = new Float32Array(Math.floor(RATE * seconds))
  let peak = 0
  for (let i = 0; i < data.length; i++) {
    data[i] = hit(i / RATE, random)
    peak = Math.max(peak, Math.abs(data[i]))
  }
  for (let i = 0; i < data.length; i++) data[i] /= peak
  return { data: fadeEnd(data), midi: 60, loop: false }
}

// ---------------------------------------------------------------- 効果音の波

export type Wave = 'pulse' | 'square' | 'triangle' | 'sine'
/** 昔のゲーム機の音の 1 周。top は鳴らす中でいちばん高い音（Hz）。出せない高さの倍音は入れない。 */
export function chipCycle(wave: Wave, top: number): Sample {
  const size = 256
  const data = new Float32Array(size)
  const count = wave === 'sine' ? 1 : Math.max(1, Math.min(40, Math.floor(15000 / top)))
  for (let n = 1; n <= count; n++) {
    const strength = wave === 'pulse' ? Math.sin(Math.PI * n * 0.25) / n * 0.9 : wave === 'square' ? (n % 2) / n : wave === 'triangle' ? (n % 2) / (n * n) * (n % 4 === 1 ? 1 : -1) : 1
    for (let i = 0; i < size; i++) data[i] += strength * Math.sin(TAU * n * i / size)
  }
  return { data: level(data, 0.35), midi: 69 + 12 * Math.log2(RATE / size / 440), loop: true }
}

export type Grain = 'air' | 'crunch' | 'paper'

/**
 * 紙が擦れる雑音。紙の繊維が 1 本ずつ引っ掛かって離れる、ごく短い雑音（1 粒 1〜2 ミリ秒）を、ふぞろいな間隔（1.5〜8 ミリ秒）と強さで並べる。
 * 間隔をそろえると、その速さが音程に聞こえるので、そろえない。全体の大きさは、ふつうの雑音（air）と同じ。
 */
function paperGrain(): Float32Array<ArrayBuffer> {
  const data = new Float32Array(Math.floor(RATE * 1.5))
  const random = seededRandom(23)
  let next = 0
  let strength = 0
  let fade = 1
  for (let i = 0; i < data.length; i++) {
    if (i >= next) {
      strength = 0.35 + 0.65 * random()
      fade = Math.exp(-1 / (RATE * (0.001 + 0.001 * random())))
      next = i + Math.round(RATE * (0.0015 + 0.0065 * random()))
    }
    // 粒の間にも、紙が滑る薄い音を残す（途切れて、ぷつぷつと聞こえないように）。
    data[i] = (random() * 2 - 1) * (0.14 + strength)
    strength *= fade
  }
  return level(data, Math.sqrt(1 / 3))
}

/** 雑音。crunch は同じ値を何度か続けた粗い雑音（昔のゲーム機の爆発の音）。paper は紙が擦れる雑音。 */
export function grainSample(kind: Grain): Sample {
  if (kind === 'paper') return { data: paperGrain(), midi: 60, loop: true }
  const data = new Float32Array(Math.floor(RATE * 1.5))
  const random = seededRandom(kind === 'air' ? 7 : 11)
  const keep = kind === 'air' ? 1 : 7
  for (let i = 0; i < data.length; i += keep) {
    const value = random() * 2 - 1
    for (let k = 0; k < keep && i + k < data.length; k++) data[i + k] = value
  }
  return { data, midi: 60, loop: true }
}

// ---------------------------------------------------------------- 大きさ

/** 平均の大きさ。seconds を渡すと、頭からその長さだけで測る。 */
function loudness(data: Float32Array, seconds?: number): number {
  const end = seconds ? Math.min(data.length, Math.floor(RATE * seconds)) : data.length
  let sum = 0
  for (let i = 0; i < end; i++) sum += data[i] * data[i]
  return Math.sqrt(sum / Math.max(1, end))
}
/** 平均の大きさをそろえる（楽器を替えても、曲の側の音量の数字が同じ意味になるように）。 */
function level(data: Float32Array<ArrayBuffer>, target: number, seconds?: number): Float32Array<ArrayBuffer> {
  const now = loudness(data, seconds)
  if (now > 0) for (let i = 0; i < data.length; i++) data[i] *= target / now
  return data
}
/** 終わりの 20 ミリ秒を消していく（ぷつっと鳴らないように）。 */
function fadeEnd(data: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  const length = Math.min(data.length, Math.floor(RATE * 0.02))
  for (let i = 0; i < length; i++) data[data.length - 1 - i] *= i / length
  return data
}
