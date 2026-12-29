// スマホを縦に持っている間だけ、横向きにするよう促す幕で塞ぐ。PC の縦に細い窓・タブレットは塞がない。
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeStageLayout, fitBox } from '../../stage'
import { isTextEntry, needsLandscape, readInsets, readVisible, settleVisible, usesRotateGuard } from './landscape'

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

  it('貼り付ける先は「見えている窓」（--view-*。入るまでは窓いっぱい）', () => {
    const css = readFileSync('src/v2/styles/pixel.css', 'utf8').replaceAll('\r\n', '\n')
    const root = css.match(/html\[data-ui='v2'\] #root \{[^}]*\}/)?.[0] ?? ''
    expect(root).toMatch(/left: var\(--view-left, 0px\);\s*top: var\(--view-top, 0px\);\s*width: var\(--view-width, auto\);\s*height: var\(--view-height, auto\);/)
    // tokens.css の min-height: 100vh に押し広げられないこと（見えている窓より背の高い枠になる）
    expect(root).toMatch(/min-width: 0;\s*min-height: 0;/)
  })
})

describe('見えている窓', () => {
  const view = (width: number, height: number, offsetLeft = 0, offsetTop = 0, scale = 1) => ({ width, height, offsetLeft, offsetTop, scale })

  it('visualViewport があれば、それが見えている窓（アドレスの帯で低くなった分も、ずれも入る）', () => {
    // レイアウトの窓は 750×390 でも、見えているのは 750×300。
    expect(readVisible({ innerWidth: 750, innerHeight: 390, visualViewport: view(750, 300) })).toEqual({ left: 0, top: 0, width: 750, height: 300 })
    expect(readVisible({ innerWidth: 750, innerHeight: 390, visualViewport: view(750, 300, 0, 45) })).toEqual({ left: 0, top: 45, width: 750, height: 300 })
  })

  it('ホーム画面起動で回転後に offset が負になっても、舞台を上へずらさない', () => {
    expect(readVisible({ innerWidth: 852, innerHeight: 393, visualViewport: view(852, 393, 0, -59) })).toEqual({ left: 0, top: 0, width: 852, height: 393 })
    expect(readVisible({ innerWidth: 852, innerHeight: 393, visualViewport: view(852, 393, -47, -59) })).toEqual({ left: 0, top: 0, width: 852, height: 393 })
  })

  it('端数は切り捨てる（見えている所からはみ出さない）。誤差で 1 小さくはしない', () => {
    expect(readVisible({ innerWidth: 734, innerHeight: 305, visualViewport: view(733.67, 304.5) })).toEqual({ left: 0, top: 0, width: 733, height: 304 })
    expect(readVisible({ innerWidth: 750, innerHeight: 300, visualViewport: view(749.999, 299.9999) })).toEqual({ left: 0, top: 0, width: 750, height: 300 })
  })

  it('visualViewport が無い・大きさが取れない時は、窓の大きさ', () => {
    expect(readVisible({ innerWidth: 1280, innerHeight: 720 })).toEqual({ left: 0, top: 0, width: 1280, height: 720 })
    expect(readVisible({ innerWidth: 1280, innerHeight: 720, visualViewport: null })).toEqual({ left: 0, top: 0, width: 1280, height: 720 })
    expect(readVisible({ innerWidth: 1280, innerHeight: 720, visualViewport: view(0, 0) })).toEqual({ left: 0, top: 0, width: 1280, height: 720 })
  })

  it('指でページを拡大している間は、測らない（null）', () => {
    expect(readVisible({ innerWidth: 750, innerHeight: 390, visualViewport: view(375, 195, 100, 50, 2) })).toBeNull()
  })

  it('アドレスの帯・タブの帯で低くなった横向きの窓でも、舞台は見えている窓にちょうど収まる', () => {
    for (const [width, height] of [[852, 300], [844, 320], [932, 330], [852, 393], [750, 300], [734, 305]]) {
      const layout = computeStageLayout(width, height)
      const shownWidth = layout.width * layout.scale
      const shownHeight = layout.height * layout.scale
      expect(shownWidth).toBeLessThanOrEqual(width + 0.001)
      expect(shownHeight).toBeLessThanOrEqual(height + 0.001)
      // 縦か横のどちらかは、窓にぴったり付く。
      expect(Math.min(width - shownWidth, height - shownHeight)).toBeLessThan(0.001)
    }
  })
})

describe('舞台を合わせる窓', () => {
  const full = { left: 0, top: 0, width: 750, height: 390 }
  const barred = { left: 0, top: 0, width: 750, height: 300 }
  const keyboard = { left: 0, top: 40, width: 750, height: 150 }

  it('アドレスの帯の出入り・本体の向きには、付いて行く', () => {
    expect(settleVisible(null, full, false)).toEqual(full)
    expect(settleVisible(full, barred, false)).toEqual(barred)
    expect(settleVisible(barred, full, false)).toEqual(full)
    expect(settleVisible({ left: 0, top: 0, width: 390, height: 700 }, barred, false)).toEqual(barred)
  })

  it('字を打っている間に、幅はそのままで高さだけ大きく減ったら（画面のキーボード）、前のまま', () => {
    expect(settleVisible(full, keyboard, true)).toEqual(full)
    expect(settleVisible(barred, { left: 0, top: 30, width: 750, height: 110 }, true)).toEqual(barred)
    // 字を打っていなければ、付いて行く。
    expect(settleVisible(full, keyboard, false)).toEqual(keyboard)
  })

  it('字を打っている間でも、帯の出入りくらいの減り方・本体の向き・広がる方には、付いて行く', () => {
    expect(settleVisible(full, barred, true)).toEqual(barred)
    expect(settleVisible({ left: 0, top: 0, width: 390, height: 700 }, keyboard, true)).toEqual(keyboard)
    expect(settleVisible(keyboard, full, true)).toEqual(full)
    expect(settleVisible(null, keyboard, true)).toEqual(keyboard)
  })

  it('測れなかった時（拡大中）は、前のまま', () => {
    expect(settleVisible(full, null, false)).toEqual(full)
    expect(settleVisible(null, null, false)).toBeNull()
  })
})

describe('字を打つ欄', () => {
  const input = (type: string) => Object.assign(document.createElement('input'), { type })

  it('字を打つ input・textarea だけ。音量のつまみ・チェック・ボタンは違う', () => {
    expect(isTextEntry(document.createElement('input'))).toBe(true)
    expect(isTextEntry(input('password'))).toBe(true)
    expect(isTextEntry(input('number'))).toBe(true)
    expect(isTextEntry(document.createElement('textarea'))).toBe(true)
    expect(isTextEntry(input('range'))).toBe(false)
    expect(isTextEntry(input('checkbox'))).toBe(false)
    expect(isTextEntry(document.createElement('button'))).toBe(false)
    expect(isTextEntry(document.body)).toBe(false)
    expect(isTextEntry(null)).toBe(false)
  })
})
