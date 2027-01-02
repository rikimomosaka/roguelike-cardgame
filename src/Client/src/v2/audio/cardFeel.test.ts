// 手札の札を触った時の音の決まり（いつ鳴らすか・間引き・高さと大きさ）。
import { describe, expect, it, vi } from 'vitest'
import type { AudioSettingsDto } from '../../api/types'
import { CARD_FEEL, CardFeel, seatSide, touchVolume, type CardFeelSound } from './cardFeel'
import { CUE_LEVEL, kvCue, playCue, type KvCue } from './cues'
import { PixelAudioEngine } from './pixelAudio'
import { RATE, grainSample } from './samples'
import type { Synth } from './synth'

/** 自分で進める時計と、それで動く決まり。 */
function feelAt(start = 1000) {
  const clock = { now: start }
  const feel = new CardFeel(() => clock.now)
  return { feel, clock, pass: (ms: number) => { clock.now += ms } }
}
/** 手札 5 枚の、左から index 枚目。 */
const seat = (index: number, count = 5) => ({ index, count })
const REST = CARD_FEEL.restMs + 60

describe('札に触れる', () => {
  it('カーソルが札に乗ると、触れる音が鳴る。同じ札に留まっている間は、鳴り直さない', () => {
    const { feel, pass } = feelAt()
    expect(feel.touch('a', seat(2))).toEqual({ cue: 'cardTouch', volume: 1, pan: 0, lift: 0 })
    for (let i = 0; i < 5; i++) {
      pass(400)
      expect(feel.touch('a', seat(2))).toBeNull()
    }
    // 隣の札へ移れば、鳴る。
    expect(feel.touch('b', seat(3))?.cue).toBe('cardTouch')
  })

  it('いちばん短い間隔より速くなぞった分は、間引く（音が重ならない）。鳴った音どうしは、必ずその間隔だけ空いている', () => {
    const { feel, clock, pass } = feelAt()
    const rung: number[] = []
    // 10 枚の上を、1 枚 20 ミリ秒で横切る。
    for (let index = 0; index < 10; index++) {
      if (feel.touch(`c${index}`, seat(index, 10))) rung.push(clock.now)
      pass(20)
    }
    expect(rung.length).toBeGreaterThan(1)
    expect(rung.length).toBeLessThanOrEqual(Math.ceil(200 / CARD_FEEL.touchGapMs))
    rung.slice(1).forEach((at, i) => expect(at - rung[i]).toBeGreaterThanOrEqual(CARD_FEEL.touchGapMs))
    // 間引かれた札の上で止まっても、後から鳴り出さない（もう乗っている）。
    expect(feel.touch('c9', seat(9, 10))).toBeNull()
  })

  it('続けて鳴るほど小さい。大きさは 1 を超えない', () => {
    expect(touchVolume(CARD_FEEL.touchGapMs)).toBe(CARD_FEEL.sweepVolume)
    expect(touchVolume(CARD_FEEL.restMs)).toBe(1)
    expect(touchVolume(60_000)).toBe(1)
    const { feel, pass } = feelAt()
    expect(feel.touch('a', seat(0))?.volume).toBe(1)
    pass(CARD_FEEL.touchGapMs)
    expect(feel.touch('b', seat(1))?.volume).toBe(CARD_FEEL.sweepVolume)
    pass(REST)
    expect(feel.touch('c', seat(2))?.volume).toBe(1)
  })

  it('離れた札へすぐ戻った時は鳴らさない（境目でカーソルが揺れた時）。間を置いて戻れば鳴る', () => {
    const { feel, pass } = feelAt()
    expect(feel.touch('a', seat(1))).not.toBeNull()
    feel.leave('a')
    pass(CARD_FEEL.returnMs - 10)
    expect(feel.touch('a', seat(1))).toBeNull()
    feel.leave('a')
    pass(CARD_FEEL.returnMs + REST)
    expect(feel.touch('a', seat(1))).not.toBeNull()
  })

  it('高さと左右は、札の席で決まる（左の札ほど低く、右の札ほど高い）。乱数は使わず、同じ触り方なら同じ音', () => {
    expect([0, 1, 2, 3, 4].map(index => seatSide(seat(index)))).toEqual([-1, -0.5, 0, 0.5, 1])
    expect([seatSide(seat(0, 1)), seatSide(seat(-1, 4))]).toEqual([0, 0])
    const sweep = () => {
      const { feel, pass } = feelAt()
      return [0, 1, 2, 3, 4, 3, 2].map(index => {
        const made = feel.touch(`c${index}`, seat(index))!
        pass(REST)
        return made
      })
    }
    const first = sweep()
    const random = vi.spyOn(Math, 'random')
    expect(sweep()).toEqual(first)
    expect(random).not.toHaveBeenCalled()
    random.mockRestore()
    // 左から右へ: 高さも左右も、上がっていく。幅は決めた中に収まる。
    const up = first.slice(0, 5)
    up.slice(1).forEach((made, i) => {
      expect(made.lift).toBeGreaterThan(up[i].lift)
      expect(made.pan).toBeGreaterThan(up[i].pan)
    })
    const most = Math.max(...CARD_FEEL.wobble.map(Math.abs))
    for (const { lift, pan, volume } of first) {
      expect(Math.abs(lift)).toBeLessThanOrEqual(CARD_FEEL.spanLift + most)
      expect(Math.abs(pan)).toBeLessThanOrEqual(CARD_FEEL.spanPan)
      expect(volume).toBeLessThanOrEqual(1)
    }
  })

  it('同じ札を続けて触っても、同じ高さが並ばない（順に少しずつずらす）', () => {
    const { feel, pass } = feelAt()
    const lifts = Array.from({ length: CARD_FEEL.wobble.length }, () => {
      const made = feel.touch('a', seat(2))!
      feel.leave('a')
      pass(CARD_FEEL.returnMs + REST)
      return made.lift
    })
    expect(lifts).toEqual([...CARD_FEEL.wobble])
    lifts.slice(1).forEach((lift, i) => expect(lift).not.toBe(lifts[i]))
  })
})

