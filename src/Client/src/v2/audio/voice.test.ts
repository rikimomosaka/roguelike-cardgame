// 録った声を鳴らす所（1 度に 1 つ・読めなくても投げない・覚えておくのは少しだけ）。
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VOICE_BUILT_IN, VOICE_CUT_MS, VoiceDeck, hushVoice, leaveVoice, readyVoice, sayVoice, voiceWith } from './voice'

/** stopped = 止める時刻（'now' = 時刻を言わずに、すぐ切った）。cut = 出口から外した。 */
type Source = { buffer: unknown; started: number | null; stopped: number | 'now' | null; cut: boolean; onended: (() => void) | null; connect: () => void; disconnect: () => void; start: (at: number) => void; stop: (at?: number) => void }

/** 音の出ない AudioContext。鳴らし始めた声・止めた声を覚える。 */
function quietContext() {
  const sources: Source[] = []
  const ramps: [number, number][] = []
  const ctx = {
    currentTime: 10,
    state: 'running' as AudioContextState,
    decodeAudioData: vi.fn(async (data: ArrayBuffer) => {
      if (data.byteLength === 0) throw new Error('壊れたファイル')
      return { duration: 2, bytes: data.byteLength }
    }),
    createBufferSource: () => {
      const source: Source = {
        buffer: null, started: null, stopped: null, cut: false, onended: null, connect: () => undefined, disconnect: () => { source.cut = true },
        start: at => { source.started = at }, stop: at => { source.stopped = at ?? 'now' },
      }
      sources.push(source)
      return source
    },
    createGain: () => ({
      gain: { value: 1, cancelScheduledValues: () => undefined, setValueAtTime: () => undefined, linearRampToValueAtTime: (value: number, at: number) => { ramps.push([value, at]) } },
      connect: () => undefined, disconnect: () => undefined,
    }),
  }
  return { ctx: ctx as unknown as AudioContext, decode: ctx.decodeAudioData, sources, ramps, raw: ctx }
}

const file = (bytes = 8, ok = true) => ({ ok, status: ok ? 200 : 404, arrayBuffer: async () => new ArrayBuffer(bytes) }) as unknown as Response
const OUT = {} as AudioNode

/** 頼まれても、すぐには届かないファイル。arrive() で届く。signals = 読みに行った時に渡された、やめる合図。 */
function slowFiles() {
  const pending: (() => void)[] = []
  const signals: (AbortSignal | undefined)[] = []
  const fetchAudio = vi.fn((_src: string, signal?: AbortSignal) => new Promise<Response>(resolve => {
    signals.push(signal)
    pending.push(() => resolve(file()))
  }))
  return { fetchAudio, pending, signals, arrive: () => pending.splice(0).forEach(one => one()) }
}
/** 待っている処理を、先へ進める。 */
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve() }

