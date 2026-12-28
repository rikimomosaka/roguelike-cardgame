import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AudioSettingsDto } from '../../api/types'
import { SE_CUES } from '../../audio/audioManifest'
import { CUE_LEVEL, coinLift, comboTone, kvCue, playCombo, resolveCue, type KvCue } from './cues'
import { USUAL, setMood } from './mood'
import { PixelAudioEngine, THROB } from './pixelAudio'
import { hearWith, loudness, songTime, timeWith } from './pulse'
import { RATE, baseMidi, drumSample, toneSample, type Drum, type ToneId } from './samples'
import { KV_TRACKS, kvTrack, levelIn, songOf } from './songs'
import type { Synth } from './synth'
import { midiToFreq, seededRandom, volumeToGain } from './tones'

const ON = { master: 80, bgm: 70, se: 80, voice: 0 } as AudioSettingsDto
const CUES = Object.keys(CUE_LEVEL) as KvCue[]

/** 音の出ない AudioContext。本物と同じ所で断り（0 へは指数で下げられない）、鳴らし始めた時刻を覚える。 */
function silentContext() {
  const starts: number[] = []
  const finite = (...values: number[]) => { if (!values.every(Number.isFinite)) throw new TypeError('数でない値') }
  // 本物と同じく、音量は 1（開いたまま）から始まる。閉じずに先の時刻へ予約すると、鳴り始めの 1 標本が漏れてぷつっと鳴る。
  const param = (start = 0) => {
    const made = {
      value: start,
      /** setTargetAtTime で頼まれた [値, 時刻]（頼まれた順）。 */
      targets: [] as [number, number][],
      setValueAtTime: (value: number, at: number) => {
        finite(value, at)
        if (start === 1 && made.value === 1 && at > context.currentTime) throw new Error('音量を閉じないまま、先の時刻へ予約した')
      },
      linearRampToValueAtTime: (value: number, at: number) => finite(value, at),
      setTargetAtTime: (value: number, at: number, constant: number) => { finite(value, at, constant); made.value = value; made.targets.push([value, at]) },
      exponentialRampToValueAtTime: (value: number, at: number) => {
        finite(value, at)
        if (value <= 0) throw new RangeError('exponentialRampToValueAtTime に 0 以下')
      },
      cancelScheduledValues: () => undefined,
    }
    return made
  }
  type Node = ReturnType<typeof node>
  const node = () => {
    const made = {
      gain: param(1), frequency: param(), Q: param(), pan: param(), delayTime: param(), playbackRate: { ...param(), value: 1 },
      threshold: param(), ratio: param(), attack: param(), release: param(), type: '', loop: false, curve: null as unknown,
      buffer: null as null | { getChannelData: () => Float32Array; duration: number },
      connect: (to: unknown) => to, disconnect: vi.fn(), start: (at: number) => { finite(at); starts.push(at) }, stop: (at: number) => finite(at),
    }
    return made
  }
  const gains: Node[] = []
  const filters: Node[] = []
  const context = {
    currentTime: 0, sampleRate: 8000, state: 'running' as AudioContextState, destination: {},
    createGain: () => { const made = node(); gains.push(made); return made },
    createBiquadFilter: () => { const made = node(); filters.push(made); return made },
    createOscillator: node, createStereoPanner: node, createDynamicsCompressor: node, createConvolver: node, createWaveShaper: node, createDelay: node, createBufferSource: node,
    createAnalyser: () => ({ ...node(), fftSize: 2048, getFloatTimeDomainData: (wave: Float32Array) => { wave.fill(0.2) } }),
    createBuffer: (_channels: number, length: number, rate: number) => {
      const data = new Float32Array(length)
      return { getChannelData: () => data, duration: length / rate }
    },
    suspend: vi.fn(async () => { context.state = 'suspended' }), resume: vi.fn(async () => { context.state = 'running' }), close: vi.fn(async () => undefined),
    decodeAudioData: vi.fn(async () => ({ duration: 2 })),
  }
  return { context, starts, gains, filters }
}

