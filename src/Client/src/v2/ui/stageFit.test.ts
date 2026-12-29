// 舞台は「見えている窓」に合わせる: アドレスの帯の出入り・ずれ・本体の向きに付いて行き、画面のキーボードと指の拡大には付いて行かない。
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setStageLayout, setViewportInsets, stageScale, stageSize, viewportBox } from '../../stage'
import { installStageFit } from './stageFit'

type View = EventTarget & { width: number; height: number; offsetLeft: number; offsetTop: number; scale: number }

const size = { width: window.innerWidth, height: window.innerHeight }
function setWindow(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height })
}
/** window.visualViewport の代わり（jsdom には無い）。 */
function stubView(width: number, height: number): View {
  const view: View = Object.assign(new EventTarget(), { width, height, offsetLeft: 0, offsetTop: 0, scale: 1 })
  vi.stubGlobal('visualViewport', view)
  return view
}
const VIEW_VARS = ['--view-left', '--view-top', '--view-width', '--view-height']
const STAGE_VARS = ['--stage-width', '--stage-height', '--stage-aspect', '--app-scale']
const cssVar = (name: string) => document.documentElement.style.getPropertyValue(name)
const viewVars = () => VIEW_VARS.map(cssVar)

let remove: (() => void) | null = null
function install() {
  remove = installStageFit()
}

afterEach(() => {
  remove?.()
  remove = null
  vi.unstubAllGlobals()
  vi.useRealTimers()
  setWindow(size.width, size.height)
  setViewportInsets({ top: 0, right: 0, bottom: 0, left: 0 })
  setStageLayout({ width: 1280, height: 720, scale: 1 })
  for (const name of [...VIEW_VARS, ...STAGE_VARS]) document.documentElement.style.removeProperty(name)
  document.documentElement.removeAttribute('data-compact')
  document.body.replaceChildren()
})

