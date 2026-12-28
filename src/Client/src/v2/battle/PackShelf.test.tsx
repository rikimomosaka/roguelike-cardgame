// バックパックの隣に並ぶ品を、押さずに、つかんで動かすだけで使う（相手の上・別の品の上・手札の上で離す）。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BackpackDto, PackItem } from '../../api/types'
import { TooltipHost } from '../../components/Tooltip'
import { packRow, type PackDrop } from './packRow'
import { PackShelf } from './PackShelf'

vi.mock('../../hooks/useCardCatalog', () => {
  const cards = { slash: { name: '斬撃', rarity: 1, cardType: 'Attack', cost: 1, description: '', effects: [] } }
  const potion = (name: string) => ({ name, description: `${name}の効果`, rarity: 1 })
  const potions = { fire: potion('火炎瓶'), heal: potion('回復薬'), leaf: potion('速葉'), star: { ...potion('星薬'), shape: '#/#' } }
  return { useCardCatalog: () => ({ names: { slash: '斬撃' }, catalog: cards }), usePotionCatalog: () => ({ names: {}, catalog: potions }) }
})
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))

const STAGE = { width: 1280, height: 720 }
const item = (id: number, definitionId: string, over: Partial<PackItem> = {}): PackItem => ({
  id, definitionId, position: { x: id - 1, y: 0 }, shape: '#', origin: 'Stored', consumable: true, ...over,
})
const BAG: BackpackDto = {
  width: 6, height: 3, items: [item(1, 'fire'), item(2, 'heal', { brewed: true }), item(3, 'slash', { card: { id: 'slash', upgraded: false } }), item(4, 'leaf')],
  targets: { 1: 'Enemy', 2: 'Ally' }, recipes: { 2: { 1: { resultId: 'star', copy: false, draw: false } } },
}
/** 敵と味方のいる所・手札の上・何も無い所。 */
const FOE = { x: 900, y: 300 }
const HERO = { x: 300, y: 300 }
const HAND = { x: 640, y: 620 }
const SKY = { x: 620, y: 200 }
const near = (at: { x: number; y: number }, of: { x: number; y: number }) => Math.hypot(at.x - of.x, at.y - of.y) < 60

function open({ bag = BAG, locked = null, taken = true, mayGrab = () => true }: { bag?: BackpackDto; locked?: string | null; taken?: boolean; mayGrab?: () => boolean } = {}) {
  const calls = { onOpen: vi.fn(), onUse: vi.fn(), onAim: vi.fn(), onGuest: vi.fn(), onDrop: vi.fn(() => taken) }
  const view = (closed: string | null, now: BackpackDto = bag) => (
    <TooltipHost>
      <div className="kv-stage">
        <PackShelf bag={now} uses={{}} energy={3} stage={STAGE} locked={closed} activeId={null} flying={new Set()} mayGrab={mayGrab}
          actorAt={(at, side) => side === 'Enemy' && near(at, FOE) ? 'e1' : side === 'Ally' && near(at, HERO) ? 'hero' : null} {...calls} />
      </div>
    </TooltipHost>
  )
  const shown = render(view(locked))
  return { ...calls, lock: () => shown.rerender(view('今は操作できません')), change: (next: BackpackDto) => shown.rerender(view(locked, next)) }
}
const spotOf = (id: number) => packRow(BAG, STAGE).slots.find(slot => slot.item.id === id)!
const cell = (id: number) => document.querySelector<HTMLElement>(`[data-item-id="${id}"]`)!
const held = () => document.querySelector<HTMLElement>('.kv-packhold')
const note = () => document.querySelector('.kv-aimnote')
const mixNote = () => document.querySelector('.kv-mixnote')
const grab = (id: number) => fireEvent.pointerDown(cell(id), { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, clientX: spotOf(id).x, clientY: spotOf(id).y })
const move = ({ x, y }: { x: number; y: number }) => fireEvent.pointerMove(window, { pointerId: 1, clientX: x, clientY: y })
/** 離す。ブラウザーは、その後に click も出す。 */
function release(id: number, { x, y }: { x: number; y: number }) {
  fireEvent.pointerUp(window, { pointerId: 1, clientX: x, clientY: y })
  fireEvent.click(cell(id), { detail: 1 })
}
const dropped = (onDrop: ReturnType<typeof open>['onDrop']) => (onDrop.mock.calls as unknown as [PackItem, PackDrop][]).map(([what, drop]) => [what.id, drop] as const)

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('押す', () => {
  it('ポーションは使い始め、カードはバックパックの中でその札を開く', () => {
    const { onOpen, onUse, onDrop } = open()
    fireEvent.click(screen.getByRole('button', { name: '火炎瓶を使う' }), { detail: 1 })
    expect(onUse).toHaveBeenCalledExactlyOnceWith(BAG.items[0])
    fireEvent.click(screen.getByRole('button', { name: '斬撃を見る' }), { detail: 1 })
    expect(onOpen).toHaveBeenLastCalledWith(3)
    fireEvent.click(screen.getByRole('button', { name: 'バックパック 4/18マス' }))
    expect(onOpen).toHaveBeenLastCalledWith()
    expect(onDrop).not.toHaveBeenCalled()
  })
})