function engine(settings: Partial<AudioSettingsDto> = {}) {
  const { context, starts, gains, filters } = silentContext()
  const createContext = vi.fn(() => context as unknown as AudioContext)
  /** 声のファイルを読みに行った先。 */
  const fetched: string[] = []
  const fetchAudio = async (src: string) => {
    fetched.push(src)
    return { ok: !src.includes('missing'), status: 200, arrayBuffer: async () => new ArrayBuffer(8) } as unknown as Response
  }
  const made = new PixelAudioEngine({ createContext, fetchAudio })
  made.setSettings({ ...ON, ...settings })
  /** 曲の時計と、先の拍を仕込む時計を、いっしょに進める。 */
  const pass = (seconds: number) => {
    for (let i = 0; i < seconds * 10; i++) {
      context.currentTime += 0.1
      vi.advanceTimersByTime(100)
    }
  }
  return { audio: made, context, createContext, starts, gains, filters, pass, fetched }
}

beforeEach(() => { vi.useFakeTimers(); setMood(USUAL); hearWith(null); timeWith(null) })
afterEach(() => { vi.useRealTimers() })

describe('鳴らさない時', () => {
  it.each([
    ['全体の音量が 0', { master: 0 }],
    ['曲も効果音も 0', { bgm: 0, se: 0 }],
  ])('%s なら、操作しても AudioContext を作らない', async (_name, settings) => {
    const { audio, createContext } = engine(settings)
    audio.playBgm(kvTrack('battle'))
    await audio.unlock()
    expect(await audio.playSe(kvCue('hit'))).toBe(false)
    expect(audio.playComboTone(3)).toBe(false)
    expect(createContext).not.toHaveBeenCalled()
  })

  it('最初の操作までは鳴らさず、操作されたら頼まれていた曲から始める', async () => {
    const { audio, createContext } = engine()
    audio.playBgm(kvTrack('map'))
    expect(await audio.playSe(kvCue('tap'))).toBe(false)
    expect(createContext).not.toHaveBeenCalled()
    await audio.unlock()
    expect(createContext).toHaveBeenCalledTimes(1)
    expect(audio.playingTrack).toBe('map')
  })

  it('途中で消音にすると止まり、戻すと同じ曲を続ける', async () => {
    const { audio, context, starts, pass } = engine()
    audio.playBgm(kvTrack('battle'))
    await audio.unlock()
    pass(2)
    audio.setSettings({ ...ON, master: 0 })
    expect(audio.playingTrack).toBeNull()
    expect(context.suspend).toHaveBeenCalled()
    const before = starts.length
    pass(6)
    expect(starts).toHaveLength(before)
    audio.setSettings(ON)
    expect(audio.playingTrack).toBe('battle')
  })

  it('片付けた後は鳴らない', async () => {
    const { audio, context } = engine()
    await audio.unlock()
    audio.destroy()
    expect(context.close).toHaveBeenCalledTimes(1)
    expect(await audio.playSe(kvCue('tap'))).toBe(false)
  })
})

