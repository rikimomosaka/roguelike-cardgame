// 報酬の見せ方の並び: カードパックを開けてめくる拍、槌を打つ拍、イベントで増えた物の見つけ方、1 度見せた演出の覚え。
import { describe, expect, it } from 'vitest'
import type { PackItem, RunStateDto } from '../../api/types'
import { HAMMER_HIT, hammerTurn } from '../fx/hammerPaint'
import type { Luck } from '../fx/luck'
import { forgeBeats, LAST_SWING_MS, SWING_MS } from './forgeBeats'
import { inferGains } from './gains'
import type { RevealBeat, SummonRevealStep } from '../../screens/summonReveal'
import {
  dealBeats, EDGE_MS, finishHoldMs, FLIP_ALL_MS, HOLD_FLOOR_MS, holdMs, OMEN_ODDS, omenOf, PACK_TELL_ODDS, packTellOf, RISE_MS, sharedHoldMs, SWEEP_MS, TEAR_MS, TURN_MS,
  type Omen,
} from './packShow'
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

  it('ふつうの札とレアは、どの見せ方でも止まらずにめくれる', () => {
    for (const luck of [0, 1] as const) for (const omen of OMENS) expect(holdMs(luck, omen, 'full')).toBe(0)
  })

  it('エピック以上は、裏のうちに何も無かった札でも、めくる時に止まる。よい札ほど長く止まるが、めくり終わるまで 1 秒を超えない', () => {
    for (const omen of OMENS) {
      for (const luck of [2, 3] as const) {
        expect(holdMs(luck, omen, 'full')).toBeGreaterThanOrEqual(HOLD_FLOOR_MS)
        expect(EDGE_MS + holdMs(luck, omen, 'full') + (TURN_MS - EDGE_MS)).toBeLessThanOrEqual(1000)
      }
      // 同じ見せ方なら、レジェンダリーの方が長い。
      expect(holdMs(3, omen, 'full')).toBeGreaterThan(holdMs(2, omen, 'full'))
    }
    expect(holdMs(3, 'aura', 'full')).toBeGreaterThan(holdMs(2, 'burst', 'full'))
    // 裏では分からなかった札は短く、光があふれる札は長く止まる。
    for (const luck of [2, 3] as const) {
      expect(holdMs(luck, 'aura', 'full')).toBeGreaterThan(holdMs(luck, 'plain', 'full'))
      expect(holdMs(luck, 'burst', 'full')).toBeGreaterThan(holdMs(luck, 'aura', 'full'))
    }
  })

  it('動きが「控えめ」「なし」なら、止まってじらさない', () => {
    for (const motion of ['reduced', 'off'] as const) {
      for (const luck of [0, 1, 2, 3] as const) {
        for (const omen of OMENS) expect(holdMs(luck, omen, motion)).toBe(0)
        expect(finishHoldMs(luck, motion)).toBe(0)
      }
      expect(dealBeats(4, motion).end).toBeLessThanOrEqual(160)
    }
  })

  it('重なって止まる札は、後からめくった分だけ短く止まる。1 枚だけの時は、短くならない', () => {
    for (const omen of OMENS) for (const luck of [0, 1, 2, 3] as const) expect(sharedHoldMs(holdMs(luck, omen, 'full'), 0)).toBe(holdMs(luck, omen, 'full'))
    const long = holdMs(3, 'burst', 'full')
    for (let since = 0; since <= 2000; since += 10) {
      const hold = sharedHoldMs(long, since)
      // 長くはしない。短くしても、止まるのはやめない。
      expect(hold).toBeLessThanOrEqual(long)
      expect(hold).toBeGreaterThanOrEqual(HOLD_FLOOR_MS)
      expect(hold).toBeLessThanOrEqual(sharedHoldMs(long, Math.max(0, since - 10)))
      // 止まらない札は、重なっても止まらない。
      expect(sharedHoldMs(0, since)).toBe(0)
    }
  })

  it('まとめてなぞっても、全部レジェンダリーでも、最初の 1 枚から 1 秒ほどで全部が表になる（枚数に比例して長引かない）', () => {
    const long = holdMs(3, 'burst', 'full')
    for (const count of [1, 2, 3, 4, 5]) {
      // k 枚目は、SWEEP_MS ずつ遅れてめくれ始める。
      const done = Array.from({ length: count }, (_, k) => k * SWEEP_MS + sharedHoldMs(long, k * SWEEP_MS) + TURN_MS)
      expect(Math.max(...done)).toBeLessThanOrEqual(FLIP_ALL_MS + HOLD_FLOOR_MS)
      expect(Math.max(...done)).toBeLessThan(long + TURN_MS + SWEEP_MS * 3)
    }
  })

  it('「まとめてめくる」で止まるのは、エピック以上が残っている時だけ。短く、レジェンダリーの方が長い', () => {
    expect(finishHoldMs(0, 'full')).toBe(0)
    expect(finishHoldMs(1, 'full')).toBe(0)
    expect(finishHoldMs(2, 'full')).toBeGreaterThan(0)
    expect(finishHoldMs(3, 'full')).toBeGreaterThan(finishHoldMs(2, 'full'))
    expect(finishHoldMs(3, 'full') + TURN_MS).toBeLessThanOrEqual(600)
    for (const luck of [2, 3] as const) expect(finishHoldMs(luck, 'full')).toBeLessThanOrEqual(holdMs(luck, 'burst', 'full'))
  })
})

