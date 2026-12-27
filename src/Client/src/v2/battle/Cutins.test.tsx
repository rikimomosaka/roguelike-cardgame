// 戦技・奥義の名乗りの大写し: 人どうしの大きさの比（ui/standing.ts の背の段階から出る Standing.scale）は、ここでも同じ。
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { themeOf } from '../ui/heroThemes'
import { CLOSEUP_SIZE, STANDING, standingOf } from '../ui/standing'
import { TacticalCutin, UltimateCutin } from './Cutins'

afterEach(cleanup)

const STAGE = { width: 1280, height: 720 }
const px = (value: string) => parseFloat(value)

describe('名乗りの大写し', () => {
  it.each(['default', 'striker_shion', 'striker_cain', 'enhancer_lilith'])('%s: 戦技の帯でも、決めた比で出る。目の位置は、だれでも同じ', id => {
    const { container } = render(<TacticalCutin characterId={id} theme={themeOf(id)} name="試し" stage={STAGE} ms={900} />)
    const img = container.querySelector<HTMLImageElement>('.kv-cutin__figure img')!
    const art = standingOf(id)!
    const k = 1.3 * CLOSEUP_SIZE * art.scale
    expect(img.getAttribute('src')).toBe(art.close)
    expect(px(img.style.width)).toBeCloseTo(STANDING.width * k, 3)
    expect(px(img.style.height)).toBeCloseTo(STANDING.height * k, 3)
    expect(px(img.style.left) + art.eyes[0] * k).toBeCloseTo(Math.round(STAGE.width * 0.24), 3)
  })

  it('奥義の大写しでも、カインはセラより大きい（比のとおり）', () => {
    const wide = (id: string) => {
      const { container } = render(<UltimateCutin characterId={id} theme={themeOf(id)} name="試し" stage={STAGE} ms={1400} from={null} />)
      return px(container.querySelector<HTMLImageElement>('.kv-cutin__figure img')!.style.width)
    }
    const sera = wide('default')
    expect(sera).toBeCloseTo(STANDING.width * 1.3 * CLOSEUP_SIZE, 3)
    expect(wide('striker_cain') / sera).toBeCloseTo(standingOf('striker_cain')!.scale, 6)
  })
})
