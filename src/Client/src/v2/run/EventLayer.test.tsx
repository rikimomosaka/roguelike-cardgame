// イベントの文は、つかさの会話と同じ 3 行のページで読む。窓を押しても文が進むだけで、選ぶ・閉じるは起きない。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EventInstanceDto, RunStateDto } from '../../api/types'
import { EventLayer } from './EventLayer'
import type { EventVotes } from './party'
import type { RunTools } from './runTools'

const { server } = vi.hoisted(() => ({ server: { chooseEvent: vi.fn(), chooseEventRelic: vi.fn(), selectEventCards: vi.fn() } }))
vi.mock('../../api/event', () => server)
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(), usePresentationSettings: () => ({ effectiveMotionLevel: 'off' }),
}))
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => ({ se: vi.fn(), bgm: vi.fn() }) }))
// 1 行に 10 字が入る窓。
vi.mock('../ui/pages', async original => ({
  ...await original<typeof import('../ui/pages')>(),
  lineStarts: (node: Text) => Array.from({ length: Math.max(1, Math.ceil(node.data.length / 10)) }, (_, row) => row * 10),
}))

const LONG = `${'あ'.repeat(30)}${'い'.repeat(30)}${'う'.repeat(4)}`
const story = (over: Partial<EventInstanceDto> = {}): EventInstanceDto => ({
  eventId: 'fallen_porter', name: '行き倒れの荷運び', startMessage: LONG, chosenIndex: null,
  choices: ['助ける', '立ち去る'].map(label => ({ label, conditionMet: true, conditionSummary: null, resultMessage: `${label}ことにした。` })), ...over,
})
const perform = vi.fn(async (_error: string, command: () => Promise<unknown>) => { await command(); return true })
const votesOf = (mine: number | null): EventVotes => ({ byChoice: {}, mine, shared: false })
const onClose = vi.fn()
const layer = (event: EventInstanceDto, votes: EventVotes | null = null) => (
  <EventLayer tools={{ accountId: 'aki', busy: false, run: { backpack: { items: [] } } as unknown as RunStateDto, votes, perform } as unknown as RunTools}
    event={event} leadsToReward={false} onClose={onClose} />
)
const say = () => document.querySelector('.kv-event__say')!
const page = () => document.querySelector('.kv-saybox__page')?.textContent
const text = () => (say().querySelector('.kv-saybox__text [aria-hidden]') ?? say().querySelector('.kv-saybox__text'))!.textContent!.replaceAll('\n', '')

describe('イベントの文', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(cleanup)

  it('窓を押すと、ページが進むだけ。最後のページで押しても、選ばれず、閉じない', () => {
    render(layer(story()))
    expect([page(), text()]).toEqual(['1／3', 'あ'.repeat(30)])
    for (const [at, words] of [['2／3', 'い'.repeat(30)], ['3／3', 'う'.repeat(4)], ['3／3', 'う'.repeat(4)]]) {
      act(() => { fireEvent.click(say()) })
      expect([page(), text()]).toEqual([at, words])
    }
    expect(perform).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('キーでも読み進められる。行動のボタンの上では、進まない', () => {
    render(layer(story()))
    act(() => { fireEvent.keyDown(document.body, { key: 'Enter' }) })
    expect(page()).toBe('2／3')
    act(() => { fireEvent.keyDown(screen.getByRole('button', { name: '助ける' }), { key: 'Enter' }) })
    expect(page()).toBe('2／3')
  })

  it('票が動いても、読んでいたページのまま', () => {
    const { rerender } = render(layer(story(), votesOf(null)))
    act(() => { fireEvent.click(say()) })
    expect(page()).toBe('2／3')
    rerender(layer(story(), votesOf(1)))
    expect(page()).toBe('2／3')
    expect(screen.getByText(/選びました。全員が選ぶと決まります/)).toBeInTheDocument()
  })

  it('途中のページでも、行動は選べる。選ぶのは、行動のボタンだけ', async () => {
    render(layer(story()))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '立ち去る' })) })
    expect(server.chooseEvent).toHaveBeenCalledExactlyOnceWith('aki', 1)
  })

  it('段が替わると、文は最初のページから、行動のボタンは作り直しになる（押しかけの行動が、次の段に届かない）', () => {
    const { rerender } = render(layer(story()))
    act(() => { fireEvent.click(say()) })
    const old = screen.getByRole('button', { name: '助ける' })
    rerender(layer(story({ startMessage: '荷を開けると、中で何かが動いた。' })))
    expect(old.isConnected).toBe(false)
    expect(page()).toBeUndefined()
    expect(text()).toBe('荷を開けると、中で何かが動いた。')
  })

  it('結果では、選んだ行動が名札に出る。閉じるのは、ボタンだけ', () => {
    render(layer(story({ chosenIndex: 0, resultMessage: '荷運びは礼を言った。' })))
    expect(document.querySelector('.kv-event__chose')).toHaveTextContent('助ける')
    act(() => { fireEvent.click(say()) })
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '地図に戻る' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})
