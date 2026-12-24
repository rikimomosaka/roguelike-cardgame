// カードの一覧の、指での読み方: 見るだけの札は触れば説明が出る。選べる札は、長押しで説明が出て、離しても選ばない。
// 説明は離しても残り、強化した時の姿と見比べられる。ほかの所に触ると消える。
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CardFace, CardPick } from './CardFace'

vi.mock('../../hooks/useCardCatalog', () => {
  const entry = (name: string, over = {}) => ({ name, displayName: name, rarity: 1, cardType: 'Skill', cost: 1, upgradedCost: null, description: `${name}の文。`, upgradedDescription: null, effects: [], ...over })
  const catalog = { guard: entry('守り', { upgradedDescription: '守り＋の文。' }), token: entry('かけら') }
  return { useCardCatalog: () => ({ names: { guard: '守り', token: 'かけら' }, catalog }) }
})
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))

const note = () => document.querySelector<HTMLElement>('.kv-cardnote')
const flip = () => note()?.querySelector<HTMLElement>('.kv-compare') ?? null
const words = () => note()?.querySelector('.card__desc')?.textContent
const face = () => document.querySelector<HTMLElement>('.kv-face, .kv-pick')!
const touch = { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: 100, clientY: 100 }

function tap(target: Element) {
  fireEvent.pointerDown(target, touch)
  fireEvent.pointerUp(target, touch)
  fireEvent.click(target)
}
function hold(target: Element) {
  fireEvent.pointerDown(target, touch)
  act(() => { vi.advanceTimersByTime(400) })
  fireEvent.pointerUp(target, touch)
  fireEvent.click(target)
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const show = (view: React.ReactNode) => render(<div className="kv-stage"><div className="kv-app">{view}<p id="elsewhere" /></div></div>)

describe('見るだけの札', () => {
  it('指で触ると説明が出て、もう一度触るか、ほかの所に触ると消える', () => {
    show(<CardFace cardId="guard" scale={0.92} />)
    tap(face())
    expect(note()).not.toBeNull()
    tap(face())
    expect(note()).toBeNull()
    tap(face())
    fireEvent.pointerDown(document.querySelector('#elsewhere')!, touch)
    expect(note()).toBeNull()
  })

  it('強化した時の姿と見比べられる。強化できない札には、見比べるボタンを出さない', () => {
    show(<CardFace cardId="guard" scale={0.92} />)
    tap(face())
    expect(words()).toBe('守りの文。')
    expect(flip()).toHaveTextContent('強化後を見る')
    tap(flip()!)
    expect(words()).toBe('守り＋の文。')
    expect(flip()).toHaveTextContent('戻す')
    tap(flip()!)
    expect(words()).toBe('守りの文。')
    cleanup()
    show(<CardFace cardId="token" scale={0.92} />)
    tap(face())
    expect(note()).not.toBeNull()
    expect(flip()).toBeNull()
  })

  it('見比べたまま閉じたら、次は元の姿から', () => {
    show(<CardFace cardId="guard" scale={0.92} />)
    tap(face())
    tap(flip()!)
    fireEvent.pointerDown(document.querySelector('#elsewhere')!, touch)
    tap(face())
    expect(words()).toBe('守りの文。')
  })

  it('なぞって送る動きでは、出さない', () => {
    show(<CardFace cardId="guard" scale={0.92} />)
    fireEvent.pointerDown(face(), touch)
    fireEvent.pointerMove(face(), { ...touch, clientY: 160 })
    fireEvent.pointerUp(face(), { ...touch, clientY: 160 })
    expect(note()).toBeNull()
  })
})

describe('選べる札', () => {
  it('触れば選ぶ。長押しは読むだけで、離しても選ばず、説明が残る。見比べるボタンでも選ばない', () => {
    const onPick = vi.fn()
    show(<CardPick cardId="guard" scale={0.92} onPick={onPick} />)
    hold(face())
    expect(note()).not.toBeNull()
    expect(onPick).not.toHaveBeenCalled()
    tap(flip()!)
    expect(words()).toBe('守り＋の文。')
    fireEvent.keyDown(flip()!, { key: 'Enter' })
    expect(onPick).not.toHaveBeenCalled()
    tap(face())
    expect(note()).toBeNull()
    expect(onPick).toHaveBeenCalledTimes(1)
  })

  it('マウスでは、重ねている間だけ出る。見比べるのは右ボタン', () => {
    show(<CardPick cardId="guard" scale={0.92} onPick={() => {}} />)
    fireEvent.pointerEnter(face(), { pointerType: 'mouse' })
    expect(note()).not.toBeNull()
    expect(flip()).toBeNull()
    fireEvent.pointerDown(face(), { pointerType: 'mouse', button: 2 })
    expect(words()).toBe('守り＋の文。')
    fireEvent.pointerUp(window, { pointerType: 'mouse', button: 2 })
    expect(words()).toBe('守りの文。')
    fireEvent.pointerLeave(face(), { pointerType: 'mouse' })
    expect(note()).toBeNull()
  })
})