describe('声', () => {
  const HELLO = { src: '/audio/tutorial/003.mp3' }
  const VOICED = { voice: 80 }

  it.each([
    ['全体の音量が 0（音のスイッチがオフ）', { master: 0, voice: 80 }],
    ['声の音量が 0', { voice: 0 }],
  ])('%s なら、ファイルを読みにも行かない', async (_name, settings) => {
    const { audio, fetched } = engine({ bgm: 0, se: 0, ...settings })
    await audio.unlock()
    expect(await audio.playVoice(HELLO)).toBe(false)
    expect(fetched).toEqual([])
    expect(audio.hasContext).toBe(false)
  })

  it('最初の操作までは、鳴らさない（読みにも行かない）。操作の後は鳴る', async () => {
    const { audio, fetched, starts } = engine(VOICED)
    expect(await audio.playVoice(HELLO)).toBe(false)
    expect(fetched).toEqual([])
    await audio.unlock()
    expect(await audio.playVoice(HELLO)).toBe(true)
    expect(fetched).toEqual([HELLO.src])
    expect(starts).toHaveLength(1)
    expect(audio.speaking).toBe(true)
  })

  it('曲も効果音も 0 でも、声だけは鳴らせる（音の出口は、声を頼まれた時に作る）', async () => {
    const { audio, createContext } = engine({ bgm: 0, se: 0, ...VOICED })
    await audio.unlock()
    expect(createContext).not.toHaveBeenCalled()
    expect(await audio.playVoice(HELLO)).toBe(true)
    expect(createContext).toHaveBeenCalledTimes(1)
  })

  it('声の音量は、鳴っている間に変えても効く', async () => {
    const { audio, gains } = engine(VOICED)
    await audio.unlock()
    await audio.playVoice(HELLO)
    audio.setSettings({ ...ON, voice: 30 })
    expect(gains.some(gain => gain.gain.targets.at(-1)?.[0] === volumeToGain(30))).toBe(true)
    expect(audio.speaking).toBe(true)
  })

  it.each([
    ['消音にする', { master: 0, voice: 80 }],
    ['声の音量を 0 にする', { voice: 0 }],
  ])('話している間に%sと、声が止まる。戻しても、続きは鳴らない', async (_name, settings) => {
    const { audio, starts } = engine(VOICED)
    await audio.unlock()
    await audio.playVoice(HELLO)
    audio.setSettings({ ...ON, ...settings })
    expect(audio.speaking).toBe(false)
    audio.setSettings({ ...ON, ...VOICED })
    expect(audio.speaking).toBe(false)
    expect(starts).toHaveLength(1)
  })

  it('次の声を頼むと前の声は止まり、止めると鳴っていない', async () => {
    const { audio, starts } = engine(VOICED)
    await audio.unlock()
    await audio.playVoice(HELLO)
    await audio.playVoice({ src: '/audio/tutorial/004.mp3' })
    expect(starts).toHaveLength(2)
    audio.stopVoice()
    expect(audio.speaking).toBe(false)
  })

  it('先読みは、鳴らせる時だけ読む（消音・声の音量 0・最初の操作の前は、読まない）。読んだ声は、鳴らす時に読み直さない', async () => {
    for (const settings of [{ master: 0, voice: 80 }, { voice: 0 }]) {
      const muted = engine(settings)
      await muted.audio.unlock()
      muted.audio.preloadVoice(HELLO.src)
      expect(muted.fetched).toEqual([])
    }
    const { audio, fetched, starts } = engine(VOICED)
    audio.preloadVoice(HELLO.src)
    expect(fetched).toEqual([])
    await audio.unlock()
    audio.preloadVoice(HELLO.src)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetched).toEqual([HELLO.src])
    expect(starts).toHaveLength(0)
    expect(await audio.playVoice(HELLO)).toBe(true)
    expect(fetched).toEqual([HELLO.src])
  })

  it.each([
    ['消音にする', { master: 0, voice: 80 }],
    ['声の音量を 0 にする', { voice: 0 }],
  ])('声を読んでいる間に%sと、読み終わっても鳴らない。先に読んでいた分も、通信をやめる', async (_name, settings) => {
    const { context, starts } = silentContext()
    const signals: (AbortSignal | undefined)[] = []
    const arrive: (() => void)[] = []
    const fetchAudio = (_src: string, signal?: AbortSignal) => new Promise<Response>(resolve => {
      signals.push(signal)
      arrive.push(() => resolve({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) } as unknown as Response))
    })
    const audio = new PixelAudioEngine({ createContext: () => context as unknown as AudioContext, fetchAudio })
    audio.setSettings({ ...ON, ...VOICED })
    await audio.unlock()
    const said = audio.playVoice(HELLO)
    audio.preloadVoice('/audio/tutorial/004.mp3')
    await vi.advanceTimersByTimeAsync(0)
    expect(signals).toHaveLength(2)
    audio.setSettings({ ...ON, ...settings })
    expect(signals.map(signal => signal?.aborted)).toEqual([true, true])
    arrive.forEach(one => one())
    expect(await said).toBe(false)
    // 音を戻しても、止めた台詞は鳴り出さない。
    audio.setSettings({ ...ON, ...VOICED })
    await vi.advanceTimersByTimeAsync(100)
    expect(starts).toHaveLength(0)
    expect(audio.speaking).toBe(false)
  })

  it('消音にした時は、音を消す間を取らずに切る（消している途中で音の出口が止まると、戻した時に残りが鳴る）', async () => {
    const { audio, context } = engine(VOICED)
    await audio.unlock()
    await audio.playVoice(HELLO)
    const stop = vi.fn()
    const disconnect = vi.fn()
    const deck = (audio as unknown as { voices: { sounding: Set<{ source: { stop: typeof stop; disconnect: typeof disconnect } }> } }).voices
    expect(deck.sounding.size).toBe(1)
    for (const playing of deck.sounding) Object.assign(playing.source, { stop, disconnect })
    audio.setSettings({ ...ON, master: 0, voice: 80 })
    // 時刻を言わずに止めて（= 今すぐ）、出口から外す。その後で、音の出口が止まる。
    expect(stop).toHaveBeenCalledWith()
    expect(disconnect).toHaveBeenCalled()
    expect(deck.sounding.size).toBe(0)
    expect(context.suspend).toHaveBeenCalled()
  })

  it('片付けると、読んでいる途中の声もやめる', async () => {
    const { context } = silentContext()
    const signals: (AbortSignal | undefined)[] = []
    const audio = new PixelAudioEngine({
      createContext: () => context as unknown as AudioContext,
      fetchAudio: (_src, signal) => new Promise<Response>(() => { signals.push(signal) }),
    })
    audio.setSettings({ ...ON, ...VOICED })
    await audio.unlock()
    audio.preloadVoice(HELLO.src)
    await vi.advanceTimersByTimeAsync(0)
    audio.destroy()
    expect(signals.map(signal => signal?.aborted)).toEqual([true])
  })

  it('ファイルが無くても、投げずに false を返す。片付けた後は鳴らない', async () => {
    const { audio } = engine(VOICED)
    await audio.unlock()
    expect(await audio.playVoice({ src: '/audio/tutorial/missing.mp3' })).toBe(false)
    expect(await audio.playVoice(HELLO)).toBe(true)
    audio.destroy()
    expect(audio.speaking).toBe(false)
    expect(await audio.playVoice(HELLO)).toBe(false)
  })
})

