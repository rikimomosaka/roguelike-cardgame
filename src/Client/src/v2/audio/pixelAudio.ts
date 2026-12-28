// src/Client/src/v2/audio/pixelAudio.ts
// ドットファンタジー（v2）の音を鳴らすエンジン。曲も効果音も、録音を使わずブラウザーの中でその場で作る。
// 波 = samples.ts、楽器 = synth.ts、楽譜の書き方 = mml.ts、曲 = songs.ts、効果音 = cues.ts、曲の様子 = mood.ts。
// 従来の音（crystal-b.js の Worker）とは別物で、v2 の起動処理だけがこれを AudioProvider に渡す。
//
// 決まり（docs/current-audio-spec.md と同じ）:
// - 音がオフ・音量 0 の間は AudioContext を作らない（通信も Worker も使わない）。
// - 操作（pointerdown / keydown）で unlock されるまで鳴らさない。
// - 音が鳴り終わるのを待つ処理は作らない（呼び出し側は結果を待たずに進む）。
// 録った声（チュートリアルの台詞）だけは、ファイルを読んで鳴らす（voice.ts）。声も、同じ決まりに従う。
import type { AudioSettingsDto } from '../../api/types'
import type {
  AudioCue,
  AudioEngine,
  BgmDuckEnvelopeOptions,
  BgmTrack,
  BgmTransitionOptions,
  LayeredAudioCue,
} from '../../audio/audioEngine'
import { CUE_LEVEL, playCombo, playCue, resolveCue } from './cues'
import { USUAL, moodNow, onMood, type Mood } from './mood'
import { hearWith, timeWith } from './pulse'
import { barAt, isSongId, levelIn, songOf, type Song, type SongId } from './songs'
import { Synth, hallData } from './synth'
import { dbToGain, seededRandom, volumeToGain } from './tones'
import { VoiceDeck, type VoicePort } from './voice'

/** これより大きい山は来ないとみなす高さ（1 = 出せる最大）。 */
const CEILING = 2
/** 0.7 までは触らず、そこから 0.98 へ丸めていく曲線（入力は 1/CEILING に縮めてから通す）。 */
function softEdge(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(2049)
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 1024 - 1) * CEILING
    const size = Math.abs(x)
    curve[i] = size <= 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((size - 0.7) / 0.28))
  }
  return curve
}

/** 曲の聞こえ方。cut = これより高い音を通さない（Hz）、gain = 大きさ。 */
const OPEN = { cut: 18000, gain: 1 }
/** 考えている間は、こもって一歩引く。HP が残り少ない時は、さらに遠い（手前の鼓動だけが残る）。 */
const HUSH = { cut: 2200, gain: 0.8 }
const FAINT = { cut: 1100, gain: 0.72 }
const hearing = ({ acting, danger }: Mood) => acting ? OPEN : danger ? FAINT : HUSH
/** 様子が変わりきるまで（秒）。動き出す時はすぐ、静まる時は少しかけて。 */
const RISE = 0.12
const FALL = 0.5
/** HP が残り少ない時の速さ（倍）。次の小節の頭から変わる。 */
const HURRY = 1.12
/**
 * HP が残り少ない間、鼓動の 1 打ごとに、曲（手前の楽器のほか）を一瞬沈めて戻す。
 * 鼓動は低い音なので、低い音の出ない小さなスピーカー（スマホ）では、鼓動そのものより、曲が脈打つことで分かる。
 * lub・dub = 沈める先の大きさ（1 = そのまま）、fall・rise = 沈む・戻る速さ（秒。setTargetAtTime の時定数）、hold = 沈んだまま待つ秒。
 */
export const THROB = { lub: 0.42, dub: 0.63, fall: 0.006, hold: 0.04, rise: 0.11 } as const
/** 先に作っておく小節の数。これだけ波がそろってから鳴らし始める。 */
const HEAD_BARS = 2
// 打楽器・撥弦の先頭標本は0とは限らない。小節頭の新しい音だけを1msで立ち上げ、前の音の余韻は残す。
const DOWNBEAT_RISE = 0.001

