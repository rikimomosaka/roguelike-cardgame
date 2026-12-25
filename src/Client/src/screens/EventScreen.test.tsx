import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { EventInstanceDto } from '../api/types'
import { EventScreen } from './EventScreen'

const ev: EventInstanceDto = {
  eventId: 'shady_merchant',
  name: 'Shady Merchant',
  startMessage: 'A suspicious figure offers...',
  choices: [
    { label: '購入する(500ゴールド支払う)', conditionSummary: 'requires 500 gold', conditionMet: true, resultMessage: 'You bought a relic.' },
    { label: '一番いいのを頼む(2000ゴールド支払う)', conditionSummary: 'requires 2000 gold', conditionMet: true, resultMessage: 'You bought the finest relic.' },
    { label: '立ち去る', conditionSummary: null, conditionMet: true, resultMessage: 'You walked away.' },
  ],
  chosenIndex: null,
}

describe('EventScreen', () => {
  it('name / startMessage / 全選択肢を表示する', () => {
    render(<EventScreen event={ev} onChoose={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('Shady Merchant')).toBeDefined()
    expect(screen.getByText(/suspicious figure/)).toBeDefined()
    expect(screen.getByRole('button', { name: '購入する(500ゴールド支払う)' })).toBeDefined()
    expect(screen.getByRole('button', { name: '一番いいのを頼む(2000ゴールド支払う)' })).toBeDefined()
    expect(screen.getByRole('button', { name: '立ち去る' })).toBeDefined()
    expect(screen.queryByText(/requires/)).toBeNull()
  })

  it('conditionMet=false のとき選択肢は disabled', () => {
    const locked: EventInstanceDto = {
      ...ev,
      choices: [{ ...ev.choices[0], conditionMet: false }, ev.choices[1]],
    }
    render(<EventScreen event={locked} onChoose={vi.fn()} onClose={vi.fn()} />)
    const btn = screen.getByRole('button', { name: '購入する(500ゴールド支払う)' }) as HTMLButtonElement
    expect(btn.disabled).toBe(true)
  })

  it('onChoose が選択肢インデックスで呼ばれる', async () => {
    const onChoose = vi.fn()
    render(<EventScreen event={ev} onChoose={onChoose} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '立ち去る' }))
    await waitFor(() => expect(onChoose).toHaveBeenCalledWith(2))
  })

  it('選択後は選んだ選択肢の resultMessage を表示する', () => {
    const chosen: EventInstanceDto = { ...ev, chosenIndex: 2 }
    render(<EventScreen event={chosen} onChoose={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('You walked away.')).toBeDefined()
  })

  it('常に閉じるボタンが押せる（未選択でも）', () => {
    const onClose = vi.fn()
    render(<EventScreen event={ev} onChoose={vi.fn()} onClose={onClose} />)
    const close = screen.getByRole('button', { name: 'Close' }) as HTMLButtonElement
    expect(close.disabled).toBe(false)
    fireEvent.click(close)
    expect(onClose).toHaveBeenCalled()
  })

  it('選択処理中は全選択肢をロックして二重送信しない', async () => {
    let finish!: () => void
    const onChoose = vi.fn(() => new Promise<void>(resolve => { finish = resolve }))
    render(<EventScreen event={ev} onChoose={onChoose} onClose={vi.fn()} />)

    const first = screen.getByRole('button', { name: '購入する(500ゴールド支払う)' })
    fireEvent.click(first)
    fireEvent.click(screen.getByRole('button', { name: '立ち去る' }))
    expect(onChoose).toHaveBeenCalledTimes(1)
    expect(screen.getByText('運命を確定中…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()

    await act(async () => finish())
  })
})

describe('EventScreen の保留選択', () => {
  const base: EventInstanceDto = {
    eventId: 'forgotten_forge',
    name: '鍛冶場',
    startMessage: 'start',
    choices: [{ label: '鍛える', conditionSummary: null, conditionMet: true, resultMessage: 'r', index: 0 }],
    chosenIndex: 0,
    resultMessage: '確率で決まった結果',
  }

  it('結果文はサーバーの resultMessage を優先する', () => {
    render(<EventScreen event={base} onChoose={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('確率で決まった結果')).toBeDefined()
  })

  it('カード選択が残っている間は閉じられず、選んで決定すると番号を送る', async () => {
    const onSelectCards = vi.fn()
    const pending: EventInstanceDto = {
      ...base,
      pendingCardSelection: {
        operation: 'remove',
        count: 1,
        prompt: '削除するカードを1枚選んでください',
        candidates: [
          { deckIndex: 2, cardId: 'strike', upgraded: false },
          { deckIndex: 5, cardId: 'defend', upgraded: true },
        ],
      },
    }
    render(<EventScreen event={pending} onChoose={vi.fn()} onClose={vi.fn()} onSelectCards={onSelectCards} />)
    expect((screen.getByRole('button', { name: 'Close' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('削除するカードを1枚選んでください')).toBeDefined()
    const confirm = screen.getByRole('button', { name: '決定' }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'defendを削除' }))
    expect(confirm.disabled).toBe(false)
    await act(async () => { fireEvent.click(confirm) })
    expect(onSelectCards).toHaveBeenCalledWith([5])
  })

  it('レリック選択が残っていると候補を出し、選んだ ID を送る', async () => {
    const onChooseRelic = vi.fn()
    const pending: EventInstanceDto = {
      ...base,
      pendingRelicSelection: { lose: false, prompt: '入手するレリックを1つ選んでください', relicIds: ['r1', 'r2'] },
    }
    render(
      <EventScreen
        event={pending}
        onChoose={vi.fn()}
        onClose={vi.fn()}
        onChooseRelic={onChooseRelic}
        relicNames={{ r1: '古い指輪', r2: '銀の鈴' }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '銀の鈴' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '決定' })) })
    expect(onChooseRelic).toHaveBeenCalledWith('r2')
  })

  it('隠された選択肢があっても元の番号で選ぶ', async () => {
    const onChoose = vi.fn()
    const ev2: EventInstanceDto = {
      ...base,
      chosenIndex: null,
      resultMessage: null,
      choices: [{ label: '二番目', conditionSummary: null, conditionMet: true, resultMessage: '', index: 1 }],
    }
    render(<EventScreen event={ev2} onChoose={onChoose} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '二番目' }))
    await waitFor(() => expect(onChoose).toHaveBeenCalledWith(1))
  })
})
