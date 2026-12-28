// 話す窓の送り方: 1 回押すごとに 1 つだけ進む。長い文は、ページを全部見せてから次の行へ行く。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PageProps } from './TalkWindow'
import { TalkWindow } from './TalkWindow'
import { TAP_GUARD_MS } from '../ui/tapGuard'

const presentation = vi.hoisted(() => ({ level: 'full' }))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(), usePresentationSettings: () => ({ effectiveMotionLevel: presentation.level }),
}))
vi.mock('../ui/kvHooks', () => ({ useKvSound: () => ({ se: vi.fn(), bgm: vi.fn() }) }))
// 1 行に 10 字が入る窓。
vi.mock('../ui/pages', async original => ({
  ...await original<typeof import('../ui/pages')>(),
  lineStarts: (node: Text) => {
    const starts = [0]
    for (let i = 1; i < node.data.length; i++) if (node.data[i - 1] === '\n' || i - starts[starts.length - 1] >= 10) starts.push(i)
    return starts
  },
}))

const LONG = `${'あ'.repeat(30)}${'い'.repeat(30)}${'う'.repeat(4)}`
const open = (props: Partial<PageProps> = {}) => {
  const [onNext, onSkip, onQuit] = [vi.fn(), vi.fn(), vi.fn()]
  const element = (more: Partial<PageProps> = {}) => <TalkWindow id={1} face="normal" name="つかさ" text={LONG} onNext={onNext} onSkip={onSkip} onQuit={onQuit} {...props} {...more} />
  const view = render(element())
  return { onNext, onSkip, onQuit, again: (more: Partial<PageProps>) => view.rerender(element(more)) }
}
const talk = () => document.querySelector<HTMLElement>('.kv-talk')!
const shown = () => document.querySelector('.kv-talk__text')!.querySelector('[aria-hidden]')?.textContent?.replaceAll('\n', '') ?? document.querySelector('.kv-talk__text')!.textContent
const page = () => document.querySelector('.kv-talk__page')?.textContent
const ready = () => document.querySelector('.kv-talk__next') !== null
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
/** 字が出終わるまで待つ（1 字ごとに、描き直してから次の時計を掛ける）。 */
const readOut = () => { for (let i = 0; i < 400 && !ready(); i++) pass(40) }
const tap = () => { act(() => { fireEvent.click(talk()) }); pass(TAP_GUARD_MS + 10) }

