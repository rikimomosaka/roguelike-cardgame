// 手札の触り方（押す・つかんで動かす・指で 2 度触る）と、バックパックから来る札のための席、触った時の音。
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HandGuest } from './Hand'
import { Hand } from './Hand'
import { CARD, NOTE_GAP, fanLayout, hoverPose, metricsOf, playLine, noteSpot, poseTransform, tapPose } from './layout'
import { card } from './testBattle'

const stand = vi.hoisted(() => ({ sound: { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() } }))
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => stand.sound }))
vi.mock('../../hooks/useCardCatalog', () => {
  const entry = (name: string, cardType: string, over = {}) => ({ name, rarity: 1, cardType, cost: 1, upgradedCost: null, description: '', upgradedDescription: null, effects: [], ...over })
  const catalog = {
    strike: entry('斬撃', 'Attack'), guard: entry('守り', 'Skill'),
    honing: entry('研ぎ', 'Skill', { cost: 2, upgradedCost: 1, description: '守りを固める。', upgradedDescription: '守りを大きく固める。' }),
  }
  return { useCardCatalog: () => ({ names: { strike: '斬撃', guard: '守り', honing: '研ぎ' }, catalog }) }
})
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))

const STAGE = { width: 1280, height: 720 }
const HAND = [card('c1'), card('c2', { cardDefinitionId: 'guard' }), card('c3')]
/** 敵のいる所（この辺りで離すと、敵に当たる）。 */
const FOE = { clientX: 900, clientY: 300 }
const OPEN = { clientX: 500, clientY: playLine(STAGE) - 60 }
const LOW = { clientX: 420, clientY: playLine(STAGE) + 40 }

function open({ guest = null, locked = false, cards = HAND }: { guest?: HandGuest | null; locked?: boolean; cards?: typeof HAND } = {}) {
  const onPlay = vi.fn()
  const onAim = vi.fn()
  const targetAt = vi.fn((point: { x: number; y: number }, attack: boolean) =>
    attack && Math.hypot(point.x - FOE.clientX, point.y - FOE.clientY) < 60 ? 'e1' : null)
  const view = (now: HandGuest | null, closed = locked) => (
    <div className="kv-stage">
      <Hand cards={cards} guest={now} energy={3} stage={STAGE} arrivals={{}} locked={closed} onPlay={onPlay} onAim={onAim} targetAt={targetAt} />
    </div>
  )
  const shown = render(view(guest))
  return {
    onPlay, onAim, targetAt,
    setGuest: (now: HandGuest | null) => shown.rerender(view(now)),
    lock: () => shown.rerender(view(null, true)),
  }
}
const slot = (id: string) => document.querySelector<HTMLElement>(`[data-instance-id="${id}"]`)!
const seat = () => document.querySelector<HTMLElement>('.kv-hand__seat')
const poses = () => HAND.map(({ instanceId }) => slot(instanceId).querySelector<HTMLElement>('.kv-hand__pad')!.style.transform)

type Pointer = 'mouse' | 'touch'
const down = (id: string, pointerType: Pointer = 'mouse') => fireEvent.pointerDown(slot(id), { pointerId: 1, pointerType, isPrimary: true, button: 0, clientX: 400, clientY: 660 })
const move = (to: { clientX: number; clientY: number }) => fireEvent.pointerMove(window, { pointerId: 1, ...to })
const up = (to: { clientX: number; clientY: number }) => fireEvent.pointerUp(window, { pointerId: 1, ...to })
/** 押して、すぐ離す。 */
function tap(id: string, pointerType: Pointer = 'mouse') {
  down(id, pointerType)
  up({ clientX: 400, clientY: 660 })
  fireEvent.click(slot(id))
}
/** つかんで、離す（ブラウザーは、その後に click も出す）。 */
function drag(id: string, to: { clientX: number; clientY: number }) {
  down(id)
  move({ clientX: 402, clientY: 640 })
  move(to)
  up(to)
  fireEvent.click(slot(id))
}

