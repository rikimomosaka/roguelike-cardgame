import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TooltipHost, TooltipPanel, alignSidePanelTop, computePlacement, costPanelPosition, useTooltipTarget } from './Tooltip'

vi.mock('../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({ names: {} }),
}))

vi.mock('../hooks/useUnitCatalog', () => ({
  useUnitCatalog: () => ({ names: {} }),
}))

function TooltipTrigger({ withStatusLine = true }: { withStatusLine?: boolean }) {
  const tip = useTooltipTarget({
    name: 'コンボ',
    statusLine: withStatusLine ? '(このターンの最大コンボ:4)' : undefined,
    desc: '現在1コンボ。コスト2のカードをプレイする時、1コスト軽減してコンボ継続。',
  })

  return <button {...tip}>説明を表示</button>
}

function StatusTooltipTrigger() {
  const tip = useTooltipTarget({
    name: '加速',
    desc: 'ターン開始時のエナジー回復量を+[N:X]し、[S:haste]が消滅する。[S:strength]を得る。',
    selfReference: { kind: 'status', id: 'haste' },
  })
  return <button {...tip}>状態説明を表示</button>
}

describe('Tooltip status line', () => {
  it('renders title, optional status, and description in that DOM order', () => {
    render(
      <TooltipHost>
        <TooltipTrigger />
      </TooltipHost>,
    )

    const trigger = screen.getByRole('button', { name: '説明を表示' })
    fireEvent.mouseEnter(trigger, { clientX: 20, clientY: 20 })

    const tooltip = screen.getByRole('tooltip')
    const title = within(tooltip).getByText('コンボ')
    const status = within(tooltip).getByText('(このターンの最大コンボ:4)')
    const description = within(tooltip).getByText(/現在1コンボ。/)

    expect(title.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    expect(status.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    expect(trigger).toHaveAttribute('aria-describedby', tooltip.id)
  })

  it('keeps existing tooltip content valid when no status line is supplied', () => {
    render(
      <TooltipHost>
        <TooltipTrigger withStatusLine={false} />
      </TooltipHost>,
    )

    fireEvent.focus(screen.getByRole('button', { name: '説明を表示' }))

    const tooltip = screen.getByRole('tooltip')
    expect(within(tooltip).queryByText(/このターンの最大コンボ/)).not.toBeInTheDocument()
    expect(within(tooltip).getByText(/現在1コンボ。/)).toBeInTheDocument()
  })

  it('highlights markers without repeating the same status definition panel', () => {
    render(
      <TooltipHost>
        <StatusTooltipTrigger />
      </TooltipHost>,
    )

    fireEvent.focus(screen.getByRole('button', { name: '状態説明を表示' }))
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip.querySelector('.card-desc-num')).toHaveTextContent('X')
    expect(tooltip.querySelector('.card-desc-status')).toHaveTextContent('加速')
    const refs = tooltip.querySelectorAll('.tip__ref')
    expect(refs).toHaveLength(1)
    expect(refs[0]).toHaveTextContent('攻勢')
    expect(refs[0]).not.toHaveTextContent('加速')
  })

  it('shows keyword explanations in a separate side panel, not under the description', () => {
    render(
      <TooltipHost>
        <StatusTooltipTrigger />
      </TooltipHost>,
    )

    fireEvent.mouseEnter(screen.getByRole('button', { name: '状態説明を表示' }), { clientX: 20, clientY: 20 })
    const tooltip = screen.getByRole('tooltip')
    const side = tooltip.querySelector('.tip__side')
    expect(side).toBeInTheDocument()
    expect(side?.querySelector('.tip__refs-panel .tip__ref')).toHaveTextContent('攻勢')
    expect(tooltip.querySelector('.tip__desc .tip__ref')).toBeNull()
    // カーソルの右に出る本文の、さらに右に並べる。
    expect(tooltip).toHaveAttribute('data-side', 'right')
  })

  it('書いた行のまま見せる説明だけ、枠を中身の幅まで広げる', () => {
    const { rerender } = render(<TooltipPanel content={{ name: '予告', desc: '1 行目', keepLines: true }} pos={{ x: 0, y: 0 }} />)
    expect(screen.getByRole('tooltip')).toHaveClass('tip--lines')
    rerender(<TooltipPanel content={{ name: '予告', desc: '1 行目' }} pos={{ x: 0, y: 0 }} />)
    expect(screen.getByRole('tooltip')).not.toHaveClass('tip--lines')
  })

  it('has no side panel when there is nothing to explain', () => {
    render(
      <TooltipHost>
        <TooltipTrigger />
      </TooltipHost>,
    )

    fireEvent.mouseEnter(screen.getByRole('button', { name: '説明を表示' }), { clientX: 20, clientY: 20 })
    expect(screen.getByRole('tooltip').querySelector('.tip__side')).toBeNull()
  })

  it('puts the cost breakdown above the description, not in the side panel', () => {
    function CostTrigger() {
      const tip = useTooltipTarget({
        name: '斬撃',
        desc: '[S:strength]を得る。',
        costBreakdown: { originalCost: 2, currentCost: 1, changes: [{ kind: 'combo', value: -1, sourceId: null, sourceName: null }] },
      })
      return <button {...tip}>コスト付き</button>
    }
    render(
      <TooltipHost>
        <CostTrigger />
      </TooltipHost>,
    )

    fireEvent.mouseEnter(screen.getByRole('button', { name: 'コスト付き' }), { clientX: 20, clientY: 400 })
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip.querySelector('.tip__side .tip__cost-panel')).toBeNull()
    expect(tooltip.querySelector(':scope > .tip__cost-panel')).toBeInTheDocument()
    expect(tooltip.querySelector('.tip__side .tip__refs-panel')).toBeInTheDocument()
  })
})