describe('効果音', () => {
  it('全部の効果音を鳴らせる', async () => {
    const { audio, starts } = engine()
    await audio.unlock()
    for (const cue of CUES) {
      const before = starts.length
      expect(await audio.playSe(kvCue(cue, { pan: 0.4 })), cue).toBe(true)
      expect(starts.length, cue).toBeGreaterThan(before)
      vi.advanceTimersByTime(100)
    }
  })

  it('同じ音を続けて頼まれても重ねない。取り消された音は鳴らさない', async () => {
    const { audio } = engine()
    await audio.unlock()
    expect(await audio.playSe(kvCue('hit'))).toBe(true)
    expect(await audio.playSe(kvCue('hit'))).toBe(false)
    vi.advanceTimersByTime(100)
    expect(await audio.playSe(kvCue('hit', { isCancelled: () => true }))).toBe(false)
  })

  it('コンボの音は、何枚つないでも鳴る', async () => {
    const { audio } = engine()
    await audio.unlock()
    for (const combo of [1, 5, 15, 40]) expect(audio.playComboTone(combo)).toBe(true)
  })

  it('従来の音の名前は、全部 v2 の効果音に読み替えられる', () => {
    for (const [name, variants] of Object.entries(SE_CUES)) {
      for (const { src } of variants) expect(resolveCue(src), `${name} (${src})`).not.toBeNull()
    }
    expect(resolveCue('crystal:combo-4')).toBe('energy')
    expect(resolveCue('kv:hit')).toBe('hit')
    expect([resolveCue('kv:nope'), resolveCue('https://example.com/a.mp3')]).toEqual([null, null])
  })
})

