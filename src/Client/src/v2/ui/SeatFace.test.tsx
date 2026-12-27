// 主人公の小さい顔（隊の札・チームの並び・旅の帯の左上・票・地図のピン・待合の席）。
import { readFileSync } from 'node:fs'
import { render } from '@testing-library/react'
import type { CSSProperties } from 'react'
import { describe, expect, it } from 'vitest'
import { SeatFace } from './SeatFace'
import { STANDING_HEROES, seatBox, standingOf } from './standing'

const px = (value: string) => Number(value.replace('px', ''))
const read = (path: string) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')

describe('主人公の小さい顔', () => {
  it.each(STANDING_HEROES)('%s: きれいな立ち絵を、頭の大きさと目の位置をそろえて置く', id => {
    const { container } = render(<SeatFace characterId={id} />)
    const face = container.querySelector<HTMLElement>('.kv-seatface')!
    const art = standingOf(id)!
    const box = seatBox(art)
    expect(face.hasAttribute('data-hd')).toBe(true)
    expect(face.style.backgroundImage).toContain(art.src)
    const [width, height] = face.style.backgroundSize.split(' ').map(px)
    expect(width).toBeCloseTo(box.width, 1)
    expect(height).toBeCloseTo(box.height, 1)
    expect(px(face.style.getPropertyValue('--kv-eye-x'))).toBeCloseTo(box.eyeX, 1)
    expect(px(face.style.getPropertyValue('--kv-eye-y'))).toBeCloseTo(box.eyeY, 1)
  })

  it('頭の大きさは、全員同じ（絵の中の頭の高さ × 置いた大きさ = 61px）', () => {
    for (const id of STANDING_HEROES) {
      const { container } = render(<SeatFace characterId={id} />)
      const { head: [top, chin] } = standingOf(id)!
      const width = px(container.querySelector<HTMLElement>('.kv-seatface')!.style.backgroundSize.split(' ')[0])
      expect((chin - top) * width / 600, id).toBeCloseTo(61, 0)
    }
  })

  it('きれいな立ち絵の無い人は、今までどおり、ドットの顔絵を等倍で切り取る', () => {
    const { container } = render(<SeatFace characterId="nobody" />)
    const face = container.querySelector<HTMLElement>('.kv-seatface')!
    expect(face.hasAttribute('data-hd')).toBe(false)
    expect(face.style.backgroundImage).toContain('/portraits/nobody.png')
    expect(face.style.backgroundSize).toBe('')
    expect(face.style.getPropertyValue('--kv-eye-x')).toBe('70px')
  })

  it('渡した class と style（席の色など）は、そのまま付く', () => {
    const { container } = render(<SeatFace characterId="default" className="mine" style={{ '--kv-seat': '#ff0000' } as CSSProperties} />)
    const face = container.querySelector<HTMLElement>('.kv-seatface.mine')!
    expect(face.style.getPropertyValue('--kv-seat')).toBe('#ff0000')
    expect(face.getAttribute('aria-hidden')).toBe('true')
  })

  it('きれいな立ち絵は、目を枠の真ん中に置いて、なめらかに出す。ドットの顔絵は、今までどおり', () => {
    const css = read('src/v2/styles/run.css')
    expect(css).toMatch(/\.kv-seatface\[data-hd\] \{ background-position: calc\(var\(--kv-face, 36px\) \/ 2 - var\(--kv-eye-x\)\) calc\(var\(--kv-face, 36px\) \/ 2 - var\(--kv-eye-y\)\); image-rendering: auto; \}/)
    expect(css).toMatch(/\.kv-seatface \{[^}]*calc\(var\(--kv-face, 36px\) \/ 2 - 2px - var\(--kv-eye-y\)\); image-rendering: pixelated; \}/)
  })
})
