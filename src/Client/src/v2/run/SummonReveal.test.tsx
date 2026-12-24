// サモンカードをめくる場面の、昇格。一度静まる → 「昇格！」で開く → 決まっていた項目が続けて書き換わる。
// 抽選の結果・何が昇格するかは、v1 と同じ summonReveal.ts が決める。ここで見るのは、見せる順番・長さ・音だけ。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SummonCardCatalog } from '../../api/summonCards'
import type { MotionLevel } from '../../presentation'
import { buildRevealBeats } from '../../screens/summonReveal'
import { world } from '../world/world'
import { revealTiming } from './promotionBeats'
import { SummonReveal } from './SummonReveal'

const { stand } = vi.hoisted(() => ({
  stand: {
    motion: 'full' as MotionLevel,
    sound: { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() },
  },
}))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(),
  usePresentationSettings: () => ({ effectiveMotionLevel: stand.motion }),
}))
vi.mock('../../hooks/useCardCatalog', () => ({ useCardCatalog: () => ({ names: {}, catalog: {} }) }))
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => stand.sound }))

const meta: SummonCardCatalog = {
  sources: {
    jaw_worm: { id: 'jaw_worm', name: 'ジョウ・ワーム', imageId: 'jaw_worm', hp: 46, isEnemy: true, descriptionTemplate: '召喚({hp}/46)', tier: 'Weak', baseCost: 1 },
  },
  bonuses: { weak_all: '敵全体に萎縮1を付与。', own_draw_1: '自身の召喚ユニットが1枚引く。' },
}
const EPIC = 'summon.jaw_worm.r3.c0.hf.weak_all'
const LEGEND = 'summon.jaw_worm.r4.c0.hf.weak_all+own_draw_1'

/** 昇格するかと、隠し方は Math.random が決める（0 = 必ず昇格し、いちばん低く見せる。1 に近い = 昇格しない）。 */
function open(cardId: string, { promotes = true, revealed = false } = {}) {
  const dice = vi.spyOn(Math, 'random').mockReturnValue(promotes ? 0 : 0.99)
  const beats = buildRevealBeats(cardId, meta)!
  const handlers = { onRevealed: vi.fn(), onTake: vi.fn(), onClose: vi.fn() }
  const shown = render(<SummonReveal cardId={cardId} meta={meta} revealed={revealed} busy={false} {...handlers} />)
  dice.mockRestore()
  return { ...handlers, beats, close: shown.unmount }
}

