import { act, render, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BackpackDto, PackItem } from '../api/types'
import * as stage from '../stage'
import { BackpackButton, BackpackWindow } from './Backpack'
import { cells, fits, needsSorting, occupiedCellCount } from './packLayout'
import { TooltipHost } from './Tooltip'

vi.mock('../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))

vi.mock('../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({ catalog: { strike: {
    name: '一閃', cost: 2, upgradedCost: 1, cardType: 'Attack', rarity: 2, poolClass: 'Striker',
    description: '敵に6ダメージ', upgradedDescription: '敵に9ダメージ',
  } }, names: { strike: '一閃' } }),
  usePotionCatalog: () => ({ catalog: {
    arle_dawn: { id: 'arle_dawn', name: '暁光の神薬', description: '[K:battleOnly]\n神薬' },
    health_potion: { id: 'health_potion', name: '回復薬', usableOutsideBattle: true, description: 'HPを回復する' },
    fire_potion: { name: '火炎瓶', usableOutsideBattle: false, description: '(0/2) 敵を燃やす', usesPerTurn: 2 },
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
const css = readFileSync('src/components/Backpack.css', 'utf8')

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
  const dawn = { ...potion, id: 1, definitionId: 'arle_dawn', brewed: true, position: { x: 0, y: 0 } }
  const mixBag: BackpackDto = {
    ...pack(dawn, { ...dawn, id: 2, position: { x: 1, y: 0 } }, potion),
    recipes: {
      1: {
        2: { resultId: null, copy: false, draw: true },
        13: { resultId: 'health_potion', copy: true, draw: false },
      },
      2: { 13: { resultId: 'health_potion', copy: true, draw: false } },
    },
  }

  it('素材の上端を調合元の下端に重ねると結果を示し、離した時だけ調合元を先に送る', async () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    const { container } = render(<BackpackWindow battle bag={mixBag} onClose={vi.fn()} onEdit={onEdit} />)
    const source = button('回復薬 3列 2行')
    startDrag(source, button('暁光の神薬 1列 1行'))
    expect(screen.getByRole('status')).toHaveTextContent('離して調合')
    expect(screen.getByRole('status')).toHaveTextContent('回復薬を複製')
    expect(screen.getByRole('status')).toHaveTextContent('HPを回復する')
    expect(screen.getByLabelText('用語の説明')).toHaveTextContent('調合品')
    expect(container.querySelector('.pack-selection')).toHaveStyle({ left: '0px', bottom: '0px' })
    expect(container.querySelector('[data-preview=invalid]')).toBeNull()
    expect(screen.queryByRole('group', { name: '調合領域' })).toBeNull()
    expect(onEdit).not.toHaveBeenCalled()
    drop(source)
    await waitFor(() => expect(button('調合')).toBeEnabled())
    expect(screen.queryByText('離して調合')).toBeNull()
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onEdit).toHaveBeenCalledWith({ action: 'mix', itemId: 1, secondItemId: 13 })
  })

  it('離したマスで再判定し、調合元から空きへ移った時は掴んだ位置を保って移動する', async () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    render(<BackpackWindow battle bag={mixBag} onClose={vi.fn()} onEdit={onEdit} />)
    const source = button('回復薬 3列 2行')
    const hit = startDrag(source, button('暁光の神薬 1列 2行'))
    expect(screen.getByText('離して調合')).toBeVisible()
    hit.mockReturnValue(button('空き 3列 3行'))
    drop(source)
    await waitFor(() => expect(button('使用')).toBeEnabled())
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onEdit).toHaveBeenCalledWith({ action: 'move', itemId: 13, position: { x: 2, y: 1 } })
  })

  it('逆順・抽選不可・指先が空きで端だけ重なる時は通常の配置判定を保つ', () => {
    const onEdit = vi.fn()
    render(<BackpackWindow battle bag={mixBag} onClose={vi.fn()} onEdit={onEdit} />)
    const base = button('暁光の神薬 1列 1行')
    for (const [source, target] of [
      [base, button('回復薬 3列 1行')],
      [button('暁光の神薬 2列 1行'), base],
      [button('回復薬 3列 2行'), button('空き 1列 3行')],
    ]) {
      startDrag(source, target)
      expect(screen.queryByText('離して調合')).toBeNull()
      drop(source)
      expect(screen.getByRole('status')).toHaveTextContent('ここには置けません。')
    }
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('同名の別個体で抽選可能な時は盤上で予告し、キャンセルで消す', () => {
    const onEdit = vi.fn()
    render(<BackpackWindow battle bag={{ ...mixBag, canDrawPotions: true }} onClose={vi.fn()} onEdit={onEdit} />)
    const source = button('暁光の神薬 2列 1行')
    startDrag(source, button('暁光の神薬 1列 2行'))
    expect(screen.getByRole('status')).toHaveTextContent('ポーションを2本抽選')
    fireEvent.pointerCancel(source, { pointerId: 7 })
    expect(screen.queryByRole('status')).toBeNull()
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('調合欄を開いている間は盤上の別の組み合わせに切り替えない', () => {
    const onEdit = vi.fn()
    render(<BackpackWindow battle bag={mixBag} onClose={vi.fn()} onEdit={onEdit} />)
    fireEvent.click(button('調合'))
    const source = button('回復薬 3列 1行')
    startDrag(source, button('暁光の神薬 2列 1行'))
    expect(screen.queryByText('離して調合')).toBeNull()
    drop(source)
    expect(screen.getByRole('group', { name: '調合領域' })).toBeVisible()
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('専用薬からだけ調合を開き、複製・抽選の条件を確認して2本目の個体を送る', async () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    render(<BackpackWindow battle bag={mixBag} onClose={vi.fn()} onEdit={onEdit} />)
    fireEvent.click(button('回復薬 3列 1行'))
    expect(screen.queryByRole('button', { name: '調合' })).toBeNull()
    fireEvent.click(button('暁光の神薬 1列 1行'))
    fireEvent.click(button('調合'))
    const tray = screen.getByRole('group', { name: '調合領域' })
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.queryByText('廃棄')).toBeNull()
    expect(within(tray).getByRole('button', { name: '暁光の神薬' })).toBeVisible()
    expect(button('空き 1列 1行')).toBeDisabled()
    const blocked = button('暁光の神薬 2列 1行')
    startDrag(blocked, tray)
    expect(screen.getByText(/図鑑でポーションを解放/)).toBeVisible()
    drop(blocked)
    expect(onEdit).not.toHaveBeenCalled()
    const source = button('回復薬 3列 1行')
    startDrag(source, button('空き 1列 1行'))
    drop(source)
    expect(onEdit).not.toHaveBeenCalled()
    startDrag(source, tray)
    expect(screen.getByText('回復薬を複製')).toBeVisible()
    drop(source)
    await waitFor(() => expect(screen.getByText('廃棄')).toBeVisible())
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onEdit).toHaveBeenCalledWith({ action: 'mix', itemId: 1, secondItemId: 13 })
  })
  it('説明のマス数と形は個体に合わせ、空きマスは数えない', () => {
    const item = { ...potion, position: { x: 0, y: 0 }, shape: '##/#.' }
    render(<TooltipHost><BackpackWindow battle bag={pack(item)} onEdit={vi.fn()} onClose={vi.fn()} /></TooltipHost>)
    fireEvent.mouseEnter(screen.getByRole('button', { name: /1列 1行/ }))
    const tip = screen.getByRole('tooltip')
    expect(tip).toHaveTextContent('3マス')
    const grid = within(tip).getByRole('img', { name: '■■／■□' })
    expect(Array.from(grid.children, cell => cell.hasAttribute('data-filled'))).toEqual([true, true, true, false])
  })

  it('調合品のバッジは「調合品」と出し、字の大きさの基準になるマスの幅を盤面に渡す', () => {
    const brewed = { ...potion, id: 1, brewed: true, position: { x: 0, y: 0 } }
    const { container } = render(<BackpackWindow battle bag={pack(brewed, potion)} onEdit={vi.fn()} onClose={vi.fn()} />)
    const badges = container.querySelectorAll('.pack-brewed')
    expect(badges).toHaveLength(1)
    expect(badges[0].textContent).toBe('調合品')
    expect(badges[0].closest('.pack-piece')).toHaveAttribute('data-item-id', '1')
    // 3 文字になったので、狭いマス（7 マス以上の盤面）でも隣の品へはみ出さないよう、字の大きさをマスの幅から決める。
    const board = container.querySelector<HTMLElement>('.pack-board')!
    expect(board.style.getPropertyValue('--pack-cell')).toBe('41px')
    expect(board.style.getPropertyValue('--pack-cell')).toBe(board.style.gridAutoRows)
    expect(css.replace(/\r\n/g, '\n')).toMatch(/\.pack-brewed \{[^}]*font-size:min\(11px,calc\(\(var\(--pack-cell,41px\) - 5px\) \/ 3\)\)/)
  })

  it('調合品と戦闘中の補足は本文に重ねず、説明ポップだけに出す', () => {
    const dawn = { ...potion, definitionId: 'arle_dawn', brewed: true }
    render(<TooltipHost><BackpackWindow battle bag={pack(dawn)} onEdit={vi.fn()} onClose={vi.fn()} /></TooltipHost>)
    fireEvent.mouseEnter(button('暁光の神薬 3列 1行'))
    const tip = screen.getByRole('tooltip')
    expect(tip.querySelector('.tip__desc')).toHaveTextContent('戦闘中/調合品')
    expect(tip.querySelector('.tip__desc')).not.toHaveTextContent('消滅')
    expect(tip.querySelector('.tip__refs')).toHaveTextContent('戦闘終了後に消滅する。')
    expect(tip.querySelector('.tip__refs')).toHaveTextContent('戦闘中のみ使用できる。')
  })

  it.each([false, true])('旧サーバーで情報がない時も閉じられ、空のバッグとは区別する（戦闘 %s）', battle => {
    const onClose = vi.fn()
    const onEdit = vi.fn()
    const { rerender } = render(<BackpackButton battle={battle} onClick={vi.fn()} />)
    expect(button('バックパック')).toHaveTextContent(/^—$/)

    const props = { battle, onClose, onEdit }
    rerender(<BackpackWindow {...props} bag={undefined} />)
    const dialog = screen.getByRole('dialog', { name: 'バックパック' })
    expect(dialog.querySelector('header span')?.textContent).toBe('—')
    expect(dialog).toHaveTextContent('バックパックの情報が届いていません')
    expect(button('空き 1列 1行')).toBeDisabled()
    fireEvent.click(within(dialog).getByRole('button', { name: '閉じる' }))
    expect(onClose).toHaveBeenCalledOnce()
    expect(onEdit).not.toHaveBeenCalled()

    rerender(<BackpackWindow {...props} bag={pack()} />)
    expect(dialog).toHaveTextContent('0/9')
    expect(dialog).not.toHaveTextContent('中は空です')
    expect(button('空き 1列 1行')).toBeEnabled()
  })

  it.each([false, true])('入口と見出しは廃棄ゾーンと穴を除いた使用中のマス数を表示する（戦闘 %s）', battle => {
    const { rerender } = render(<></>)
    for (const [bag, label] of [
      [pack(), '0/9'],
      [pack(potion, card), '2/9'],
      [pack(potion, { ...storedCard, origin: 'RewardCard' }), '8/9'],
      [pack(storedCard, potion), '8/9'],
      [pack(storedCard, { ...potion, position: null }), '6/9'],
      [{ ...pack({ ...potion, shape: '##/#.' }, card), width: 4 }, '3/12'],
      [pack(storedCard, potion, { ...potion, id: 14, shape: '#', position: { x: 2, y: 2 } }), '9/9'],
    ] as const) {
      rerender(<>
        <BackpackButton battle={battle} bag={bag} onClick={vi.fn()} />
        <BackpackWindow battle={battle} bag={bag} onClose={vi.fn()} onEdit={vi.fn()} />
      </>)
      expect(button('バックパック').textContent).toBe(label)
      expect(screen.getByRole('dialog').querySelector('header span')?.textContent).toBe(label)
    }
  })

  it('左下原点で、自分の占有位置を除いて別の品と境界を判定する', () => {
    const bag = pack(potion, card)
    expect(occupiedCellCount(bag)).toBe(2)
    expect(fits(bag, card, { x: 0, y: 0 })).toBe(true)
    expect(fits(bag, card, { x: 1, y: 0 })).toBe(false)
    expect(fits(bag, card, { x: 0, y: 1 })).toBe(false)
    expect(fits(bag, potion, { x: 2, y: 1 })).toBe(true)
    expect(cells({ ...potion, shape: '.#/##' }, { x: 0, y: 0 }))
      .toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }])
    expect(needsSorting(pack({ ...card, position: { x: 0, y: 0 }, consumable: true }))).toBe(true)
  })

  it.each([false, true])('廃棄へはドラッグで移し、下には選択中の操作と閉じるだけを表示する（戦闘 %s）', async battle => {
    const props = { battle, onEdit: vi.fn(), onClose: vi.fn() }
    const { rerender } = render(<BackpackWindow {...props} bag={pack()} />)
    const panel = screen.getByRole('dialog')
    const footer = panel.querySelector('footer')!
    expect(panel.querySelector('.pack-board')?.nextElementSibling).toHaveTextContent('廃棄')
    expect(screen.getByText('廃棄').parentElement?.nextElementSibling).toBe(footer)
    expect(panel).not.toHaveTextContent('仮置き')
    const close = button('閉じる')
    const actions = () => within(footer).getAllByRole('button')
    expect(actions()).toEqual([close])
    expect(close).toHaveFocus()
    rerender(<BackpackWindow {...props} bag={pack(storedCard, potion)} />)
    expect(actions()).toEqual(battle ? [button('手札に加える'), close] : [close])
    const frame = () => panel.querySelector<SVGSVGElement>('.pack-selection')
    expect(frame()).toHaveAttribute('viewBox', '0 0 2 3')
    const source = button('回復薬 3列 2行')
    fireEvent.click(source)
    expect(actions()).toEqual([button('使用'), close])
    expect(frame()).toHaveAttribute('viewBox', '0 0 1 2')
    startDrag(source, screen.getByText('廃棄'))
    expect(frame()).toBeNull()
    await act(async () => { drop(source) })
    expect(props.onEdit).toHaveBeenCalledWith({ action: 'move', itemId: potion.id, position: null })
    rerender(<BackpackWindow {...props} bag={pack(storedCard, { ...potion, position: null })} />)
    expect(actions()).toEqual([button('使用'), close])
    expect(button('回復薬')).toContainElement(frame())
  })

  it.each([false, true])('3×3から6×6までマスと窓の寸法を保ち、盤面を中央に収める（戦闘 %s）', battle => {
    // jsdom にはレイアウト計算がないので、実際のスタイルシートの固定寸法と配置を検査する。
    const view = (bag: BackpackDto, locked?: string) => <>
      <style>{css}</style>
      <BackpackWindow bag={bag} battle={battle} locked={locked} onEdit={vi.fn()} onClose={vi.fn()} />
    </>
    const { container, rerender } = render(view(pack()))
    const panel = screen.getByRole('dialog')
    const board = container.querySelector<HTMLElement>('.pack-board')!
    const dimensions = () => {
      const style = getComputedStyle(panel)
      return [style.width, style.height, style.gridTemplateRows, board.style.gridAutoRows]
    }
    const initial = dimensions()
    const [width, height, rows] = initial
    const [header, , tray, controls] = rows.split(' ').map(parseFloat)
    expect(getComputedStyle(board).placeSelf).toBe('center')
    expect(getComputedStyle(panel.querySelector('footer')!).justifyContent).toBe('flex-end')
    const actions = getComputedStyle(panel.querySelector('.pack-controls .pack-actions')!)
    expect(actions.display).toBe('grid')
    expect(actions.gridTemplateColumns).toBe('1fr auto 1fr')
    expect(getComputedStyle(panel.querySelector('.pack-context')!).gridColumn).toBe('2')
    expect(getComputedStyle(button('閉じる')).justifySelf).toBe('end')
    rerender(view(pack(potion, card)))
    fireEvent.click(button('回復薬 3列 2行'))
    expect(dimensions()).toEqual(initial)
    rerender(view(pack(potion, { ...storedCard, position: null }), '長い操作制限の説明'.repeat(10)))
    expect(dimensions()).toEqual(initial)
    fireEvent.click(button('閉じる'))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(dimensions()).toEqual(initial)
    fireEvent.click(button('戻る'))
    const style = getComputedStyle(panel)
    const availableWidth = parseFloat(width) - 2 * (parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth))
    const availableHeight = parseFloat(height) - 2 * (parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth))
      - header - tray - controls
    for (const [w, h] of [[4, 3], [3, 5], [6, 6], [9, 9]]) {
      rerender(view({ ...pack(potion, card), width: w, height: h }))
      expect(dimensions().slice(0, 3)).toEqual([width, height, rows])
      if (Math.max(w, h) <= 6) expect(board.style.gridAutoRows).toBe(initial[3])
      const size = parseFloat(board.style.gridAutoRows)
      const border = 2 * parseFloat(getComputedStyle(board).borderTopWidth)
      expect(w * size + border).toBeLessThan(availableWidth)
      expect(h * size + border).toBeLessThan(availableHeight)
    }
  })

  it('縦2マスの薬は最上段まで緑にし、最上段から予告した位置に収納できる', async () => {
    const onEdit = vi.fn()
    const bag = pack(storedCard, { ...potion, position: null })
    const { container } = render(<BackpackWindow bag={bag} onEdit={onEdit} onClose={vi.fn()} />)
    const top = button('空き 3列 3行')
    fireEvent.click(button('回復薬'))
    expect(container.querySelectorAll('[data-possible]')).toHaveLength(3)
    expect(top).toHaveAttribute('data-possible')
    fireEvent.mouseEnter(top)
    expect(top).toHaveAttribute('data-preview', 'valid')
    expect(button('空き 3列 2行')).toHaveAttribute('data-preview', 'valid')
    expect(button('空き 3列 1行')).not.toHaveAttribute('data-preview')
    await act(async () => { fireEvent.click(top) })
    expect(onEdit).toHaveBeenCalledWith({ action: 'move', itemId: potion.id, position: { x: 2, y: 1 } })
  })

  it('ドラッグ中もカードが収まる6マスだけを緑にし、右上の孤立した空きマスは含めない', () => {
    const { container } = render(<BackpackWindow bag={pack(potion, card)} onEdit={vi.fn()} onClose={vi.fn()} />)
    const possible = () => container.querySelectorAll('[data-possible]')
    expect(possible()).toHaveLength(6)
    const hit = startDrag(button('一閃'), null)
    expect(possible()).toHaveLength(6)
    hit.mockReturnValue(button('空き 1列 1行'))
    fireEvent.pointerMove(button('一閃'), { pointerId: 7, clientX: 110, clientY: 100 })
    expect(possible()).toHaveLength(6)
    expect(button('空き 2列 3行')).toHaveAttribute('data-possible')
    expect(button('空き 3列 3行')).not.toHaveAttribute('data-possible')
  })

  it('L字の穴と、他の品が塞いで全体が収まらない空きマスは緑にしない', () => {
    const bag = { width: 2, height: 2, items: [{ ...potion, position: null, shape: '##/#.' }] }
    const props = { onEdit: vi.fn(), onClose: vi.fn() }
    const { container, rerender } = render(<BackpackWindow {...props} bag={bag} />)
    expect(container.querySelectorAll('[data-possible]')).toHaveLength(3)
    expect(button('空き 2列 1行')).not.toHaveAttribute('data-possible')
    const blocker = { ...potion, id: 14, shape: '#', position: { x: 1, y: 1 } }
    rerender(<BackpackWindow {...props} bag={{ ...bag, items: [...bag.items, blocker] }} />)
    expect(container.querySelectorAll('[data-possible]')).toHaveLength(0)
  })

  it.each([false, true])('廃棄ゾーンでも占有マスは正方形で、穴には絵も枠も置かない（戦闘 %s）', battle => {
    const bag = pack(card, { ...potion, position: null },
      { ...potion, id: 14, definitionId: 'fire_potion', position: null, shape: '##/#.' })
    render(<><style>{css}</style><BackpackWindow bag={bag} battle={battle} onEdit={vi.fn()} onClose={vi.fn()} /></>)
    for (const [name, cols, rows, count] of [['回復薬', 1, 2, 2], ['一閃', 2, 3, 6], ['火炎瓶', 2, 2, 3]] as const) {
      const slot = button(name)
      const unit = parseFloat(slot.style.width) / cols
      expect(parseFloat(slot.style.height)).toBe(rows * unit)
      const tiles = slot.querySelectorAll<HTMLElement>('.pack-tray-cell')
      expect(tiles).toHaveLength(count)
      for (const tile of tiles) {
        expect(tile).toHaveStyle({ width: unit + 'px', height: unit + 'px' })
        expect(getComputedStyle(tile).boxShadow).toContain('inset')
        if (name === '火炎瓶') expect([tile.style.left, tile.style.bottom]).not.toEqual([unit + 'px', '0px'])
      }
    }
    expect(button('火炎瓶').querySelector('.pack-tray-cell .pack-icon')).toBeInTheDocument()
  })

  it('報酬カードだけが廃棄にある時は閉じるだけで確認なしに選択へ戻る', async () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    render(<BackpackWindow bag={pack(potion, card)} onEdit={onEdit} onClose={onClose} />)
    expect(within(screen.getByRole('dialog').querySelector('footer')!).getAllByRole('button').map(b => b.textContent))
      .toEqual(['閉じる'])
    await act(async () => { fireEvent.click(button('閉じる')) })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onEdit).toHaveBeenCalledWith({ action: 'close', confirmed: [card.id], rewardCardId: card.id })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('イベントの消耗カードは選び直せず、閉じても廃棄を尋ねない', async () => {
    const bag = pack({ ...card, origin: 'Event', consumable: true })
    render(<BackpackWindow bag={bag} onEdit={vi.fn()} onClose={vi.fn()} />)
    expect(button('一閃')).toHaveTextContent('消耗')
    expect(screen.queryByRole('button', { name: '選び直す' })).toBeNull()
    await act(async () => fireEvent.click(button('閉じる')))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it.each(['Reward', 'Event', 'Merchant'] as const)('%s の新しい品だけなら確認なしで閉じる', async origin => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    render(<BackpackWindow bag={pack({ ...potion, origin, position: null })} onEdit={onEdit} onClose={onClose} />)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onEdit).toHaveBeenCalledWith({ action: 'close', confirmed: [13] })
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  })

  it('外のイベント品は受取を強制せず、購入済みの品だけ廃棄を確認する', async () => {
    const pending = { ...potion, origin: 'Event' as const, position: null }
    const onEdit = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    const view = render(<BackpackWindow bag={pack(pending)} onEdit={onEdit} onClose={onClose} />)
    await act(async () => fireEvent.click(button('閉じる')))
    expect(onClose).toHaveBeenCalledOnce()
    expect(screen.queryByRole('dialog', { name: '受け取り待ち' })).toBeNull()
    view.rerender(<BackpackWindow bag={pack({ ...pending, origin: 'Purchased' })} onEdit={onEdit} onClose={onClose} />)
    fireEvent.click(button('閉じる'))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('回復薬')
    fireEvent.click(button('戻る'))
    expect(onEdit).toHaveBeenCalledOnce()
    fireEvent.click(button('閉じる'))
    await act(async () => fireEvent.click(button('廃棄して閉じる')))
    expect(onEdit).toHaveBeenCalledTimes(2)
    expect(onEdit).toHaveBeenLastCalledWith({ action: 'close', confirmed: [13] })
  })

  it('見た目の位置から個体番号と左下の座標を送信する', () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    render(<BackpackWindow bag={pack(potion, card)} onEdit={onEdit} onClose={vi.fn()} />)
    fireEvent.click(button('空き 1列 1行'))
    expect(onEdit).toHaveBeenCalledWith({ action: 'move', itemId: card.id, position: { x: 0, y: 0 } })
  })

  it('選択を変えずに盤面と廃棄ゾーンの品の説明を出し、離れた時とドラッグ中は隠す', () => {
    const fire = { ...potion, id: 14, definitionId: 'fire_potion', position: null }
    const onEdit = vi.fn()
    render(<TooltipHost>
      <BackpackWindow battle bag={pack(potion, fire)} potionUsesThisTurn={{ fire_potion: 1 }}
        onEdit={onEdit} onClose={vi.fn()} />
    </TooltipHost>)
    const selected = button('回復薬 3列 1行')
    fireEvent.click(selected)
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(screen.getByRole('dialog')).not.toHaveTextContent(/HPを回復する|敵を燃やす/)
    fireEvent.mouseEnter(button('回復薬 3列 2行'))
    expect(screen.getByRole('tooltip')).toHaveTextContent('HPを回復する')
    fireEvent.mouseLeave(button('回復薬 3列 2行'))
    expect(screen.queryByRole('tooltip')).toBeNull()
    const source = button('火炎瓶')
    fireEvent.mouseEnter(source)
    expect(screen.getByRole('tooltip')).toHaveTextContent('(1/2) 敵を燃やす')
    expect(selected).toHaveAttribute('data-active')
    startDrag(source, button('空き 1列 1行'))
    fireEvent.mouseMove(source)
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.pointerCancel(source, { pointerId: 7 })
    expect(selected).toHaveAttribute('data-active')
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('廃棄ゾーンのカードの収納時の注意はフォーカス中だけ共通の説明に出す', () => {
    render(<TooltipHost><BackpackWindow bag={pack(card)} onEdit={vi.fn()} onClose={vi.fn()} /></TooltipHost>)
    const source = button('一閃')
    expect(screen.getByRole('dialog')).not.toHaveTextContent('収納すると消耗')
    fireEvent.focus(source)
    const tip = screen.getByRole('tooltip')
    expect(source).toHaveAttribute('aria-describedby', tip.id)
    expect(tip).toHaveTextContent('収納すると消耗')
    expect(tip).toHaveTextContent('敵に6ダメージ')
    fireEvent.blur(source)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it.each([
    ['一閃', '.pack-card'],
    ['回復薬 3列 1行', '.pack-icon'],
  ])('ドラッグ中の「%s」は占有マスの塗りと枠より手前に、薄めずに表示する', (source, selector) => {
    const { container } = render(<>
      <style>{css}</style>
      <BackpackWindow bag={pack(potion, card)} onEdit={vi.fn()} onClose={vi.fn()} />
    </>)
    startDrag(button(source), button('空き 1列 1行'))
    const drag = container.querySelector('.pack-drag')!
    const face = getComputedStyle(drag.querySelector(selector)!)
    const cell = getComputedStyle(drag.querySelector('.pack-drag-cell')!)
    expect(face.opacity || '1').toBe('1')
    expect(Number(face.zIndex)).toBeGreaterThan(Number(cell.zIndex) || 0)
    expect(cell.boxShadow).toContain('inset')
  })

  it('廃棄ゾーンの報酬カードを実際のカードの姿で掴み、6マスを予告して1回だけ収納する', () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    const { container } = render(<BackpackWindow bag={pack(potion, card)} onEdit={onEdit} onClose={vi.fn()} />)
    const source = button('一閃')
    expect(source.querySelector('.card--type-attack.card--pool-striker .card__name')).toHaveTextContent('一閃')
    startDrag(source, button('空き 1列 1行'))
    expect(container.querySelectorAll('[data-preview]')).toHaveLength(6)
    expect(container.querySelectorAll('.pack-drag-cell')).toHaveLength(6)
    expect(container.querySelector('.pack-drag .card__cost-n')).toHaveTextContent('2')
    drop(source)
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onEdit).toHaveBeenCalledWith({ action: 'move', itemId: card.id, position: { x: 0, y: 0 } })
  })

  it('縮小した画面で廃棄ゾーンのカードを右上から掴んでも、指したマスと左下の位置が一致する', () => {
    vi.spyOn(stage, 'stageScale').mockReturnValue(0.5)
    const onEdit = vi.fn().mockResolvedValue(undefined)
    const { container } = render(<BackpackWindow bag={pack(potion, card)} onEdit={onEdit} onClose={vi.fn()} />)
    const source = button('一閃')
    vi.spyOn(source, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 16, 36))
    vi.spyOn(container.querySelector('.pack-layer')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 640, 360))
    const hit = startDrag(source, null)
    const size = parseFloat((container.querySelector('.pack-board') as HTMLElement).style.gridAutoRows)
    expect(container.querySelector('.pack-drag')).toHaveStyle({
      left: (200 - 1.5 * size) + 'px', bottom: (560 - 2.5 * size) + 'px',
      width: 2 * size + 'px', height: 3 * size + 'px',
    })
    hit.mockReturnValue(button('空き 2列 3行'))
    fireEvent.pointerMove(source, { pointerId: 7, clientX: 100, clientY: 80 })
    expect(container.querySelector('.pack-board .pack-drag')).toHaveStyle({ left: '0px', bottom: '0px' })
    expect(button('空き 1列 1行')).toHaveAttribute('data-preview', 'valid')
    drop(source)
    expect(onEdit).toHaveBeenCalledWith({ action: 'move', itemId: card.id, position: { x: 0, y: 0 } })
  })

  it('短いクリックは選択し、続けて自分の上のマスを押せば重なる位置にも移せる', () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    render(<BackpackWindow bag={pack(potion, card)} onEdit={onEdit} onClose={vi.fn()} />)
    const source = button('回復薬 3列 2行')
    fireEvent.pointerDown(source, { pointerId: 7, button: 0, clientX: 99, clientY: 81 })
    expect(source).toHaveAttribute('data-active')
    fireEvent.pointerMove(source, { pointerId: 7, clientX: 100, clientY: 80 })
    drop(source)
    expect(source).toHaveAttribute('data-active')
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
    expect(source).toHaveAttribute('data-active')
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('上のマスを掴んで盤面内を移動し、離した時点の左下を送る', () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    const { container } = render(<BackpackWindow bag={pack(potion)} onEdit={onEdit} onClose={vi.fn()} />)
    const source = button('回復薬 3列 2行')
    const hit = startDrag(source, source)
    expect(container.querySelector('.pack-drag')).toHaveAttribute('data-fit', 'invalid')
    expect(container.querySelectorAll('.pack-drag-cell')).toHaveLength(2)
    hit.mockReturnValue(button('空き 2列 3行'))
    fireEvent.pointerMove(source, { pointerId: 7, clientX: 110, clientY: 90 })
    const board = container.querySelector<HTMLElement>('.pack-board')!
    const unit = board.style.gridAutoRows
    expect(board.querySelector('.pack-drag')).toHaveStyle({ left: unit, bottom: unit })
    expect(board.querySelector('.pack-drag')).toHaveAttribute('data-fit', 'valid')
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
    const { container } = render(<TooltipHost>
      <BackpackWindow bag={bag} onEdit={vi.fn()} onClose={vi.fn()} />
    </TooltipHost>)
    fireEvent.mouseEnter(button('一閃 1列 2行'))
    for (const selector of ['.pack-board .card-desc-line', '.tip__desc .card-desc-line-plain']) {
      const lines = container.querySelectorAll(selector)
      expect([...lines].map(line => line.textContent?.trim())).toEqual(['ターン中1度だけ使用可能(1/1)。', 'ワイルド/喪失/消耗', '攻撃。'])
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
      expect(screen.queryByRole('button', { name: '使用' })).toBeNull()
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

  it('収納カードは戦闘中のコストと強化後の説明を使い、どのマスからも廃棄ゾーンへ出せる', () => {
    const stored = { ...card, position: { x: 0, y: 0 }, card: { id: 'strike', upgraded: true }, consumable: true }
    const bag = { ...pack(stored), cards: { 21: {
      instanceId: 'c', cardDefinitionId: 'strike', isUpgraded: true, currentCost: 0, originalCost: 2,
      costOverride: 0, adjustedDescription: '敵に8ダメージ', adjustedUpgradedDescription: '敵に11ダメージ',
    } } }
    const onEdit = vi.fn().mockResolvedValue(undefined)
    const { container } = render(<TooltipHost>
      <BackpackWindow battle bag={bag} onEdit={onEdit} onClose={vi.fn()} />
    </TooltipHost>)
    expect(container.querySelectorAll('.pack-board .card')).toHaveLength(1)
    expect(container.querySelector('.card__cost--current')).toHaveTextContent('0')
    expect(container.querySelector('.card__desc')).toHaveTextContent('敵に11ダメージ')
    const source = button('一閃+ 2列 3行')
    fireEvent.mouseEnter(source)
    expect(screen.getByRole('tooltip')).toHaveTextContent('コスト 0')
    expect(screen.getByRole('tooltip')).toHaveTextContent('敵に11ダメージ')
    expect(screen.getByRole('tooltip')).toHaveTextContent('消耗')
    startDrag(source, screen.getByText('廃棄'))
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

  it('盤外でもL字の穴を塗らず、盤上では重なりとはみ出しを全形で示す', () => {
    const small = { ...potion, id: 14, shape: '#', position: { x: 1, y: 0 } }
    const outside = { ...potion, shape: '##/#.', position: null }
    const onEdit = vi.fn()
    const { container } = render(<BackpackWindow bag={pack(small, outside)} onEdit={onEdit} onClose={vi.fn()} />)
    const source = button('回復薬')
    const board = container.querySelector<HTMLElement>('.pack-board')!
    const unit = parseFloat(board.style.gridAutoRows)
    const hit = startDrag(source, null)
    const footprint = () => [...container.querySelectorAll<HTMLElement>('.pack-drag-cell')].map(({ style }) =>
      [style.left, style.bottom, style.width, style.height].map(v => parseFloat(v) / unit))
    const shape = [[0, 0, 1, 1], [0, 1, 1, 1], [1, 1, 1, 1]]
    expect(footprint()).toEqual(shape)
    for (const [cell, fit] of [
      ['空き 1列 1行', 'valid'], ['回復薬 2列 1行', 'invalid'], ['空き 3列 3行', 'invalid'],
    ]) {
      hit.mockReturnValue(button(cell))
      fireEvent.pointerMove(source, { pointerId: 7, clientX: 100, clientY: 80 })
      expect(board.querySelector('.pack-drag')).toHaveAttribute('data-fit', fit)
      expect(footprint()).toEqual(shape)
    }
    drop(source)
    expect(onEdit).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('ここには置けません')
    expect(container.querySelector('.pack-drag')).toBeNull()
  })

  it('Esc でも廃棄する既存品だけを確認し、外の全個体番号を照合する', () => {
    const onEdit = vi.fn().mockResolvedValue(undefined)
    render(<BackpackWindow bag={pack({ ...potion, position: null }, card)} onEdit={onEdit} onClose={vi.fn()} />)
    fireEvent.keyDown(window, { key: 'Escape' })
    const confirm = screen.getByRole('alertdialog')
    expect(confirm).toHaveTextContent('廃棄しますか？')
    expect(confirm).toHaveTextContent('回復薬')
    expect(confirm).not.toHaveTextContent('一閃')
    fireEvent.click(button('戻る'))
    expect(onEdit).not.toHaveBeenCalled()
    fireEvent.click(button('閉じる'))
    fireEvent.click(button('廃棄して閉じる'))
    expect(onEdit).toHaveBeenCalledWith({ action: 'close', confirmed: [13, 21], rewardCardId: 21 })
  })

  it('マップでは新規の薬も外で使用できる。投票後や戦闘の整理中は使えない', () => {
    const bag = pack({ ...potion, position: null, origin: 'Event' })
    const props = { bag, onEdit: vi.fn().mockResolvedValue(undefined), onClose: vi.fn() }
    const { rerender } = render(<BackpackWindow {...props} locked="投票済み" />)
    expect(button('使用')).toBeDisabled()
    rerender(<BackpackWindow {...props} battle />)
    expect(button('使用')).toBeDisabled()
    rerender(<BackpackWindow {...props} />)
    fireEvent.click(button('使用'))
    expect(props.onEdit).toHaveBeenCalledWith({ action: 'use', itemId: potion.id })
  })

  it('戦闘中の使用上限と個体ごとの狙いを扱う', () => {
    const props = { battle: true, onUse: vi.fn(), onEdit: vi.fn(), onClose: vi.fn() }
    const bag = pack(potion)
    const { rerender } = render(<BackpackWindow {...props} bag={{ ...bag, restrictions: { 13: '使用上限' } }} />)
    expect(button('使用')).toBeDisabled()
    rerender(<BackpackWindow {...props} bag={{ ...bag, targets: { 13: 'Ally' } }} />)
    fireEvent.click(button('使用'))
    expect(props.onUse).toHaveBeenCalledWith(potion.id)
  })

  it('長押し待ちの間に5pxドラッグしたら、指を止めても説明が盤面にかぶらない', () => {
    vi.useFakeTimers()
    try {
      render(<TooltipHost><BackpackWindow bag={pack(potion)} onEdit={vi.fn()} onClose={vi.fn()} /></TooltipHost>)
      const source = button('回復薬 3列 1行')
      Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => source })
      fireEvent.pointerDown(source, { pointerId: 7, button: 0, clientX: 10, clientY: 10 })
      fireEvent.touchStart(source, { touches: [{ clientX: 10, clientY: 10 }] })
      fireEvent.pointerMove(source, { pointerId: 7, clientX: 15, clientY: 10 })
      fireEvent.touchMove(source, { touches: [{ clientX: 15, clientY: 10 }] })
      act(() => { vi.advanceTimersByTime(400) })
      expect(screen.queryByRole('tooltip')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  describe('選んでいる品の説明の欄（新しい画面。2026-12-29）', () => {
    const fire = { ...potion, id: 14, definitionId: 'fire_potion', position: null }
    const detail = () => screen.getByRole('complementary', { name: '選んでいる品の説明' })

    it('盤面で選んだ品・廃棄ゾーンで選んだ品の説明を、押さなくても欄に出し続ける。選び直すと、切り替わる', () => {
      render(<TooltipHost>
        <BackpackWindow detail battle bag={pack(potion, fire)} potionUsesThisTurn={{ fire_potion: 1 }} onEdit={vi.fn()} onClose={vi.fn()} />
      </TooltipHost>)
      fireEvent.click(button('回復薬 3列 1行'))
      expect(detail()).toHaveTextContent('回復薬')
      expect(detail()).toHaveTextContent('HPを回復する')
      expect(detail()).not.toHaveTextContent('敵を燃やす')
      // カーソルを合わせた時の説明と同じ部品（名前・効果・使用回数まで同じ）。
      expect(within(detail()).getByRole('status')).toHaveClass('tip--inline')
      fireEvent.click(button('火炎瓶'))
      expect(detail()).toHaveTextContent('火炎瓶')
      expect(detail()).toHaveTextContent('(1/2) 敵を燃やす')
      expect(detail()).not.toHaveTextContent('HPを回復する')
    })

    it('欄に出ている品にカーソルを合わせても、同じ説明を重ねて出さない。ほかの品は、今までどおり出す', () => {
      render(<TooltipHost><BackpackWindow detail battle bag={pack(potion, fire)} onEdit={vi.fn()} onClose={vi.fn()} /></TooltipHost>)
      fireEvent.click(button('回復薬 3列 1行'))
      fireEvent.mouseEnter(button('回復薬 3列 2行'))
      expect(screen.queryByRole('tooltip')).toBeNull()
      fireEvent.mouseLeave(button('回復薬 3列 2行'))
      fireEvent.mouseEnter(button('火炎瓶'))
      expect(screen.getByRole('tooltip')).toHaveTextContent('敵を燃やす')
      expect(detail()).toHaveTextContent('HPを回復する')
    })

    it('何も入っていない時は、欄だけを出す（窓の形は変わらない）', () => {
      const { container } = render(<BackpackWindow detail bag={pack()} onEdit={vi.fn()} onClose={vi.fn()} />)
      expect(container.querySelector('.pack-panel')).toHaveAttribute('data-detail')
      expect(detail()).toHaveTextContent('品を選ぶと、ここに説明が出ます。')
      expect(within(detail()).queryByRole('status')).toBeNull()
    })

    it('調合の予告は、盤面の上ではなく、欄の中に出す', () => {
      const dawn = { ...potion, id: 1, definitionId: 'arle_dawn', brewed: true, position: { x: 0, y: 0 } }
      const bag: BackpackDto = { ...pack(dawn, potion), recipes: { 1: { 13: { resultId: 'health_potion', copy: true, draw: false } } } }
      const { container } = render(<BackpackWindow detail battle bag={bag} onEdit={vi.fn()} onClose={vi.fn()} />)
      startDrag(button('回復薬 3列 2行'), button('暁光の神薬 1列 1行'))
      expect(container.querySelector('.pack-mix-hint')).toBeNull()
      expect(detail()).toHaveTextContent('離して調合')
      expect(detail()).toHaveTextContent('回復薬を複製')
    })

    it('付けなければ（従来の画面）、欄は無く、説明はカーソルを合わせた時だけ', () => {
      const { container } = render(<TooltipHost><BackpackWindow battle bag={pack(potion)} onEdit={vi.fn()} onClose={vi.fn()} /></TooltipHost>)
      expect(container.querySelector('.pack-detail')).toBeNull()
      expect(container.querySelector('.pack-panel')).not.toHaveAttribute('data-detail')
      fireEvent.click(button('回復薬 3列 1行'))
      expect(screen.getByRole('dialog')).not.toHaveTextContent('HPを回復する')
      fireEvent.mouseEnter(button('回復薬 3列 2行'))
      expect(screen.getByRole('tooltip')).toHaveTextContent('HPを回復する')
    })
  })
})