describe('話す窓', () => {
  beforeEach(() => { vi.useFakeTimers(); presentation.level = 'full' })
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it('1 回押すごとに、残りの字 → 次のページ → 次の行 と 1 つずつ進む', () => {
    const { onNext } = open()
    expect([page(), ready()]).toEqual(['1／3', false])
    for (const [text, at] of [['あ'.repeat(30), '1／3'], ['い'.repeat(30), '2／3'], ['う'.repeat(4), '3／3']]) {
      tap()
      expect([shown(), page(), ready()]).toEqual([text, at, true])
      expect(onNext).not.toHaveBeenCalled()
      tap()
    }
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('動きなしでも、自動では送らない', () => {
    presentation.level = 'off'
    const { onNext } = open()
    pass(60_000)
    expect([page(), ready()]).toEqual(['1／3', true])
    tap()
    pass(60_000)
    expect([page(), onNext.mock.calls.length]).toEqual(['2／3', 0])
  })

  it('答えは、最後のページが出てから出す。窓を押しても選ばれない', () => {
    const pick = vi.fn()
    const { onNext } = open({ choices: <button type="button" onClick={pick}>やる！</button>, onNext: undefined })
    for (let i = 0; i < 4; i++) {
      expect(screen.queryByRole('button', { name: 'やる！' })).toBeNull()
      tap()
    }
    tap()
    expect(screen.getByRole('button', { name: 'やる！' })).toBeTruthy()
    for (let i = 0; i < 3; i++) tap()
    expect([pick.mock.calls.length, onNext.mock.calls.length]).toEqual([0, 0])
  })

  it('二度押しの 2 回目・長押しの後の離し・押しっぱなしのキーでは進まない', () => {
    const { onNext } = open()
    act(() => { fireEvent.click(talk()); fireEvent.click(talk()) })
    expect([page(), ready()]).toEqual(['1／3', true])
    pass(TAP_GUARD_MS + 10)
    act(() => {
      const down = new MouseEvent('pointerdown', { bubbles: true })
      Object.defineProperties(down, { isPrimary: { value: true }, timeStamp: { value: 1000 } })
      fireEvent(talk(), down)
      const up = new MouseEvent('click', { bubbles: true })
      Object.defineProperty(up, 'timeStamp', { value: 1900 })
      fireEvent(talk(), up)
    })
    expect(page()).toBe('1／3')
    act(() => { for (let i = 0; i < 5; i++) fireEvent.keyDown(window, { key: 'Enter', repeat: true }) })
    expect(page()).toBe('1／3')
    for (const key of ['Enter', ' ', 'ArrowRight', 'Enter', ' ']) act(() => { fireEvent.keyDown(window, { key }) })
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('「終了」が左、「スキップ」が右に並ぶ。「スキップ」は 1 回だけ伝え、話は自分では送らない。押した後のキーは、窓へ戻る', () => {
    const { onNext, onSkip, onQuit } = open()
    const tools = [...document.querySelectorAll('.kv-talk__tools > button')]
    expect(tools.map(button => button.textContent)).toEqual(['終了', 'スキップ'])
    expect(screen.queryByRole('button', { name: 'とばす' })).toBeNull()
    const skip = screen.getByRole('button', { name: 'スキップ' })
    skip.focus()
    fireEvent.click(skip)
    expect([onSkip.mock.calls.length, onQuit.mock.calls.length, onNext.mock.calls.length, page()]).toEqual([1, 0, 0, '1／3'])
    // ボタンにキーの行き先を残さない（残すと、Enter で次の話を送るつもりが、また飛ばしてしまう）。
    expect(document.activeElement).toBe(document.querySelector('.kv-talk__win'))
    // ボタンの間を押しても、話は進まない。
    act(() => { fireEvent.click(document.querySelector('.kv-talk__tools')!) })
    pass(TAP_GUARD_MS + 10)
    expect([onNext.mock.calls.length, page(), ready()]).toEqual([0, '1／3', false])
  })

  it('答えを選ぶ窓（誘い）のように、渡されなければ「終了」「スキップ」は出さない', () => {
    open({ onSkip: undefined, onQuit: undefined })
    expect(document.querySelector('.kv-talk__tools')).toBeNull()
  })

  it('「終了」は確かめるだけ。その間は字もキーも止まり、戻ると同じページの続きから', () => {
    const { onNext, onSkip, onQuit, again } = open()
    tap()
    tap()
    fireEvent.click(screen.getByRole('button', { name: '終了' }))
    expect([onQuit.mock.calls.length, onSkip.mock.calls.length, onNext.mock.calls.length, page()]).toEqual([1, 0, 0, '2／3'])
    again({ paused: true })
    const before = document.querySelector('.kv-typed__rest')?.textContent?.length
    pass(30_000)
    act(() => { fireEvent.keyDown(window, { key: 'Enter' }) })
    expect(talk().hidden).toBe(true)
    expect(document.querySelector('.kv-typed__rest')?.textContent?.length).toBe(before)
    again({ paused: false })
    expect([page(), talk().hidden, ready()]).toEqual(['2／3', false, false])
    readOut()
    expect([shown(), ready()]).toEqual(['い'.repeat(30), true])
  })

  it('次の行は、最初のページから', () => {
    const { again } = open()
    tap()
    tap()
    expect(page()).toBe('2／3')
    again({ id: 2, text: `${'え'.repeat(30)}お` })
    expect(page()).toBe('1／2')
  })
})