describe('tooltip phase terms', () => {
  it('labels phase explanations as 静(位相) with 位相 in plain text', () => {
    function PhaseTrigger() {
      const tip = useTooltipTarget({ name: '静の型', desc: '位相を[P:calm]にする。' })
      return <button {...tip}>位相カード</button>
    }
    render(
      <TooltipHost>
        <PhaseTrigger />
      </TooltipHost>,
    )
    fireEvent.mouseEnter(screen.getByRole('button', { name: '位相カード' }), { clientX: 20, clientY: 20 })
    const title = screen.getByRole('tooltip').querySelector('.tip__refs-panel .tip__ref-name')
    expect(title).toHaveTextContent('静(位相)')
    expect(title?.querySelector('.card-desc-phase--calm')).toHaveTextContent('静')
    expect(title?.querySelector('.tip__ref-name-kind')).toHaveTextContent('(位相)')
  })
})

describe('tooltip side panels', () => {
  it('aligns the side panel bottom with the description bottom', () => {
    // 本文 100px・別枠 300px → 別枠は本文の上端より 200px 上から始まる。
    expect(alignSidePanelTop({ mainTop: 500, mainHeight: 100, sideHeight: 300 })).toBe(-200)
    expect(alignSidePanelTop({ mainTop: 500, mainHeight: 300, sideHeight: 100 })).toBe(200)
  })

  it('keeps the side panel inside the screen top', () => {
    expect(alignSidePanelTop({ mainTop: 50, mainHeight: 100, sideHeight: 300 })).toBe(-42)
  })

  it('puts the cost panel above unless there is no room', () => {
    expect(costPanelPosition({ mainTop: 300, costHeight: 150 })).toBe('above')
    expect(costPanelPosition({ mainTop: 100, costHeight: 150 })).toBe('below')
  })

  it('places the description at the same height whether or not side panels exist', () => {
    const measured = { baseWidth: 300, baseHeight: 100, panelWidth: 270, panelHeight: 0 }
    const plain = computePlacement({ x: 20, y: 600 }, false, measured)
    const withSide = computePlacement({ x: 20, y: 600 }, true, measured)
    expect(withSide.top).toBe(plain.top)
    expect(withSide.top).toBe(614)
  })
})

describe('tooltip scale (follows the stage scale)', () => {
  it('sizes the description by the stage scale when choosing where to put it', () => {
    const measured = { baseWidth: 300, baseHeight: 100, panelWidth: 270, panelHeight: 0 }
    // jsdom の窓は 1024×768。拡大前 300px の説明は、等倍だと右端に入らず左へ返る。
    expect(computePlacement({ x: 800, y: 100 }, false, measured, 1).left).toBe(800 - 14 - 300)
    // 半分に縮めて出す時は 150px なので、カーソルの右にそのまま入る（カーソルからの距離も半分）。
    expect(computePlacement({ x: 800, y: 100 }, false, measured, 0.5).left).toBe(800 + 7)
  })

  it('converts the screen margin into unscaled pixels for the side panel', () => {
    // 本文の上端が画面の 50px。半分に縮めている時、画面の上端 8px までは拡大前で 84px ぶん上へ出せる。
    expect(alignSidePanelTop({ mainTop: 50, mainHeight: 100, sideHeight: 300, scale: 0.5 })).toBe(-84)
  })

  it('measures the cost panel in screen pixels', () => {
    // 150px の内訳は、半分に縮めると 75px。上に 100px あれば入る。
    expect(costPanelPosition({ mainTop: 100, costHeight: 150, scale: 0.5 })).toBe('above')
  })
})