describe('札を持ち上げる・戻す・使う', () => {
  it('指で立てた・つかんだ時は、触れる音とは別の、持ち上げる音。使う音（cardPlay）は、ここからは鳴らさない', () => {
    const { feel, pass } = feelAt()
    const stood = feel.stand('a', seat(0))
    expect(stood).toMatchObject({ cue: 'cardPick', volume: 1 })
    pass(REST)
    const grabbed = feel.grab('b', seat(4))
    expect(grabbed).toMatchObject({ cue: 'cardPick', volume: 1 })
    // 席の場所で、高さが変わる（幅は、触れる音の半分）。
    expect(stood!.lift).toBeLessThan(grabbed!.lift)
    expect(Math.abs(stood!.lift)).toBeLessThanOrEqual(CARD_FEEL.spanLift / 2 + 0.45)
    pass(REST)
    const all: (CardFeelSound | null)[] = [stood, grabbed, feel.release('used'), feel.release('gone'), feel.turn(), feel.touch('c', seat(1))]
    expect(all.map(made => made?.cue)).not.toContain('cardPlay')
    expect(Object.keys(CUE_LEVEL)).toEqual(expect.arrayContaining(['cardPlay', 'cardTouch', 'cardPick', 'cardDown']))
  })

  it('つかんでいる間は、ほかの札の上を通っても鳴らさない。使わずに離すと、戻す音', () => {
    const { feel, pass } = feelAt()
    expect(feel.grab('a', seat(0))?.cue).toBe('cardPick')
    pass(REST)
    expect(feel.touch('b', seat(1))).toBeNull()
    pass(REST)
    expect(feel.touch('c', seat(2))).toBeNull()
    expect(feel.release('back')).toEqual({ cue: 'cardDown', volume: 1, pan: 0, lift: 0 })
    // 離した後は、また鳴る（今乗っている札は、鳴らし直さない）。
    pass(REST)
    expect(feel.touch('c', seat(2))).toBeNull()
    expect(feel.touch('b', seat(1))?.cue).toBe('cardTouch')
  })

  it('長押しで立てた後につかんでも、持ち上げる音は 2 度鳴らさない', () => {
    const { feel, pass } = feelAt()
    expect(feel.stand('a', seat(2))?.cue).toBe('cardPick')
    pass(REST)
    expect(feel.grab('a', seat(2), true)).toBeNull()
    // つかんでいることには、なっている。
    pass(REST)
    expect(feel.touch('b', seat(3))).toBeNull()
    expect(feel.release('back')?.cue).toBe('cardDown')
  })

  it('使った直後・持ち上げた直後は、触れる音を鳴らさない（使う音とコンボの音に重ねない）', () => {
    const { feel, pass } = feelAt()
    expect(feel.release('used')).toBeNull()
    pass(CARD_FEEL.usedQuietMs - 10)
    expect(feel.touch('b', seat(1))).toBeNull()
    pass(REST)
    expect(feel.touch('c', seat(2))?.cue).toBe('cardTouch')

    feel.stand('d', seat(3))
    pass(CARD_FEEL.quietMs - 10)
    expect(feel.touch('e', seat(4))).toBeNull()
    // 札がもう無い時は、何も鳴らさない。
    pass(REST)
    feel.grab('f', seat(0))
    expect(feel.release('gone')).toBeNull()
  })

  it('同じ音を続けて頼まれても、重ねない。めくる音は小さく鳴らす', () => {
    const { feel, pass } = feelAt()
    expect(feel.turn()).toEqual({ cue: 'flip', volume: CARD_FEEL.turnVolume, pan: 0, lift: 0 })
    expect(feel.turn()).toBeNull()
    expect(feel.stand('a', seat(0))).not.toBeNull()
    pass(CARD_FEEL.actGapMs - 10)
    expect(feel.stand('b', seat(1))).toBeNull()
    pass(CARD_FEEL.actGapMs)
    expect(feel.stand('c', seat(2))).not.toBeNull()
  })
})