/** 手札が鳴らした音（鳴らした順）。 */
const heard = () => stand.sound.se.mock.calls.map(([cue]) => cue as string)

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  stand.sound.se.mockClear()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('束縛・沈黙で使えない種類の札にだけ、鎖を掛ける', () => {
  const stopped = { cardPlayRestricted: true }
  open({ cards: [
    card('c1', { ...stopped, cardPlayRestrictionReason: 'bind' }), card('c2', { cardDefinitionId: 'guard' }),
    card('c3', { ...stopped, cardPlayRestrictionReason: 'sleep' }), card('c4', { cardDefinitionId: 'guard', ...stopped, cardPlayRestrictionReason: 'silence' }),
  ] })
  expect(['c1', 'c2', 'c3', 'c4'].map(id => slot(id).querySelector('.kv-chains') !== null)).toEqual([true, false, false, true])
  expect(['c1', 'c2', 'c3', 'c4'].map(id => slot(id).dataset.chained)).toEqual(['true', undefined, undefined, 'true'])
  // 掛かる相手は絵の所だけで、読む・つかむ操作は札に届く。
  expect(slot('c1').querySelector<HTMLElement>('.kv-chains')!.dataset.shape).toBe('card')
})

describe('手札を使う', () => {
  it('マウスは 1 度押せば使う。指は、1 度目で立てて、同じ札の 2 度目で使う', () => {
    const { onPlay } = open()
    tap('c2')
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(onPlay.mock.lastCall?.[0]).toBe('c2')

    tap('c1', 'touch')
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(slot('c1')).toHaveAttribute('data-raised', 'true')
    // 別の札に触ったら、立てる札が替わるだけ。
    tap('c3', 'touch')
    expect(slot('c3')).toHaveAttribute('data-raised', 'true')
    expect(slot('c1')).not.toHaveAttribute('data-raised')
    expect(onPlay).toHaveBeenCalledTimes(1)
    tap('c3', 'touch')
    expect(onPlay).toHaveBeenCalledTimes(2)
    expect(onPlay.mock.lastCall?.[0]).toBe('c3')
  })

  it('アタックは、敵の上で離すとその敵へ。つかんでいる間は、狙っている敵を知らせる', () => {
    const { onPlay, onAim } = open()
    drag('c1', FOE)
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(onPlay.mock.lastCall).toMatchObject(['c1', { targetId: 'e1' }])
    expect(onAim.mock.calls.map(([aim]) => aim as unknown)).toEqual([{ attack: true, hot: null }, { attack: true, hot: 'e1' }, null])
  })

  it('ほかの札は、手札より上で離せば使う。手札の辺りで離せば戻り、押したことにもならない', () => {
    const { onPlay } = open()
    drag('c2', LOW)
    expect(onPlay).not.toHaveBeenCalled()
    drag('c2', OPEN)
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(onPlay.mock.lastCall).toMatchObject(['c2', { targetId: null, from: { x: OPEN.clientX, y: OPEN.clientY } }])
  })

  it('つかんでいる途中で Esc を押すと、使わずに戻る', () => {
    const { onPlay, onAim } = open()
    down('c1')
    move(FOE)
    fireEvent.keyDown(window, { key: 'Escape' })
    up(FOE)
    expect(onPlay).not.toHaveBeenCalled()
    expect(onAim).toHaveBeenLastCalledWith(null)
    expect(slot('c1')).not.toHaveAttribute('data-dragging')
  })

  it('最後に動いた所ではなく、離した所で決まる', () => {
    const { onPlay } = open()
    // 敵の上を通り過ぎて、手札の辺りで離した。
    down('c1')
    move(FOE)
    up(LOW)
    expect(onPlay).not.toHaveBeenCalled()
    // 速く払って、動いた知らせが途中で切れた。
    down('c1')
    move(LOW)
    up(FOE)
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(onPlay.mock.lastCall).toMatchObject(['c1', { targetId: 'e1' }])
  })

  it('舞台の外で離すと、使わずに戻る。外にいる間は、誰も狙わない', () => {
    const { onPlay, onAim, targetAt } = open()
    const outside = { clientX: 640, clientY: -30 }
    for (const id of ['c1', 'c2']) {
      down(id)
      move(OPEN)
      targetAt.mockClear()
      move(outside)
      expect(targetAt).not.toHaveBeenCalled()
      expect(onAim).toHaveBeenLastCalledWith(expect.objectContaining({ hot: null }))
      up(outside)
      expect(slot(id)).not.toHaveAttribute('data-dragging')
    }
    expect(onPlay).not.toHaveBeenCalled()
  })

  it('つかんでいる間に操作できなくなったら、離しても使わない', () => {
    const { onPlay, lock } = open()
    down('c1')
    move(FOE)
    lock()
    up(FOE)
    fireEvent.click(slot('c1'))
    expect(onPlay).not.toHaveBeenCalled()
    expect(slot('c1')).not.toHaveAttribute('data-raised')
  })

  it('離した後に click が来なくても、次のキーは飲み込まない', () => {
    const { onPlay } = open()
    down('c1')
    move(OPEN)
    up(LOW)
    const face = slot('c2').querySelector<HTMLElement>('[role="button"]')!
    fireEvent.keyDown(face, { key: 'Enter' })
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(onPlay.mock.lastCall?.[0]).toBe('c2')
  })

  it('指で長く押すと、読むために立てるだけ。立てた札を長く押しても、離した時に使わない', () => {
    vi.useFakeTimers()
    try {
      const { onPlay } = open()
      const hold = (id: string) => {
        down(id, 'touch')
        act(() => { vi.advanceTimersByTime(500) })
        expect(slot(id)).toHaveAttribute('data-raised', 'true')
        up({ clientX: 400, clientY: 660 })
        fireEvent.click(slot(id))
        expect(slot(id)).toHaveAttribute('data-raised', 'true')
      }
      hold('c1')
      hold('c1')
      expect(onPlay).not.toHaveBeenCalled()
      // 普通に触れば、使える。
      tap('c1', 'touch')
      expect(onPlay).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('長く押して立てた札は、別の札をつかんだら寝かせる（2 枚が大きいまま残らない）', () => {
    vi.useFakeTimers()
    try {
      const { onPlay } = open()
      down('c1', 'touch')
      act(() => { vi.advanceTimersByTime(500) })
      up({ clientX: 400, clientY: 660 })
      fireEvent.click(slot('c1'))
      expect(slot('c1')).toHaveAttribute('data-raised', 'true')
      down('c3', 'touch')
      // 触っただけでは替わらない（読んでいる途中かもしれない）。
      expect(slot('c1')).toHaveAttribute('data-raised', 'true')
      move(FOE)
      expect(slot('c3')).toHaveAttribute('data-dragging', 'true')
      expect(slot('c1')).not.toHaveAttribute('data-raised')
      up(LOW)
      expect(slot('c1')).not.toHaveAttribute('data-raised')
      expect(onPlay).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('別の指で触っても、つかんでいる札は変わらず、使われもしない', () => {
    const { onPlay } = open()
    down('c1', 'touch')
    move(FOE)
    fireEvent.pointerDown(slot('c3'), { pointerId: 2, pointerType: 'touch', isPrimary: false, button: 0, clientX: 700, clientY: 660 })
    fireEvent.pointerUp(window, { pointerId: 2, clientX: 700, clientY: 200 })
    expect(onPlay).not.toHaveBeenCalled()
    expect(slot('c1')).toHaveAttribute('data-dragging', 'true')
    up(FOE)
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(onPlay.mock.lastCall).toMatchObject(['c1', { targetId: 'e1' }])
  })

  it('自分の番ではない間は、つかめない', () => {
    const { onPlay, onAim } = open({ locked: true })
    drag('c1', FOE)
    expect(onAim).not.toHaveBeenCalled()
    expect(onPlay.mock.calls.every(([, { targetId }]) => (targetId as string | null | undefined) === undefined)).toBe(true)
  })
})

describe('触った時の音', () => {
  /** 触れる音どうしが、いつもの大きさで鳴るだけの間を置く。 */
  const rest = () => { vi.advanceTimersByTime(400) }
  const hover = (id: string) => fireEvent.pointerEnter(slot(id), { pointerType: 'mouse' })
  const unhover = (id: string) => fireEvent.pointerLeave(slot(id), { pointerType: 'mouse' })

  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('カーソルを合わせると、札に触れる音。同じ札の上にいる間は鳴り直さず、隣の札へ移ると鳴る（高さと左右は、札の席で決まる）', () => {
    open()
    hover('c1')
    expect(stand.sound.se.mock.calls).toEqual([['cardTouch', { volume: 1, pan: -0.3, lift: -3 }]])
    rest()
    hover('c1')
    expect(heard()).toEqual(['cardTouch'])
    unhover('c1')
    hover('c2')
    expect(stand.sound.se.mock.lastCall).toEqual(['cardTouch', { volume: 1, pan: 0, lift: 0.4 }])
    rest()
    unhover('c2')
    hover('c3')
    expect(stand.sound.se.mock.lastCall).toEqual(['cardTouch', { volume: 1, pan: 0.3, lift: 2.7 }])
    expect(heard()).toEqual(['cardTouch', 'cardTouch', 'cardTouch'])
  })

  it('手札の上を速く横切っても、音は重ならない（間引く）', () => {
    open()
    for (const id of ['c1', 'c2', 'c3', 'c2', 'c1']) {
      hover(id)
      vi.advanceTimersByTime(10)
      unhover(id)
    }
    expect(heard()).toEqual(['cardTouch'])
    // 間を置けば、また鳴る。
    rest()
    hover('c3')
    expect(heard()).toEqual(['cardTouch', 'cardTouch'])
  })

  it('指の 1 度目は、札を持ち上げる音（触れる音ではない）。2 度目で使う時は、手札からは鳴らさない（使う音は、戦闘の進行が鳴らす）', () => {
    const { onPlay } = open()
    tap('c1', 'touch')
    expect(stand.sound.se.mock.calls).toEqual([['cardPick', { volume: 1, pan: -0.3, lift: -1.5 }]])
    rest()
    tap('c1', 'touch')
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(heard()).toEqual(['cardPick'])
    // マウスで押して使う時も、同じ。
    rest()
    tap('c2')
    expect(onPlay).toHaveBeenCalledTimes(2)
    expect(heard()).toEqual(['cardPick'])
  })

  it('つかむと、持ち上げる音が 1 度だけ。手札へ戻すと置く音、使った時は置く音を鳴らさない', () => {
    const { onPlay } = open()
    drag('c2', LOW)
    expect(heard()).toEqual(['cardPick', 'cardDown'])
    rest()
    drag('c1', FOE)
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(heard()).toEqual(['cardPick', 'cardDown', 'cardPick'])
    // 途中でやめた時も、手札へ戻る。
    rest()
    down('c3')
    move(FOE)
    fireEvent.keyDown(window, { key: 'Escape' })
    up(FOE)
    expect(heard()).toEqual(['cardPick', 'cardDown', 'cardPick', 'cardPick', 'cardDown'])
    expect(heard()).not.toContain('cardPlay')
  })

  it('つかんでいる間は、ほかの札の上を通っても鳴らさない', () => {
    open()
    down('c1')
    move(FOE)
    rest()
    hover('c2')
    rest()
    hover('c3')
    expect(heard()).toEqual(['cardPick'])
  })

  it('指で長く押して立てた時も、持ち上げる音。そのままつかんでも、2 度は鳴らさない', () => {
    open()
    down('c1', 'touch')
    act(() => { vi.advanceTimersByTime(500) })
    expect(slot('c1')).toHaveAttribute('data-raised', 'true')
    expect(heard()).toEqual(['cardPick'])
    rest()
    move(FOE)
    expect(slot('c1')).toHaveAttribute('data-dragging', 'true')
    expect(heard()).toEqual(['cardPick'])
    up(LOW)
    expect(heard()).toEqual(['cardPick', 'cardDown'])
  })

  it('右ボタンで強化した時の内容を見ると、札をめくる音が小さく鳴る', () => {
    open()
    fireEvent.pointerDown(slot('c1'), { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 2 })
    expect(stand.sound.se.mock.calls).toEqual([['flip', { volume: 0.5, pan: 0, lift: 0 }]])
  })

  it('自分の番ではない間は、つかめないので持ち上げる音は鳴らない。カーソルを合わせて読む時の音は鳴る', () => {
    open({ locked: true })
    drag('c1', FOE)
    expect(heard()).toEqual([])
    rest()
    hover('c2')
    expect(heard()).toEqual(['cardTouch'])
  })
})

describe('指で読む', () => {
  const HONING = [card('h1', { cardDefinitionId: 'honing', currentCost: 2, originalCost: 2 }), card('c2', { cardDefinitionId: 'guard' }), card('h3', { cardDefinitionId: 'honing', isUpgraded: true, currentCost: 0, originalCost: 1 })]
  const flip = () => document.querySelector<HTMLElement>('.kv-compare')
  const words = (id: string) => slot(id).querySelector('.card__desc')!.textContent
  const cost = (id: string) => slot(id).querySelector('.card__cost')!.textContent
  const dock = () => document.querySelector<HTMLElement>('.kv-dock')

  it('指で立てた札に、強化後を見るボタンが付く。押しても、使わず、寝かせず、もう一度で戻る', () => {
    const { onPlay } = open({ cards: HONING })
    tap('h1', 'touch')
    expect(words('h1')).toBe('守りを固める。')
    expect(flip()).toHaveTextContent('強化後を見る')
    const press = () => {
      fireEvent.pointerDown(flip()!, { pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0 })
      fireEvent.pointerUp(flip()!, { pointerId: 2, pointerType: 'touch' })
      fireEvent.click(flip()!)
    }
    press()
    expect(words('h1')).toBe('守りを大きく固める。')
    expect(cost('h1')).toMatch('1')
    expect(flip()).toHaveTextContent('戻す')
    expect(slot('h1')).toHaveAttribute('data-raised', 'true')
    press()
    expect(words('h1')).toBe('守りを固める。')
    expect(onPlay).not.toHaveBeenCalled()

    // 見比べたまま別の札へ移ったら、次に立てた時は元の姿から。
    press()
    tap('c2', 'touch')
    expect(words('h1')).toBe('守りを固める。')
    tap('h1', 'touch')
    expect(words('h1')).toBe('守りを固める。')
    // もう一度触れば、使う。
    tap('h1', 'touch')
    expect(onPlay).toHaveBeenCalledTimes(1)
  })

  it('強化できない札には付けない。強化した札では、強化する前を見られる', () => {
    open({ cards: HONING })
    tap('c2', 'touch')
    expect(slot('c2')).toHaveAttribute('data-raised', 'true')
    expect(flip()).toBeNull()
    tap('h3', 'touch')
    expect(flip()).toHaveTextContent('強化前を見る')
    fireEvent.click(flip()!)
    expect(words('h3')).toBe('守りを固める。')
    // 戦闘の中で減っている分は、そのまま（2 から 1 に減っていた札が、1 から 0 に減っている）。
    expect(cost('h3')).toMatch('1')
  })

  it('マウスで重ねた札には付けない（右ボタンで見られる）', () => {
    open({ cards: HONING })
    fireEvent.pointerEnter(slot('h1'), { pointerType: 'mouse' })
    expect(slot('h1')).toHaveAttribute('data-raised', 'true')
    expect(flip()).toBeNull()
  })

  it('指でつかんでいる間は、指とその先を隠さない側に説明が出て、近づくと反対側へ移る', () => {
    open({ cards: HONING })
    down('h1', 'touch')
    move({ clientX: 420, clientY: 560 })
    expect(dock()).toHaveTextContent('守りを固める。')
    expect(dock()).toHaveAttribute('data-side', 'right')
    move({ clientX: 1000, clientY: 200 })
    expect(dock()).toHaveAttribute('data-side', 'left')
    move({ clientX: 640, clientY: 560 })
    expect(dock()).toHaveAttribute('data-side', 'left')
    up(LOW)
    expect(dock()).toBeNull()
  })

  it('アタックの説明は、まず敵のいない側に出す。マウスでは出さない（立てた札が読める）', () => {
    open()
    down('c1', 'touch')
    move({ clientX: 420, clientY: 560 })
    expect(dock()).toHaveAttribute('data-side', 'left')
    up(LOW)
    down('c1')
    move({ clientX: 420, clientY: 560 })
    expect(slot('c1')).toHaveAttribute('data-dragging', 'true')
    expect(dock()).toBeNull()
  })
})

describe('バックパックから来る札の席', () => {
  it('つかんで近づけると、手札が詰めて、右の端に席が 1 つ空く。離れると元に戻る', () => {
    const { setGuest } = open()
    expect(seat()).toBeNull()
    expect(poses()).toEqual(fanLayout(3, STAGE).map(poseTransform))

    setGuest('near')
    const four = fanLayout(4, STAGE).map(poseTransform)
    expect(poses()).toEqual(four.slice(0, 3))
    expect(seat()!.style.transform).toBe(four[3])
    expect(seat()).not.toHaveAttribute('data-on')

    // 離せば加わる所まで来たら、席が光る。
    setGuest('over')
    expect(seat()).toHaveAttribute('data-on', 'true')
    setGuest(null)
    expect(seat()).toBeNull()
    expect(poses()).toEqual(fanLayout(3, STAGE).map(poseTransform))
  })
})

describe('指で触れた所に立てる', () => {
  const at = { clientX: 430, clientY: 560 }
  const touch = (id: string, to = at) => {
    fireEvent.pointerDown(slot(id), { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, ...to })
    fireEvent.pointerUp(window, { pointerId: 1, ...to })
    fireEvent.click(slot(id))
  }
  const face = (id: string) => slot(id).querySelector<HTMLElement>('.kv-hand__card')!.style.transform

  it('1 度目に触れた所を真ん中にして立つ。同じ所の 2 度目で、その札を、その姿勢から使う', () => {
    const { onPlay } = open()
    const pose = tapPose({ x: at.clientX, y: at.clientY }, STAGE)
    expect(pose).toMatchObject({ x: 430, y: 560 })
    touch('c1')
    expect(slot('c1')).toHaveAttribute('data-raised', 'true')
    expect(face('c1')).toBe(poseTransform(pose))
    expect(onPlay).not.toHaveBeenCalled()

    touch('c1')
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(onPlay.mock.lastCall).toEqual(['c1', { from: pose }])
  })

  it('立てた札は、ほかの札より手前。別の札に触れたら、その札が、そこで触れた所に立つ（使わない）', () => {
    const { onPlay } = open()
    touch('c1')
    expect(Number(slot('c1').style.zIndex)).toBeGreaterThan(Math.max(Number(slot('c2').style.zIndex), Number(slot('c3').style.zIndex)))
    const other = { clientX: 700, clientY: 640 }
    touch('c3', other)
    expect(slot('c1')).not.toHaveAttribute('data-raised')
    expect(face('c1')).toBe(poseTransform(fanLayout(3, STAGE, 2)[0]))
    expect(face('c3')).toBe(poseTransform(tapPose({ x: 700, y: 640 }, STAGE)))
    expect(onPlay).not.toHaveBeenCalled()
  })

  it('カーソルを合わせた札は、前と同じく扇の席の真上に立つ', () => {
    open()
    fireEvent.pointerEnter(slot('c2'), { pointerType: 'mouse', clientX: 600, clientY: 600 })
    expect(face('c2')).toBe(poseTransform(hoverPose(fanLayout(3, STAGE)[1], STAGE)))
    // 指で立てた後に寝かせて、カーソルを合わせても、指の所へは行かない。
    touch('c2')
    fireEvent.pointerDown(document.body, { pointerId: 2, pointerType: 'touch', isPrimary: true })
    expect(slot('c2')).not.toHaveAttribute('data-raised')
    fireEvent.pointerEnter(slot('c2'), { pointerType: 'mouse' })
    expect(face('c2')).toBe(poseTransform(hoverPose(fanLayout(3, STAGE)[1], STAGE)))
  })

  it('長く押して立てた札も、触れた所に立つ', () => {
    vi.useFakeTimers()
    try {
      open()
      fireEvent.pointerDown(slot('c1'), { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, ...at })
      act(() => { vi.advanceTimersByTime(900) })
      expect(slot('c1')).toHaveAttribute('data-raised', 'true')
      expect(face('c1')).toBe(poseTransform(tapPose({ x: at.clientX, y: at.clientY }, STAGE)))
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('立てた札の添え書きの場所', () => {
  const phone = { width: 1385, height: 720, compact: true }
  const { note, room, hoverScale } = metricsOf(phone)
  const half = CARD.width * hoverScale / 2

  it('入る側に出す（右が先）。左右の操作には掛からない', () => {
    const leftish = tapPose({ x: room.left + 10, y: 700 }, phone)
    expect(noteSpot(leftish, phone)).toEqual({ left: leftish.x + half + NOTE_GAP, over: false })
    const rightish = tapPose({ x: phone.width - room.right - 10, y: 700 }, phone)
    expect(noteSpot(rightish, phone)).toEqual({ left: rightish.x - half - NOTE_GAP - note, over: false })
  })

  it('どちらにも入らない時は、はみ出しの少ない側に出して、下の操作を押せなくする。舞台の外へは出さない', () => {
    const from = room.left + half
    const to = phone.width - room.right - half
    for (let x = from; x <= to; x += 20) {
      const pose = tapPose({ x, y: 700 }, phone)
      const spot = noteSpot(pose, phone)
      expect(spot.left).toBeGreaterThanOrEqual(8)
      expect(spot.left + note).toBeLessThanOrEqual(phone.width - 8)
      // 札には重ねない。
      expect(spot.left >= pose.x + half || spot.left + note <= pose.x - half).toBe(true)
      const inside = spot.left >= room.left && spot.left + note <= phone.width - room.right + 1
      expect(spot.over).toBe(!inside)
    }
    // 真ん中に触れた時は、READY の側を残す。
    const middle = tapPose({ x: (from + to) / 2, y: 700 }, phone)
    expect(noteSpot(middle, phone)).toMatchObject({ over: true })
    expect(noteSpot(middle, phone).left).toBeLessThan(middle.x)
  })

  it('広い画面では、前と同じ（右に入れば右、入らなければ左）', () => {
    const desk = { width: 1280, height: 720 }
    const wide = CARD.width * metricsOf(desk).hoverScale / 2
    const first = hoverPose(fanLayout(10, desk)[0], desk)
    expect(noteSpot(first, desk)).toEqual({ left: first.x + wide + NOTE_GAP, over: false })
    const last = hoverPose({ ...first, x: 1200 }, desk)
    expect(noteSpot(last, desk)).toEqual({ left: last.x - wide - NOTE_GAP - metricsOf(desk).note, over: false })
  })
})
