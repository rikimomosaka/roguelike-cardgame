// 層の始まりのレリック。決めたら、選ばなかった物が消え、光を見せ終えてから、上の帯へ飛ばして先へ進む。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunSnapshotDto, RunStateDto } from '../../api/types'
import type { MotionLevel } from '../../presentation'
import { ActStartLayer } from './ActStartLayer'
import { GLORY_MS } from './gloryBeats'
import type { RunTools } from './runTools'

const { server, stand } = vi.hoisted(() => ({
  server: { chooseActStartRelic: vi.fn() },
  stand: { motion: 'full' as MotionLevel, sound: { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() } },
}))
vi.mock('../../api/actStart', () => ({ chooseActStartRelic: server.chooseActStartRelic }))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(), usePresentationSettings: () => ({ effectiveMotionLevel: stand.motion }),
}))
vi.mock('../../hooks/useCardCatalog', () => ({ useCardCatalog: () => ({ names: {}, catalog: {} }) }))
vi.mock('../../hooks/useUnitCatalog', () => ({ useUnitCatalog: () => ({ names: {} }) }))
vi.mock('../../hooks/useRelicCatalog', () => {
  const relic = (name: string) => ({ name, rarity: 'Common', effectText: `${name}の力` })
  return { useRelicCatalog: () => ({ names: {}, catalog: { anchor: relic('アンカー'), lens: relic('レンズ'), coin: relic('コイン') } }) }
})
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => stand.sound }))

const moved = {} as RunSnapshotDto
const onDone = vi.fn()

/** ランの画面の代わり: 命令の間は押せなくし、うまくいけば次へ進む。 */
function Stage() {
  const [busy, setBusy] = useState(false)
  const tools: RunTools = {
    accountId: 'alice', run: { currentAct: 1 } as RunStateDto, busy,
    perform: async (_text, command) => {
      setBusy(true)
      try {
        onDone(await command())
        return true
      } catch {
        return false
      } finally {
        setBusy(false)
      }
    },
  }
  return (
    <div className="kv-stage">
      <span data-kv-dock="relics" />
      <ActStartLayer tools={tools} relicIds={['anchor', 'lens', 'coin']} onClose={vi.fn()} />
    </div>
  )
}
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const button = (name: string) => screen.getByRole('button', { name })
/** 真ん中の物を選んで、決める。 */
const take = () => act(async () => {
  fireEvent.click(button('レンズ'))
  await vi.advanceTimersByTimeAsync(0)
  fireEvent.click(button('これを持っていく'))
  await vi.advanceTimersByTimeAsync(0)
})
const fates = () => [...document.querySelectorAll<HTMLElement>('.kv-offering__row > li')].map(({ dataset }) => dataset.fate)
const flyers = () => document.querySelectorAll('.kv-flyer').length

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.animate = vi.fn(() => new EventTarget() as Animation)
  stand.motion = 'full'
  server.chooseActStartRelic.mockReset().mockResolvedValue(moved)
  onDone.mockClear()
  stand.sound.se.mockClear()
})
afterEach(() => {
  cleanup()
  Reflect.deleteProperty(Element.prototype, 'animate')
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('層の始まりのレリック', () => {
  it('返事が先に来ても、光を見せ終えるまでは進まない。終わったら、上の帯へ飛ばす', async () => {
    render(<Stage />)
    await take()
    expect(server.chooseActStartRelic).toHaveBeenCalledExactlyOnceWith('alice', 'lens')
    expect(fates()).toEqual(['left', 'taken', 'left'])
    await pass(GLORY_MS.full - 40)
    expect(onDone).not.toHaveBeenCalled()
    expect(flyers()).toBe(0)

    await pass(60)
    expect(onDone).toHaveBeenCalledExactlyOnceWith(moved)
    expect(flyers()).toBe(1)
    expect(document.querySelector('.kv-flyer img')).toHaveAttribute('src', expect.stringContaining('lens'))
  })

  it('返事が遅ければ、来るまで飛ばさずに待つ', async () => {
    let answer: (value: RunSnapshotDto) => void = () => undefined
    server.chooseActStartRelic.mockReturnValue(new Promise(resolve => { answer = resolve }))
    render(<Stage />)
    await take()
    await pass(3000)
    expect(flyers()).toBe(0)
    expect(fates()).toEqual(['left', 'taken', 'left'])
    await act(async () => answer(moved))
    expect(flyers()).toBe(1)
  })

  it('決められなかったら、消えた物も元に戻り、選び直せる', async () => {
    server.chooseActStartRelic.mockRejectedValue(new Error('offline'))
    render(<Stage />)
    await take()
    await pass(1000)
    expect(flyers()).toBe(0)
    expect(fates()).toEqual([undefined, undefined, undefined])
    expect(button('アンカー')).toBeEnabled()
    expect(button('これを持っていく')).toBeEnabled()
  })

  it('動きを止めている時は、待たせずに進む', async () => {
    stand.motion = 'off'
    render(<Stage />)
    await take()
    await pass(0)
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(flyers()).toBe(0)
  })
})
