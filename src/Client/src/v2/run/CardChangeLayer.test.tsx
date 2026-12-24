// カードの変化の見せ方。強化は、1 打目で赤熱し、2 打目で変わる所が光り、最後の 1 打で「前 → 後」が決まる。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardInstanceDto } from '../../api/types'
import type { CardChangeKind } from '../../components/cardChanges'
import type { MotionLevel } from '../../presentation'
import { CardChangeLayer } from './CardChangeLayer'
import { forgeBeats, readMs } from './forgeBeats'

const { stand } = vi.hoisted(() => ({
  stand: { motion: 'full' as MotionLevel, sound: { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() } },
}))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(),
  usePresentationSettings: () => ({ effectiveMotionLevel: stand.motion }),
}))
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => stand.sound }))
vi.mock('../../hooks/useCardCatalog', () => {
  const card = (name: string, description: string, upgradedDescription: string) => ({ name, rarity: 1, cardType: 'Attack', cost: 1, description, upgradedDescription, effects: [] })
  const catalog = {
    jab: card('小突き', '敵単体に[N:5]アタック。', '敵単体に[N:7]アタック。'),
    storm: card('嵐', '敵単体に[N:4]アタック。\n[N:1]枚引く。', '敵全体に[N:6]アタック。\n[N:1]枚引く。\nエナジー+[N:1]。'),
  }
  return { useCardCatalog: () => ({ names: { jab: '小突き', storm: '嵐' }, catalog }) }
})
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))
// jsdom は大きさを測れないので、光らせる所の数だけを見る（位置は cardSpots.test.tsx）。
vi.mock('./cardSpots', () => ({ spotBoxes: (_face: Element, _text: string, spots: readonly unknown[]) => spots.map((_, i) => ({ left: i / 10, top: 0.5, width: 0.1, height: 0.1 })) }))

const one = (id: string, upgraded = false) => ({ id, upgraded }) as CardInstanceDto
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
const heard = (cue: string) => stand.sound.se.mock.calls.filter(([name]) => name === cue).length
const cards = () => [...document.querySelectorAll<HTMLElement>('.kv-change__card')]
const marks = (card = cards()[0]) => {
  const node = card.querySelector<HTMLElement>('.kv-change__marks')
  return node && `${node.dataset.side} ${node.children.length}`
}
const panel = (card = cards()[0]) => card.querySelector<HTMLElement>('.kv-diff')
const read = (card = cards()[0]) => [...panel(card)!.children].map(row => row.textContent)

function put(kind: CardChangeKind, ids: readonly string[], after: (id: string) => CardInstanceDto | null = id => one(id, kind === 'upgrade')) {
  const onDone = vi.fn()
  const changes = ids.map((id, index) => ({ key: String(index), before: one(id), after: after(id) }))
  render(<CardChangeLayer change={{ kind, changes }} onDone={onDone} />)
  return onDone
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.animate = vi.fn(() => new EventTarget() as Animation)
  stand.motion = 'full'
  stand.sound.se.mockClear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  Reflect.deleteProperty(Element.prototype, 'animate')
})

