// 報酬の見せ方の並び: カードパックを開けてめくる拍、槌を打つ拍、イベントで増えた物の見つけ方、1 度見せた演出の覚え。
import { describe, expect, it } from 'vitest'
import type { PackItem, RunStateDto } from '../../api/types'
import { HAMMER_HIT, hammerTurn } from '../fx/hammerPaint'
import type { Luck } from '../fx/luck'
import { forgeBeats, LAST_SWING_MS, SWING_MS } from './forgeBeats'
import { inferGains } from './gains'
import type { RevealBeat, SummonRevealStep } from '../../screens/summonReveal'
import { dealBeats, EDGE_MS, holdMs, OMEN_ODDS, omenOf, RISE_MS, TEAR_MS, TURN_MS, type Omen } from './packShow'
import { revealTiming } from './promotionBeats'
import { markShow, seenShow } from './seen'
import { steady, steadyPick } from './steady'

const OMENS: readonly Omen[] = ['plain', 'aura', 'burst']

describe('カードパックを開ける拍', () => {
  it('何枚でも、裂け始めてから配り終わるまでは 0.5〜0.8 秒。最後の札が席に着いてから終わる', () => {
    for (const count of [1, 2, 3, 4, 5]) {
      const { step, end } = dealBeats(count, 'full')
      expect(end).toBeGreaterThanOrEqual(step * (count - 1) + RISE_MS)
      expect(TEAR_MS + end).toBeGreaterThanOrEqual(500)
      expect(TEAR_MS + end).toBeLessThanOrEqual(800)
    }
  })

  it('ふつうの札とレアは、止まらずにめくれる。よい札ほど長く止まるが、めくり終わるまで 1 秒を超えない', () => {
    for (const luck of [0, 1, 2] as const) expect(holdMs(luck, 'plain', 'full')).toBe(0)
    for (const omen of OMENS) {
      for (const luck of [2, 3] as const) expect(EDGE_MS + holdMs(luck, omen, 'full') + (TURN_MS - EDGE_MS)).toBeLessThanOrEqual(1000)
    }
    expect(holdMs(3, 'aura', 'full')).toBeGreaterThan(holdMs(2, 'burst', 'full'))
    expect(holdMs(2, 'burst', 'full')).toBeGreaterThan(holdMs(2, 'aura', 'full'))
  })

  it('動きが「控えめ」「なし」なら、止まってじらさない', () => {
    for (const motion of ['reduced', 'off'] as const) {
      for (const omen of OMENS) expect(holdMs(3, omen, motion)).toBe(0)
      expect(dealBeats(4, motion).end).toBeLessThanOrEqual(160)
    }
  })
})

describe('サモンカードをめくる拍', () => {
  const step = (kind: 'source' | 'rarity' | 'cost' | 'bonus', luck: Luck) => ({ kind, luck }) as unknown as SummonRevealStep
  const plain = (kind: Parameters<typeof step>[0], luck: Luck, row: number): RevealBeat => ({ row, step: step(kind, luck), promotion: false })
  const promoted = (kind: Parameters<typeof step>[0], luck: Luck, row: number): RevealBeat => ({ row, step: step(kind, luck), promotion: true })
  const total = (beats: readonly RevealBeat[], motion: 'full' | 'reduced' | 'off') => Math.round(beats.reduce((sum, _, index) => {
    const { hold, still, cue, spin } = revealTiming(beats, index, motion)
    return sum + hold + still + cue + spin
  }, 0))
  // 弱い敵から、エピック・コスト 1 → 0・追加効果 1 つ。昇格では、レア・コスト 1・追加効果なしを先に見せる。
  const straight = [plain('source', 0, 0), plain('rarity', 2, 1), plain('cost', 1, 2), plain('bonus', 1, 3)]
  const raised = [plain('source', 0, 0), plain('rarity', 1, 1), plain('cost', 0, 2), plain('bonus', 0, 3), promoted('rarity', 2, 1), promoted('cost', 1, 2), promoted('bonus', 1, 3)]

  it('昇格しない時の長さは変えず、昇格は 5.6 秒までで決まる', () => {
    expect(total(straight, 'full')).toBe(4492)
    expect(total(raised, 'full')).toBe(5580)
  })

  it('静まりと合図は、最初に昇格する項目の前だけ', () => {
    expect(raised.map((_, index) => revealTiming(raised, index, 'full').still)).toEqual([0, 0, 0, 0, 180, 0, 0])
    expect(raised.map((_, index) => revealTiming(raised, index, 'full').cue)).toEqual([0, 0, 0, 0, 420, 0, 0])
    expect(straight.every((_, index) => { const { still, cue } = revealTiming(straight, index, 'full'); return still + cue === 0 })).toBe(true)
  })

  it('動き「控えめ」は短く、「なし」は待たない', () => {
    expect(total(raised, 'reduced')).toBeLessThan(total(raised, 'full') / 2)
    expect(total(raised, 'off')).toBe(0)
  })
})