/** 1 曲の置き場所。楽器ごとの音量・左右・こだまを組み、小節を鳴る少し前に順に仕込む。 */
class Sequencer {
  readonly id: SongId
  private readonly ctx: AudioContext
  private readonly synth: Synth
  private readonly song: Song
  private readonly out: GainNode
  /** 様子で鳴り方が変わる曲か（戦闘の曲だけ）。 */
  private readonly moody: boolean
  /** 手前の楽器のほかは、皆ここを通る。考えている間は、蓋を閉じてこもらせる。 */
  private readonly band: GainNode
  /** band の後ろ。HP が残り少ない間、鼓動に合わせて沈む（THROB）。様子の大きさ（band）とは別に動かす。 */
  private readonly throb: GainNode
  private readonly lid: BiquadFilterNode
  private readonly echo: DelayNode
  private readonly buses = new Map<string, GainNode>()
  /** まだ作っていない波（出てくる順）と、鳴らし始めるまでに要る数。 */
  private readonly waiting: (() => void)[] = []
  private needed = 0
  private timer: ReturnType<typeof setInterval> | null = null
  private index = 0
  private nextBarTime: number | null = null
  /** 仕込んだ小節の頭（新しい順ではなく、鳴る順）。at = 鳴る時刻、from = 曲の頭から何秒目か、rate = 速さ（倍）。 */
  private marks: { at: number; from: number; rate: number }[] = []
  private readonly offMood: () => void

  constructor(ctx: AudioContext, synth: Synth, destination: AudioNode, id: SongId, fadeMs: number) {
    this.ctx = ctx
    this.synth = synth
    this.id = id
    this.song = songOf(id)
    this.moody = Object.values(this.song.channels).some(channel => channel.layers)
    this.out = ctx.createGain()
    this.out.gain.value = 0.0001
    const now = ctx.currentTime
    this.out.gain.setValueAtTime(0.0001, now)
    this.out.gain.exponentialRampToValueAtTime(this.song.gain, now + Math.max(0.05, fadeMs / 1000))
    this.out.connect(destination)
    this.band = ctx.createGain()
    this.throb = ctx.createGain()
    this.lid = ctx.createBiquadFilter()
    this.lid.type = 'lowpass'
    this.echo = ctx.createDelay(1)
    this.wire()
    this.queueWaves()
    this.offMood = onMood(() => this.applyMood())
    this.timer = setInterval(() => this.tick(), 50)
    this.tick()
  }

  /** 今聞こえているのが、楽譜の頭から何秒目か（速くなっている間は、その分だけ早く進む）。鳴り始める前は null。 */
  get seconds(): number | null {
    const now = this.ctx.currentTime - (this.ctx.outputLatency || 0)
    const mark = this.marks.findLast(({ at }) => at <= now) ?? this.marks.at(0)
    return mark ? mark.from + (now - mark.at) * mark.rate : null
  }

  private get mood(): Mood { return this.moody ? moodNow() : USUAL }

  /** 楽器ごとの通り道。こだまは曲の拍に合わせた 1 本を、皆で使う。 */
  private wire() {
    const { ctx, song, mood, band, throb, lid, echo } = this
    const { cut, gain } = hearing(mood)
    band.gain.value = gain
    lid.frequency.value = cut
    band.connect(throb).connect(lid).connect(this.out)
    echo.delayTime.value = song.echoSeconds
    const dull = ctx.createBiquadFilter()
    dull.type = 'lowpass'
    dull.frequency.value = 3200
    const again = ctx.createGain()
    again.gain.value = 0.36
    echo.connect(dull).connect(again).connect(echo)
    dull.connect(band)
    for (const [name, channel] of Object.entries(song.channels)) {
      const bus = ctx.createGain()
      bus.gain.value = levelIn(channel, mood)
      const place = ctx.createStereoPanner()
      place.pan.value = channel.pan ?? 0
      bus.connect(place).connect(channel.near ? this.out : band)
      if (channel.echo) {
        const send = ctx.createGain()
        send.gain.value = channel.echo
        place.connect(send).connect(echo)
      }
      this.buses.set(name, bus)
    }
  }

  private applyMood() {
    if (!this.moody) return
    const { mood, ctx: { currentTime: now } } = this
    const slow = (mood.acting ? RISE : FALL) / 3
    const { cut, gain } = hearing(mood)
    this.band.gain.setTargetAtTime(gain, now, slow)
    this.lid.frequency.setTargetAtTime(cut, now, slow)
    for (const [name, channel] of Object.entries(this.song.channels)) {
      if (channel.layers) this.buses.get(name)?.gain.setTargetAtTime(levelIn(channel, mood), now, slow)
    }
  }