describe('強化', () => {
  it('1 打目は札ぜんぶが赤熱するだけ。2 打目で変わる所が光り、最後の 1 打で「前 → 後」が決まる', () => {
    put('upgrade', ['jab'])
    const [first, second, last] = forgeBeats(1).map(beat => beat.at)
    expect(cards()[0].dataset.heat).toBe('0')
    expect(panel()!.dataset.on).toBeUndefined()

    wait(first)
    expect(cards()[0].dataset.heat).toBe('1')
    expect(marks()).toBeNull()

    wait(second - first)
    expect(cards()[0].dataset.heat).toBe('2')
    expect(marks()).toBe('before 1')
    expect(panel()!.dataset.on).toBeUndefined()
    expect(document.querySelector('.kv-change__after')).toBeNull()

    wait(last - second)
    expect(cards()[0].dataset.heat).toBeUndefined()
    expect(document.querySelector('.kv-change__before')).toBeNull()
    expect(document.querySelector('.kv-change__after')).not.toBeNull()
    expect(panel()!.dataset.on).toBe('true')
    expect(panel()!.dataset.beside).toBe('true')
    expect(read()).toEqual(['敵単体に5→7アタック。'])
    expect(document.querySelector('.kv-diff__old')!.textContent).toBe('5')
    expect(document.querySelector('.kv-diff__new')!.textContent).toBe('7')
    // 新しい面が置かれてから、変わった所を光らせる（前の面の印は、残さない）。
    expect(marks()).toBeNull()
    wait(60)
    expect(marks()).toBe('after 1')
    expect(heard('hammer')).toBe(3)
  })

  it('変わった行だけを、変わった数だけ出す。行が多い時は、読めるだけ長く待つ', () => {
    const onDone = put('upgrade', ['storm'])
    const last = forgeBeats(1)[2].at
    wait(last)
    expect(read()).toEqual(['敵単体→全体に4→6アタック。', 'エナジー+1。'])
    expect([...panel()!.children].map(row => (row as HTMLElement).dataset.whole)).toEqual([undefined, 'new'])
    expect(readMs(2)).toBeGreaterThan(readMs(1))
    wait(readMs(2) - 1)
    expect(onDone).not.toHaveBeenCalled()
    wait(1)
    expect(onDone).toHaveBeenCalledOnce()
  })

  it('何枚もある時は、左から 1 枚ずつ。打たれた札だけに、札の下へ出す。4 枚からは、変わった所だけにする', () => {
    put('upgrade', ['jab', 'storm', 'jab'])
    const [first, second] = forgeBeats(3).map(beat => beat.at)
    wait(first)
    wait(second - first)
    wait(60)
    expect(cards().map(card => panel(card)!.dataset.on)).toEqual(['true', 'true', undefined])
    expect(cards().map(card => marks(card))).toEqual(['after 1', 'after 3', null])
    expect(cards().map(card => card.dataset.heat)).toEqual([undefined, undefined, '0'])
    expect(cards().some(card => panel(card)!.dataset.beside || panel(card)!.dataset.brief)).toBe(false)
    cleanup()
    put('upgrade', ['jab', 'jab', 'jab', 'jab'])
    expect(cards().every(card => panel(card)!.dataset.brief === 'true')).toBe(true)
  })

  it('押せば、いつでもすぐ閉じる。閉じた後に、残りの槌は鳴らない', () => {
    const onDone = put('upgrade', ['jab'])
    wait(forgeBeats(1)[0].at)
    fireEvent.click(screen.getByRole('button', { name: '強化しました。閉じる' }))
    expect(onDone).toHaveBeenCalledOnce()
    cleanup()
    wait(5000)
    expect(heard('hammer')).toBe(1)
    expect(onDone).toHaveBeenCalledOnce()
  })

  it.each(['reduced', 'off'] as const)('動きが %s なら槌を振らず、変わった所を最初から出し、読めるだけ待って閉じる', motion => {
    stand.motion = motion
    const onDone = put('upgrade', ['jab'])
    expect(panel()!.dataset.on).toBe('true')
    expect(read()).toEqual(['敵単体に5→7アタック。'])
    wait(1200)
    expect(marks()).toBe('after 1')
    expect(heard('hammer')).toBe(0)
    wait(readMs(1) + 300 - 1200 - 1)
    expect(onDone).not.toHaveBeenCalled()
    wait(1)
    expect(onDone).toHaveBeenCalledOnce()
  })
})

describe('ほかの変化', () => {
  it('変化・削除・獲得・複製には、強化の札も印も出さない', () => {
    const faces = () => [...document.querySelectorAll('.kv-change__face')].map(face => [...face.children].map(child => child.className.split(' ')[0]).filter(name => /__(before|after)$|cardslot/.test(name)))
    for (const [kind, after, shape] of [
      ['transform', () => one('storm'), [['kv-change__after', 'kv-change__before']]],
      ['remove', () => null, [['kv-change__before']]],
      ['gain', (id: string) => one(id), [['kv-change__after']]],
      ['duplicate', (id: string) => one(id), [['kv-cardslot'], ['kv-change__after']]],
    ] as const) {
      const onDone = put(kind, ['jab'], after)
      expect(faces(), kind).toEqual(shape)
      wait(1500)
      expect(document.querySelector('.kv-diff, .kv-change__marks'), kind).toBeNull()
      expect(onDone, kind).not.toHaveBeenCalled()
      wait(3000)
      expect(onDone, kind).toHaveBeenCalledOnce()
      cleanup()
    }
  })
})