describe('閉じた袋の先バレ', () => {
  const LUCKS = [0, 1, 2, 3] as const
  const names = Array.from({ length: 4000 }, (_, i) => `cards:1:${i % 90}:${i}`)
  /** 中の札のよさの、いろいろな並び（いちばんよい札が best）。 */
  const hands = (best: Luck): Luck[][] => [[best], [0, best, 1].map(luck => Math.min(luck, best) as Luck), [best, 0, 0, best], [0, 0, 0, 0, best]]
  const share = (lucks: readonly Luck[]) => names.filter(name => packTellOf(lucks, name) === 'aura').length / names.length

  it('エピック以上が 1 枚も無い袋は、決して光らない（嘘の先バレは無い）', () => {
    expect(PACK_TELL_ODDS[0].aura).toBe(0)
    expect(PACK_TELL_ODDS[1].aura).toBe(0)
    for (const best of [0, 1] as const) for (const lucks of hands(best)) expect(share(lucks)).toBe(0)
    expect(share([])).toBe(0)
    expect(share([1, 1, 1, 1, 1])).toBe(0)
  })

  it('エピック以上が入っていても、光るのは確率（必ずでも、決して出ないのでもない）。割合は表のとおりで、レジェンダリーの方が出やすい', () => {
    for (const best of [2, 3] as const) {
      const { plain, aura } = PACK_TELL_ODDS[best]
      expect(aura).toBeGreaterThan(0)
      expect(plain).toBeGreaterThan(0)
      for (const lucks of hands(best)) {
        expect(share(lucks)).toBeGreaterThan(0.1)
        expect(share(lucks)).toBeLessThan(0.9)
        expect(Math.abs(share(lucks) - aura / (plain + aura))).toBeLessThan(0.03)
      }
    }
    expect(share([3])).toBeGreaterThan(share([2]))
  })

  it('同じ袋は、何度見ても同じ。決め手は、いちばんよい札と候補の名前だけ（並びや枚数では変わらない）', () => {
    for (const name of names.slice(0, 200)) {
      for (const best of LUCKS) {
        const [first, ...others] = hands(best).map(lucks => packTellOf(lucks, name))
        expect(packTellOf(hands(best)[0], name)).toBe(first)
        expect(others.every(tell => tell === first)).toBe(true)
      }
    }
  })

  it('袋の先バレと、札ごとの見せ方は、別々に引く: 袋が光っても裏の札は光らないことがあり、袋が光らなくても裏の札が光ることがある', () => {
    const seen = new Set<string>()
    for (const name of names) seen.add(`${packTellOf([2], name)}:${omenOf(2, `${name}#0`)}`)
    for (const tell of ['plain', 'aura']) for (const omen of OMENS) expect(seen.has(`${tell}:${omen}`), `${tell}:${omen}`).toBe(true)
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
