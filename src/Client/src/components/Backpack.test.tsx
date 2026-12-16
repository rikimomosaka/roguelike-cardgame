import { render, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BackpackDto, PackItem } from '../api/types'
import * as stage from '../stage'
import { BackpackButton, BackpackWindow } from './Backpack'
import { cells, fits, needsSorting, spaceLeft } from './packLayout'

vi.mock('../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({ catalog: { strike: {
    name: '一閃', cost: 2, upgradedCost: 1, cardType: 'Attack', rarity: 2, poolClass: 'Striker',
    description: '敵に6ダメージ', upgradedDescription: '敵に9ダメージ',
  } }, names: { strike: '一閃' } }),
  usePotionCatalog: () => ({ catalog: {
    health_potion: { name: '回復薬', usableOutsideBattle: true, description: 'HPを回復する' },
    fire_potion: { name: '火炎瓶', usableOutsideBattle: false, description: '敵を燃やす' },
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
const storedCard: PackItem = {
  ...card, origin: 'Stored', consumable: true, position: { x: 0, y: 0 },
}
const pack = (...items: PackItem[]): BackpackDto => ({ width: 3, height: 3, items })
const button = (name: string) => screen.getByRole('button', { name })

// jsdom には実際のヒットテストがない。キャプチャ中のイベントは掴んだボタンへ届く。
function startDrag(source: HTMLElement, target: Element | null) {
  const hit = vi.fn(() => target)
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: hit })
  fireEvent.pointerDown(source, { pointerId: 7, button: 0, clientX: 10, clientY: 10 })
  fireEvent.pointerMove(source, { pointerId: 7, clientX: 100, clientY: 80 })
  return hit
}
function drop(source: HTMLElement) {
  fireEvent.pointerUp(source, { pointerId: 7, clientX: 100, clientY: 80 })
  fireEvent.click(source, { detail: 1 })
}
afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(document, 'elementFromPoint')
})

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

  it('最後に選んだ品の説明を保ち、掴んでいる間だけその品を優先する', () => {
    const fire = { ...potion, id: 14, definitionId: 'fire_potion', position: null }
    const onEdit = vi.fn()
    render(<BackpackWindow bag={pack(potion, fire)} onEdit={onEdit} onClose={vi.fn()} />)
    fireEvent.click(button('回復薬 3列 1行'))
    const source = button('火炎瓶')
    fireEvent.mouseEnter(source)
    expect(screen.getByText('HPを回復する')).toBeVisible()
    expect(screen.queryByText('敵を燃やす')).toBeNull()
    startDrag(source, button('空き 1列 1行'))
    expect(screen.getByText('敵を燃やす')).toBeVisible()
    expect(screen.queryByText('HPを回復する')).toBeNull()
    fireEvent.pointerCancel(source, { pointerId: 7 })
    expect(screen.getByText('HPを回復する')).toBeVisible()
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('仮置きの報酬カードを実際のカードの姿で掴み、6マスを予告して1回だけ収納する', () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    const { container } = render(<BackpackWindow bag={pack(potion, card)} onEdit={onEdit} onClose={vi.fn()} />)
    const source = button('一閃')
    expect(source.querySelector('.card--type-attack.card--pool-striker .card__name')).toHaveTextContent('一閃')
    startDrag(source, button('空き 1列 1行'))
    expect(container.querySelectorAll('[data-preview]')).toHaveLength(6)
    expect(container.querySelector('.pack-drag .card__cost-n')).toHaveTextContent('2')
    drop(source)
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onEdit).toHaveBeenCalledWith({ action: 'move', itemId: card.id, position: { x: 0, y: 0 } })
  })

  it('縮小した画面で仮置きのカードを右上から掴んでも、指したマスと左下の位置が一致する', () => {
    vi.spyOn(stage, 'stageScale').mockReturnValue(0.5)
    const onEdit = vi.fn().mockResolvedValue(undefined)
    const { container } = render(<BackpackWindow bag={pack(potion, card)} onEdit={onEdit} onClose={vi.fn()} />)
    const source = button('一閃')
    vi.spyOn(source, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 16, 36))
    vi.spyOn(container.querySelector('.pack-layer')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 640, 360))
    startDrag(source, button('空き 2列 3行'))
    expect(container.querySelector('.pack-drag')).toHaveStyle({ left: '104px', bottom: '400px' })
    expect(button('空き 1列 1行')).toHaveAttribute('data-preview', 'valid')
    drop(source)
    expect(onEdit).toHaveBeenCalledWith({ action: 'move', itemId: card.id, position: { x: 0, y: 0 } })
  })

  it('短いクリックは選択し、続けて自分の上のマスを押せば重なる位置にも移せる', () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    render(<BackpackWindow bag={pack(potion, card)} onEdit={onEdit} onClose={vi.fn()} />)
    const source = button('回復薬 3列 2行')
    fireEvent.pointerDown(source, { pointerId: 7, button: 0, clientX: 99, clientY: 81 })
    expect(screen.getByText('HPを回復する')).toBeVisible()
    fireEvent.pointerMove(source, { pointerId: 7, clientX: 100, clientY: 80 })
    drop(source)
    expect(screen.getByText('HPを回復する')).toBeVisible()
    expect(onEdit).not.toHaveBeenCalled()
    fireEvent.click(source)
    expect(onEdit).toHaveBeenCalledWith({ action: 'move', itemId: potion.id, position: { x: 2, y: 1 } })
  })

  it('キャプチャを失ったドラッグを破棄し、次のクリックを受け付ける', () => {
    const onEdit = vi.fn()
    const { container } = render(<BackpackWindow bag={pack(potion, card)} onEdit={onEdit} onClose={vi.fn()} />)
    const source = button('回復薬 3列 2行')
    startDrag(source, button('空き 1列 2行'))
    fireEvent.lostPointerCapture(source, { pointerId: 7 })
    expect(container.querySelector('.pack-drag')).toBeNull()
    drop(source)
    expect(screen.getByRole('button', { name: '一閃' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.pointerDown(source, { button: 0, pointerId: 7 })
    drop(source)
    expect(screen.getByText('HPを回復する')).toBeVisible()
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('上のマスを掴んで盤面内を移動し、離した時点の左下を送る', () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    render(<BackpackWindow bag={pack(potion)} onEdit={onEdit} onClose={vi.fn()} />)
    const source = button('回復薬 3列 2行')
    const hit = startDrag(source, button('空き 1列 2行'))
    hit.mockReturnValue(button('空き 2列 3行'))
    drop(source)
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onEdit).toHaveBeenCalledWith({ action: 'move', itemId: potion.id, position: { x: 1, y: 1 } })
  })

  it('マップでもカードと説明の使用回数・キーワード・効果を別々の行に表示する', () => {
    const bag = { ...pack(storedCard), cards: { 21: {
      instanceId: 'c', cardDefinitionId: 'strike', isUpgraded: false, currentCost: 2, originalCost: 2,
      costOverride: null, adjustedDescription: 'ターン中1度だけ使用可能(1/1)。\n[K:wild]/[K:exhaust]\n攻撃。',
      adjustedUpgradedDescription: null,
    } } }
    const { container } = render(<BackpackWindow bag={bag} onEdit={vi.fn()} onClose={vi.fn()} />)
    for (const selector of ['.pack-board', '.pack-description']) {
      const lines = container.querySelectorAll(selector + ' .card-desc-line')
      expect([...lines].map(line => line.textContent)).toEqual(['ターン中1度だけ使用可能(1/1)。', 'ワイルド/喪失/消耗', '攻撃。'])
      expect(lines[0]).toHaveClass('card-desc-line--usage-limit-reached')
    }
    expect(screen.queryByRole('button', { name: '手札に加える' })).toBeNull()
  })

  it.each(['ボタン', 'ドラッグ'])('%sで収納カードだけを手札に加え、成功時に閉じる', async method => {
    const props = { battle: true, onUse: vi.fn(), onEdit: vi.fn().mockResolvedValue(undefined), onClose: vi.fn() }
    const { container } = render(<BackpackWindow {...props} bag={pack(potion, storedCard)} />)
    const source = button('一閃 2列 3行')
    if (method === 'ドラッグ') {
      const hit = startDrag(source, null)
      const hand = container.querySelector('.pack-hand-drop')
      expect(hand).not.toBeNull()
      hit.mockReturnValue(hand)
      fireEvent.pointerMove(source, { pointerId: 7, clientX: 620, clientY: 655 })
      expect(hand).toHaveAttribute('data-drop', 'true')
      drop(source)
    } else {
      fireEvent.click(source)
      expect(screen.queryByRole('button', { name: '使う' })).toBeNull()
      fireEvent.click(button('手札に加える'))
    }
    await waitFor(() => expect(props.onClose).toHaveBeenCalledOnce())
    expect(props.onUse).not.toHaveBeenCalled()
    expect(props.onEdit).toHaveBeenCalledOnce()
    expect(props.onEdit).toHaveBeenCalledWith({ action: 'addToHand', itemId: storedCard.id })
  })

  it('満杯、整理中、READY後、薬のドラッグには手札への移動先が出ない', () => {
    const props = { battle: true, onEdit: vi.fn(), onClose: vi.fn() }
    const { container, rerender } = render(<BackpackWindow {...props} bag={pack(potion)} />)
    for (const [bag, locked] of [
      [{ ...pack(storedCard), restrictions: { 21: '手札がいっぱいです' } }, undefined],
      [pack(storedCard, { ...potion, position: null }), undefined],
      [pack(storedCard), 'READY'],
      [pack(potion), undefined],
    ] as const) {
      rerender(<BackpackWindow {...props} bag={bag} locked={locked} initialId={21} />)
      const source = button(bag.items[0].card ? '一閃 2列 3行' : '回復薬 3列 1行')
      fireEvent.click(source)
      if (bag.items[0].card) expect(button('手札に加える')).toBeDisabled()
      startDrag(source, container.querySelector('.pack-layer'))
      expect(container.querySelector('.pack-hand-drop')).toBeNull()
      drop(source)
    }
    expect(props.onEdit).not.toHaveBeenCalled()
  })

  it('手札へ移せなかった場合は窓を閉じない', async () => {
    const onClose = vi.fn()
    const onEdit = vi.fn().mockRejectedValue(new Error('手札がいっぱいです'))
    render(<BackpackWindow battle bag={pack(storedCard)} onEdit={onEdit} onClose={onClose} />)
    fireEvent.click(button('手札に加える'))
    expect(await screen.findByRole('status')).toHaveTextContent('手札がいっぱいです')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('収納カードは戦闘中のコストと強化後の説明を使い、どのマスからも仮置きへ出せる', () => {
    const stored = { ...card, position: { x: 0, y: 0 }, card: { id: 'strike', upgraded: true }, consumable: true }
    const bag = { ...pack(stored), cards: { 21: {
      instanceId: 'c', cardDefinitionId: 'strike', isUpgraded: true, currentCost: 0, originalCost: 2,
      costOverride: 0, adjustedDescription: '敵に8ダメージ', adjustedUpgradedDescription: '敵に11ダメージ',
    } } }
    const onEdit = vi.fn().mockResolvedValue(undefined)
    const { container } = render(<BackpackWindow battle bag={bag} onEdit={onEdit} onClose={vi.fn()} />)
    expect(container.querySelectorAll('.pack-board .card')).toHaveLength(1)
    expect(container.querySelector('.card__cost--current')).toHaveTextContent('0')
    expect(container.querySelector('.card__desc')).toHaveTextContent('敵に11ダメージ')
    expect(container.querySelector('.pack-info')).toHaveTextContent('敵に11ダメージ')
    const source = button('一閃+ 2列 3行')
    startDrag(source, screen.getByText('仮置き'))
    drop(source)
    expect(onEdit).toHaveBeenCalledWith({ action: 'move', itemId: card.id, position: null })
  })

  it('重なり・はみ出し・元の場所・窓外・操作禁止時には移動も閉じる操作もしない', () => {
    const small = { ...potion, id: 14, shape: '#', position: { x: 0, y: 0 } }
    const props = { bag: pack(potion, small), onEdit: vi.fn(), onClose: vi.fn() }
    const { rerender } = render(<BackpackWindow {...props} />)
    const source = button('回復薬 3列 2行')
    for (const target of [button('空き 1列 2行'), button('空き 2列 1行'), source, null]) {
      startDrag(source, target)
      drop(source)
    }
    rerender(<BackpackWindow {...props} locked="投票済み" />)
    startDrag(source, button('空き 2列 2行'))
    drop(source)
    expect(props.onEdit).not.toHaveBeenCalled()
    expect(props.onClose).not.toHaveBeenCalled()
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