describe('つかんで動かす', () => {
  it('敵に使う品は、敵の上で離すと使う。つかんでいる間は、狙っている側と相手を知らせる。押したことにはならない', () => {
    const { onAim, onDrop, onUse } = open()
    grab(1)
    move({ x: spotOf(1).x + 4, y: spotOf(1).y })
    // 少し触れただけでは、まだつかんでいない。
    expect(held()).toBeNull()
    move(SKY)
    expect(held()).toHaveAttribute('data-stage', 'drag')
    expect(cell(1)).toHaveAttribute('data-away', 'true')
    expect(note()).toHaveTextContent('火炎瓶 敵の上で離すと使います。')
    expect(onAim).toHaveBeenLastCalledWith({ side: 'Enemy', hot: null })
    // 味方の上では、何も起きない。
    move(HERO)
    expect(onAim).toHaveBeenLastCalledWith({ side: 'Enemy', hot: null })
    move(FOE)
    expect(onAim).toHaveBeenLastCalledWith({ side: 'Enemy', hot: 'e1' })
    release(1, FOE)
    expect(dropped(onDrop)).toEqual([[1, { kind: 'actor', actorId: 'e1' }]])
    expect(onAim).toHaveBeenLastCalledWith(null)
    expect(onUse).not.toHaveBeenCalled()
    // 返事が来るまで、離した所に残る。
    expect(held()).toHaveAttribute('data-stage', 'settled')
  })

  it.each([[1, 2], [2, 1]])('%i を %i に重ねると、できる物を見せて、離すと調合する（どちらをつかんでもよい）', (from, to) => {
    const { onDrop } = open()
    grab(from)
    move(SKY)
    expect(cell(to)).toHaveAttribute('data-partner', 'true')
    expect(cell(3)).not.toHaveAttribute('data-partner')
    expect(note()).toHaveTextContent('光っている品に重ねると調合できます。')
    expect(mixNote()).toBeNull()
    move(spotOf(to))
    expect(cell(to)).toHaveAttribute('data-hot', 'mix')
    expect(mixNote()).toHaveTextContent('離して調合星薬')
    expect(mixNote()).toHaveTextContent('星薬の効果')
    expect(mixNote()).toHaveTextContent('2マス')
    expect(mixNote()?.querySelector('.tip__refs-panel')).toHaveTextContent('調合品')
    release(from, spotOf(to))
    expect(dropped(onDrop)).toMatchObject([[from, { kind: 'mix', overId: to, baseId: 2, secondId: 1 }]])
  })

  it('1 本目をつかんで調合すると、できた物（同じ番号）に替わった時に、つかんでいた絵が消える', () => {
    const { change } = open()
    grab(2)
    move(SKY)
    move(spotOf(1))
    release(2, spotOf(1))
    expect(held()).toHaveAttribute('data-stage', 'settled')
    change({ ...BAG, items: [item(2, 'star', { brewed: true }), ...BAG.items.slice(2)] })
    expect(held()).toBeNull()
    expect(cell(2)).not.toHaveAttribute('data-away')
  })

  it('指でつかんでいる間は、品の効果と使い方が、指を隠さない側に出る', () => {
    open()
    const touch = (to: { x: number; y: number }) => fireEvent.pointerMove(window, { pointerId: 1, pointerType: 'touch', clientX: to.x, clientY: to.y })
    const dock = () => document.querySelector<HTMLElement>('.kv-dock')
    fireEvent.pointerDown(cell(1), { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: spotOf(1).x, clientY: spotOf(1).y })
    touch({ x: 200, y: 480 })
    expect(dock()).toHaveTextContent('火炎瓶')
    expect(dock()).toHaveTextContent('火炎瓶の効果')
    expect(dock()).toHaveTextContent('敵の上で離すと使います。')
    expect(note()).toBeNull()
    touch({ x: 200, y: 200 })
    expect(dock()).toHaveAttribute('data-side', 'right')
    touch(FOE)
    expect(dock()).toHaveAttribute('data-side', 'left')
    fireEvent.pointerUp(window, { pointerId: 1, pointerType: 'touch', clientX: FOE.x, clientY: FOE.y })
    expect(dock()).toBeNull()

    // しまってあるカードは、札そのものも出す。
    fireEvent.pointerDown(cell(3), { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: spotOf(3).x, clientY: spotOf(3).y })
    touch({ x: 640, y: 560 })
    expect(dock()?.querySelector('.card')).not.toBeNull()
    expect(dock()).toHaveTextContent('手札の上で離すと加わります。')
  })

  it('調合できない組み合わせに重ねると、わけを出す', () => {
    open()
    grab(1)
    move(spotOf(4))
    expect(cell(4)).toHaveAttribute('data-hot', 'refused')
    expect(mixNote()).toHaveTextContent('この組み合わせは調合できません')
    expect(mixNote()).toHaveAttribute('data-refused', 'true')
  })

  it('カードは、手札に席を空けてもらい、手札の上で離すと加わる', () => {
    const { onAim, onDrop, onGuest, onOpen } = open()
    grab(3)
    move(SKY)
    expect(note()).toHaveTextContent('斬撃 手札の上で離すと加わります。')
    expect(onGuest).toHaveBeenLastCalledWith('near')
    move(HAND)
    expect(onGuest).toHaveBeenLastCalledWith('over')
    release(3, HAND)
    expect(dropped(onDrop)).toEqual([[3, { kind: 'hand' }]])
    // 札が手札に着くまで、席は空けたまま。
    expect(onGuest).toHaveBeenLastCalledWith('over')
    expect(onOpen).not.toHaveBeenCalled()
    // 誰かを狙う品ではない。
    expect(onAim.mock.calls.every(([aim]) => aim === null)).toBe(true)
  })

  it('対象の要らない品は、上で離せば使う', () => {
    const { onDrop } = open()
    grab(4)
    move(SKY)
    expect(note()).toHaveTextContent('速葉 上へ動かして離すと使います。')
    release(4, SKY)
    expect(dropped(onDrop)).toEqual([[4, { kind: 'use' }]])
  })

  it('何も無い所で離すと、元の場所へ戻る。受け付けてもらえなかった時も同じ', () => {
    const nowhere = open()
    grab(1)
    move(SKY)
    release(1, SKY)
    expect(nowhere.onDrop).not.toHaveBeenCalled()
    expect(held()).toHaveAttribute('data-stage', 'back')
    act(() => { vi.advanceTimersByTime(400) })
    expect(held()).toBeNull()
    expect(cell(1)).not.toHaveAttribute('data-away')
    cleanup()

    const refused = open({ taken: false })
    grab(3)
    move(HAND)
    release(3, HAND)
    expect(refused.onDrop).toHaveBeenCalledTimes(1)
    expect(held()).toHaveAttribute('data-stage', 'back')
    expect(refused.onGuest).toHaveBeenLastCalledWith(null)
  })

  it.each([
    ['ポーション', 1, FOE, HERO], ['調合', 1, spotOf(2), SKY], ['カード', 3, HAND, SKY],
  ])('%s: 最後に動いた所ではなく、離した所で決まる', (_, id, good, bad) => {
    const passed = open()
    grab(id)
    move(good)
    release(id, bad)
    expect(passed.onDrop).not.toHaveBeenCalled()
    expect(held()).toHaveAttribute('data-stage', 'back')
    cleanup()

    const { onDrop } = open()
    grab(id)
    move(bad)
    release(id, good)
    expect(onDrop).toHaveBeenCalledTimes(1)
  })

  it.each([['対象のいる品', 1], ['カード', 3], ['対象の要らない品', 4]])('%s: 舞台の外で離すと、元の場所へ戻る', (_, id) => {
    const { onAim, onDrop, onGuest } = open()
    const outside = { x: 640, y: -20 }
    grab(id)
    move(SKY)
    move(outside)
    expect(onAim.mock.lastCall?.[0] ?? null).toEqual(id === 1 ? { side: 'Enemy', hot: null } : null)
    release(id, outside)
    expect(onDrop).not.toHaveBeenCalled()
    expect(onAim).toHaveBeenLastCalledWith(null)
    expect(onGuest).toHaveBeenLastCalledWith(null)
    expect(held()).toHaveAttribute('data-stage', 'back')
  })

  it('つかんでいる間に操作できなくなったら、離しても使わない', () => {
    const { onDrop, lock } = open()
    grab(1)
    move(FOE)
    lock()
    release(1, FOE)
    expect(onDrop).not.toHaveBeenCalled()
    expect(held()).toHaveAttribute('data-stage', 'back')
  })

  it('つかんでいる間は、地図やメニューのキーを受け付けない印を付ける', () => {
    open()
    expect(document.querySelector('[data-kv-escape]')).toBeNull()
    grab(1)
    move(SKY)
    expect(document.querySelector('[data-kv-escape]')).not.toBeNull()
    release(1, SKY)
    expect(document.querySelector('[data-kv-escape]')).toBeNull()
  })

  it('途中で Esc を押すと、使わずに戻る', () => {
    const { onAim, onDrop } = open()
    grab(1)
    move(FOE)
    fireEvent.keyDown(window, { key: 'Escape' })
    release(1, FOE)
    expect(onDrop).not.toHaveBeenCalled()
    expect(onAim).toHaveBeenLastCalledWith(null)
    expect(held()).toHaveAttribute('data-stage', 'back')
  })

  it('使えない間は、つかめない（わけは、聞かれた側が知らせる）', () => {
    const mayGrab = vi.fn(() => false)
    const { onAim, onDrop } = open({ locked: '敵のターンです', mayGrab })
    expect(cell(1)).toHaveAttribute('aria-disabled', 'true')
    grab(1)
    move(FOE)
    release(1, FOE)
    expect(mayGrab).toHaveBeenCalledTimes(1)
    expect(held()).toBeNull()
    expect(onAim.mock.calls.every(([aim]) => aim === null)).toBe(true)
    expect(onDrop).not.toHaveBeenCalled()
  })
})

