// 決まった幅の枠に入れる名前: 入る名前には何もしない。入らない名前は、まず字の間を詰め、それでも足りない時だけ、横に縮める。
import { cleanup, render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FitName } from './FitName'
import { NAME_NARROWEST, NAME_TIGHTEST, nameFit } from './nameFit'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('nameFit', () => {
  it('枠に入る名前（短い名前・ちょうどの名前）には、何もしない。字の間を広げもしない', () => {
    expect(nameFit(160, 256, 5, 32)).toEqual({ spacing: 0, scale: 1 })
    expect(nameFit(256, 256, 8, 32)).toEqual({ spacing: 0, scale: 1 })
  })

  it('少しはみ出す名前は、字の間を詰めるだけで枠に入れる（横には縮めない）', () => {
    // 9 字（288px）を、8 字分の枠（256px）へ: 1 字につき 32/9 px = 0.112em を詰める。
    const fit = nameFit(288, 256, 9, 32)
    expect(fit.scale).toBe(1)
    expect(fit.spacing).toBeLessThan(0)
    expect(fit.spacing).toBeGreaterThanOrEqual(-NAME_TIGHTEST)
    expect(288 + 9 * fit.spacing * 32).toBeLessThanOrEqual(256)
    // 詰めすぎない（枠にちょうど入るだけ）。
    expect(288 + 9 * fit.spacing * 32).toBeGreaterThan(255)
  })

  it('字の間を限度まで詰めても入らない時だけ、残りを横に縮める。縮める限度より細くはしない', () => {
    const fit = nameFit(384, 256, 12, 32)
    expect(fit.spacing).toBe(-NAME_TIGHTEST)
    const tight = 384 - 12 * NAME_TIGHTEST * 32
    expect(fit.scale).toBeCloseTo(256 / tight, 5)
    expect(fit.scale).toBeLessThan(1)
    expect(nameFit(2000, 256, 60, 32)).toEqual({ spacing: -NAME_TIGHTEST, scale: NAME_NARROWEST })
  })

  it('測れない時（幅 0・字が無い）は、何もしない', () => {
    expect(nameFit(300, 0, 8, 32)).toEqual({ spacing: 0, scale: 1 })
    expect(nameFit(300, 256, 0, 32)).toEqual({ spacing: 0, scale: 1 })
    expect(nameFit(300, 256, 8, 0)).toEqual({ spacing: 0, scale: 1 })
  })
})

describe('FitName', () => {
  /** 枠の幅と、字の幅（字の間を詰めた分だけ狭くなる）を決める。jsdom は測れないので、決め打ちで返す。 */
  function measure(room: number, perChar: number) {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(room)
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
      const spacing = Number.parseFloat(this.style.letterSpacing || '0') * 32
      return Math.round([...(this.textContent ?? '')].length * (perChar + spacing))
    })
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ fontSize: '32px' } as CSSStyleDeclaration)
  }
  const text = () => document.querySelector<HTMLElement>('.kv-fitname__text')!

  it('入る名前は、そのまま（字の間も、幅も、変えない）', () => {
    measure(256, 32)
    render(<FitName>残光剣士セラ</FitName>)
    expect(text().style.letterSpacing).toBe('')
    expect(text().style.transform).toBe('')
    expect(text()).not.toHaveAttribute('data-fit')
  })

  it('長い名前は、字の間を詰める。それで入れば、横には縮めない', () => {
    measure(256, 32)
    render(<FitName>とても長い名前の人</FitName>)
    expect(Number.parseFloat(text().style.letterSpacing)).toBeLessThan(0)
    expect(text().style.transform).toBe('')
    expect(text()).toHaveAttribute('data-fit', 'tight')
  })

  it('もっと長い名前は、字の間を限度まで詰めた上で、横に縮める。名前が替わったら、測り直す', () => {
    measure(256, 32)
    const shown = render(<FitName>とてもとても長い名前の人たち</FitName>)
    expect(text().style.letterSpacing).toBe(`-${NAME_TIGHTEST}em`)
    expect(text().style.transform).toMatch(/^scaleX\(0\.\d+\)$/)
    expect(text()).toHaveAttribute('data-fit', 'narrow')
    shown.rerender(<FitName>セラ</FitName>)
    expect(text().style.letterSpacing).toBe('')
    expect(text().style.transform).toBe('')
    expect(text()).not.toHaveAttribute('data-fit')
  })

  it('見出しの枠は、名前の長さで動かない: 名前の枠は決まった幅、クラス名は決まった列に置く', () => {
    const css = readFileSync('src/v2/styles/front.css', 'utf8').replace(/\r\n/g, '\n')
    expect(css).toContain('.kv-herohead { container-type: inline-size; display: grid; grid-template-columns: minmax(0, calc(var(--kv-fs-2xl) * 8)) auto minmax(0, 1fr) auto;')
    expect(css).toContain('.kv-fitname { display: block; overflow: hidden; white-space: nowrap; }')
    // 舞台の中では、画面の幅（@media）を見ない。見出し自身の幅で切り替える。
    expect(css).toContain('@container (min-width: 780px) {\n  .kv-herohead > .kv-select__name { grid-area: 1 / 1 / 2 / 2; }')
  })
})
