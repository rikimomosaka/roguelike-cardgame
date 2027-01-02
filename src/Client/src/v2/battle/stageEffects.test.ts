// 演出の置き場所: 体の後ろ・体の手前・いちばん手前の 3 枚の、どれに打つか。レリックの光が、顔と体力を通らないか。
import { describe, expect, it, vi } from 'vitest'
import type { PixelFx } from '../fx/pixelFx'
import { themeOf } from '../ui/heroThemes'
import type { LiveBeat } from './director'
import type { HudPart } from './heroSigns'
import type { Place } from './places'
import type { FloatSpec } from './playback'
import { createStageFx } from './stageEffects'
import { state } from './testBattle'

type Call = { layer: string; name: string; args: unknown[] }

const hero: Place = { x: 300, ground: 468, headX: 300, headY: 318, topY: 318, bodyX: 300, centerY: 376, bodyWidth: 110, tag: 1, room: 200, overRoom: 200 }
const foe: Place = { ...hero, x: 905, headX: 905, bodyX: 905 }
const pal: Place = { ...hero, x: 160, headX: 160, bodyX: 160 }

/** 操作の道具の場所（左上と大きさ）。 */
const HUD: Record<HudPart, { left: number; top: number; width: number; height: number }> = {
  gauge: { left: 110, top: 690, width: 150, height: 14 }, ultimate: { left: 104, top: 624, width: 162, height: 40 }, vessel: { left: 12, top: 580, width: 80, height: 80 },
}
const middleOf = (part: HudPart) => ({ x: HUD[part].left + HUD[part].width / 2, y: HUD[part].top + HUD[part].height / 2 })

function stage(motion: 'full' | 'reduced' | 'off' = 'full', heroId = 'default') {
  const calls: Call[] = []
  const layer = (name: string) => new Proxy({}, {
    get: (_, key) => (...args: unknown[]) => { calls.push({ layer: name, name: String(key), args }) },
  }) as PixelFx
  const layers = { behind: layer('behind'), near: layer('near'), front: layer('front') }
  const glow = vi.fn()
  const fx = createStageFx({
    layers: () => layers, placeOf: id => id === 'hero' ? hero : id === 'pal' ? pal : id.startsWith('e') ? foe : undefined, motion, shake: vi.fn(),
    theme: () => themeOf(heroId), mine: () => true, wake: () => ({ x: 310, y: 23 }), hud: part => ({ ...HUD[part], glow }),
  })
  return { fx, calls, glow, names: (of: string) => calls.filter(call => call.layer === of).map(call => call.name) }
}

const beat = (floats: FloatSpec[], over: Partial<LiveBeat> = {}): LiveBeat => ({
  id: 1, kind: 'effect', ms: 300, contactMs: 0, realMs: 300, realContactMs: 220, landed: true, hits: [], changes: [], floats, startCues: [], cues: [], ...over,
})
const tone = (value: FloatSpec['tone']): FloatSpec => ({ actorId: 'hero', tone: value, text: '+1' })

