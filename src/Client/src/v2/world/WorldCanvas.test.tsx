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

  it('塔の画面の無い景色（ボスの広場・ほかの層）には、何も重ねない', () => {
    world.go('control_plaza')
    render(<WorldCanvas />)
    expect(at('.kv-vision')).toBeNull()
    act(() => world.go('field1'))
    expect(at('.kv-vision')).toBeNull()
  })
})