  private queueWaves() {
    const seen = new Set<string>()
    this.song.bars.slice(0, this.song.loopEnd).forEach((tones, bar) => {
      for (const { channel, midi, drum } of tones) {
        const { voice } = this.song.channels[channel]
        const name = voice === 'drums' ? drum! : voice
        const key = `${name}:${midi}`
        if (seen.has(key)) continue
        seen.add(key)
        this.waiting.push(() => { this.synth.prepare(name, midi) })
      }
      if (bar < HEAD_BARS) this.needed = this.waiting.length
    })
  }

  private tick() {
    const now = this.ctx.currentTime
    // 波は少しずつ作る（まとめて作ると、画面の動きが止まる）。
    const until = performance.now() + (this.needed > 0 ? 12 : 4)
    while (this.waiting.length > 0 && performance.now() < until) {
      this.waiting.shift()!()
      this.needed--
    }
    if (this.needed > 0) return
    // 鳴らし始めと、タブが裏にあって遅れた時は、今から鳴らす（過ぎた拍をまとめて鳴らさない）。
    if (this.nextBarTime === null || this.nextBarTime < now - 0.15) this.nextBarTime = now + 0.06
    while (this.nextBarTime < now + 0.3) {
      const bar = barAt(this.song, this.index)
      const { danger } = this.mood
      const rate = danger ? HURRY : 1
      if (rate !== this.marks.at(-1)?.rate) this.echo.delayTime.setTargetAtTime(this.song.echoSeconds / rate, this.nextBarTime, 0.05)
      this.marks = [...this.marks.slice(-3), { at: this.nextBarTime, from: this.index * this.song.barSeconds, rate }]
      this.playBar(bar, this.nextBarTime, rate, danger)
      this.nextBarTime += this.song.barSeconds / rate
      this.index++
    }
  }

  private playBar(bar: number, t0: number, rate: number, danger: boolean) {
    /** この小節の鼓動の [時刻, 沈める先]。 */
    const beats: [number, number][] = []
    for (const { channel, at, seconds, midi, vel, drum } of this.song.bars[bar]) {
      const bus = this.buses.get(channel)
      const { voice, layers } = this.song.channels[channel]
      // HP が残り少ない間だけの楽器は、その間だけ仕込む（速さと同じで、小節の頭から）。
      if (!bus || (layers?.safe === 0 && !danger)) continue
      const t = t0 + at / rate
      const rise = at === 0 ? DOWNBEAT_RISE : 0
      if (voice === 'drums') {
        this.synth.drum(bus, drum!, t, vel, 1, rise)
        if (danger && (drum === 'lub' || drum === 'dub')) beats.push([t, THROB[drum]])
      } else this.synth.note(bus, voice, t, seconds / rate, midi, vel, rise)
    }
    // 楽譜は楽器ごと・打ち方ごとに並んでいるので、時刻の順に並べ直してから頼む。
    for (const [t, depth] of beats.sort(([a], [b]) => a - b)) this.pulse(t, depth)
  }

  /** 鼓動の 1 打に合わせて、曲を一瞬沈めて戻す（小節は鳴る順に仕込むので、予約の時刻は前へ戻らない）。 */
  private pulse(t: number, depth: number) {
    const { gain } = this.throb
    gain.setTargetAtTime(depth, t, THROB.fall)
    gain.setTargetAtTime(1, t + THROB.hold, THROB.rise)
  }

  private clearTimer() {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
  }

  stop(fadeMs: number) {
    this.clearTimer()
    this.offMood()
    const now = this.ctx.currentTime
    const g = this.out.gain
    g.cancelScheduledValues(now)
    g.setValueAtTime(Math.max(0.0001, g.value), now)
    g.exponentialRampToValueAtTime(0.0001, now + Math.max(0.03, fadeMs / 1000))
    setTimeout(() => { try { this.out.disconnect() } catch { /* 既に外れている */ } }, fadeMs + 200)
  }
}

// ---------------------------------------------------------------- エンジン

export type PixelAudioOptions = {
  /** テストで差し替える。null を返すと音を出さない。 */
  createContext?: () => AudioContext | null
  /** 声のファイルの読み方（テストで差し替える）。signal = 途中でやめる合図。 */
  fetchAudio?: (src: string, signal?: AbortSignal) => Promise<Response>
}

type Settings = Pick<AudioSettingsDto, 'master' | 'bgm' | 'se' | 'voice'>