describe('演出の置き場所', () => {
  it('回復・強化・弱体・ブロックの光は、体の後ろに出す（顔が隠れない）', () => {
    for (const value of ['heal', 'buff', 'debuff', 'block', 'trait', 'attack'] as const) {
      const { fx, names } = stage()
      fx.beat(beat([tone(value)]), 'contact', state())
      expect(names('behind').length, value).toBeGreaterThan(0)
      expect(names('near'), value).toEqual([])
      expect(names('front'), value).toEqual([])
    }
  })

  it('斬撃と着弾は、体の手前に出す', () => {
    const { fx, names } = stage()
    fx.beat(beat([], { kind: 'attack', casterId: 'hero', hits: [{ actorId: 'e1', damage: 6, blocked: 0 } as LiveBeat['hits'][number]] }), 'contact', state())
    expect(names('near')).toContain('slash')
    expect(names('front')).toEqual([])
  })

  describe('ジャストガード', () => {
    const blow = (actorId: string, just: boolean) => beat([], { kind: 'attack', casterId: actorId === 'hero' ? 'e1' : 'hero', hits: [{ actorId, damage: 0, blocked: 8, ...(just ? { just } : {}) }] })
    const shown = (motion: 'full' | 'reduced' | 'off', actorId: string, just: boolean) => {
      const made = stage(motion)
      made.fx.beat(blow(actorId, just), 'contact', state())
      return made
    }
    const toneOf = (call: Call) => (call.args[1] as { tone?: string } | undefined)?.tone

    it.each(['hero', 'e1'])('%s が決めると、金の結界・立った光の輪・足元の輪が出る。ふつうに防いだ時は、青い結界だけ', actorId => {
      const just = shown('full', actorId, true)
      expect(just.calls.filter(call => call.name === 'shield').map(toneOf)).toEqual(['gold'])
      const upright = just.calls.filter(call => call.layer === 'near' && call.name === 'ring')
      expect(upright.map(call => (call.args[1] as { flat: number }).flat)).toEqual([1, 1])
      // 足元の輪は、体の後ろ。決めた人の所に出る。
      const feet = just.calls.filter(call => call.layer === 'behind' && call.name === 'ring')
      expect(feet.length).toBeGreaterThan(0)
      expect(feet.every(call => (call.args[0] as { x: number }).x === (actorId === 'hero' ? hero : foe).bodyX)).toBe(true)
      expect(just.names('front')).toEqual([])

      const plain = shown('full', actorId, false)
      expect(plain.calls.filter(call => call.name === 'shield').map(toneOf)).toEqual(['crystal'])
      expect(plain.calls.some(call => call.name === 'ring')).toBe(false)
    })

    it('動きを控えめにしている時は、金と銀の二重の輪（ふつうの当たりは、赤い輪 1 つ）。なしの時は、何も出さない', () => {
      expect(shown('reduced', 'hero', true).calls.map(call => [call.layer, call.name, toneOf(call)])).toEqual([['behind', 'ring', 'gold'], ['behind', 'ring', 'silver']])
      expect(shown('reduced', 'hero', false).calls.map(call => [call.layer, call.name, toneOf(call)])).toEqual([['behind', 'ring', 'ruby']])
      expect(shown('off', 'hero', true).calls).toEqual([])
    })
  })

  it('レリックの光は、顔も体力も通らずに頭の上へ着く。いちばん手前の canvas は使わない', () => {
    const { fx, calls, names } = stage()
    fx.relics!(['lantern'], beat([tone('buff')], { relics: ['lantern'] }))
    const comet = calls.find(call => call.name === 'comet')!
    expect(comet.layer).toBe('near')
    expect((comet.args[1] as { y: number }).y).toBeLessThan(hero.headY)
    expect(names('front')).toEqual([])
  })

  it('除外されて崩れる札は、操作の道具より手前に出す', () => {
    const { fx, names } = stage()
    fx.burn({ x: 640, y: 300, r: 0, s: 1 })
    expect(names('front')).toEqual(['marks'])
  })

  it('カースが除外されると、鎖が切れて、かけらがゲージへ飛ぶ。ほかの特性では飛ばない', () => {
    const { fx, calls } = stage()
    fx.beat(beat([tone('trait')], { trait: 'severing_scythe', casterId: 'hero' }), 'contact', state())
    expect(calls.map(call => `${call.layer}.${call.name}`)).toEqual(expect.arrayContaining(['near.chain', 'front.stream']))
    expect(calls.find(call => call.name === 'stream')!.args[1]).toEqual(middleOf('gauge'))
    const other = stage()
    other.fx.beat(beat([tone('trait')], { trait: 'cheer', casterId: 'hero' }), 'contact', state())
    expect(other.names('near')).not.toContain('chain')
    expect(other.names('front')).toEqual([])
    // 表に無い特性は、その人の印が体の後ろから舞う。
    expect(other.names('behind')).toEqual(['ring', 'marks'])
  })

  it('リリスの光は、HP を減らした敵から、回復した味方 1 人ずつへ分かれて飛ぶ。着く瞬間に回復する', () => {
    const { fx, calls } = stage()
    const heal = beat([tone('heal'), { actorId: 'pal', tone: 'heal', text: '+2' }], { drain: ['e1'], contactMs: 170 })
    fx.beat(heal, 'start', state())
    const streams = calls.filter(call => call.name === 'stream')
    expect(streams.map(call => (call.args[0] as { x: number }).x)).toEqual([foe.bodyX, foe.bodyX])
    expect(new Set(streams.map(call => (call.args[1] as { x: number }).x))).toEqual(new Set([hero.headX, pal.headX]))
    expect(streams.every(call => (call.args[2] as { life: number }).life <= heal.realContactMs)).toBe(true)
  })

  it('静は内側へ集まり、動は外側へ広がる', () => {
    const rings = (phase: 'calm' | 'motion') => {
      const { fx, calls } = stage()
      fx.beat(beat([], { changes: [{ kind: 'phase', actorId: 'hero', phase }] }), 'contact', state())
      return calls.filter(call => call.name === 'ring').map(call => call.args[1] as { from: number; radius: number })
    }
    expect(rings('calm').length).toBeGreaterThan(1)
    expect(rings('calm').every(ring => ring.from > ring.radius)).toBe(true)
    expect(rings('motion').every(ring => ring.from < ring.radius)).toBe(true)
  })

  it('奥義が使えるようになると、ゲージから奥義のボタンへ印が走り、ボタンが光る。控えめの時は光るだけ、なしの時は何もしない', () => {
    const full = stage()
    full.fx.charged!()
    expect(full.calls.find(call => call.name === 'stream')!.args[1]).toEqual(middleOf('ultimate'))
    expect(full.glow).toHaveBeenCalledTimes(1)
    const calm = stage('reduced')
    calm.fx.charged!()
    expect(calm.calls).toEqual([])
    expect(calm.glow).toHaveBeenCalledTimes(1)
    const off = stage('off')
    off.fx.charged!()
    expect(off.calls).toEqual([])
    expect(off.glow).not.toHaveBeenCalled()
  })

  it('調合できると、薬瓶の器を持つ主人公だけ、器から泡が上がる', () => {
    const arle = stage('full', 'tactician_arle')
    arle.fx.mixed!()
    expect(arle.names('front')).toContain('bubbles')
    const sera = stage()
    sera.fx.mixed!()
    expect(sera.calls).toEqual([])
  })

  it('演出を省略したら、3 枚とも消す', () => {
    const { fx, names } = stage()
    fx.stop!()
    expect([names('behind'), names('near'), names('front')]).toEqual([['clear'], ['clear'], ['clear']])
  })

  it('動きを控えめにしている時の輪は、体の後ろ', () => {
    const { fx, names } = stage('reduced')
    fx.beat(beat([tone('buff')]), 'contact', state())
    expect(names('behind')).toEqual(['ring'])
    expect(names('near')).toEqual([])
  })
})
