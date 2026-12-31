// 光を計算できない端末（WebGL2 が無い）での、「帳の塔」の画面。
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { world } from './world'
import { WorldCanvas } from './WorldCanvas'

describe('光を計算できない端末の景色', () => {
  beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
  afterEach(() => { cleanup(); vi.restoreAllMocks(); world.go('title') })
  const at = (selector: string) => document.querySelector<HTMLElement>(selector)

  it('塔の画面には、広告が無くても乱れた映像が流れ、広告は、絵が届いてから上に重なる', () => {
    world.go('billboard_crossing')
    render(<WorldCanvas />)
    expect(at('.kv-world__plain')).toBeTruthy()
    expect(at('.kv-vision__noise')).toBeTruthy()
    expect(at('.kv-vision__ad')).toBeNull()

    act(() => world.go('billboard_crossing', 0, '/assets/v2/ads/rouge_curtain_large.png'))
    const ad = at('.kv-vision__ad')!
    expect(ad.hidden).toBe(true)
    fireEvent.load(ad)
    expect(ad.hidden).toBe(false)
    // 下地と走査線は、広告が映っている間も残る。
    expect(at('.kv-vision__noise')).toBeTruthy()
    expect(at('.kv-vision__lace')).toBeTruthy()
  })

  it('通常の戦いの景色では、電線が、広告と走査線のさらに手前を渡る。電線の掛からない景色は、これまでのまま', () => {
    world.go('neon_alley', 0, '/assets/v2/ads/rouge_curtain_small.png')
    render(<WorldCanvas />)
    const wires = at('.kv-vision__wires')!
    expect(wires).toBe(at('.kv-vision')!.lastElementChild)
    // 画面の幅 30 ドットの線と、つるした電球 1 つ（2 ドット）。
    expect(wires.querySelectorAll('rect')).toHaveLength(32)
    // 絵の切り取りを、重ねる画面にそろえてある（大きさを自分で決めている）のは、この景色だけ。
    expect(parseFloat(at('.kv-world__plain')!.style.width)).toBeGreaterThan(0)

    for (const place of ['billboard_crossing', 'neon_capital'] as const) {
      act(() => world.go(place))
      expect(at('.kv-vision'), place).toBeTruthy()
      expect(at('.kv-vision__wires'), place).toBeNull()
      expect(at('.kv-world__plain')!.style.width, place).toBe('')
    }
  })

  it('塔の画面の無い景色（ボスの広場・ほかの層）には、何も重ねない', () => {
    world.go('control_plaza')
    render(<WorldCanvas />)
    expect(at('.kv-vision')).toBeNull()
    act(() => world.go('field1'))
    expect(at('.kv-vision')).toBeNull()
  })
})