/** 曲と効果音と声を、出口までつないだ所。song は曲の入口（音量を掛ける前）。 */
type Desk = { ctx: AudioContext; synth: Synth; master: GainNode; song: GainNode; bgm: GainNode; duck: GainNode; se: GainNode; voice: GainNode }

export class PixelAudioEngine implements AudioEngine, VoicePort {
  private desk: Desk | null = null
  private settings: Settings = { master: 0, bgm: 0, se: 0, voice: 0 }
  private unlocked = false
  private destroyed = false
  private requested: SongId | null = null
  private sequencer: Sequencer | null = null
  private readonly recent = new Map<string, number>()
  private readonly createContextImpl: () => AudioContext | null
  private readonly voices: VoiceDeck

  constructor(options: PixelAudioOptions = {}) {
    this.voices = new VoiceDeck(options.fetchAudio)
    this.createContextImpl = options.createContext ?? (() => {
      const Ctor = typeof window !== 'undefined'
        ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
        : undefined
      return Ctor ? new Ctor({ latencyHint: 'interactive' }) : null
    })
  }

  /** 今 AudioContext を作ってあるか（テスト用）。 */
  get hasContext(): boolean { return this.desk !== null }
  /** 鳴らしている曲（テスト用）。 */
  get playingTrack(): SongId | null { return this.sequencer?.id ?? null }
  /** 今、声が鳴っているか（テスト用）。 */
  get speaking(): boolean { return this.voices.speaking }

  setSettings(settings: AudioSettingsDto): void {
    const before = this.settings
    this.settings = { master: settings.master, bgm: settings.bgm, se: settings.se, voice: settings.voice }
    this.applyGains()
    if (!this.bgmAudible()) {
      this.stopSequencer(150)
    } else if (this.unlocked && this.requested && (!before.master || !before.bgm || !this.sequencer)) {
      this.startRequested(400)
    }
    // 消音・声の音量 0 にしたら、鳴っている声も、読んでいる途中の声も止める（後で戻しても、古い台詞の続きは鳴らさない）。
    // 消音の時は、すぐ後で音の出口を止めるので、音を消す間を取らずに切る（消している途中で出口が止まると、戻した時に残りが鳴る）。
    if (!this.voiceAudible()) this.stopVoice(this.settings.master ? undefined : 0, true)
    if (!this.settings.master && this.desk?.ctx.state === 'running') void this.desk.ctx.suspend().catch(() => undefined)
  }

  playBgm(track: BgmTrack, options?: BgmTransitionOptions): void {
    const id = track.src.startsWith('kv:') ? track.src.slice(3) : track.id.replace(/^kv:/, '')
    if (!isSongId(id)) return
    if (this.requested === id && this.sequencer?.id === id) return
    this.requested = id
    if (this.unlocked && this.bgmAudible()) this.startRequested(options?.fadeMs ?? 900)
  }

  stopBgm(options?: BgmTransitionOptions): void {
    this.requested = null
    this.stopSequencer(options?.fadeMs ?? 600)
  }

  setBgmDuck(multiplier: number, rampMs = 120): void {
    if (!this.desk) return
    const now = this.desk.ctx.currentTime
    const g = this.desk.duck.gain
    g.cancelScheduledValues(now)
    g.setValueAtTime(g.value, now)
    g.linearRampToValueAtTime(Math.max(0, Math.min(1, multiplier)), now + rampMs / 1000)
  }

  duckBgm(options: BgmDuckEnvelopeOptions = {}): void {
    if (!this.desk) return
    const now = this.desk.ctx.currentTime
    const g = this.desk.duck.gain
    const low = options.multiplier ?? 0.5
    g.cancelScheduledValues(now)
    g.setValueAtTime(g.value, now)
    g.linearRampToValueAtTime(low, now + (options.attackMs ?? 60) / 1000)
    const holdEnd = now + ((options.attackMs ?? 60) + (options.holdMs ?? 300)) / 1000
    g.setValueAtTime(low, holdEnd)
    g.linearRampToValueAtTime(1, holdEnd + (options.releaseMs ?? 500) / 1000)
  }

