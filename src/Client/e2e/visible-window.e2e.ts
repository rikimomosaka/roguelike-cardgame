import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import { menuOf, pressNode, signUp, takeRelic } from './v2'

/**
 * 舞台が「見えている窓」に収まっているかを、実ブラウザーの画面の px で測る（2026-12-29）。ふだんの E2E と CI では飛ばす。
 *
 *   RCG_VIEW=after npx playwright test visible-window
 *
 * RCG_VIEW に書いた名前で test-results/visible-window/<名前>.json に結果を残す（表は画面にも出る）。
 * 名前が before の時は、測るだけで合否は見ない（直す前のプログラムで同じ条件を測って、並べるため）。
 *
 * 測る条件は 2 通り:
 * 1. 窓そのものの大きさを変える（帯の分だけ窓が低い端末・帯なし・縦 → 横）。
 * 2. レイアウトの窓より、見えている窓が低い（iPhone の Safari でアドレスの帯・タブの帯が出ている横向きの見立て）。
 *    PC の Chrome では起きないので、`?bars=<高さ>` を付けて開いた時だけ、window.visualViewport と innerHeight を「上から <高さ> だけ」に差し替える。
 *    本物の iPhone の動きそのものではない（実機の確認の代わりにはならない）。
 */
const label = (process.env.RCG_VIEW ?? '').trim()
const OUT_DIR = 'test-results/visible-window'

/** 帯の分だけ低い横向きの窓（852×393 は帯なし）。 */
const SIZES = [[852, 300], [844, 320], [932, 330], [852, 393]]
/** レイアウトの窓（幅・高さ）と、その中で見えている高さ。 */
const BARS = [
  { width: 852, height: 393, visible: 300 },
  { width: 844, height: 390, visible: 320 },
  { width: 932, height: 430, visible: 330 },
]

type Row = {
  screen: string
  case: string
  /** window.innerWidth・innerHeight */
  inner: number[]
  /** レイアウトの窓（html の clientWidth・clientHeight） */
  layout: number[]
  /** 見えている窓（左・上・右・下） */
  visible: number[]
  /** 舞台を置く枠 #root（左・上・右・下） */
  root: number[] | null
  /** 舞台 .kv-stage（左・上・右・下。拡大縮小の後） */
  stage: number[] | null
  /** 舞台が、見えている窓の中に全部入っている。 */
  inside: boolean
  /** 舞台の縦か横のどちらかが、見えている窓にぴったり付いている。 */
  touches: boolean
}

/** `?bars=<高さ>` を付けて開いた時だけ、見えている窓を「上から <高さ> だけ」にする。後から変える時は setBars。 */
async function fakeBars(page: Page) {
  await page.addInitScript(() => {
    const first = Number(new URLSearchParams(window.location.search).get('bars'))
    if (!(first > 0)) return
    const state = { height: first, offsetTop: 0 }
    const view = new EventTarget()
    Object.defineProperties(view, {
      width: { get: () => window.innerWidth },
      height: { get: () => state.height },
      offsetLeft: { get: () => 0 },
      offsetTop: { get: () => state.offsetTop },
      scale: { get: () => 1 },
    })
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => view })
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => state.height })
    Object.assign(window, {
      __bars(height: number, offsetTop: number) {
        state.height = height
        state.offsetTop = offsetTop
        view.dispatchEvent(new Event('resize'))
        view.dispatchEvent(new Event('scroll'))
        window.dispatchEvent(new Event('resize'))
      },
    })
  })
}

async function setBars(page: Page, height: number, offsetTop = 0) {
  await page.evaluate(([nextHeight, nextTop]) => {
    (window as unknown as { __bars(height: number, offsetTop: number): void }).__bars(nextHeight, nextTop)
  }, [height, offsetTop])
}