describe('裏のままの札の見せ方', () => {
  const names = Array.from({ length: 4000 }, (_, i) => `cards:1:${i % 90}:strike|guard|${i}#${i % 4}`)
  const share = (luck: Luck, omen: Omen) => names.filter(name => omenOf(luck, name) === omen).length / names.length

  it('同じ候補の同じ札は、何度見ても同じ見せ方', () => {
    for (const name of names.slice(0, 50)) expect(omenOf(2, name)).toBe(omenOf(2, name))
  })

  it('割合は表のとおり。レア以下に光は立たず、レジェンダリーは必ずどこかで光る', () => {
    for (const luck of [0, 1, 2, 3] as const) {
      const sum = OMENS.reduce((total, omen) => total + OMEN_ODDS[luck][omen], 0)
      for (const omen of OMENS) expect(Math.abs(share(luck, omen) - OMEN_ODDS[luck][omen] / sum)).toBeLessThan(0.03)
    }
    expect(share(0, 'plain')).toBe(1)
    expect(share(1, 'plain')).toBe(1)
    expect(share(3, 'plain')).toBe(0)
  })

  it('裏を見ただけでは、エピックかレジェンダリーか、よい札が無いのかは決まらない', () => {
    for (const luck of [2, 3] as const) {
      expect(share(luck, 'aura')).toBeGreaterThan(0.2)
      expect(share(luck, 'aura')).toBeLessThan(0.8)
    }
  })
})

describe('いつも同じ答えのくじ', () => {
  it('同じ名前からは同じ数、似た名前からもばらばらの数が出る', () => {
    expect(steady('camp:1:12')).toBe(steady('camp:1:12'))
    const drawn = Array.from({ length: 1000 }, (_, i) => steady(`camp:1:${i}`))
    expect(drawn.every(value => value >= 0 && value < 1)).toBe(true)
    for (let i = 0; i < 10; i++) expect(drawn.filter(value => Math.floor(value * 10) === i).length).toBeGreaterThan(60)
  })

  it('重みが 0 の物は選ばない', () => {
    for (let i = 0; i < 300; i++) expect(steadyPick(`n${i}`, { a: 0, b: 1, c: 0 })).toBe('b')
  })
})

describe('槌を打つ拍', () => {
  it('1 枚なら 3 度打ち、最後の 1 打で生まれ変わる', () => {
    const beats = forgeBeats(1)
    expect(beats.map(beat => beat.last)).toEqual([false, false, true])
    expect(beats.every(beat => beat.card === 0)).toBe(true)
  })

  it('何枚もある時は、左から 1 度ずつ', () => {
    const beats = forgeBeats(4)
    expect(beats.map(beat => beat.card)).toEqual([0, 1, 2, 3])
    expect(beats.every(beat => beat.last)).toBe(true)
  })

  it('槌を振り始める時刻が、画面を開く前にならない', () => {
    for (const count of [1, 2, 6]) {
      for (const { at, last } of forgeBeats(count)) expect(at - (last && count === 1 ? LAST_SWING_MS : SWING_MS) * HAMMER_HIT).toBeGreaterThan(0)
    }
  })

  it('槌は、当たる時にちょうど振り下ろし終わる', () => {
    expect(hammerTurn(HAMMER_HIT)).toBe(0)
    expect(hammerTurn(0.38)).toBeCloseTo(1.55)
    expect(hammerTurn(HAMMER_HIT - 0.05)).toBeGreaterThan(0)
    expect(hammerTurn(1)).toBeGreaterThan(0)
  })
})

describe('増えた・減った物を見つける', () => {
  const potion = (definitionId: string): PackItem => ({ id: 1, definitionId, position: { x: 0, y: 0 }, shape: '#', origin: 'Stored', consumable: true })
  const run = (relics: string[], items: PackItem[] = []) => ({ relics, backpack: { width: 3, height: 3, items } }) as unknown as RunStateDto

  it('手に入れたレリックと、失ったレリックが分かる（失った方から見せる）', () => {
    expect(inferGains(run(['a', 'b']), run(['a', 'c']))).toEqual([{ kind: 'relic', id: 'b', lost: true }, { kind: 'relic', id: 'c', lost: false }])
    expect(inferGains(run(['a']), run(['a']))).toEqual([])
  })

  it('同じレリックがもう 1 つ増えても、1 個だけ数える', () => {
    expect(inferGains(run(['a']), run(['a', 'a']))).toEqual([{ kind: 'relic', id: 'a', lost: false }])
    expect(inferGains(run(['a', 'a']), run(['a']))).toEqual([{ kind: 'relic', id: 'a', lost: true }])
  })

  it('ポーションも見せる。別の物に替わった時は、替わった後の物だけ。しまったカードは数えない', () => {
    expect(inferGains(run([], []), run([], [potion('fire')]))).toEqual([{ kind: 'potion', id: 'fire', lost: false }])
    expect(inferGains(run([], [potion('fire')]), run([], []))).toEqual([{ kind: 'potion', id: 'fire', lost: true }])
    expect(inferGains(run([], [potion('fire')]), run([], [potion('ice')]))).toEqual([{ kind: 'potion', id: 'ice', lost: false }])
    expect(inferGains(run([], []), run([], [{ ...potion('slash'), card: { id: 'slash', upgraded: false } }]))).toEqual([])
  })

  it('イベントで入らなかった未受取品を「手に入れた」と表示しない', () => {
    const outside: PackItem = { ...potion('fire'), id: 2, origin: 'Event', position: null }
    expect(inferGains(run([]), run([], [outside]))).toEqual([])
    expect(inferGains(run([]), run([], [potion('fire'), outside]))).toEqual([{ kind: 'potion', id: 'fire', lost: false }])
  })
})

describe('1 度見せた演出', () => {
  it('覚えている間は、同じ場面をやり直さない', () => {
    expect(seenShow('chest:1:7')).toBe(false)
    markShow('chest:1:7')
    expect(seenShow('chest:1:7')).toBe(true)
    expect(seenShow('chest:1:8')).toBe(false)
  })
})
