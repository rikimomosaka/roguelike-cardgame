import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { toCharacterDemo } from '../../screens/battleScreen/dtoAdapter'
import type { ActorCue } from './director'
import { Sprite } from './Sprite'
import { bodyFrames, dashFrames } from './bodyMotion'
import { actor } from './testBattle'

const cue = (kind: ActorCue['kind'], strike = 0): ActorCue => ({ kind, key: strike, strike, ms: 600 })
const cases = [
  ['idle', {}],
  ['still', { resting: true }],
  ['attack', { act: cue('attack') }],
  ['attackAlt', { act: cue('attack', 1) }],
  ['attackThird', { act: cue('attack', 2) }],
  ['guard', { act: cue('guard') }],
  ['cast', { act: cue('cast') }],
  ['tactical', { act: cue('tactical') }],
  ['skill', { act: cue('ultimate') }],
  ['hurt', { hurt: cue('hurt') }],
  ['down', { dead: true }],
] as const

describe('戦闘中の主人公の動作', () => {
  afterEach(() => {
    cleanup()
    Reflect.deleteProperty(HTMLImageElement.prototype, 'animate')
  })

  it('セラの斬撃は単発で、行動が終わると待機の16コマだけに戻る', () => {
    const animate = vi.fn<(frames: Keyframe[], timing: KeyframeAnimationOptions) => Pick<Animation, 'cancel'>>(() => ({ cancel: vi.fn() }))
    Object.defineProperty(HTMLImageElement.prototype, 'animate', { value: animate, configurable: true })
    const demo = toCharacterDemo(actor('hero'), { enemies: null, units: null, characters: null }, 'player', 'default')
    const props = { demo, side: 'Ally' as const, slot: 0, dead: false, hurt: null }
    const { rerender } = render(<Sprite {...props} act={cue('attack')} />)
    expect(animate.mock.calls[0][1].iterations).toBe(1)
    rerender(<Sprite {...props} act={null} />)
    const [frames, timing] = animate.mock.calls[1]
    expect(timing).toMatchObject({ iterations: Infinity, duration: 1600 })
    expect(frames.slice(0, -1).map(f => f.objectPosition)).toEqual(
      Array.from({ length: 16 }, (_, i) => `${-(i % 8) * 128}px ${-Math.floor(i / 8) * 128}px`))
  })

  it('バルドは被弾の光を残し、強打や防御でも足元を動かさない', () => {
    const image = '/assets/actors/heroes/guardian_baldo/stand.png'
    for (const heavy of [false, true]) {
      const plan = bodyFrames({ ...cue('hurt'), heavy }, 'Ally', true, true, null, image)!
      expect(plan.frames[0].filter).toContain('brightness')
      expect(new Set(plan.frames.map(frame => frame.transform)).size).toBe(1)
    }
    expect(bodyFrames(cue('block'), 'Ally', true, true, null, image)).toBeNull()
  })

  it('装備の向きを保ったまま残光の2撃目を出す', () => {
    const echo = { ...cue('attack', 1), echo: true }
    const image = '/assets/actors/heroes/guardian_mireille/stand.png'
    for (const plan of [bodyFrames(echo, 'Ally', true, true, 120, image)!, dashFrames(echo, 120, 0.5, image)]) {
      expect(plan.frames.every(frame => !String(frame.transform).includes('scaleX(-1)'))).toBe(true)
    }
    expect(dashFrames(echo, 120, 1, '/assets/actors/heroes/default/stand.png').frames[0].transform).toContain('scaleX(-1)')
  })

  it.each([
    'guardian_mireille', 'guardian_sylvie', 'guardian_baldo',
    'tactician_yuno', 'tactician_theo', 'tactician_arle',
    'enhancer_lilith', 'enhancer_lyra', 'enhancer_ceres',
  ])('%s の戦闘状態から本人の11動作を選び、指定順にコマを送る', id => {
    const animate = vi.fn<(frames: Keyframe[], timing: KeyframeAnimationOptions) => Pick<Animation, 'cancel'>>(() => ({ cancel: vi.fn() }))
    Object.defineProperty(HTMLImageElement.prototype, 'animate', { value: animate, configurable: true })
    const demo = toCharacterDemo(actor('hero'), { enemies: null, units: null, characters: null }, 'player', id)
    const { container, rerender } = render(<></>)
    for (const [motion, state] of cases) {
      animate.mockClear()
      rerender(<Sprite demo={demo} side="Ally" slot={0} dead={false} act={null} hurt={null} {...state} />)
      const image = container.querySelector('img')!
      expect(image).toHaveAttribute('src', `/assets/actors/heroes/${id}/battle.png`)
      const cells = demo.animations![motion]!.atlas!.indices
      const positions = cells.map(cell => `${-(cell % 8) * 128}px ${-Math.floor(cell / 8) * 128}px`)
      if (motion === 'still') {
        expect(animate).not.toHaveBeenCalled()
        expect(image.style.objectPosition).toBe(positions[0])
      } else {
        expect(animate, motion).toHaveBeenCalledTimes(1)
        // 最終コマを保持する offset=1 のキーを含む。
        expect(animate.mock.calls[0][0].map(frame => frame.objectPosition), motion)
          .toEqual([...positions, positions.at(-1)])
        if (motion === 'attack') {
          const [frames, timing] = animate.mock.calls[0]
          expect(timing.duration).toBe(600)
          // 42%の打点に最初の振り抜きが出ている。均等割りに戻さない。
          expect(frames[7].offset).toBe(0.4)
          expect(frames[8].offset).toBeGreaterThan(0.42)
        }
      }
    }
  })
})