  async playSe(cue: AudioCue): Promise<boolean> {
    if (!this.canPlaySe() || cue.isCancelled?.()) return false
    const kv = resolveCue(cue.src) ?? resolveCue(cue.id)
    if (!kv) return false
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    if (now - (this.recent.get(kv) ?? -Infinity) < (cue.cooldownMs ?? 35)) return false
    this.recent.set(kv, now)
    return this.sound(cue.volume ?? 1, dbToGain(CUE_LEVEL[kv]), cue.pan, (synth, out, t) => playCue(synth, out, t, kv, (cue.detuneCents ?? 0) / 100))
  }

  async playLayeredSe(cue: LayeredAudioCue): Promise<number> {
    let played = 0
    for (const layer of cue.layers) {
      if (layer.delayMs) setTimeout(() => { void this.playSe(layer.cue) }, layer.delayMs)
      else if (await this.playSe(layer.cue)) played++
    }
    return played
  }

  /** 声を鳴らす（1 度に 1 つ。鳴っている声は止まる）。消音・声の音量 0・最初の操作の前は、読みもしない。 */
  async playVoice(cue: Pick<AudioCue, 'src' | 'isCancelled'>): Promise<boolean> {
    if (!this.canPlayVoice() || cue.isCancelled?.()) return false
    const desk = this.openDesk()
    if (!desk) return false
    return this.voices.say(desk.ctx, desk.voice, cue.src)
  }

  /** 声を止める（止める所は VoiceDeck.stop の 1 か所）。drop = 読んでいる途中のファイルもやめる。 */
  stopVoice(fadeMs?: number, drop = false): void {
    this.voices.stop(this.desk?.ctx ?? null, fadeMs, drop)
  }

  /** 次に鳴らす声を、先に読んでおく。鳴らせない間は、読まない。 */
  preloadVoice(src: string): void {
    if (!this.canPlayVoice()) return
    const desk = this.openDesk()
    if (desk) this.voices.ready(desk.ctx, src)
  }

  playComboTone(combo: number): boolean {
    return this.canPlaySe() && this.sound(1, 1, 0, (synth, out, t) => playCombo(synth, out, t, combo))
  }

  async unlock(): Promise<void> {
    if (this.destroyed) return
    this.unlocked = true
    if (!this.settings.master) return
    // 曲も効果音も鳴らさない時は、音の出口を作らない。声のために作ってある時は、止まっていたら動かす。
    if (!(this.requested && this.bgmAudible()) && !this.settings.se && !this.desk) return
    const desk = this.openDesk()
    if (!desk) return
    if (desk.ctx.state === 'suspended' && !document.hidden) await desk.ctx.resume().catch(() => undefined)
    if (this.requested && this.bgmAudible() && this.sequencer?.id !== this.requested) this.startRequested(700)
  }

