// src/Client/src/v2/audio/synth.ts
// 楽器を鳴らす所。波（samples.ts）を作り置きし、音の立ち上がりと消え方を付けて鳴らす。
import { RATE, baseMidi, chipCycle, drumSample, grainSample, toneSample, type Drum, type Grain, type Sample, type ToneId, type Wave } from './samples'
import { cents, midiToFreq } from './tones'

type Shape = {
  tone: ToneId
  /** 立ち上がり・落ち着くまで・離してから消えるまで（秒）と、落ち着いた時の大きさ。 */
  attack: number; decay: number; sustain: number; release: number
  /** 伸ばした音を揺らす幅（セント）。 */
  vibrato?: number
  /** 金管のこもり具合の動き（Hz）。出だしで開いて、少し閉じる。 */
  open?: readonly [from: number, peak: number, rest: number]
}

/** 曲と効果音で使う楽器。同じ波でも、弾き方で別の楽器にする。 */
const SHAPES = {
  strings: { tone: 'strings', attack: 0.22, decay: 0.5, sustain: 0.88, release: 0.42 },
  marcato: { tone: 'strings', attack: 0.03, decay: 0.16, sustain: 0.6, release: 0.13 },
  spiccato: { tone: 'strings', attack: 0.008, decay: 0.07, sustain: 0.14, release: 0.06 },
  violin: { tone: 'violin', attack: 0.045, decay: 0.2, sustain: 0.86, release: 0.14, vibrato: 17 },
  horn: { tone: 'horn', attack: 0.05, decay: 0.2, sustain: 0.85, release: 0.15 },
  brass: { tone: 'brass', attack: 0.018, decay: 0.12, sustain: 0.72, release: 0.09, open: [700, 5200, 2600] },
  flute: { tone: 'flute', attack: 0.05, decay: 0.2, sustain: 0.86, release: 0.12, vibrato: 14 },
  ocarina: { tone: 'ocarina', attack: 0.028, decay: 0.16, sustain: 0.88, release: 0.1, vibrato: 16 },
  pulse: { tone: 'pulse', attack: 0.004, decay: 0.12, sustain: 0.66, release: 0.06, vibrato: 12 },
  choir: { tone: 'choir', attack: 0.16, decay: 0.4, sustain: 0.9, release: 0.4 },
  organ: { tone: 'organ', attack: 0.012, decay: 0.05, sustain: 0.94, release: 0.09 },
  harp: { tone: 'harp', attack: 0, decay: 0, sustain: 1, release: 0.9 },
  pizz: { tone: 'pizz', attack: 0, decay: 0, sustain: 1, release: 0.2 },
  bass: { tone: 'bass', attack: 0, decay: 0, sustain: 1, release: 0.07 },
  celesta: { tone: 'celesta', attack: 0, decay: 0, sustain: 1, release: 0.8 },
  musicbox: { tone: 'musicbox', attack: 0, decay: 0, sustain: 1, release: 1.4 },
  bell: { tone: 'bell', attack: 0, decay: 0, sustain: 1, release: 1.2 },
  gong: { tone: 'gong', attack: 0, decay: 0, sustain: 1, release: 3 },
  timpani: { tone: 'timpani', attack: 0, decay: 0, sustain: 1, release: 0.6 },
} satisfies Record<string, Shape>
export type Voice = keyof typeof SHAPES

const SILENT = 0.0001

export class Synth {
  private readonly made = new Map<string, { buffer: AudioBuffer; midi: number; loop: boolean }>()
  private readonly ctx: BaseAudioContext
  constructor(ctx: BaseAudioContext) { this.ctx = ctx }

  /** その音に使う波を、先に作っておく。新しく作った時だけ true。 */
  prepare(voice: Voice | Drum, midi: number): boolean {
    const before = this.made.size
    if (voice in SHAPES) this.tone(SHAPES[voice as Voice].tone, midi)
    else this.keep(`drum:${voice}`, () => drumSample(voice as Drum))
    return this.made.size > before
  }

  note(out: AudioNode, voice: Voice, t: number, seconds: number, midi: number, vel: number, rise = 0) {
    const ctx = this.ctx
    const shape: Shape = SHAPES[voice]
    const sample = this.tone(shape.tone, midi)
    const speed = Math.pow(2, (midi - sample.midi) / 12)
    const source = this.play(sample)
    source.playbackRate.value = speed
    const env = this.closed()
    const end = t + seconds
    if (shape.attack) {
      const attack = Math.min(shape.attack, seconds * 0.6)
      env.gain.setValueAtTime(0, t)
      env.gain.linearRampToValueAtTime(vel, t + attack)
      env.gain.setTargetAtTime(vel * shape.sustain, t + attack, shape.decay)
    } else if (rise) {
      env.gain.setValueAtTime(0, t)
      env.gain.linearRampToValueAtTime(vel, t + rise)
    } else {
      env.gain.setValueAtTime(vel, t)
    }
    env.gain.setTargetAtTime(0, end, shape.release / 4)
    const stop = end + shape.release * 1.5
    if (shape.vibrato && seconds > 0.32) {
      const sway = ctx.createOscillator()
      sway.frequency.value = 5.6
      const depth = this.closed()
      depth.gain.setValueAtTime(0, t + 0.14)
      depth.gain.linearRampToValueAtTime(speed * (cents(shape.vibrato) - 1), t + Math.min(seconds, 0.6))
      sway.connect(depth).connect(source.playbackRate)
      sway.start(t)
      sway.stop(stop)
    }
    if (shape.open) {
      const [from, peak, rest] = shape.open
      const lid = ctx.createBiquadFilter()
      lid.type = 'lowpass'
      lid.Q.value = 0.8
      lid.frequency.setValueAtTime(from, t)
      lid.frequency.linearRampToValueAtTime(rest + (peak - rest) * Math.min(1, vel), t + Math.min(0.05, seconds * 0.5))
      lid.frequency.setTargetAtTime(rest, t + Math.min(0.05, seconds * 0.5), 0.16)
      source.connect(lid).connect(env)
    } else {
      source.connect(env)
    }
    env.connect(out)
    // くり返す波は、毎回ちがう所から始める（同じ音を続けて弾いても、同じ形にならないように）。
    source.start(t, sample.loop ? Math.random() * sample.buffer.duration : 0)
    source.stop(stop)
  }

