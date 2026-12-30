// 層の始まりの地図: 主人公は、出発点の少し左で待つ。押すと、歩いてから 1 回だけ旅が始まる。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunSnapshotDto, RunStateDto, TileKind } from '../../api/types'
import { soloPen } from './penLines'
import { STEP_IN_MS, WorldMap } from './WorldMap'

const { motion } = vi.hoisted(() => ({ motion: { effectiveMotionLevel: 'full' as 'full' | 'reduced' | 'off' } }))
vi.mock('../../presentation', async original => ({ ...await original<typeof import('../../presentation')>(), usePresentationSettings: () => motion }))
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => ({ se: vi.fn(), bgm: vi.fn() }) }))

const node = (id: number, kind: TileKind, row: number, outgoingNodeIds: number[]) => ({ id, kind, row, column: 1, outgoingNodeIds })
const snapshot = (over: Partial<RunStateDto> = {}) => ({
  run: { currentAct: 1, characterId: 'striker_cera', progress: 'InProgress', currentNodeId: 1, visitedNodeIds: [], unknownResolutions: {}, ...over },
  map: { startNodeId: 1, bossNodeId: 3, nodes: [node(1, 'Start', 0, [2]), node(2, 'Enemy', 1, [3]), node(3, 'Boss', 2, [])] },
}) as unknown as RunSnapshotDto

