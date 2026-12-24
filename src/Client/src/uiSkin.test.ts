import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_UI_SKIN, parseUiSkin, readUiSkin, resolveUiSkin, switchUiSkin, urlForSkin } from './uiSkin'

describe('UI スキンの決め方', () => {
  afterEach(() => localStorage.clear())

  it('ふだんは新しい画面。知らない値は無視する', () => {
    expect(DEFAULT_UI_SKIN).toBe('v2')
    for (const search of ['', '?foo=1', '?ui=v2', '?ui=2', '?ui=PIXEL', '?ui=nope', '?ui=']) expect(resolveUiSkin(search), search).toBe('v2')
    expect([parseUiSkin('pixel'), parseUiSkin(' Classic '), parseUiSkin('nope'), parseUiSkin(null)]).toEqual(['v2', 'v1', null, null])
  })

  it('従来の画面は、URL に ?ui=v1 がある間だけ。外せば新しい画面に戻る', () => {
    for (const search of ['?ui=v1', '?ui=1', '?ui=classic', '?shell=1&ui=v1']) expect(resolveUiSkin(search), search).toBe('v1')
    expect(resolveUiSkin('')).toBe('v2')
  })

  it('既定が従来の画面だった頃に保存した選択は、読まない（従来の画面に閉じ込めない）', () => {
    localStorage.setItem('rcg.uiSkin', 'v1')
    expect(readUiSkin()).toBe('v2')
  })

  it('開発画面（?dev=）は、いつも v1 で開く', () => {
    expect([resolveUiSkin('?dev=cards'), resolveUiSkin('?dev=cards&ui=v2')]).toEqual(['v1', 'v1'])
  })

  it('新しい画面へは ?ui= を外して、従来の画面へは付けて、読み直す', () => {
    const replace = vi.fn()
    const at = (href: string) => ({ location: { href, replace } as unknown as Location })
    switchUiSkin('v2', at('http://127.0.0.1:5173/?ui=v1&foo=1'))
    switchUiSkin('v1', at('http://127.0.0.1:5173/?foo=1'))
    expect(replace.mock.calls).toEqual([['http://127.0.0.1:5173/?foo=1'], ['http://127.0.0.1:5173/?foo=1&ui=v1']])
    expect(urlForSkin('http://x/?ui=v1', 'v2')).toBe('http://x/')
  })

  /** 縦持ちの外枠（PortraitShell）の中のゲーム。parent は、外枠のページ。 */
  function inShell(outer: { shell: boolean } | 'denied') {
    const inner = vi.fn(), whole = vi.fn()
    const parent = {
      location: { href: 'http://127.0.0.1:5173/?ui=v1&shell=1', replace: whole },
      document: { querySelector: (selector: string) => outer !== 'denied' && outer.shell && selector.includes('portrait-shell') ? {} : null },
    }
    const win = {
      location: { href: 'http://127.0.0.1:5173/?ui=v1&shell=1', replace: inner } as unknown as Location,
      get parent() {
        if (outer === 'denied') throw new Error('別のサイトの枠の中')
        return parent as unknown as Window
      },
    }
    return { win, inner, whole }
  }

  it('外枠の中で切り替えたら、外枠ごと読み直す（外の URL に古い ?ui= が残ると、ページの再読み込みで元の画面へ戻ってしまう）', () => {
    const { win, inner, whole } = inShell({ shell: true })
    switchUiSkin('v2', win)
    expect(whole).toHaveBeenCalledWith('http://127.0.0.1:5173/?shell=1')
    expect(inner).not.toHaveBeenCalled()
  })

  it('外枠ではないページの中・別のサイトの中では、自分だけを読み直す', () => {
    for (const outer of [{ shell: false }, 'denied'] as const) {
      const { win, inner, whole } = inShell(outer)
      switchUiSkin('v2', win)
      expect(inner).toHaveBeenCalledWith('http://127.0.0.1:5173/?shell=1')
      expect(whole).not.toHaveBeenCalled()
    }
  })
})

describe('読み込みの間の下地（index.html の小さなスクリプト）', () => {
  const read = (path: string) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
  const script = /<script>\n([\s\S]*?)<\/script>/.exec(read('index.html'))?.[1] ?? ''
  const night = /--kv-night: (#[0-9a-f]{6});/.exec(read('src/v2/styles/pixel.css'))?.[1]

  it('新しい画面で開く時だけ夜の色を塗る（選び方は uiSkin.ts と同じ）', () => {
    expect(night).toBeTruthy()
    for (const search of ['', '?foo=1', '?ui=v1', '?ui=%20V1', '?ui=1', '?ui=classic', '?ui=v2', '?ui=PIXEL', '?ui=nope', '?ui=v11', '?dev=cards', '?dev=cards&ui=v2']) {
      const root = { style: { background: '' } }
      new Function('document', 'location', script)({ documentElement: root }, { search })
      expect(root.style.background, search || '（URL の指定なし）').toBe(resolveUiSkin(search) === 'v2' ? night : '')
    }
  })
})