  /** 太鼓とシンバル。pitch は高さの倍率。 */
  drum(out: AudioNode, kind: Drum, t: number, vel: number, pitch = 1, rise = 0) {
    const sample = this.keep(`drum:${kind}`, () => drumSample(kind))
    const source = this.play(sample)
    source.playbackRate.value = pitch
    const gain = this.closed()
    if (rise) {
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(vel, t + rise)
    } else gain.gain.value = vel
    source.connect(gain).connect(out)
    source.start(t)
  }

  /** 昔のゲーム機の音。高さを from から to（Hz）へ滑らせながら、dur 秒で消える。 */
  chip(out: AudioNode, t: number, { wave = 'pulse', from, to = from, dur, vel, hold = 0 }: { wave?: Wave; from: number; to?: number; dur: number; vel: number; /** 消え始めるまで保つ秒。 */ hold?: number }) {
    const top = Math.max(from, to)
    // 倍音の数は、1 オクターブごとの刻みで作り分ける。
    const band = Math.pow(2, Math.ceil(Math.log2(top)))
    const sample = this.keep(`chip:${wave}:${band}`, () => chipCycle(wave, band))
    const base = midiToFreq(sample.midi)
    const source = this.play(sample)
    source.playbackRate.setValueAtTime(from / base, t)
    if (to !== from) source.playbackRate.exponentialRampToValueAtTime(to / base, t + dur)
    const env = this.closed()
    env.gain.setValueAtTime(SILENT, t)
    env.gain.exponentialRampToValueAtTime(vel, t + 0.004)
    if (hold > 0.004) env.gain.setValueAtTime(vel, t + hold)
    env.gain.exponentialRampToValueAtTime(SILENT, t + Math.max(dur, hold + 0.02))
    source.connect(env).connect(out)
    source.start(t)
    source.stop(t + Math.max(dur, hold + 0.02) + 0.02)
  }

  /** 雑音。通す高さを from から to（Hz）へ動かす。 */
  noise(out: AudioNode, t: number, { grain = 'air', type = 'bandpass', from, to = from, q = 0.9, dur, vel, rise = 0.004 }: { grain?: Grain; type?: 'bandpass' | 'highpass' | 'lowpass'; from: number; to?: number; q?: number; dur: number; vel: number; /** いちばん大きくなるまでの秒。 */ rise?: number }) {
    const source = this.play(this.keep(`grain:${grain}`, () => grainSample(grain)))
    const band = this.ctx.createBiquadFilter()
    band.type = type
    band.Q.value = q
    band.frequency.setValueAtTime(from, t)
    if (to !== from) band.frequency.exponentialRampToValueAtTime(to, t + dur)
    const env = this.closed()
    env.gain.setValueAtTime(SILENT, t)
    env.gain.exponentialRampToValueAtTime(vel, t + Math.min(rise, dur * 0.7))
    env.gain.exponentialRampToValueAtTime(SILENT, t + dur)
    source.connect(band).connect(env).connect(out)
    source.start(t, Math.random())
    source.stop(t + dur + 0.03)
  }

  /** 閉じた音量。何もしないと、鳴り始めの 1 標本だけが大きさ 1 で漏れて、ぷつっと鳴る。 */
  private closed(): GainNode {
    const env = this.ctx.createGain()
    env.gain.value = 0
    return env
  }

  private play(sample: { buffer: AudioBuffer; loop: boolean }): AudioBufferSourceNode {
    const source = this.ctx.createBufferSource()
    source.buffer = sample.buffer
    source.loop = sample.loop
    return source
  }

  private tone(tone: ToneId, midi: number) {
    const base = baseMidi(tone, midi)
    return this.keep(`${tone}:${base}`, () => toneSample(tone, base))
  }

  private keep(key: string, make: () => Sample) {
    const found = this.made.get(key)
    if (found) return found
    const { data, midi, loop } = make()
    const buffer = this.ctx.createBuffer(1, data.length, RATE)
    buffer.getChannelData(0).set(data)
    const entry = { buffer, midi, loop }
    this.made.set(key, entry)
    return entry
  }
}

/** 石の広間の響き（畳み込みに使う、減っていく雑音）。左右を別の雑音にして広がりを出し、高い音ほど早く消す。 */
export function hallData(rate: number, seconds: number, channel: number, random: () => number): Float32Array<ArrayBuffer> {
  const length = Math.floor(rate * seconds)
  const data = new Float32Array(length)
  // 左右で少しだけ遅れを変える。
  const wait = rate * (0.012 + channel * 0.004)
  let low = 0
  for (let i = 0; i < length; i++) {
    const t = i / length
    low += (0.05 + 0.5 * (1 - t) * (1 - t)) * (random() * 2 - 1 - low)
    data[i] = low * Math.exp(-5.4 * t) * Math.min(1, i / wait)
  }
  return data
}
