// 主人公の顔のアイコン（主人公選び・図鑑の並び）。
import { readFileSync } from 'node:fs'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { HeroIcon } from './HeroIcon'
import { STANDING_HEROES, iconBox, standingOf } from './standing'

const percent = (value: string) => Number(value.replace('%', '')) / 100

describe('主人公の顔のアイコン', () => {
  it.each(STANDING_HEROES)('%s: きれいな立ち絵を、顔の大きさと目の位置をそろえて、枠の中へ置く', id => {
    const { container } = render(<HeroIcon characterId={id} />)
    const img = container.querySelector<HTMLImageElement>('.kv-heroicon > img')!
    const art = standingOf(id)!
    const box = iconBox(art)
    expect(img.getAttribute('src')).toBe(art.src)
    expect(img.hasAttribute('data-hd')).toBe(true)
    expect(percent(img.style.left)).toBeCloseTo(box.left, 4)
    expect(percent(img.style.top)).toBeCloseTo(box.top, 4)
    expect(percent(img.style.width)).toBeCloseTo(box.width, 4)
    expect(percent(img.style.height)).toBeCloseTo(box.height, 4)
  })

  it('きれいな立ち絵の無い人は、今までどおりの顔絵', () => {
    const { container } = render(<HeroIcon characterId="nobody" />)
    expect(container.querySelector('.kv-heroicon')).toBeNull()
    expect(container.querySelector('img')).not.toBeNull()
  })

  it('主人公選びと図鑑の並びは、この部品で顔を出す。はみ出た所は、枠で隠す', () => {
    const read = (path: string) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
    expect(read('src/v2/screens/HeroPick.tsx')).toContain('<HeroIcon characterId={id} />')
    expect(read('src/v2/screens/codex/PeoplePage.tsx')).toContain('<HeroIcon characterId={person.id} />')
    expect(read('src/v2/styles/front.css')).toMatch(/\.kv-heroicon \{[^}]*overflow: hidden/)
  })
})