describe('札の音の作り', () => {
  /** 紙の札の音（使う・触れる・持ち上げる・戻す・引く）。 */
  const PAPER: KvCue[] = ['cardPlay', 'cardTouch', 'cardPick', 'cardDown', 'draw']
  /** name = 太鼓・楽器・雑音の種類。q = 雑音の帯の狭さ。 */
  type Part = { kind: 'noise' | 'chip' | 'drum' | 'note'; name?: string; q?: number; from: number; end: number }
  /** その音が、楽器に頼んだ物（雑音・矩形波・太鼓・楽器の音）。 */
  const parts = (cue: KvCue, lift = 0) => {
    const made: Part[] = []
    const synth = {
      noise: (_out: unknown, t: number, { grain = 'air', q = 0.9, from, dur }: { grain?: string; q?: number; from: number; dur: number }) => { made.push({ kind: 'noise', name: grain, q, from, end: t + dur }) },
      chip: (_out: unknown, t: number, { from, dur }: { from: number; dur: number }) => { made.push({ kind: 'chip', from, end: t + dur }) },
      drum: (_out: unknown, name: string, t: number, _vel: number, pitch = 1) => { made.push({ kind: 'drum', name, from: pitch, end: t + 0.12 }) },
      note: (_out: unknown, name: string, t: number, seconds: number) => { made.push({ kind: 'note', name, from: 0, end: t + seconds }) },
    } as unknown as Synth
    playCue(synth, {} as AudioNode, 0, cue, lift)
    return made
  }

  it('短く乾いた音だけで作る: 雑音が芯で、楽器の音（音程のある伸びる音）を重ねず、0.25 秒までに鳴り終わる。乱数も使わない', () => {
    const random = vi.spyOn(Math, 'random')
    for (const cue of PAPER) {
      const made = parts(cue)
      expect(made.some(({ kind }) => kind === 'noise'), cue).toBe(true)
      expect(made.filter(({ kind }) => kind === 'note'), cue).toEqual([])
      // 太鼓は、木を打つ短い音だけ（札の芯）。
      expect(made.filter(({ kind }) => kind === 'drum').every(({ name }) => name === 'wood'), cue).toBe(true)
      expect(Math.max(...made.map(({ end }) => end)), cue).toBeLessThanOrEqual(0.25)
    }
    expect(random).not.toHaveBeenCalled()
    random.mockRestore()
  })

  it('触れる音・持ち上げる音は、紙が擦れる雑音だけ。音程に聞こえる物（木の芯・矩形波・粗い雑音・狭い帯）を混ぜない', () => {
    for (const cue of ['cardTouch', 'cardPick'] as const) {
      const made = parts(cue)
      expect(made.every(({ kind }) => kind === 'noise'), cue).toBe(true)
      expect(made.some(({ name }) => name === 'crunch'), cue).toBe(false)
      // 擦る音は 2 回（シャ・カ）。
      expect(made.filter(({ name }) => name === 'paper'), cue).toHaveLength(2)
      expect(Math.max(...made.map(({ q }) => q ?? 0)), cue).toBeLessThan(1)
    }
  })

  it('紙の雑音は、強い所と弱い所がふぞろいに並ぶ（のっぺりした風の音にしない）。大きさは、ふつうの雑音と同じで、いつも同じ波になる', () => {
    const size = (data: Float32Array) => Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length)
    /** 2 ミリ秒ごとの大きさの、ばらつき（平均との比）。 */
    const uneven = (data: Float32Array) => {
      const span = RATE * 0.002
      const sizes = Array.from({ length: Math.floor(data.length / span) }, (_, i) => size(data.subarray(i * span, (i + 1) * span)))
      const mean = sizes.reduce((sum, value) => sum + value, 0) / sizes.length
      return Math.sqrt(sizes.reduce((sum, value) => sum + (value - mean) ** 2, 0) / sizes.length) / mean
    }
    const [paper, air] = [grainSample('paper').data, grainSample('air').data]
    expect(size(paper)).toBeCloseTo(size(air), 1)
    expect(uneven(paper)).toBeGreaterThan(uneven(air) * 2)
    expect(grainSample('paper').data).toEqual(paper)
  })

  it('触れる音・持ち上げる音は、lift で高さが変わる（12 半音で、雑音の通る高さが倍）。置く音・使う音は変わらない', () => {
    for (const cue of ['cardTouch', 'cardPick'] as const) {
      const [low, high] = [parts(cue, 0), parts(cue, 12)]
      expect(high[0].from, cue).toBeCloseTo(low[0].from * 2)
      expect(parts(cue, 3)[0].from, cue).toBeGreaterThan(low[0].from)
      expect(parts(cue, -3)[0].from, cue).toBeLessThan(low[0].from)
    }
    for (const cue of ['cardDown', 'cardPlay'] as const) expect(parts(cue, 5), cue).toEqual(parts(cue, 0))
  })

  it('触れる音の芯（雑音）は、いちばん短い間隔より先に鳴り終わる（続けて鳴っても、芯どうしは重ならない）', () => {
    expect(Math.max(...parts('cardTouch', -3).filter(({ kind }) => kind !== 'drum').map(({ end }) => end)) * 1000).toBeLessThan(CARD_FEEL.touchGapMs)
  })
})