async function measure(page: Page, screen: string, name: string): Promise<Row> {
  // 測り直し（resize の後）と、絵の出し直しが済むのを待つ。
  await page.waitForTimeout(300)
  const raw = await page.evaluate(() => {
    const box = (element: Element | null) => {
      if (!element) return null
      const rect = element.getBoundingClientRect()
      return [rect.left, rect.top, rect.right, rect.bottom].map(value => Math.round(value * 100) / 100)
    }
    const view = window.visualViewport
    return {
      inner: [window.innerWidth, window.innerHeight],
      layout: [document.documentElement.clientWidth, document.documentElement.clientHeight],
      visible: view
        ? [view.offsetLeft, view.offsetTop, view.offsetLeft + view.width, view.offsetTop + view.height]
        : [0, 0, window.innerWidth, window.innerHeight],
      root: box(document.getElementById('root')),
      stage: box(document.querySelector('.kv-stage')),
    }
  })
  const [left, top, right, bottom] = raw.stage ?? [NaN, NaN, NaN, NaN]
  const [viewLeft, viewTop, viewRight, viewBottom] = raw.visible
  const inside = left >= viewLeft - 0.5 && top >= viewTop - 0.5 && right <= viewRight + 0.5 && bottom <= viewBottom + 0.5
  const touches = Math.min(Math.abs((viewRight - viewLeft) - (right - left)), Math.abs((viewBottom - viewTop) - (bottom - top))) < 1
  return { screen, case: name, ...raw, inside, touches }
}

/** 条件 1: 窓そのものの大きさを変える。 */
async function sweepSizes(page: Page, screen: string): Promise<Row[]> {
  const rows: Row[] = []
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height })
    rows.push(await measure(page, screen, `窓 ${width}×${height}`))
  }
  await page.setViewportSize({ width: 393, height: 852 })
  rows.push(await measure(page, screen, '縦 393×852'))
  await page.setViewportSize({ width: 852, height: 393 })
  rows.push(await measure(page, screen, '縦 393×852 → 横 852×393'))
  await page.setViewportSize({ width: 1280, height: 720 })
  rows.push(await measure(page, screen, 'PC 1280×720'))
  return rows
}

/** 条件 2: レイアウトの窓より、見えている窓が低い。`?bars=` を付けて開いたページで呼ぶ。 */
async function sweepBars(page: Page, screen: string): Promise<Row[]> {
  const rows: Row[] = []
  for (const { width, height, visible } of BARS) {
    const name = `窓 ${width}×${height}`
    await page.setViewportSize({ width, height })
    await setBars(page, visible)
    rows.push(await measure(page, screen, `${name}・帯が出て、見える高さ ${visible}`))
    await setBars(page, visible, 40)
    rows.push(await measure(page, screen, `${name}・見える高さ ${visible} が、下へ 40 ずれる`))
    await setBars(page, height)
    rows.push(await measure(page, screen, `${name}・帯が引っ込む`))
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  await setBars(page, 720)
  return rows
}

test('the stage stays inside the visible window (menu and battle)', async ({ page }) => {
  test.skip(label === '', 'RCG_VIEW=<名前> を付けた時だけ動かす（舞台の矩形を測る。before は測るだけ）')
  test.setTimeout(300_000)
  await page.setViewportSize({ width: 1280, height: 720 })
  await fakeBars(page)
  const rows: Row[] = []

  // ---- 条件 1（メニュー → 戦闘）----
  await signUp(page, 'view')
  rows.push(...await sweepSizes(page, 'メニュー'))

  await menuOf(page).getByRole('button', { name: /^新しい旅/ }).click()
  await page.getByRole('button', { name: 'ゲームを開始する' }).click({ timeout: 15_000 })
  await pressNode(page, 'here')
  await takeRelic(page)
  await pressNode(page, 'next')
  const battle = page.locator('.kv-battle')
  await expect(battle).toHaveAttribute('data-turn', 'mine', { timeout: 40_000 })
  rows.push(...await sweepSizes(page, '戦闘'))

  // ---- 条件 2（開き直して、メニュー → 続きの戦闘）----
  await page.goto('/?bars=720')
  const resume = menuOf(page).getByRole('button', { name: /^続きから/ })
  await expect(resume).toBeVisible({ timeout: 20_000 })
  rows.push(...await sweepBars(page, 'メニュー'))

  await resume.click()
  await expect(battle).toBeVisible({ timeout: 40_000 })
  rows.push(...await sweepBars(page, '戦闘'))

  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.writeFileSync(`${OUT_DIR}/${label}.json`, JSON.stringify(rows, null, 2))
  console.table(rows.map(row => ({
    画面: row.screen, 条件: row.case, innerWH: row.inner.join('×'), 見える窓: row.visible.join(','),
    枠: row.root?.join(',') ?? '-', 舞台: row.stage?.join(',') ?? '-', 収まる: row.inside, 付く: row.touches,
  })))

  if (label !== 'before') expect(rows.filter(row => !(row.inside && row.touches)).map(row => `${row.screen} / ${row.case}`)).toEqual([])
})
