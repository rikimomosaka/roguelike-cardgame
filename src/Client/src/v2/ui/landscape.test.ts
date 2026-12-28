// スマホを縦に持っている間だけ、横向きにするよう促す幕で塞ぐ。PC の縦に細い窓・タブレットは塞がない。
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeStageLayout, fitBox } from '../../stage'
import { needsLandscape, readInsets, usesRotateGuard } from './landscape'

const phone = { embedded: false, coarsePointer: true, maxTouchPoints: 5, search: '' }
const desktop = { embedded: false, coarsePointer: false, maxTouchPoints: 0, search: '' }

describe('幕を使う端末', () => {
  it('指で使う端末だけ。マウスの PC は、タッチ画面が付いていても使わない', () => {
    expect(usesRotateGuard(phone)).toBe(true)
    expect(usesRotateGuard(desktop)).toBe(false)
    expect(usesRotateGuard({ ...desktop, maxTouchPoints: 10 })).toBe(false)
    expect(usesRotateGuard({ ...phone, maxTouchPoints: 0 })).toBe(false)
  })

  it('ほかのページの枠の中では使わない。?shell=1・?shell=0 で、確かめる時に切り替えられる', () => {
    expect(usesRotateGuard({ ...phone, embedded: true })).toBe(false)
    expect(usesRotateGuard({ ...desktop, search: '?shell=1' })).toBe(true)
    expect(usesRotateGuard({ ...phone, search: '?shell=0' })).toBe(false)
  })
})

describe('今、塞ぐか', () => {
  it('縦に長いスマホの窓だけを塞ぐ。横にすると消える', () => {
    expect(needsLandscape(390, 844)).toBe(true)
    expect(needsLandscape(844, 390)).toBe(false)
    expect(needsLandscape(360, 640)).toBe(true)
    // アドレスの帯やキーボードで低くなった横向きの窓も、横のまま。
    expect(needsLandscape(844, 180)).toBe(false)
  })

  it('タブレットの縦持ち（短い辺が 600px 以上）と、正方形は塞がない', () => {
    expect(needsLandscape(768, 1024)).toBe(false)
    expect(needsLandscape(600, 960)).toBe(false)
    expect(needsLandscape(599, 960)).toBe(true)
    expect(needsLandscape(500, 500)).toBe(false)
  })
})

describe('切り欠き・ホームの線の分', () => {
  it('#root の内側の余白から読む。無ければ 0', () => {
    const root = document.createElement('div')
    root.style.padding = '0px 47px 21px 47px'
    document.body.append(root)
    try {
      expect(readInsets(root)).toEqual({ top: 0, right: 47, bottom: 21, left: 47 })
      expect(readInsets(null)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
    } finally {
      root.remove()
    }
  })

  it('舞台は、余白を引いた大きさに合わせて決める（切り欠きの下に舞台を置かない）', () => {
    const box = fitBox(844, 390, { top: 0, right: 47, bottom: 21, left: 47 })
    expect(box).toEqual({ width: 750, height: 369 })
    const layout = computeStageLayout(box.width, box.height)
    expect(layout.width * layout.scale).toBeLessThanOrEqual(750 + 0.5)
    expect(layout.height * layout.scale).toBeLessThanOrEqual(369 + 0.5)
    expect(fitBox(100, 100, { top: 80, right: 80, bottom: 80, left: 80 })).toEqual({ width: 0, height: 0 })
  })

  it('画面は窓に貼り付け、余白に env(safe-area-inset-*) を入れる（100vw・100vh は使わない）', () => {
    const css = readFileSync('src/v2/styles/pixel.css', 'utf8').replaceAll('\r\n', '\n')
    const root = css.match(/html\[data-ui='v2'\] #root \{[^}]*\}/)?.[0] ?? ''
    expect(root).toMatch(/position: fixed;\s*inset: 0;/)
    expect(root).toMatch(/padding: env\(safe-area-inset-top, 0px\) env\(safe-area-inset-right, 0px\) env\(safe-area-inset-bottom, 0px\) env\(safe-area-inset-left, 0px\);/)
    expect(root).not.toMatch(/100v[wh]/)
  })
})