  destroy(): void {
    this.destroyed = true
    this.stopSequencer(0)
    this.stopVoice(0, true)
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility)
    const ctx = this.desk?.ctx
    this.desk = null
    if (!ctx) return
    hearWith(null)
    timeWith(null)
    void ctx.close().catch(() => undefined)
  }

  // ---- 内部 ----

  private bgmAudible(): boolean {
    return this.settings.master > 0 && this.settings.bgm > 0
  }

  private voiceAudible(): boolean {
    return this.settings.master > 0 && this.settings.voice > 0
  }

  private canPlayVoice(): boolean {
    return this.unlocked && !this.destroyed && this.voiceAudible()
  }

  private canPlaySe(): boolean {
    return this.unlocked && !this.destroyed && this.settings.master > 0 && this.settings.se > 0
  }

  /** 効果音を 1 つ鳴らす。鳴り終わった頃に外す。 */
  private sound(volume: number, level: number, pan: number | undefined, play: (synth: Synth, out: AudioNode, t: number) => void): boolean {
    const desk = this.openDesk()
    if (!desk) return false
    const { ctx, synth, se } = desk
    const gain = ctx.createGain()
    gain.gain.value = Math.max(0, Math.min(2, volume)) * level
    let last: AudioNode = gain
    if (pan) {
      const place = ctx.createStereoPanner()
      place.pan.value = Math.max(-1, Math.min(1, pan))
      last = gain.connect(place)
    }
    last.connect(se)
    play(synth, gain, ctx.currentTime + 0.005)
    setTimeout(() => { try { last.disconnect() } catch { /* 済み */ } }, 7000)
    return true
  }

  private openDesk(): Desk | null {
    if (this.desk) {
      if (this.desk.ctx.state === 'suspended' && typeof document !== 'undefined' && !document.hidden) {
        void this.desk.ctx.resume().catch(() => undefined)
      }
      return this.desk
    }
    if (!this.unlocked || this.destroyed || !this.settings.master) return null
    let ctx: AudioContext | null = null
    try { ctx = this.createContextImpl() } catch { ctx = null }
    if (!ctx) return null
    // 重なった山を押さえてから、全体の音量を掛ける（音量を下げても、曲と効果音の釣り合いは変わらない）。
    const press = ctx.createDynamicsCompressor()
    press.threshold.value = -14
    press.ratio.value = 3.5
    press.attack.value = 0.004
    press.release.value = 0.2
    const master = ctx.createGain()
    // 音量を最大にして音が重なっても割れないよう、端だけを丸める。
    const room = ctx.createGain()
    room.gain.value = 1 / CEILING
    const limit = ctx.createWaveShaper()
    limit.curve = softEdge()
    press.connect(master).connect(room).connect(limit).connect(ctx.destination)
    const song = ctx.createGain()
    const bgm = ctx.createGain()
    const duck = ctx.createGain()
    song.connect(bgm).connect(duck).connect(press)
    this.listenTo(ctx, song)
    const se = ctx.createGain()
    se.connect(press)
    // 声は、響きを付けずにそのまま出す（言葉が聞き取りやすいように）。
    const voice = ctx.createGain()
    voice.connect(press)
    // 石の広間の響き。低い音は送らない（太鼓が濁るため）。
    const hall = ctx.createConvolver()
    const random = seededRandom(31)
    const left = hallData(ctx.sampleRate, 1.7, 0, random)
    const right = hallData(ctx.sampleRate, 1.7, 1, random)
    const impulse = ctx.createBuffer(2, left.length, ctx.sampleRate)
    impulse.getChannelData(0).set(left)
    impulse.getChannelData(1).set(right)
    hall.buffer = impulse
    hall.connect(press)
    const send = ctx.createBiquadFilter()
    send.type = 'highpass'
    send.frequency.value = 260
    send.connect(hall)
    for (const [bus, amount] of [[duck, 0.26], [se, 0.16]] as const) {
      const wet = ctx.createGain()
      wet.gain.value = amount
      bus.connect(wet).connect(send)
    }
    this.desk = { ctx, synth: new Synth(ctx), master, song, bgm, duck, se, voice }
    this.applyGains()
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility)
    return this.desk
  }

  /** 曲の脈（pulse.ts）が聞く耳と時計を置く。聞くだけで、音には手を加えない。 */
  private listenTo(ctx: AudioContext, song: AudioNode) {
    const ear = ctx.createAnalyser()
    ear.fftSize = 1024
    song.connect(ear)
    const wave = new Float32Array(ear.fftSize)
    hearWith(() => {
      if (!this.sequencer || ctx.state !== 'running') return 0
      ear.getFloatTimeDomainData(wave)
      return Math.sqrt(wave.reduce((sum, value) => sum + value * value, 0) / wave.length)
    })
    timeWith(() => {
      const seconds = ctx.state === 'running' ? this.sequencer?.seconds ?? null : null
      return seconds === null ? null : { id: this.sequencer!.id, seconds }
    })
  }

  private readonly onVisibility = () => {
    if (!this.desk) return
    if (document.hidden) void this.desk.ctx.suspend().catch(() => undefined)
    else if (this.settings.master) void this.desk.ctx.resume().catch(() => undefined)
  }

  private applyGains() {
    if (!this.desk) return
    const { ctx, master, bgm, se, voice } = this.desk
    master.gain.setTargetAtTime(volumeToGain(this.settings.master) * 0.9, ctx.currentTime, 0.03)
    bgm.gain.setTargetAtTime(volumeToGain(this.settings.bgm) * 0.75, ctx.currentTime, 0.03)
    se.gain.setTargetAtTime(volumeToGain(this.settings.se), ctx.currentTime, 0.03)
    voice.gain.setTargetAtTime(volumeToGain(this.settings.voice), ctx.currentTime, 0.03)
  }

  private startRequested(fadeMs: number) {
    const id = this.requested
    const desk = id && this.openDesk()
    if (!id || !desk) return
    this.stopSequencer(fadeMs)
    this.sequencer = new Sequencer(desk.ctx, desk.synth, desk.song, id, fadeMs)
  }

  private stopSequencer(fadeMs: number) {
    const current = this.sequencer
    this.sequencer = null
    current?.stop(fadeMs)
  }
}
