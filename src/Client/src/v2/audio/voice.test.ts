// 録った声を鳴らす所（1 度に 1 つ・読めなくても投げない・覚えておくのは少しだけ）。
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VOICE_CUT_MS, VoiceDeck, hushVoice, readyVoice, sayVoice, voiceWith } from './voice'

type Source = { buffer: unknown; started: number | null; stopped: number | null; onended: (() => void) | null; connect: () => void; disconnect: () => void; start: (at: number) => void; stop: (at: number) => void }

/** 音の出ない AudioContext。鳴らし始めた声・止めた声を覚える。 */
function quietContext() {
  const sources: Source[] = []
  const ramps: [number, number][] = []
  const ctx = {
    currentTime: 10,
    decodeAudioData: vi.fn(async (data: ArrayBuffer) => {
      if (data.byteLength === 0) throw new Error('壊れたファイル')
      return { duration: 2, bytes: data.byteLength }
    }),
    createBufferSource: () => {
      const source: Source = {
        buffer: null, started: null, stopped: null, onended: null, connect: () => undefined, disconnect: () => undefined,
        start: at => { source.started = at }, stop: at => { source.stopped = at },
      }
      sources.push(source)
      return source
    },
    createGain: () => ({
      gain: { value: 1, cancelScheduledValues: () => undefined, setValueAtTime: () => undefined, linearRampToValueAtTime: (value: number, at: number) => { ramps.push([value, at]) } },
      connect: () => undefined, disconnect: () => undefined,
    }),
  }
  return { ctx: ctx as unknown as AudioContext, decode: ctx.decodeAudioData, sources, ramps }
}

const file = (bytes = 8, ok = true) => ({ ok, status: ok ? 200 : 404, arrayBuffer: async () => new ArrayBuffer(bytes) }) as unknown as Response
const OUT = {} as AudioNode

afterEach(() => voiceWith(null))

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
    deck.hush(ctx)
    pending[2]()
    expect(await third).toBe(false)
    expect(deck.speaking).toBe(false)
    expect(sources[0].stopped).not.toBeNull()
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
})