const onEnterStart = vi.fn()
const onMove = vi.fn()
type Over = Partial<Parameters<typeof WorldMap>[0]>
const map = (over: Over = {}) => (
  <WorldMap snapshot={snapshot()} locked={false} travelling={false} losesReward={false} onMove={onMove} onEnterStart={onEnterStart} onReopen={vi.fn()} {...over} />
)
const start = () => screen.getByRole('button', { name: /出発点/ })
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
/** 先頭の人が立つ所（出発点の印から、どれだけ左か）。 */
const aside = () => {
  const [, x] = /translate\((-?[\d.]+)px/.exec(document.querySelector<HTMLElement>('.kv-marker')!.style.transform)!
  return Math.round(parseFloat(start().style.left) - Number(x))
}

describe('層の始まりの地図', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    motion.effectiveMotionLevel = 'full'
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('森の祠の地名と印は第1層だけ。従来ランと次の層の凡例を変えない', () => {
    const firstAct = { id: 'wa-forest-shrine', name: '森の祠' }
    const { rerender } = render(map({ snapshot: snapshot({ firstAct }) }))
    expect(screen.getByRole('heading')).toHaveTextContent('第1層 森の祠')
    expect(screen.getByRole('button', { name: /参道口/ })).toHaveAttribute('data-start', 'true')
    expect(screen.getByText('茶屋')).toBeVisible()
    for (const over of [{ currentAct: 2, firstAct }, { firstAct: { id: 'legacy', name: '従来' } }]) {
      rerender(map({ snapshot: snapshot(over) }))
      expect(screen.getByRole('heading')).not.toHaveTextContent('森の祠')
      expect(start()).toBeVisible()
      expect(screen.getByText('休憩所')).toBeVisible()
    }
  })

  it('戦いの場が入る前に分かるマスにだけ、場の印と名前が出る。届かなければ、今までの地図のまま', () => {
    const { rerender } = render(map())
    expect(document.querySelectorAll('.kv-node__field')).toHaveLength(0)
    const plain = snapshot()
    const known = (fieldId: string, over: Partial<RunStateDto> = {}) => ({ run: { ...plain.run, ...over }, map: { ...plain.map, nodes: plain.map.nodes.map(one => one.id === 2 ? { ...one, fieldId } : one) } }) as RunSnapshotDto
    rerender(map({ snapshot: known('thunderstorm') }))
    expect(document.querySelectorAll('.kv-node__field')).toHaveLength(1)
    expect(screen.getByRole('button', { name: /雷雨/ })).toHaveAttribute('data-kind', 'Enemy')
    // 知らない場・もう通ったマスには出さない。
    rerender(map({ snapshot: known('fog') }))
    expect(document.querySelectorAll('.kv-node__field')).toHaveLength(0)
    rerender(map({ snapshot: known('searchlight', { currentNodeId: 3, visitedNodeIds: [1, 2] }) }))
    expect(document.querySelectorAll('.kv-node__field')).toHaveLength(0)
  })

  it('主人公は出発点の左で待ち、出発点だけが押せて、次に押す所の印と案内が出る', () => {
    render(map())
    expect(aside()).toBeGreaterThan(40)
    expect(start()).toHaveAttribute('data-start', 'true')
    expect(start()).toHaveAttribute('aria-current', 'location')
    expect(start()).toHaveAccessibleName(/ここから出発/)
    expect(screen.getByRole('status')).toHaveTextContent('光っている出発点を選ぶと、旅が始まります')
    expect(document.querySelectorAll('.kv-node:not([aria-disabled])')).toHaveLength(1)
  })

  it('押すと、印の上まで歩いてから、1 回だけ旅が始まる。歩いている間に連打しても増えない', async () => {
    render(map())
    fireEvent.click(start())
    expect(aside()).toBe(0)
    for (let i = 0; i < 4; i++) {
      fireEvent.click(start())
      await wait(STEP_IN_MS / 5)
    }
    expect(onEnterStart).not.toHaveBeenCalled()
    await wait(STEP_IN_MS)
    expect(onEnterStart).toHaveBeenCalledOnce()
    fireEvent.click(start())
    expect(onEnterStart).toHaveBeenCalledOnce()
  })

  it('動きなしでは、待たずに始まる', async () => {
    motion.effectiveMotionLevel = 'off'
    render(map())
    fireEvent.click(start())
    await wait(0)
    expect(onEnterStart).toHaveBeenCalledOnce()
  })

  it('始められなかった時は、元の所へ戻って、もう一度押せる。返事を待っている間は、戻らない', async () => {
    const { rerender } = render(map())
    fireEvent.click(start())
    await wait(STEP_IN_MS)
    rerender(map({ locked: true }))
    await wait(5000)
    expect(aside()).toBe(0)
    rerender(map())
    await wait(1000)
    expect(aside()).toBeGreaterThan(40)
    fireEvent.click(start())
    await wait(STEP_IN_MS)
    expect(onEnterStart).toHaveBeenCalledTimes(2)
  })

  it('歩いている間に、ほかの人が旅を始めたら、二重には始めない', async () => {
    const { rerender } = render(map())
    fireEvent.click(start())
    await wait(STEP_IN_MS / 2)
    rerender(map({ snapshot: snapshot({ visitedNodeIds: [1], activeActStartRelicChoice: { relicIds: ['iron_gauntlet'] } }) }))
    await wait(5000)
    expect(onEnterStart).not.toHaveBeenCalled()
    expect(aside()).toBe(0)
  })

  it('途中から開いた旅では、もう始まっている出発点の上に立ち、次のマスだけが押せる', () => {
    render(map({ snapshot: snapshot({ visitedNodeIds: [1] }) }))
    expect(aside()).toBe(0)
    expect(start()).not.toHaveAttribute('data-start')
    fireEvent.click(screen.getByRole('button', { name: /戦闘/ }))
    expect(onMove).toHaveBeenCalledExactlyOnceWith(2)
  })

  it('4 人の列は、いちばん後ろの人も、舞台の左の端からはみ出さない', () => {
    render(map({ band: ['striker_cera', 'striker_shion', 'striker_cain', 'default'].map((characterId, i) => ({ id: `m${i}`, characterId })) }))
    const lead = parseFloat(start().style.left) - aside()
    const heroes = [...document.querySelectorAll<HTMLElement>('.kv-marker > *')].map(hero => lead + parseFloat(hero.style.left))
    expect(heroes).toHaveLength(4)
    expect(Math.min(...heroes)).toBeGreaterThanOrEqual(30)
    expect(new Set(heroes).size).toBe(4)
  })

  it('ペンを持っている間は、出発点を押しても始まらない', async () => {
    render(map({ pen: soloPen('試し', 'default') }))
    fireEvent.click(screen.getByRole('button', { name: /ペン/ }))
    fireEvent.click(start())
    await wait(5000)
    expect(onEnterStart).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /ペン/ }))
    fireEvent.click(start())
    await wait(STEP_IN_MS)
    expect(onEnterStart).toHaveBeenCalledOnce()
  })
})
