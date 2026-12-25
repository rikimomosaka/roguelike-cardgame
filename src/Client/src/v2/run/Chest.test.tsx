// 宝箱が開く時の、光と音の強弱。開く直前に灯りが弱まり、開いた瞬間に、中の物の色が壁まで広がる。
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MotionLevel } from '../../presentation'
import { chestBeats } from '../fx/chestPaint'
import { GLOW } from '../fx/glow'
import { LUCK_TONE, type Luck } from '../fx/luck'
import { world, type WorldBeat } from '../world/world'
import { Chest } from './Chest'

const { stand } = vi.hoisted(() => ({
  stand: { motion: 'full' as MotionLevel, sound: { se: vi.fn(), bgm: vi.fn(), stop: vi.fn(), duck: vi.fn(), combo: vi.fn() } },
}))
vi.mock('../../presentation', async original => ({
  ...await original<typeof import('../../presentation')>(),
  usePresentationSettings: () => ({ effectiveMotionLevel: stand.motion }),
}))
vi.mock('../ui/kvHooks', async original => ({ ...await original<typeof import('../ui/kvHooks')>(), useKvSound: () => stand.sound }))

let beats: (WorldBeat & { at: number })[] = []
let stop = () => {}
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
const heard = () => stand.sound.se.mock.calls.map(([cue]) => cue as string)
const press = () => fireEvent.click(screen.getByRole('button', { name: '宝箱を開ける' }))

function put(luck: Luck, onOpened = vi.fn()) {
  render(<Chest luck={luck} gold={300} relicId="coin_purse" opened={false} fxRef={{ current: null }} onOpened={onOpened} />)
  return onOpened
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  stand.motion = 'full'
  stand.sound.se.mockClear()
  beats = []
  const from = performance.now()
  stop = world.listen(beat => beats.push({ ...beat, at: Math.round(performance.now() - from) }))
})
afterEach(() => {
  stop()
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('宝箱', () => {
  it('開く直前の 100〜150 ms だけ灯りを弱め、開いた瞬間に戻す。受け取れるまでの長さは変わらない', () => {
    for (const luck of [0, 1, 2, 3] as const) {
      const onOpened = put(luck)
      beats = []
      const from = performance.now()
      stop()
      stop = world.listen(beat => beats.push({ ...beat, at: Math.round(performance.now() - from) }))
      press()
      const { open, shown } = chestBeats(luck)
      wait(shown - 1)
      expect(onOpened, `${luck}`).not.toHaveBeenCalled()
      wait(1)
      expect(onOpened).toHaveBeenCalledOnce()
      const [sink, lift] = beats.filter(beat => beat.kind === 'hush')
      expect(sink).toMatchObject({ level: 0.6, at: open - 140 })
      expect(lift).toMatchObject({ level: 0, ms: 0, at: open })
      cleanup()
    }
  })

  it('中の物の色が、近い壁から順に照らす。よい物ほど、遠い壁まで、強く届く', () => {
    const walls = ([0, 1, 2, 3] as const).map(luck => {
      put(luck)
      press()
      wait(chestBeats(luck).open)
      beats = []
      wait(400)
      cleanup()
      return beats.filter(beat => beat.kind === 'flash')
    })
    expect(walls.map(lit => lit.length)).toEqual([1, 2, 3, 3])
    walls.forEach((lit, luck) => {
      expect(lit.every(beat => beat.color === GLOW[LUCK_TONE[luck]])).toBe(true)
      const far = lit.map(beat => Math.abs(beat.x))
      expect(far).toEqual([...far].sort((a, b) => a - b))
      if (luck > 0) expect(lit[0].power).toBeGreaterThan(walls[luck - 1][0].power)
    })
  })

  it('音も段階に合わせる。ふつうの物に大当たりの音は鳴らさず、エピックは専用の音、いちばんよい物だけが大当たり', () => {
    const special = ([0, 1, 2, 3] as const).map(luck => {
      stand.sound.se.mockClear()
      put(luck)
      press()
      wait(chestBeats(luck).shown)
      cleanup()
      expect(heard().filter(cue => cue === 'chestOpen')).toHaveLength(1)
      return heard().filter(cue => cue === 'prize' || cue === 'jackpot')
    })
    expect(special).toEqual([[], [], ['prize'], ['jackpot']])
  })

  it('途中でもう一度押すと、すぐに開く。暗くなって戻る所と、開く音は、1 度だけ', () => {
    const onOpened = put(2)
    press()
    wait(300)
    press()
    const { hold, shown } = chestBeats(2)
    wait(shown - hold)
    expect(onOpened).toHaveBeenCalledOnce()
    expect(beats.filter(beat => beat.kind === 'hush').map(beat => beat.level)).toEqual([0.6, 0])
    expect(heard().filter(cue => cue === 'chestOpen' || cue === 'prize')).toEqual(['chestOpen', 'prize'])
  })

  it('動きが「控えめ」「なし」なら、押したらすぐ開き、灯りを弱めない', () => {
    for (const motion of ['reduced', 'off'] as const) {
      stand.motion = motion
      const onOpened = put(2)
      press()
      expect(onOpened, motion).toHaveBeenCalledOnce()
      wait(3000)
      expect(beats.filter(beat => beat.kind === 'hush')).toEqual([])
      cleanup()
    }
  })

  it('開く途中で画面を離れたら、後から光も音も出ない', () => {
    put(3)
    press()
    wait(200)
    cleanup()
    beats = []
    stand.sound.se.mockClear()
    wait(6000)
    expect(beats).toEqual([])
    expect(heard()).toEqual([])
  })
})
