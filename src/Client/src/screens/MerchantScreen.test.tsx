import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import type { MerchantInventoryDto, RunStateDto } from '../api/types'
import { MERCHANT_LINES } from '../presentation/merchantLines'
import { MerchantScreen } from './MerchantScreen'

vi.mock('../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({
    names: { strike: 'strike' },
    catalog: {
      strike: {
        id: 'strike',
        name: 'strike',
        displayName: 'strike',
        rarity: 1,
        cardType: 'attack',
        cost: 1,
        upgradedCost: 1,
        upgradable: true,
        description: '通常版テキスト。',
        upgradedDescription: '強化版テキスト。',
      },
    },
  }),
  usePotionCatalog: () => ({ names: {}, catalog: { heal_potion_small: { shape: '#/#' } } }),
}))

const baseInventory: MerchantInventoryDto = {
  cards: [{ kind: 'card', id: 'strike', price: 500, sold: false }],
  relics: [{ kind: 'relic', id: 'coin_purse', price: 1000, sold: false }],
  potions: [{ kind: 'potion', id: 'heal_potion_small', price: 500, sold: false }],
  discardSlotUsed: false,
  discardPrice: 500,
}

function baseHandlers() {
  return {
    onBuy: vi.fn().mockResolvedValue(undefined),
    onDiscard: vi.fn().mockResolvedValue(undefined),
    onLeave: vi.fn().mockResolvedValue(undefined),
  }
}

vi.mock('../hooks/useCharacterCatalog', () => ({ useCharacterCatalog: () => ({ names: { default: 'セラ' } }) }))

