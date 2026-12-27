// 説明文の「試薬」（アルルの戦技・奥義などが作る専用薬）: 字に重ねる・触ると、該当する品が窓で出る。
// 該当する品と、その名前・効果の文は、ポーションのカタログ（reagentOrder の付いた品）から引く。
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PotionCatalog } from '../api/catalog'
import { CardDesc } from './CardDesc'
import { reagentPopup } from './ReagentWord'
import { mentionsReagent, reagentsOf } from './reagents'
import { TooltipHost, TooltipPanel, useTooltipTarget } from './Tooltip'

const potion = (id: string, name: string, description: string, reagentOrder?: number) =>
  ({ id, name, rarity: 5, usableOutsideBattle: false, description, reagentOrder })
const CATALOG: PotionCatalog = {
  arle_frost: potion('arle_frost', '霜花の試薬', '味方単体に[S:dexterity][N:1]を付与する。', 2),
  block_potion: potion('block_potion', 'ブロックポーション', 'ブロックを得る。'),
  arle_blaze: potion('arle_blaze', '紅蓮の霊薬', '味方単体に[S:strength][N:1]を付与する。'),
  arle_spark: potion('arle_spark', '火花の試薬', '味方単体に[S:strength][N:1]を付与する。', 1),
}
const catalogs = vi.hoisted(() => ({ potions: null as unknown }))
vi.mock('../hooks/useCardCatalog', () => ({
  useCardCatalog: () => ({ names: {}, catalog: {} }),
  usePotionCatalog: () => ({ names: {}, catalog: catalogs.potions, loading: false }),
}))
vi.mock('../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {}, catalog: null }) }))

const TACTICAL = 'ランダムな「試薬」を[N:1]つ調合する'
const word = () => document.querySelector<HTMLElement>('.card-desc-itemword')!
const shown = () => [...document.querySelectorAll<HTMLElement>('.tip [data-reagent]')].map(item => item.dataset.reagent)

beforeEach(() => { catalogs.potions = CATALOG })
afterEach(() => cleanup())

describe('試薬に該当する品', () => {
  it('カタログで reagentOrder の付いた品だけを、その並びで返す', () => {
    expect(reagentsOf(CATALOG).map(entry => entry.id)).toEqual(['arle_spark', 'arle_frost'])
    expect(reagentsOf(null)).toEqual([])
    expect(reagentsOf({ block_potion: CATALOG.block_potion })).toEqual([])
  })

  it('文に出てくるかは、かぎ括弧つきの書き方で見る', () => {
    expect(mentionsReagent(TACTICAL)).toBe(true)
    expect(mentionsReagent('火花の試薬を得る')).toBe(false)
    expect(mentionsReagent(null)).toBe(false)
  })
})

describe('説明文の「試薬」', () => {
  it('字を包んで色を付ける。文の見え方（かぎ括弧・数）は変えない', () => {
    const { container } = render(<CardDesc text={TACTICAL} compress={false} />)
    expect(container.textContent).toBe('ランダムな「試薬」を1つ調合する')
    expect(container.querySelector('.card-desc-itemref')?.textContent).toBe('試薬')
    // 描き方を渡していない所では、窓は付かない。
    expect(container.querySelector('.card-desc-itemword')).toBeNull()
  })

  it('字にカーソルを合わせると、該当する 2 種が、カタログの名前・効果で窓に出る。外すと消える', () => {
    render(<TooltipHost><CardDesc text={TACTICAL} compress={false} renderItemTerm={reagentPopup} /></TooltipHost>)
    expect(shown()).toEqual([])
    fireEvent.mouseEnter(word(), { clientX: 40, clientY: 40 })
    const tip = screen.getByRole('tooltip')
    expect(shown()).toEqual(['arle_spark', 'arle_frost'])
    expect(within(tip).getByText('火花の試薬')).toBeTruthy()
    expect(within(tip).getByText('霜花の試薬')).toBeTruthy()
    expect(tip.textContent).toContain('味方単体に攻勢1を付与する。')
    expect(tip.textContent).toContain('味方単体に守勢1を付与する。')
    fireEvent.mouseLeave(word())
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('指で軽く触ると出たままになり、ほかの所に触ると消える', () => {
    render(<TooltipHost><p data-testid="outside">外</p><CardDesc text={TACTICAL} compress={false} renderItemTerm={reagentPopup} /></TooltipHost>)
    const tap = (target: Element) => {
      fireEvent.pointerDown(target)
      fireEvent.touchStart(target, { touches: [{ clientX: 40, clientY: 40 }] })
      fireEvent.touchEnd(target)
      fireEvent.click(target)
    }
    tap(word())
    expect(shown()).toEqual(['arle_spark', 'arle_frost'])
    tap(screen.getByTestId('outside'))
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('カタログに該当する品が無ければ（古いサーバー）、窓を出さない', () => {
    catalogs.potions = { block_potion: CATALOG.block_potion }
    render(<TooltipHost><CardDesc text={TACTICAL} compress={false} renderItemTerm={reagentPopup} /></TooltipHost>)
    fireEvent.mouseEnter(word(), { clientX: 40, clientY: 40 })
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})

describe('説明のポップの中の「試薬」', () => {
  it('戦技・奥義の説明のポップは、横の枠に該当する 2 種を並べる', () => {
    render(<TooltipPanel content={{ name: '追い焚き', desc: `ターン中2度だけ使用可能(0/2)。\n${TACTICAL}` }} pos={{ x: 10, y: 10 }} />)
    const side = document.querySelector<HTMLElement>('.tip__side')!
    expect([...side.querySelectorAll<HTMLElement>('[data-reagent]')].map(item => item.dataset.reagent)).toEqual(['arle_spark', 'arle_frost'])
    expect(side.textContent).toContain('火花の試薬')
    expect(side.textContent).toContain('霜花の試薬')
  })

  it('「試薬」の出てこない説明には、何も足さない', () => {
    render(<TooltipPanel content={{ name: '転身', desc: '位相を反転する。' }} pos={{ x: 10, y: 10 }} />)
    expect(document.querySelector('.tip__side')).toBeNull()
    expect(document.querySelector('[data-reagent]')).toBeNull()
  })
})

describe('指で触る説明（tap を付けた所だけ）', () => {
  function Target({ tap }: { tap: boolean }) {
    const tip = useTooltipTarget({ name: '名前', desc: '説明' }, { tap })
    return <button type="button" {...tip}>的</button>
  }

  it('tap を付けない所は、今までどおり onClick を持たない（押す操作を上書きしない）', () => {
    const { result } = renderHook(() => useTooltipTarget({ name: '名前', desc: '説明' }), { wrapper: TooltipHost })
    expect('onClick' in result.current).toBe(false)
  })

  it('マウスで押しただけでは、出したままにしない', async () => {
    render(<TooltipHost><Target tap /></TooltipHost>)
    // 前のテストで触った時刻が残らないように、時間を進めてから押す。
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 60_000)
    fireEvent.click(screen.getByRole('button', { name: '的' }))
    expect(screen.queryByRole('tooltip')).toBeNull()
    vi.restoreAllMocks()
  })
})