describe('音の設定に従う', () => {
  const ON = { master: 80, bgm: 70, se: 80, voice: 0 } as AudioSettingsDto
  /** 決まりが返した音を、いつもの効果音の入口（playSe）へ渡す。 */
  const ring = (audio: PixelAudioEngine, made: CardFeelSound | null) =>
    audio.playSe(kvCue(made!.cue, { volume: made!.volume, pan: made!.pan, detuneCents: made!.lift * 100 }))

  it.each([
    ['音がオフ（全体の音量が 0）', { master: 0 }],
    ['効果音の音量が 0', { bgm: 0, se: 0 }],
  ])('%s の間は、触っても何も作らない（AudioContext を作らない）', async (_name, settings) => {
    const createContext = vi.fn(() => null)
    const audio = new PixelAudioEngine({ createContext })
    audio.setSettings({ ...ON, ...settings })
    await audio.unlock()
    const { feel } = feelAt()
    const made = [feel.touch('a', seat(0)), feel.stand('b', seat(1)), feel.release('back'), feel.turn()]
    expect(made.map(sound => sound?.cue)).toEqual(['cardTouch', 'cardPick', 'cardDown', 'flip'])
    for (const sound of made) expect(await ring(audio, sound)).toBe(false)
    expect(createContext).not.toHaveBeenCalled()
  })

  it('最初の操作の前は、鳴らさない', async () => {
    const createContext = vi.fn(() => null)
    const audio = new PixelAudioEngine({ createContext })
    audio.setSettings(ON)
    expect(await ring(audio, feelAt().feel.touch('a', seat(0)))).toBe(false)
    expect(createContext).not.toHaveBeenCalled()
  })
})