afterEach(() => {
  voiceWith(null)
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('声を鳴らす', () => {
  it('読んで、解いて、鳴らす。同じファイルは読み直さない', async () => {
    const { ctx, sources } = quietContext()
    const fetchAudio = vi.fn(async () => file())
    const deck = new VoiceDeck(fetchAudio)
    expect(await deck.say(ctx, OUT, '/audio/tutorial/003.mp3')).toBe(true)
    expect(deck.speaking).toBe(true)
    expect(sources).toHaveLength(1)
    expect(sources[0].started).toBe(10)
    // 言い終わったら、鳴っていない。
    sources[0].onended?.()
    expect(deck.speaking).toBe(false)
    expect(await deck.say(ctx, OUT, '/audio/tutorial/003.mp3')).toBe(true)
    expect(fetchAudio).toHaveBeenCalledTimes(1)
  })

  it('次の声を頼むと、鳴っている声は短く消してから止まる', async () => {
    const { ctx, sources, ramps } = quietContext()
    const deck = new VoiceDeck(async () => file())
    await deck.say(ctx, OUT, 'a.mp3')
    await deck.say(ctx, OUT, 'b.mp3')
    expect(sources).toHaveLength(2)
    expect(ramps).toEqual([[0, 10 + VOICE_CUT_MS / 1000]])
    expect(sources[0].stopped).toBeGreaterThan(10)
    expect(sources[1].stopped).toBeNull()
    // 前の声が後から「鳴り終わった」と言ってきても、今の声は鳴っているまま。
    sources[0].onended?.()
    expect(deck.speaking).toBe(true)
  })

  it('読んでいる間に次を頼まれた声・止められた声は、鳴らさない', async () => {
    const { ctx, sources } = quietContext()
    const pending: (() => void)[] = []
    const deck = new VoiceDeck(() => new Promise(resolve => { pending.push(() => resolve(file())) }))
    const first = deck.say(ctx, OUT, 'a.mp3')
    const second = deck.say(ctx, OUT, 'b.mp3')
    await vi.waitFor(() => expect(pending).toHaveLength(2))
    pending.forEach(arrive => arrive())
    expect(await first).toBe(false)
    expect(await second).toBe(true)
    expect(sources).toHaveLength(1)

    const third = deck.say(ctx, OUT, 'c.mp3')
    await vi.waitFor(() => expect(pending).toHaveLength(3))
    deck.stop(ctx)
    pending[2]()
    expect(await third).toBe(false)
    expect(deck.speaking).toBe(false)
    expect(sources[0].stopped).not.toBeNull()
  })

  it('止めると、消している途中の声も含めて、音を出している声が全部止まる（すぐ切る時は、出口からも外す）', async () => {
    const { ctx, sources } = quietContext()
    const deck = new VoiceDeck(async () => file())
    await deck.say(ctx, OUT, 'a.mp3')
    await deck.say(ctx, OUT, 'b.mp3')
    // a は消している途中、b は話している。
    expect(deck.soundingCount).toBe(2)
    deck.stop(ctx, 0)
    expect(deck.speaking).toBe(false)
    expect(deck.soundingCount).toBe(0)
    expect(sources.map(source => [source.stopped, source.cut])).toEqual([['now', true], ['now', true]])
    // 止めた声が後から「鳴り終わった」と言ってきても、何も起きない。
    expect(sources.every(source => source.onended === null)).toBe(true)
  })

  it('言い終わった声は、音を出している声から外れる', async () => {
    const { ctx, sources } = quietContext()
    const deck = new VoiceDeck(async () => file())
    await deck.say(ctx, OUT, 'a.mp3')
    sources[0].onended?.()
    expect(deck.soundingCount).toBe(0)
    expect(sources[0].cut).toBe(true)
  })

  it('音の出口が止まっている時（消音・隠れたタブ）は、音を消す間を取らずに、すぐ切る（出口が動き出した時に、残りが鳴らない）', async () => {
    const { ctx, sources, ramps, raw } = quietContext()
    const deck = new VoiceDeck(async () => file())
    await deck.say(ctx, OUT, 'a.mp3')
    raw.state = 'suspended'
    deck.stop(ctx)
    expect(ramps).toEqual([])
    expect([sources[0].stopped, sources[0].cut]).toEqual(['now', true])
    expect(deck.soundingCount).toBe(0)
  })

  it('止めた後に、読み終わった声が遅れて鳴り出さない（先に読んでいた声も、これから鳴らす声も）', async () => {
    const { ctx, sources } = quietContext()
    const { fetchAudio, arrive } = slowFiles()
    const deck = new VoiceDeck(fetchAudio)
    deck.ready(ctx, 'next.mp3')
    const said = deck.say(ctx, OUT, 'now.mp3')
    await settle()
    expect(deck.loadingCount).toBe(2)
    deck.stop(ctx)
    arrive()
    expect(await said).toBe(false)
    await settle()
    expect(sources).toHaveLength(0)
    expect(deck.speaking).toBe(false)
    // 止めただけなら、読んだ声は覚えている（次に頼まれたら、読み直さずに鳴らす）。
    expect(deck.loadingCount).toBe(0)
    expect(await deck.say(ctx, OUT, 'next.mp3')).toBe(true)
    expect(fetchAudio).toHaveBeenCalledTimes(2)
  })

  it('読んでいる途中の声ごと止める（drop）と、通信をやめて、覚えた声も忘れる。後から届いても鳴らず、次に頼まれたら読み直す', async () => {
    const { ctx, sources } = quietContext()
    const { fetchAudio, arrive, signals } = slowFiles()
    const deck = new VoiceDeck(fetchAudio)
    deck.ready(ctx, 'next.mp3')
    const said = deck.say(ctx, OUT, 'now.mp3')
    await settle()
    expect(signals.map(signal => signal?.aborted)).toEqual([false, false])
    deck.stop(ctx, 0, true)
    expect(signals.map(signal => signal?.aborted)).toEqual([true, true])
    expect(deck.loadingCount).toBe(0)
    arrive()
    expect(await said).toBe(false)
    await settle()
    expect(sources).toHaveLength(0)
    // 忘れているので、読み直す（やめた読み込みを、使い回さない）。
    const again = deck.say(ctx, OUT, 'next.mp3')
    await settle()
    expect(fetchAudio).toHaveBeenCalledTimes(3)
    arrive()
    expect(await again).toBe(true)
    expect(sources).toHaveLength(1)
  })

  it.each([
    ['ファイルが無い（404）', async () => file(8, false)],
    ['通信の失敗', async () => { throw new TypeError('Failed to fetch') }],
    ['壊れたファイル', async () => file(0)],
  ])('%s 時は、鳴らさないだけで投げない。次に頼まれたら、読み直す', async (_name, broken) => {
    const { ctx, sources } = quietContext()
    const fetchAudio = vi.fn(broken as () => Promise<Response>)
    const deck = new VoiceDeck(fetchAudio)
    expect(await deck.say(ctx, OUT, 'a.mp3')).toBe(false)
    expect(deck.speaking).toBe(false)
    expect(sources).toHaveLength(0)
    fetchAudio.mockImplementation(async () => file())
    expect(await deck.say(ctx, OUT, 'a.mp3')).toBe(true)
    expect(fetchAudio).toHaveBeenCalledTimes(2)
  })

  it('先に読んでおいた声は、鳴らす時に読み直さない。先読みでは鳴らず、読めなくても何も起きない', async () => {
    const { ctx, sources } = quietContext()
    const fetchAudio = vi.fn(async (src: string) => file(8, !src.includes('missing')))
    const deck = new VoiceDeck(fetchAudio)
    deck.ready(ctx, 'next.mp3')
    deck.ready(ctx, 'missing.mp3')
    await vi.waitFor(() => expect(fetchAudio).toHaveBeenCalledTimes(2))
    expect(sources).toHaveLength(0)
    expect(deck.speaking).toBe(false)
    expect(await deck.say(ctx, OUT, 'next.mp3')).toBe(true)
    expect(fetchAudio).toHaveBeenCalledTimes(2)
    // 先読みは、鳴っている声を止めない。
    deck.ready(ctx, 'after.mp3')
    expect(deck.speaking).toBe(true)
  })

  it('解いた声を覚えておくのは 4 件まで（古い物から忘れる）', async () => {
    const { ctx } = quietContext()
    const fetchAudio = vi.fn(async () => file())
    const deck = new VoiceDeck(fetchAudio)
    for (const name of ['1', '2', '3', '4', '5']) await deck.load(ctx, name)
    expect(fetchAudio).toHaveBeenCalledTimes(5)
    await deck.load(ctx, '5')
    await deck.load(ctx, '2')
    expect(fetchAudio).toHaveBeenCalledTimes(5)
    // いちばん古い 1 は、忘れている。
    await deck.load(ctx, '1')
    expect(fetchAudio).toHaveBeenCalledTimes(6)
  })
})

describe('声を鳴らす口', () => {
  it('置いていない間は、何もしない（投げない）', async () => {
    expect(await sayVoice('a.mp3')).toBe(false)
    expect(() => hushVoice()).not.toThrow()
    expect(() => readyVoice('a.mp3')).not.toThrow()
  })

  it('置いた口に、頼みがそのまま届く', async () => {
    const port = { playVoice: vi.fn(async () => true), stopVoice: vi.fn(), preloadVoice: vi.fn() }
    voiceWith(port)
    expect(await sayVoice('a.mp3')).toBe(true)
    hushVoice(300)
    readyVoice('b.mp3')
    expect(port.preloadVoice).toHaveBeenCalledWith('b.mp3')
    expect(port.playVoice).toHaveBeenCalledWith({ src: 'a.mp3' })
    expect(port.stopVoice).toHaveBeenCalledWith(300)
  })

  it('画面を離れた時は、すぐ止めて、読んでいる途中の声もやめる', () => {
    const port = { playVoice: vi.fn(async () => true), stopVoice: vi.fn(), preloadVoice: vi.fn() }
    voiceWith(port)
    leaveVoice()
    expect(port.stopVoice).toHaveBeenCalledWith(0, true)
  })
})

describe('配る版（本番ビルド）', () => {
  it('開発版（テストも）では、声を入れてある', () => {
    expect(VOICE_BUILT_IN).toBe(true)
  })

  it('声を入れていないので、鳴らす口を置いても、鳴らさない・読まない・止めにも行かない', async () => {
    vi.stubEnv('DEV', false)
    vi.resetModules()
    const shipped = await import('./voice')
    expect(shipped.VOICE_BUILT_IN).toBe(false)
    const port = { playVoice: vi.fn(async () => true), stopVoice: vi.fn(), preloadVoice: vi.fn() }
    shipped.voiceWith(port)
    expect(await shipped.sayVoice('/audio/tutorial/003.mp3')).toBe(false)
    shipped.readyVoice('/audio/tutorial/004.mp3')
    shipped.hushVoice()
    shipped.leaveVoice()
    expect(port.playVoice).not.toHaveBeenCalled()
    expect(port.preloadVoice).not.toHaveBeenCalled()
    expect(port.stopVoice).not.toHaveBeenCalled()
  })
})
