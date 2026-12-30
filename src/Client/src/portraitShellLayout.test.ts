import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeShellFrame, shellInnerBox, shouldUsePortraitShell } from './portraitShellLayout'

const lf = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n')

describe('全画面の下ごしらえ（index.html と manifest。2026-12-30〜）', () => {
  it('ページは切り欠きの外まで広げ（viewport-fit=cover）、ホーム画面から開いた時はブラウザーの帯を出さない', () => {
    const html = lf('../index.html')
    expect(html).toMatch(/<meta name="viewport" content="width=device-width, initial-scale=1\.0, viewport-fit=cover" \/>/)
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />')
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />')
    expect(html).toContain('<meta name="mobile-web-app-capable" content="yes" />')
    expect(html).toContain('<meta name="theme-color" content="#070a1c" />')
  })

  it('manifest: 名前・全画面・横向き・夜の色', () => {
    const manifest = JSON.parse(lf('../public/manifest.webmanifest')) as Record<string, unknown>
    expect(manifest).toMatchObject({ name: 'The Karmic Summoner', display: 'fullscreen', orientation: 'landscape', start_url: '/', background_color: '#070a1c', theme_color: '#070a1c' })
  })

  it('従来の画面のスマホの外枠は、切り欠き・ホームの線の分を余白にして読む（新しい画面は v2/styles/pixel.css の #root）', () => {
    const shell = lf('./PortraitShell.tsx')
    expect(shell).toContain("padding: 'env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)'")
    expect(shell).toContain('shellInnerBox(window.innerWidth, window.innerHeight, readInsets(shell))')
  })
})

describe('shellInnerBox（viewport-fit=cover の時の、切り欠き・ホームの線の内側。2026-12-30〜）', () => {
  it('端の置けない幅を除いた内側に、ゲームの枠を置く', () => {
    // iPhone の横向き（左右 47・下 21 の見積もり）。
    expect(shellInnerBox(844, 390, { top: 0, right: 47, bottom: 21, left: 47 })).toEqual({ left: 47, top: 0, width: 750, height: 369 })
    // PC・切り欠きの無い端末は、今までどおり窓いっぱい。
    expect(shellInnerBox(1280, 720, { top: 0, right: 0, bottom: 0, left: 0 })).toEqual({ left: 0, top: 0, width: 1280, height: 720 })
    expect(shellInnerBox(10, 10, { top: 8, right: 8, bottom: 8, left: 8 })).toMatchObject({ width: 0, height: 0 })
  })

  it('縦持ちで回す時も、回すのは内側の箱（回した後の幅・高さは、内側の高さ・幅）', () => {
    const box = shellInnerBox(390, 844, { top: 47, right: 0, bottom: 34, left: 0 })
    expect(computeShellFrame(box.width, box.height)).toEqual({ rotated: true, width: 763, height: 390, transform: 'translateX(390px) rotate(90deg)' })
  })
})

const phone = { embedded: false, coarsePointer: true, maxTouchPoints: 5, search: '' }
const desktop = { embedded: false, coarsePointer: false, maxTouchPoints: 0, search: '' }

describe('shouldUsePortraitShell', () => {
  it('wraps the game on touch devices only', () => {
    expect(shouldUsePortraitShell(phone)).toBe(true)
    expect(shouldUsePortraitShell(desktop)).toBe(false)
    // タッチ画面つきのノート PC（主な入力はマウス）は対象外。
    expect(shouldUsePortraitShell({ ...desktop, maxTouchPoints: 10 })).toBe(false)
  })

  it('never wraps again inside the frame, or on the data workbench', () => {
    expect(shouldUsePortraitShell({ ...phone, embedded: true })).toBe(false)
    expect(shouldUsePortraitShell({ ...phone, search: '?dev=cards' })).toBe(true)
    expect(shouldUsePortraitShell({ ...phone, embedded: true, search: '?shell=1' })).toBe(false)
  })

  it('can be forced on or off from the address for checking', () => {
    expect(shouldUsePortraitShell({ ...desktop, search: '?shell=1' })).toBe(true)
    expect(shouldUsePortraitShell({ ...phone, search: '?shell=0' })).toBe(false)
  })
})

describe('computeShellFrame', () => {
  it('turns a phone held upright into a landscape window that fills the screen', () => {
    const frame = computeShellFrame(390, 844)
    expect(frame).toEqual({
      rotated: true,
      width: 844,
      height: 390,
      transform: 'translateX(390px) rotate(90deg)',
    })
  })

  it('shows the game as it is once the screen is landscape', () => {
    expect(computeShellFrame(844, 390)).toEqual({
      rotated: false, width: 844, height: 390, transform: 'none',
    })
  })

  it('leaves an upright tablet alone unless asked', () => {
    expect(computeShellFrame(768, 1024).rotated).toBe(false)
    expect(computeShellFrame(768, 1024, true)).toMatchObject({ rotated: true, width: 1024, height: 768 })
    // 横長なら頼まれても回さない。
    expect(computeShellFrame(1024, 768, true).rotated).toBe(false)
  })
})