describe('入りきらない時の送りの印', () => {
  const names = ['fire', 'heal', 'leaf']
  const LONG: BackpackDto = { width: 6, height: 4, items: Array.from({ length: 14 }, (_, index) => item(index + 1, names[index % 3], { position: { x: index % 6, y: Math.floor(index / 6) } })) }
  const shown = () => [...document.querySelectorAll<HTMLElement>('.kv-packcell')].map(element => Number(element.dataset.itemId))
  const turn = (way: 'up' | 'down') => document.querySelector<HTMLElement>('.kv-packrow__turn[data-way="' + way + '"]')

  it('入りきる数なら、印は出ない', () => {
    open()
    expect(shown()).toEqual([1, 2, 3, 4])
    expect(document.querySelector('.kv-packrow__turn')).toBeNull()
  })

  it('上の印を押すと続きが出て、下の印で戻る。押しても、品を使わず、バックパックも開かない', () => {
    const { onUse, onOpen } = open({ bag: LONG })
    expect(shown()).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(turn('down')).toBeNull()
    expect(turn('up')).toHaveAccessibleName('上に隠れている品 6 個を見る')

    fireEvent.click(turn('up')!)
    expect(shown()).toEqual([7, 8, 9, 10, 11, 12, 13, 14])
    expect(turn('up')).toBeNull()
    expect(turn('down')).toHaveAccessibleName('下に隠れている品 6 個を見る')

    fireEvent.click(turn('down')!)
    expect(shown()).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(onUse).not.toHaveBeenCalled()
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('列の上で回しても送れる。送った先の品も、押せば使える', () => {
    const { onUse } = open({ bag: LONG })
    fireEvent.wheel(cell(1), { deltaY: -100 })
    expect(shown()).toEqual([7, 8, 9, 10, 11, 12, 13, 14])
    fireEvent.click(cell(14), { detail: 1 })
    expect(onUse).toHaveBeenCalledWith(expect.objectContaining({ id: 14 }))
    fireEvent.wheel(cell(14), { deltaY: 100 })
    expect(shown()).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('品が増えた・減ったら、いつもの所（作ったばかりの試薬が見える所）へ戻る', () => {
    const { change } = open({ bag: LONG })
    fireEvent.click(turn('up')!)
    expect(shown()).toContain(14)
    change({ ...LONG, items: LONG.items.slice(0, 13) })
    expect(shown()).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    change({ ...LONG, items: [...LONG.items.slice(0, 13), item(20, 'star', { brewed: true, position: { x: 5, y: 3 } })] })
    expect(shown()).toContain(20)
  })
})
