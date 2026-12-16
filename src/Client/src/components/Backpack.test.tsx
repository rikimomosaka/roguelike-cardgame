import { render, fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { BackpackDto, PackItem } from '../api/types'
import { BackpackButton, BackpackWindow } from './Backpack'
import { cells, fits, needsSorting, spaceLeft } from './packLayout'

vi.mock('../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({ catalog: {}, names: { strike: '一閃' } }),
  usePotionCatalog: () => ({ catalog: {
    health_potion: { name: '回復薬', usableOutsideBattle: true },
    fire_potion: { name: '火炎瓶', usableOutsideBattle: false },
  } }),
}))

const potion: PackItem = {
  id: 13, origin: 'Stored', definitionId: 'health_potion', consumable: false, shape: '#/#',
  position: { x: 2, y: 0 },
}
const card: PackItem = {
  id: 21, origin: 'RewardCard', definitionId: 'strike', consumable: false,
  card: { id: 'strike', upgraded: false }, position: null, shape: '##/##/##',
}
const pack = (...items: PackItem[]): BackpackDto => ({ width: 3, height: 3, items })
const button = (name: string) => screen.getByRole('button', { name })

describe('バックパック', () => {
  it.each([false, true])('旧サーバーで情報がない時も閉じられ、空のバッグとは区別する（戦闘 %s）', battle => {
    const onClose = vi.fn()
    const onEdit = vi.fn()
    const { rerender } = render(<BackpackButton battle={battle} onClick={vi.fn()} />)
    expect(button('バックパック')).toHaveTextContent('空き —')

    const props = { battle, onClose, onEdit }
    rerender(<BackpackWindow {...props} bag={undefined} />)
    const dialog = screen.getByRole('dialog', { name: 'バックパック' })
    expect(dialog).toHaveTextContent('バックパックの情報が届いていません')
    expect(button('空き 1列 1行')).toBeDisabled()
    fireEvent.click(within(dialog).getByRole('button', { name: '閉じる' }))
    expect(onClose).toHaveBeenCalledOnce()
    expect(onEdit).not.toHaveBeenCalled()

    rerender(<BackpackWindow {...props} bag={pack()} />)
    expect(dialog).toHaveTextContent('空き 9 / 9')
    expect(dialog).toHaveTextContent('中は空です')
    expect(button('空き 1列 1行')).toBeEnabled()
  })

  it('左下原点で、自分の占有位置を除いて別の品と境界を判定する', () => {
    const bag = pack(potion, card)
    expect(spaceLeft(bag)).toBe(7)
    expect(fits(bag, card, { x: 0, y: 0 })).toBe(true)
    expect(fits(bag, card, { x: 1, y: 0 })).toBe(false)
    expect(fits(bag, card, { x: 0, y: 1 })).toBe(false)
    expect(fits(bag, potion, { x: 2, y: 1 })).toBe(true)
    expect(cells({ ...potion, shape: '.#/##' }, { x: 0, y: 0 }))
      .toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }])
    expect(needsSorting(pack({ ...card, position: { x: 0, y: 0 }, consumable: true }))).toBe(true)
  })

  it('収納前にも報酬カードを選び直せる', () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    render(<BackpackWindow bag={pack(potion, card)} onEdit={onEdit} onClose={vi.fn()} />)
    fireEvent.click(button('選び直す'))
    expect(onEdit).toHaveBeenCalledWith({ action: 'reselect', itemId: card.id })
  })

  it('見た目の位置から個体番号と左下の座標を送信する', () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    render(<BackpackWindow bag={pack(potion, card)} onEdit={onEdit} onClose={vi.fn()} />)
    fireEvent.click(button('空き 1列 1行'))
    expect(onEdit).toHaveBeenCalledWith({ action: 'move', itemId: card.id, position: { x: 0, y: 0 } })
  })

  it('Esc でも外の既存品と新規品をまとめて確認し、承認した個体だけを送る', () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    render(<BackpackWindow bag={pack({ ...potion, position: null }, card)} onEdit={onEdit} onClose={vi.fn()} />)
    fireEvent.keyDown(window, { key: 'Escape' })
    const confirm = screen.getByRole('alertdialog')
    expect(within(confirm).getByText('回復薬、一閃')).toBeInTheDocument()
    fireEvent.click(button('戻る'))
    expect(onEdit).not.toHaveBeenCalled()
    fireEvent.click(button('閉じる'))
    fireEvent.click(button('手放して閉じる'))
    expect(onEdit).toHaveBeenCalledWith({ action: 'close', confirmed: [13, 21], rewardCardId: 21 })
  })

  it('マップでは新規の薬も外で使用できる。投票後や戦闘の整理中は使えない', () => {
    const bag = pack({ ...potion, position: null, origin: 'Event' })
    const props = { bag, onEdit: vi.fn().mockResolvedValue(undefined), onClose: vi.fn() }
    const { rerender } = render(<BackpackWindow {...props} locked="投票済み" />)
    expect(button('使う')).toBeDisabled()
    rerender(<BackpackWindow {...props} battle />)
    expect(button('使う')).toBeDisabled()
    rerender(<BackpackWindow {...props} />)
    fireEvent.click(button('使う'))
    expect(props.onEdit).toHaveBeenCalledWith({ action: 'use', itemId: potion.id })
  })

  it('戦闘中の使用上限と個体ごとの狙いを扱う', () => {
    const props = { battle: true, onUse: vi.fn(), onEdit: vi.fn(), onClose: vi.fn() }
    const bag = pack(potion)
    const { rerender } = render(<BackpackWindow {...props} bag={{ ...bag, restrictions: { 13: '使用上限' } }} />)
    expect(button('使う')).toBeDisabled()
    rerender(<BackpackWindow {...props} bag={{ ...bag, targets: { 13: 'Ally' } }} />)
    fireEvent.click(button('使う'))
    expect(props.onUse).toHaveBeenCalledWith(potion.id)
  })
})