describe('MerchantScreen', () => {
  it.each([true, false])('商品のみ取引でき、依頼者と支払いを表示する（ルーム=%s）', async room => {
    const submit = vi.fn().mockResolvedValue(true)
    const run = {
      gold: 800, activeMerchant: baseInventory,
      room: room ? { myMemberId: 'b', seats: [{ memberId: 'a', connected: true, accountId: 'alice' }] } : null,
      partyMembers: [
        { memberId: 'b', activeMerchant: baseInventory },
        { memberId: 'a', characterId: 'default', controlMode: 'Human', activeMerchant: { ...baseInventory, trades: [
          { kind: 'card', id: 'strike', price: 500, tradeId: 'ask', expiresAt: new Date(Date.now() + 120000).toISOString() },
        ] } },
      ],
    } as unknown as RunStateDto
    render(<MerchantScreen gold={800} deck={[]} inventory={baseInventory} {...baseHandlers()}
      trade={{ run, memberId: 'b', busy: false, submit }} />)
    expect(screen.queryByText(/ねだる|おごる/)).toBeNull()
    expect(screen.getByText(room ? /alice からのお願い/ : /セラ からのお願い/)).toBeVisible()
    fireEvent.click(screen.getByText('支払う'))
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ path: 'resolve', tradeId: 'ask', action: 'pay' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Select strike' })).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: 'Select strike' }))
    await waitFor(() => expect(screen.getByText('ねだる')).toBeEnabled())
    fireEvent.click(screen.getByText('ねだる'))
    await waitFor(() => expect(submit).toHaveBeenLastCalledWith({ path: 'reserve', item: { kind: 'card', id: 'strike', price: 500 } }))
  })

  it('画面では空きがあってもサーバーで満杯と判定されたら、了承後にだけ再送する', async () => {
    const handlers = baseHandlers()
    const title = 'バックパックがいっぱいですが購入しますか？'
    handlers.onBuy.mockRejectedValueOnce(new ApiError(409, JSON.stringify({ title })))
    render(<MerchantScreen gold={5000} deck={[]} inventory={baseInventory}
      backpack={{ width: 3, height: 3, items: [] }} {...handlers} />)
    fireEvent.click(screen.getByRole('button', { name: 'Select heal_potion_small' }))
    fireEvent.click(screen.getByRole('button', { name: 'Buy heal_potion_small' }))
    expect(await screen.findByText(title)).toBeVisible()
    expect(handlers.onBuy).toHaveBeenCalledExactlyOnceWith('potion', 'heal_potion_small')
    fireEvent.click(screen.getByRole('button', { name: '購入する（500ゴールド）' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('ありがとうございます。'))
    expect(handlers.onBuy).toHaveBeenLastCalledWith('potion', 'heal_potion_small', true)
  })

  it('満杯ならキャンセルでき、購入確定時だけ了承を送る', async () => {
    const handlers = baseHandlers()
    const backpack = { width: 3, height: 3, items: [0, 1, 2].map(x => ({
      id: x + 1, shape: '#/#', position: { x, y: 0 }, origin: 'Stored' as const, definitionId: 'fire_potion', consumable: false,
    })) }
    render(<MerchantScreen gold={5000} deck={[]} inventory={baseInventory} backpack={backpack} {...handlers} />)
    fireEvent.click(screen.getByRole('button', { name: 'Select heal_potion_small' }))
    const buy = screen.getByRole('button', { name: 'Buy heal_potion_small' })
    fireEvent.click(buy)
    expect(screen.getByText('バックパックがいっぱいですが購入しますか？')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(handlers.onBuy).not.toHaveBeenCalled()
    fireEvent.click(buy)
    fireEvent.click(screen.getByRole('button', { name: '購入する（500ゴールド）' }))
    await waitFor(() => expect(handlers.onBuy).toHaveBeenCalledWith('potion', 'heal_potion_small', true))
  })

  it('3 カテゴリと価格を表示する', () => {
    render(
      <MerchantScreen
        gold={5000}
        deck={[{ id: 'strike', upgraded: false }]}
        inventory={baseInventory}
        {...baseHandlers()}
      />,
    )
    // カタログ未ロードなので raw id で表示される
    expect(screen.getAllByText('strike').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('coin_purse')).toBeDefined()
    expect(screen.getByText('heal_potion_small')).toBeDefined()
    expect(screen.getAllByText((_, el) => /500\s*ゴールド/.test(el?.textContent ?? '')).length).toBeGreaterThanOrEqual(1)
  })

  it('gold 不足時もプレビュー操作を残しつつ購入だけ無効にする', () => {
    render(
      <MerchantScreen
        gold={300}
        deck={[]}
        inventory={baseInventory}
        {...baseHandlers()}
      />,
    )
    const btn = screen.getByRole('button', { name: /select strike/i }) as HTMLButtonElement
    expect(btn.disabled).toBe(false)
    expect(btn).toHaveAttribute('aria-pressed', 'false')
    const card = btn.querySelector('.card')!
    expect(card).toHaveTextContent('通常版テキスト。')
    fireEvent.mouseDown(card, { button: 2 })
    expect(card).toHaveTextContent('強化版テキスト。')
    fireEvent.mouseUp(window, { button: 2 })
    expect(card).toHaveTextContent('通常版テキスト。')
    fireEvent.click(btn)
    expect(screen.getByRole('status')).toHaveTextContent('こちらをお買い上げになりますか？')
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /buy strike/i })).toBeDisabled()
  })

  it('onBuy は正しい引数で呼ばれる', async () => {
    const handlers = baseHandlers()
    render(
      <MerchantScreen
        gold={5000}
        deck={[]}
        inventory={baseInventory}
        {...handlers}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent('いらっしゃいませ。')
    fireEvent.click(screen.getByRole('button', { name: /select strike/i }))
    expect(screen.getByRole('status')).toHaveTextContent('こちらをお買い上げになりますか？')
    expect(screen.getByLabelText('価格 500ゴールド')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /buy strike/i }))
    await waitFor(() => expect(handlers.onBuy).toHaveBeenCalledWith('card', 'strike'))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('ありがとうございます。'))
    expect(screen.queryByText('お買い上げありがとうございます。')).not.toBeInTheDocument()
    expect(screen.queryByText('取引が完了しました。')).not.toBeInTheDocument()
  })

  it('渡された店員の言葉だけで、迎える・確かめる・買った後を伝える', async () => {
    const lines = MERCHANT_LINES.machine.classic
    render(<MerchantScreen gold={5000} deck={[]} inventory={baseInventory} lines={lines} {...baseHandlers()} />)
    expect(screen.getByRole('status')).toHaveTextContent(lines.greeting)
    fireEvent.click(screen.getByRole('button', { name: /select strike/i }))
    expect(screen.getByRole('status')).toHaveTextContent(lines.confirm)
    fireEvent.click(screen.getByRole('button', { name: /buy strike/i }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(lines.thanks))
  })

  it('詳細トレイの購入処理中は二重送信を防ぐ', async () => {
    let finish!: () => void
    const handlers = baseHandlers()
    handlers.onBuy.mockImplementation(() => new Promise<void>(resolve => { finish = resolve }))
    render(<MerchantScreen gold={5000} deck={[]} inventory={baseInventory} {...handlers} />)
    fireEvent.click(screen.getByRole('button', { name: /select strike/i }))
    const buy = screen.getByRole('button', { name: /buy strike/i })
    fireEvent.click(buy)
    fireEvent.click(buy)
    expect(handlers.onBuy).toHaveBeenCalledTimes(1)
    expect(buy).toBeDisabled()
    finish()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('ありがとうございます。'))
    expect(screen.queryByText('取引が完了しました。')).not.toBeInTheDocument()
  })

  it('discardSlotUsed=true のとき除去ボタンは disabled', () => {
    const used = { ...baseInventory, discardSlotUsed: true }
    render(
      <MerchantScreen
        gold={5000}
        deck={[{ id: 'strike', upgraded: false }]}
        inventory={used}
        {...baseHandlers()}
      />,
    )
    const btns = screen.queryAllByRole('button', { name: /discard/i })
    expect(btns.length).toBeGreaterThan(0)
    btns.forEach(b => expect((b as HTMLButtonElement).disabled).toBe(true))
  })

  it('除去ボタンを押すとデッキ一覧モーダルに遷移する', () => {
    render(
      <MerchantScreen
        gold={5000}
        deck={[{ id: 'strike', upgraded: false }, { id: 'defend', upgraded: false }]}
        inventory={baseInventory}
        {...baseHandlers()}
      />,
    )
    // 初期状態では per-card の除去ボタンはない
    expect(screen.queryByRole('button', { name: /discard strike/i })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /open discard view/i }))
    // モーダル内では deck 内の各カードに除去ボタンが表示される
    expect(screen.getByRole('button', { name: /discard strike at index 0/i })).toBeDefined()
    expect(screen.getByRole('button', { name: /discard defend at index 1/i })).toBeDefined()
    // 戻るボタンで shop モードへ
    fireEvent.click(screen.getByRole('button', { name: /^back$/i }))
    expect(screen.queryByRole('button', { name: /discard strike/i })).toBeNull()
  })

  it('除去モーダルで除去を選ぶと確認ダイアログが出て、はいで onDiscard が呼ばれる', async () => {
    const handlers = baseHandlers()
    render(
      <MerchantScreen
        gold={5000}
        deck={[{ id: 'strike', upgraded: false }]}
        inventory={baseInventory}
        {...handlers}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /open discard view/i }))
    fireEvent.click(screen.getByRole('button', { name: /discard strike at index 0/i }))
    // 確認ダイアログが表示される
    expect(screen.getByRole('dialog', { name: '削除しますか?' })).toBeDefined()
    // キャンセルすると onDiscard は呼ばれない
    fireEvent.click(screen.getByRole('button', { name: /cancel discard/i }))
    expect(handlers.onDiscard).not.toHaveBeenCalled()
    // 再度開いて確定
    fireEvent.click(screen.getByRole('button', { name: /discard strike at index 0/i }))
    fireEvent.click(screen.getByRole('button', { name: /confirm discard/i }))
    await waitFor(() => expect(handlers.onDiscard).toHaveBeenCalledWith(0))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('ありがとうございます。'))
    expect(screen.queryByText('お買い上げありがとうございます。')).not.toBeInTheDocument()
  })

  it('カード除去に失敗した場合は確認ダイアログ内ですぐ通知する', async () => {
    const handlers = baseHandlers()
    handlers.onDiscard.mockRejectedValueOnce(new Error('discard failed'))
    render(
      <MerchantScreen
        gold={5000}
        deck={[{ id: 'strike', upgraded: false }]}
        inventory={baseInventory}
        {...handlers}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /open discard view/i }))
    fireEvent.click(screen.getByRole('button', { name: /discard strike at index 0/i }))
    fireEvent.click(screen.getByRole('button', { name: /confirm discard/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent('カードを削除できませんでした。')
    expect(screen.getByRole('dialog', { name: '削除しますか?' })).toBeInTheDocument()
  })

  it('立ち去るボタンで onLeave が呼ばれる', async () => {
    const handlers = baseHandlers()
    render(
      <MerchantScreen
        gold={5000}
        deck={[]}
        inventory={baseInventory}
        {...handlers}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /leave/i }))
    await waitFor(() => expect(handlers.onLeave).toHaveBeenCalledTimes(1))
  })
})