const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
const span = (beats: ReturnType<typeof open>['beats'], index: number) => {
  const { hold, still, cue, spin } = revealTiming(beats, index, stand.motion)
  return hold + still + cue + spin
}
/** 昇格の手前まで（ふつうの項目が、全部決まった所）。 */
function untilPromotion(beats: ReturnType<typeof open>['beats']) {
  const first = beats.findIndex(beat => beat.promotion)
  for (let i = 0; i < first; i++) wait(span(beats, i))
  return first
}
const heard = () => stand.sound.se.mock.calls.map(([cue]) => cue as string)
const row = (index: number) => document.querySelectorAll<HTMLElement>('.kv-summon__rows li')[index]
const values = () => [...document.querySelectorAll('.kv-summon__rows .kv-summon__value')].map(value => value.textContent)
const floor = () => document.querySelector<HTMLElement>('.kv-summon__floor')!
const cry = () => document.querySelector('.kv-cry')?.textContent
const take = () => screen.queryByRole('button', { name: '手に入れる' })

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(world, 'hush')
  stand.motion = 'full'
  stand.sound.se.mockClear()
  stand.sound.duck.mockClear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('サモンカードの昇格', () => {
  it('全部決まってから、一度静まり、「昇格！」で開いて、レアリティ・コスト・追加効果が続けて書き換わる', () => {
    const { beats, onRevealed } = open(EPIC)
    const first = untilPromotion(beats)
    expect(values()).toEqual(['ジョウ・ワーム通常（弱）', 'コモン', '1', 'なし'])
    expect(floor().dataset.quiet).toBeUndefined()

    wait(260)
    expect(floor().dataset.quiet).toBe('true')
    expect(cry()).toBeUndefined()
    expect(world.hush).toHaveBeenCalledTimes(1)

    wait(180)
    expect(floor().dataset.quiet).toBeUndefined()
    // 暗くした景色は、開く瞬間に戻す。
    expect(vi.mocked(world.hush).mock.lastCall).toEqual([0, 0])
    expect(floor().dataset.promoting).toBe('true')
    expect(cry()).toBe('昇格！')
    expect(values()[1]).toBe('コモン')

    // 合図の後、1 項目ずつ。書き換わっている間は、まだ前の値（レアリティ）か、落ちてくる値（コスト）。
    wait(420)
    expect(row(1).dataset.rewrite).toBe('rarity')
    wait(240)
    expect(values()[1]).toBe('エピック')
    expect(take()).toBeNull()
    wait(90)
    expect(row(2).dataset.rewrite).toBe('cost')
    expect(row(2).querySelectorAll('.kv-summon__chips b')).toHaveLength(4)
    wait(240)
    expect(values()[2]).toBe('0基本 1')
    wait(90)
    expect(row(3).dataset.rewrite).toBe('bonus')
    wait(240)
    expect(values()[3]).toBe('敵全体に萎縮1を付与。')
    expect(onRevealed).toHaveBeenCalledTimes(1)
    expect(take()).not.toBeNull()
    expect(beats.length - first).toBe(3)
  })

  it('書き換わった行だけに印が付く（落とした敵の行には付かない）', () => {
    const { beats } = open(EPIC)
    for (let i = 0; i < beats.length; i++) wait(span(beats, i))
    expect([0, 1, 2, 3].map(index => row(index).dataset.raised)).toEqual([undefined, 'rarity', 'cost', 'bonus'])
  })

  it('最も強い音は、レアリティが決まる瞬間の 1 度だけ。レジェンダリーでも、最後にもう一度は鳴らさない', () => {
    const { beats } = open(LEGEND)
    const first = untilPromotion(beats)
    expect(heard()).not.toContain('jackpot')
    stand.sound.se.mockClear()
    wait(span(beats, first))
    expect(heard()).toEqual(['promote', 'release', 'jackpot'])
    for (let i = first + 1; i < beats.length; i++) wait(span(beats, i))
    wait(4000)
    expect(heard().filter(cue => cue === 'jackpot' || cue === 'release')).toEqual(['release', 'jackpot'])
  })

  it('レジェンダリーは、光が長く残っている間も、すぐに手に入れられる', () => {
    const { beats, onTake } = open(LEGEND)
    for (let i = 0; i < beats.length; i++) wait(span(beats, i))
    fireEvent.click(take()!)
    expect(onTake).toHaveBeenCalledTimes(1)
  })

  it('昇格しない時は、静まりも合図も無い（偽の予告を出さない）', () => {
    const { beats, onRevealed } = open(EPIC, { promotes: false })
    expect(beats.some(beat => beat.promotion)).toBe(false)
    for (let i = 0; i < beats.length; i++) {
      wait(span(beats, i))
      expect(floor().dataset.quiet).toBeUndefined()
      expect(floor().dataset.promoting).toBeUndefined()
    }
    expect(onRevealed).toHaveBeenCalledTimes(1)
    expect(world.hush).not.toHaveBeenCalled()
    expect(heard()).not.toContain('promote')
    expect(document.querySelector('[data-raised]')).toBeNull()
  })

  it('静まっている間に「すべてめくる」を押しても、曲の大きさは元に戻り、すぐに選べる', () => {
    const { beats, onRevealed } = open(EPIC)
    untilPromotion(beats)
    wait(300)
    expect(stand.sound.duck.mock.lastCall?.[0]).toBeLessThan(1)
    fireEvent.click(screen.getByRole('button', { name: 'すべてめくる' }))
    expect(stand.sound.duck.mock.lastCall?.[0]).toBe(1)
    expect(vi.mocked(world.hush).mock.lastCall).toEqual([0, 0])
    expect(floor().dataset.quiet).toBeUndefined()
    expect(values()).toEqual(['ジョウ・ワーム通常（弱）', 'エピック', '0基本 1', '敵全体に萎縮1を付与。'])
    expect(take()).not.toBeNull()
    wait(3000)
    expect(onRevealed).toHaveBeenCalledTimes(1)
    expect(heard()).not.toContain('promote')
  })

  it('静まっている間に画面を離れても、曲は小さいままにならない', () => {
    const { beats, close } = open(EPIC)
    untilPromotion(beats)
    wait(300)
    close()
    expect(stand.sound.duck.mock.lastCall?.[0]).toBe(1)
  })

  it('動き「控えめ」は、数字を砕かずに短く書き換え、「なし」は、すぐに結果だけを出して音も 1 つにする', () => {
    stand.motion = 'reduced'
    const calm = open(EPIC)
    const first = untilPromotion(calm.beats)
    for (let i = first; i < calm.beats.length; i++) {
      wait(span(calm.beats, i) - 1)
      expect(document.querySelector('.kv-summon__chips, [data-rewrite]')).toBeNull()
      wait(1)
    }
    expect(values()).toEqual(['ジョウ・ワーム通常（弱）', 'エピック', '0基本 1', '敵全体に萎縮1を付与。'])
    expect(world.hush).not.toHaveBeenCalled()
    calm.close()

    stand.motion = 'off'
    stand.sound.se.mockClear()
    const still = open(EPIC)
    for (let i = 0; i < still.beats.length; i++) wait(0)
    expect(take()).not.toBeNull()
    expect(heard()).toEqual(['reveal2'])
  })

  it('めくり終えた物を開き直した時は、はじめから結果が出ている', () => {
    const { onRevealed } = open(EPIC, { revealed: true })
    expect(take()).not.toBeNull()
    wait(5000)
    expect(heard()).toEqual([])
    expect(onRevealed).not.toHaveBeenCalled()
  })
})