describe('installStageFit', () => {
  it('見えている窓がレイアウトの窓より低い時（Safari の帯が出ている横向き）、枠も舞台も見えている窓に合わせる', () => {
    // レイアウトの窓は 750×390、見えているのは上から 300 だけ。
    setWindow(750, 390)
    stubView(750, 300)
    install()

    expect(viewVars()).toEqual(['0px', '0px', '750px', '300px'])
    expect(viewportBox()).toEqual({ width: 750, height: 300 })
    // 舞台は 1584×720 を 300/720 倍 = 660×300。高さが見えている窓にぴったり付き、幅ははみ出さない。
    expect(stageSize()).toEqual({ width: 1584, height: 720 })
    expect(stageSize().height * stageScale()).toBeCloseTo(300)
    expect(stageSize().width * stageScale()).toBeLessThanOrEqual(750)
    expect(cssVar('--stage-width')).toBe('1584px')
    expect(cssVar('--stage-height')).toBe('720px')
    expect(document.documentElement).toHaveAttribute('data-compact')
  })

  it('アドレスの帯が出入りしたら（visualViewport の resize）測り直して、ほかの所にも resize で知らせる', () => {
    setWindow(750, 390)
    const view = stubView(750, 390)
    install()
    const heard = vi.fn()
    window.addEventListener('resize', heard)
    try {
      view.height = 300
      view.dispatchEvent(new Event('resize'))
      expect(cssVar('--view-height')).toBe('300px')
      expect(viewportBox()).toEqual({ width: 750, height: 300 })
      expect(heard).toHaveBeenCalledTimes(1)

      // 大きさが同じままなら、知らせない。
      view.dispatchEvent(new Event('resize'))
      expect(heard).toHaveBeenCalledTimes(1)

      // 帯が引っ込んだら、また広がる。
      view.height = 390
      view.dispatchEvent(new Event('resize'))
      expect(viewportBox()).toEqual({ width: 750, height: 390 })
      expect(heard).toHaveBeenCalledTimes(2)
    } finally {
      window.removeEventListener('resize', heard)
    }
  })

  it('見えている窓がずれただけ（visualViewport の scroll）なら、枠が付いて行くだけで、resize は知らせない', () => {
    setWindow(750, 390)
    const view = stubView(750, 300)
    install()
    const heard = vi.fn()
    window.addEventListener('resize', heard)
    try {
      view.offsetTop = 45
      view.offsetLeft = 3
      view.dispatchEvent(new Event('scroll'))
      expect(viewVars()).toEqual(['3px', '45px', '750px', '300px'])
      expect(heard).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener('resize', heard)
    }
  })

  it('本体の向きを変えた直後は前の大きさのままでも、少し待ってから測り直す', () => {
    vi.useFakeTimers()
    setWindow(390, 700)
    const view = stubView(390, 700)
    install()
    expect(viewportBox()).toEqual({ width: 390, height: 700 })

    window.dispatchEvent(new Event('orientationchange'))
    expect(viewportBox()).toEqual({ width: 390, height: 700 })

    // 窓の大きさが遅れて変わり、その時の resize が来なかった時。
    setWindow(750, 300)
    view.width = 750
    view.height = 300
    vi.advanceTimersByTime(300)
    expect(viewportBox()).toEqual({ width: 750, height: 300 })
    expect(viewVars()).toEqual(['0px', '0px', '750px', '300px'])
  })

  it('指の端末で字を打っている間に高さだけ大きく減ったら（画面のキーボード）、舞台はそのまま', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })))
    setWindow(750, 390)
    const view = stubView(750, 390)
    const input = document.createElement('input')
    document.body.append(input)
    install()

    input.focus()
    view.height = 150
    view.offsetTop = 40
    view.dispatchEvent(new Event('resize'))
    view.dispatchEvent(new Event('scroll'))
    expect(viewVars()).toEqual(['0px', '0px', '750px', '390px'])
    expect(viewportBox()).toEqual({ width: 750, height: 390 })

    // 欄を出てから、キーボードが引っ込むまでの間も、そのまま（細い所へ 1 度縮まない）。
    input.blur()
    view.dispatchEvent(new Event('scroll'))
    view.dispatchEvent(new Event('resize'))
    expect(viewVars()).toEqual(['0px', '0px', '750px', '390px'])
    expect(viewportBox()).toEqual({ width: 750, height: 390 })

    // キーボードが引っ込んで、帯の出入りくらいの低さまで戻ったら、付いて行く。
    view.height = 300
    view.offsetTop = 0
    view.dispatchEvent(new Event('resize'))
    expect(viewportBox()).toEqual({ width: 750, height: 300 })
  })

  it('マウスの PC は、字を打つ欄にいても、窓の高さに付いて行く', () => {
    setWindow(1280, 720)
    const view = stubView(1280, 720)
    const input = document.createElement('input')
    document.body.append(input)
    install()

    input.focus()
    setWindow(1280, 300)
    view.height = 300
    window.dispatchEvent(new Event('resize'))
    expect(viewportBox()).toEqual({ width: 1280, height: 300 })
  })

  it('指でページを拡大している間は、拡大した所へ舞台を縮めて追いかけない', () => {
    setWindow(750, 390)
    const view = stubView(750, 390)
    install()

    view.scale = 2
    view.width = 375
    view.height = 195
    view.offsetLeft = 120
    view.offsetTop = 60
    view.dispatchEvent(new Event('resize'))
    view.dispatchEvent(new Event('scroll'))
    expect(viewVars()).toEqual(['0px', '0px', '750px', '390px'])
    expect(viewportBox()).toEqual({ width: 750, height: 390 })
  })

  it('visualViewport が無いブラウザーは、窓の大きさに合わせる（PC の 16:9 は 1280×720 のまま）', () => {
    vi.stubGlobal('visualViewport', undefined)
    setWindow(1280, 720)
    install()
    expect(viewVars()).toEqual(['0px', '0px', '1280px', '720px'])
    expect(stageSize()).toEqual({ width: 1280, height: 720 })
    expect(stageScale()).toBe(1)
    expect(document.documentElement).not.toHaveAttribute('data-compact')

    setWindow(1920, 900)
    window.dispatchEvent(new Event('resize'))
    expect(viewportBox()).toEqual({ width: 1920, height: 900 })
    expect(stageSize()).toEqual({ width: 1536, height: 720 })
    expect(stageScale()).toBe(1.25)
  })

  it('外した後は、窓の大きさをそのまま使う', () => {
    setWindow(750, 390)
    stubView(750, 300)
    install()
    expect(viewportBox()).toEqual({ width: 750, height: 300 })
    remove?.()
    remove = null
    expect(viewportBox()).toEqual({ width: 750, height: 390 })
  })
})