describe('tooltip while dragging a hand card', () => {
  it('sits beside the dragged card and follows it, for mouse and for touch', () => {
    function Trigger() {
      const tip = useTooltipTarget({ name: '強打', desc: '敵単体に8アタック。' })
      return <button {...tip}>カード</button>
    }
    render(<TooltipHost><Trigger /></TooltipHost>)
    const trigger = screen.getByRole('button', { name: 'カード' })
    let rect = { left: 400, right: 512, top: 300, bottom: 457 }
    trigger.getBoundingClientRect = () => ({ ...rect, width: 112, height: 157, x: rect.left, y: rect.top, toJSON: () => ({}) })
    document.documentElement.dataset.cardDragging = '1'
    try {
      // 指: 長押しを待たずに出る。
      fireEvent.touchStart(trigger, { touches: [{ clientX: 450, clientY: 380 }] })
      fireEvent.touchMove(trigger, { touches: [{ clientX: 470, clientY: 360 }] })
      const tooltip = screen.getByRole('tooltip')
      expect(tooltip.style.getPropertyValue('--tip-left')).toBe('520px')
      expect(tooltip.style.getPropertyValue('--tip-top')).toBe('300px')
      // カードが動けば付いて動く。
      rect = { left: 300, right: 412, top: 200, bottom: 357 }
      fireEvent.touchMove(trigger, { touches: [{ clientX: 370, clientY: 260 }] })
      expect(tooltip.style.getPropertyValue('--tip-left')).toBe('420px')
      expect(tooltip.style.getPropertyValue('--tip-top')).toBe('200px')
      fireEvent.touchEnd(trigger)
      expect(screen.queryByRole('tooltip')).toBeNull()
    } finally {
      delete document.documentElement.dataset.cardDragging
    }
  })

  it('moves to the left of the card when there is no room on the right', () => {
    const measured = { baseWidth: 300, baseHeight: 100, panelWidth: 270, panelHeight: 0 }
    // jsdom の窓は幅 1024。カードの右端が 900 なら右には入らないので、左端 788 の左に出す。
    const placed = computePlacement({ x: 900, y: 300, beside: { left: 788 } }, false, measured, 1)
    expect(placed.left).toBe(788 - 8 - 300)
    expect(placed.top).toBe(300)
  })
})

describe('tooltip long press (touch devices)', () => {
  it('puts a long-press description above the finger', () => {
    const measured = { baseWidth: 300, baseHeight: 100, panelWidth: 270, panelHeight: 0 }
    const placed = computePlacement({ x: 500, y: 400, touch: true }, false, measured, 1)
    expect(placed.top).toBe(400 - 40 - 100)
    expect(placed.left).toBe(500 - 150)
  })

  it('shows the description only while the finger is held down, and swallows the click on release', () => {
    vi.useFakeTimers()
    try {
      const onClick = vi.fn()
      function Trigger() {
        const tip = useTooltipTarget({ name: '強打', desc: '敵単体に8アタック。' })
        return <button {...tip} onClick={onClick}>カード</button>
      }
      render(<TooltipHost><Trigger /></TooltipHost>)
      const trigger = screen.getByRole('button', { name: 'カード' })

      fireEvent.touchStart(trigger, { touches: [{ clientX: 100, clientY: 200 }] })
      expect(screen.queryByRole('tooltip')).toBeNull()
      act(() => { vi.advanceTimersByTime(400) })
      expect(screen.getByRole('tooltip')).toHaveTextContent('強打')

      fireEvent.touchEnd(trigger)
      expect(screen.queryByRole('tooltip')).toBeNull()
      // 説明を読むための長押しなので、離した時の click は押した扱いにしない。
      fireEvent.click(trigger)
      expect(onClick).not.toHaveBeenCalled()
      // その後の普通のタップは通る。
      fireEvent.click(trigger)
      expect(onClick).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not show a description for a quick tap or a drag, nor for the mouse events a browser fakes after a touch', () => {
    vi.useFakeTimers()
    try {
      function Trigger() {
        const tip = useTooltipTarget({ name: '強打', desc: '敵単体に8アタック。' })
        return <button {...tip}>カード</button>
      }
      render(<TooltipHost><Trigger /></TooltipHost>)
      const trigger = screen.getByRole('button', { name: 'カード' })

      // すぐ離す（タップ）
      fireEvent.touchStart(trigger, { touches: [{ clientX: 100, clientY: 200 }] })
      act(() => { vi.advanceTimersByTime(100) })
      fireEvent.touchEnd(trigger)
      // タップの後にブラウザが出すマウスのイベント
      fireEvent.mouseEnter(trigger, { clientX: 100, clientY: 200 })
      act(() => { vi.advanceTimersByTime(600) })
      expect(screen.queryByRole('tooltip')).toBeNull()

      // 押したまま動かす（ドラッグ・スクロール）
      fireEvent.touchStart(trigger, { touches: [{ clientX: 100, clientY: 200 }] })
      fireEvent.touchMove(trigger, { touches: [{ clientX: 140, clientY: 200 }] })
      act(() => { vi.advanceTimersByTime(600) })
      expect(screen.queryByRole('tooltip')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('tooltip and touches on parts that do not receive touch handlers', () => {
  it('ignores the mouse events a browser sends after a touch anywhere on the page', () => {
    function MouseOnly() {
      const tip = useTooltipTarget({ name: '説明', desc: '本文' })
      return <button type="button" onMouseEnter={tip.onMouseEnter} onMouseMove={tip.onMouseMove}>target</button>
    }
    render(<TooltipHost><MouseOnly /></TooltipHost>)
    const trigger = screen.getByRole('button', { name: 'target' })
    fireEvent.touchStart(trigger, { touches: [{ clientX: 10, clientY: 10 }] })
    fireEvent.touchEnd(trigger)
    fireEvent.mouseEnter(trigger, { clientX: 10, clientY: 10 })
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})