describe('曲', () => {
  it.each([...KV_TRACKS, 'result#SEEMRLTB' as const])('%s は、境界をまたいで同じ拍で一度ずつ発音する', async (id) => {
    const { audio, starts, pass } = engine()
    await audio.unlock()
    audio.playBgm(kvTrack(id))
    const { barSeconds, loopFrom, loopEnd } = songOf(id)
    const long = Math.ceil(barSeconds * (loopEnd + 1))
    pass(long)
    expect(starts.length).toBeGreaterThan(64)
    // 仕込みが遅れて、過ぎた時刻に鳴らす音が無い。
    expect(Math.min(...starts)).toBeGreaterThan(0)
    const sorted = [...starts].sort((a, b) => a - b)
    const gaps = sorted.slice(1).map((at, index) => at - sorted[index])
    expect(Math.max(...gaps)).toBeLessThan(barSeconds + 0.1)
    const onset = (bar: number) => sorted[0] + barSeconds * bar
    const attacks = (bar: number) => sorted.filter(t => Math.abs(t - onset(bar)) < 1 / 48000).length
    expect(attacks(loopFrom)).toBeGreaterThan(0)
    expect(attacks(loopEnd)).toBe(attacks(loopFrom))
    expect(sorted.at(-1)).toBeGreaterThan(onset(loopEnd))
  })

  it('同じ曲を頼まれても、頭から始め直さない', async () => {
    const { audio, starts } = engine()
    await audio.unlock()
    audio.playBgm(kvTrack('boss'))
    const before = starts.length
    audio.playBgm(kvTrack('boss'))
    expect(starts).toHaveLength(before)
    audio.playBgm(kvTrack('title'))
    expect(audio.playingTrack).toBe('title')
  })

  it('考えている間は、曲を止めずに、太鼓が消えて、残りはこもる', async () => {
    const { audio, gains, filters, starts } = engine()
    await audio.unlock()
    const made = { gains: gains.length, filters: filters.length }
    audio.playBgm(kvTrack('battle'))
    const { drums, lead, heart } = songOf('battle').channels
    const levels = () => gains.slice(made.gains).map(node => node.gain.value)
    // 曲の蓋（こだまの分は、いつも同じ高さ）。
    const lid = () => filters[made.filters].frequency.value
    expect(levels()).toContain(drums.level)
    expect(lid()).toBeGreaterThan(15000)
    const before = starts.length
    setMood({ acting: false, danger: false })
    expect(levels()).not.toContain(drums.level)
    expect(levels()).toContain(lead.level * lead.layers!.thinking!)
    expect(lid()).toBeLessThan(4000)
    const pinch = { acting: false, danger: true }
    setMood(pinch)
    expect(levels()).toContain(levelIn(heart, pinch))
    setMood(USUAL)
    expect(levels()).toContain(drums.level)
    expect(lid()).toBeGreaterThan(15000)
    expect([audio.playingTrack, starts.length]).toEqual(['battle', before])
  })

  it('HP が残り少ない間は、次の小節から速くなり、戻ると元の速さで続く', async () => {
    const { audio, pass } = engine()
    await audio.unlock()
    audio.playBgm(kvTrack('boss'))
    const { barSeconds } = songOf('boss')
    /** 5 秒の間に、楽譜がどれだけ進むか。 */
    const walked = () => {
      const from = songTime()!.seconds
      pass(5)
      return songTime()!.seconds - from
    }
    pass(barSeconds * 6)
    expect(walked()).toBeCloseTo(5, 1)
    setMood({ acting: true, danger: true })
    pass(barSeconds * 2)
    expect(walked()).toBeCloseTo(5 * 1.12, 1)
    setMood(USUAL)
    pass(barSeconds * 2)
    expect(walked()).toBeCloseTo(5, 1)
  })

  it('HP が残り少ない間は、鼓動の 1 打ごとに曲が沈んで戻る。HP が戻ると、もう沈まない', async () => {
    const { audio, gains, pass } = engine()
    await audio.unlock()
    const made = gains.length
    audio.playBgm(kvTrack('battle'))
    const { barSeconds } = songOf('battle')
    const deep = (value: number) => value === THROB.lub || value === THROB.dub
    const throbbing = () => gains.slice(made).filter(node => node.gain.targets.some(([value]) => deep(value)))
    pass(barSeconds * 3)
    expect(throbbing()).toHaveLength(0)
    for (const acting of [false, true]) {
      setMood({ acting, danger: true })
      pass(barSeconds * 2)
    }
    // 沈めるのは 1 つの gain だけ（様子の大きさとは別の所）。1 小節に lub 2 回・dub 2 回。
    const [throb, ...others] = throbbing()
    expect(others).toHaveLength(0)
    const dips = throb.gain.targets.filter(([value]) => deep(value))
    expect(dips.filter(([value]) => value === THROB.lub).length).toBeGreaterThanOrEqual(6)
    expect(dips.filter(([value]) => value === THROB.dub).length).toBeGreaterThanOrEqual(6)
    // 沈むたびに、hold の後で 1 へ戻す予約が続く。時刻は前へ戻らない。
    throb.gain.targets.forEach(([value, at], index, all) => {
      if (deep(value)) expect(all[index + 1]).toEqual([1, at + THROB.hold])
      if (index > 0) expect(at).toBeGreaterThanOrEqual(all[index - 1][1])
    })
    setMood(USUAL)
    const before = throb.gain.targets.length
    pass(barSeconds * 3)
    expect(throb.gain.targets).toHaveLength(before)
  })

  it('戦闘ではない曲は、様子が変わっても同じ鳴り方のまま', async () => {
    const { audio, gains, filters } = engine()
    setMood({ acting: false, danger: true })
    await audio.unlock()
    audio.playBgm(kvTrack('map'))
    const sounding = () => [gains, filters].map(nodes => nodes.map(node => [node.gain.value, node.frequency.value]))
    const before = sounding()
    expect(filters.map(node => node.frequency.value)).toContain(18000)
    setMood(USUAL)
    expect(sounding()).toEqual(before)
  })

  it('歩いた道の曲も鳴らせて、今どこが聞こえているかを知らせる。離れた後は、仕込んだ音ごと外す', async () => {
    const { audio, context, gains, starts, pass } = engine()
    const road = 'result#SEEMRLTB' as const
    await audio.unlock()
    expect(songTime()).toBeNull()
    const first = gains.length
    audio.playBgm(kvTrack(road))
    const out = gains[first]
    pass(4)
    expect(audio.playingTrack).toBe(road)
    expect(songTime()?.id).toBe(road)
    // 頭から 4 秒（鳴らし始める前の、波を作る間を引く）。
    const { seconds } = songTime()!
    expect(seconds).toBeGreaterThan(3)
    expect(seconds).toBeLessThan(4)
    pass(1)
    expect(songTime()!.seconds - seconds).toBeCloseTo(1)
    // 裏に回って時計が止まっている間は、分からない（灯りは自分の時計で進む）。
    context.state = 'suspended'
    expect(songTime()).toBeNull()
    context.state = 'running'

    audio.playBgm(kvTrack('title'), { fadeMs: 900 })
    expect(out.disconnect).not.toHaveBeenCalled()
    pass(1.2)
    expect(out.disconnect).toHaveBeenCalled()
    expect(songTime()?.id).toBe('title')
    audio.stopBgm()
    expect(songTime()).toBeNull()
    const before = starts.length
    pass(5)
    expect(starts).toHaveLength(before)
  })

  it('知らない曲の名前は、鳴らしている曲に触らない', async () => {
    const { audio } = engine()
    await audio.unlock()
    audio.playBgm(kvTrack('map'))
    for (const src of ['kv:nope', 'kv:map#SEB', 'kv:result#', 'kv:result#<b>', 'https://example.com/a.mp3']) audio.playBgm({ id: src, src, loop: false })
    expect(audio.playingTrack).toBe('map')
  })

  it('世界の灯りが聞く「曲の大きさ」は、曲が鳴っている間だけ届く', async () => {
    const { audio } = engine()
    expect(loudness()).toBe(0)
    await audio.unlock()
    expect(loudness()).toBe(0)
    audio.playBgm(kvTrack('boss'))
    expect(loudness()).toBeCloseTo(0.2)
    audio.stopBgm()
    expect(loudness()).toBe(0)
    audio.playBgm(kvTrack('boss'))
    audio.destroy()
    expect(loudness()).toBe(0)
  })
})

/** 波の実際の高さが、near（Hz）から何セントずれているか。前後 80 セントの強さの重心で測る。 */
function centsOff(data: Float32Array, near: number): number {
  const size = Math.min(data.length, 32000)
  let sum = 0
  let weighted = 0
  for (let off = -80; off <= 80; off += 5) {
    const turn = 2 * Math.PI * near * Math.pow(2, off / 1200) / RATE
    let re = 0
    let im = 0
    for (let i = 0; i < size; i++) {
      const level = data[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / size))
      re += level * Math.cos(turn * i)
      im += level * Math.sin(turn * i)
    }
    const power = re * re + im * im
    sum += power
    weighted += power * off
  }
  return weighted / sum
}

describe('楽器の波', () => {
  const TONES: readonly ToneId[] = ['strings', 'violin', 'horn', 'brass', 'flute', 'ocarina', 'pulse', 'choir', 'organ', 'harp', 'pizz', 'bass', 'celesta', 'musicbox', 'bell', 'gong', 'timpani']

  it.each(TONES)('%s は、言った通りの高さで鳴り、割れない', (tone) => {
    for (const midi of [52, 76]) {
      const sample = toneSample(tone, baseMidi(tone, midi))
      expect(sample.data.every(Number.isFinite)).toBe(true)
      expect(sample.data.reduce((most, value) => Math.max(most, Math.abs(value)), 0)).toBeLessThan(1.6)
      expect(Math.abs(centsOff(sample.data, midiToFreq(sample.midi))), `${tone} ${midi}`).toBeLessThan(6)
    }
  })

  it('くり返す波は、終わりと頭がつながっている', () => {
    for (const tone of ['strings', 'violin', 'choir', 'organ', 'pulse'] as const) {
      const { data, loop } = toneSample(tone, 60)
      expect(loop).toBe(true)
      let step = 0
      for (let i = 1; i < data.length; i++) step = Math.max(step, Math.abs(data[i] - data[i - 1]))
      expect(Math.abs(data[0] - data[data.length - 1]), tone).toBeLessThanOrEqual(step)
    }
  })

  it('太鼓は、いちばん大きい所が 1 で、最後は消えている', () => {
    for (const kind of ['kick', 'snare', 'brush', 'hat', 'open', 'crash', 'tom', 'wood', 'shaker', 'lub', 'dub'] satisfies Drum[]) {
      const { data } = drumSample(kind)
      expect(data.reduce((most, value) => Math.max(most, Math.abs(value)), 0), kind).toBeCloseTo(1, 1)
      expect(Math.abs(data[data.length - 1])).toBeLessThan(0.001)
    }
  })
})

describe('部品', () => {
  it('音量は 0 で無音、100 で等倍。範囲の外は端に丸める', () => {
    expect([volumeToGain(0), volumeToGain(100), volumeToGain(-5), volumeToGain(400), volumeToGain(Number.NaN)]).toEqual([0, 1, 0, 1, 0])
    expect(volumeToGain(50)).toBeLessThan(0.5)
    expect([midiToFreq(69), midiToFreq(81)]).toEqual([440, 880])
  })

  it('飛んで入る金貨の音は、1 枚ごとに上がっていき、いつもの高さで止まる', () => {
    const lifts = Array.from({ length: 18 }, (_, index) => coinLift(index))
    expect(lifts.slice(0, 6)).toEqual([-12, -10, -8, -5, -3, 0])
    expect(lifts.slice(6).every(lift => lift === 0)).toBe(true)
  })

  it('コンボの音は、1 枚ごとに、ドレミファソラシドの隣の音へ上る（途中の音を飛ばさない）。15 枚より先は、いちばん上の音のまま', () => {
    const tones = Array.from({ length: 18 }, (_, index) => comboTone(index + 1))
    expect(tones.slice(0, 15)).toEqual([72, 74, 76, 77, 79, 81, 83, 84, 86, 88, 89, 91, 93, 95, 96])
    expect(tones.slice(15)).toEqual([96, 96, 96])
    expect([comboTone(0), comboTone(-3), comboTone(4.7)]).toEqual([72, 72, 77])
  })

  it('コンボの音に重ねる物は、どれも同じ音階の音で、重ねた鈴の音も 1 枚ごとに上がる', () => {
    const played = (count: number) => {
      const notes: { voice: string; midi: number }[] = []
      const synth = { note: (_out: unknown, voice: string, _t: number, _s: number, midi: number) => { notes.push({ voice, midi }) }, chip: vi.fn(), drum: vi.fn(), noise: vi.fn() } as unknown as Synth
      playCombo(synth, {} as AudioNode, 0, count)
      return notes
    }
    const scale = new Set([0, 2, 4, 5, 7, 9, 11])
    const tops = Array.from({ length: 15 }, (_, index) => {
      const notes = played(index + 1)
      expect(notes[0]).toEqual({ voice: 'celesta', midi: comboTone(index + 1) })
      expect(notes.every(({ midi }) => scale.has(midi % 12) && midi >= 36 && midi <= 108), `${index + 1} 枚目`).toBe(true)
      return Math.max(...notes.filter(({ voice }) => voice === 'celesta').map(({ midi }) => midi))
    })
    for (let i = 1; i < tops.length; i++) expect(tops[i], `${i + 1} 枚目`).toBeGreaterThan(tops[i - 1])
  })

  it('乱数は種ごとに決まり、0〜1 に収まる', () => {
    const [a, b] = [seededRandom(5), seededRandom(5)]
    for (let i = 0; i < 50; i++) {
      const value = a()
      expect(value).toBe(b())
      expect(value >= 0 && value < 1).toBe(true)
    }
  })
})
