import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { menuOf, pressNode, signUp, takeRelic } from './v2'

/**
 * 2026-12-30 の作業（全画面の下ごしらえ・キャラ選択のタブ・位相の形の印）を、実ブラウザー（Chromium）で測って撮る。ふだんの E2E と CI では飛ばす。
 *   RCG_UIOPS=1 を付けた時だけ動く。結果は .artifacts/ui-ops-20261230/ に JSON と PNG で残す。
 * Chromium は、本物の切り欠きの余白（env(safe-area-inset-*)）を出せない。そこで:
 *   - 前（viewport-fit なし）: Safari は切り欠きの分を除いた幅でページを出す見立て → 窓の幅を「幅 − 左右の余白」にして測る。
 *   - 後（viewport-fit=cover）: 窓は画面いっぱい。余白は #root の padding を書き換えて与える（env の値の代わり）。
 * 余白の値は、実機で読んだ物ではなく見積もり（下の INSETS）。
 */
const enabled = (process.env.RCG_UIOPS ?? '').trim() !== ''
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.artifacts/ui-ops-20261230')

type Insets = { top: number; right: number; bottom: number; left: number }
/** 横向きの見積もり。667×375 = iPhone SE（切り欠きなし）、844×390 = iPhone 12〜14、932×430 = iPhone 14 Plus 以降の大きい物、915×412 = Android（片側にカメラの穴）。 */
const CASES: readonly { name: string; width: number; height: number; insets: Insets }[] = [
  { name: '667×375', width: 667, height: 375, insets: { top: 0, right: 0, bottom: 0, left: 0 } },
  { name: '844×390', width: 844, height: 390, insets: { top: 0, right: 47, bottom: 21, left: 47 } },
  { name: '932×430', width: 932, height: 430, insets: { top: 0, right: 59, bottom: 21, left: 59 } },
  { name: '915×412', width: 915, height: 412, insets: { top: 0, right: 0, bottom: 0, left: 32 } },
]

const CAST = ['セラ', 'シオン', 'カイン', 'ミレイユ', 'シルヴィ', 'バルド', 'ユノ', 'テオ', 'アルル', 'リラ', 'セレス', 'リリス']

async function stageBox(page: Page) {
  await page.waitForTimeout(300)
  return page.evaluate(() => {
    const rect = document.querySelector('.kv-stage')!.getBoundingClientRect()
    return { left: Math.round(rect.left * 10) / 10, top: Math.round(rect.top * 10) / 10, width: Math.round(rect.width * 10) / 10, height: Math.round(rect.height * 10) / 10 }
  })
}

/** #root の余白を書き換える（env(safe-area-inset-*) の代わり）。null で元に戻す。 */
async function fakeInsets(page: Page, insets: Insets | null) {
  await page.evaluate((value) => {
    document.getElementById('zz-insets')?.remove()
    if (value) {
      const style = document.createElement('style')
      style.id = 'zz-insets'
      style.textContent = `html[data-ui='v2'] #root { padding: ${value.top}px ${value.right}px ${value.bottom}px ${value.left}px !important; }`
      document.head.append(style)
    }
    window.dispatchEvent(new Event('resize'))
  }, insets)
}

/** 戦闘の状態の返事に、位相を足す（主人公 = 静、1 体目の敵 = 動）。画面を撮るためだけ。 */
function addPhase(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(addPhase)
  if (!value || typeof value !== 'object') return value
  const object = Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, addPhase(inner)])) as Record<string, unknown>
  if (Array.isArray(object.allies) && Array.isArray(object.enemies)) {
    const allies = object.allies as Record<string, unknown>[]
    const enemies = object.enemies as Record<string, unknown>[]
    if (allies[0]) allies[0] = { ...allies[0], phase: 'calm' }
    if (enemies[0]) enemies[0] = { ...enemies[0], phase: 'motion' }
  }
  return object
}

test('ui-ops 2026-12-30: bands, character select tabs, phase marks', async ({ page }) => {
  test.skip(!enabled, 'RCG_UIOPS=1 を付けた時だけ動かす（測って撮るだけ）')
  test.setTimeout(300_000)
  fs.mkdirSync(OUT, { recursive: true })
  await page.setViewportSize({ width: 1280, height: 720 })
  await signUp(page, 'uiops')

  // ---- 1. 舞台の大きさと帯（メニュー）----
  const bands = []
  for (const { name, width, height, insets } of CASES) {
    await page.setViewportSize({ width: width - insets.left - insets.right, height })
    const before = await stageBox(page)
    await page.setViewportSize({ width, height })
    await fakeInsets(page, insets)
    const after = await stageBox(page)
    await fakeInsets(page, null)
    const plain = await stageBox(page)
    bands.push({
      name, insets,
      before: { ...before, sideBand: Math.round(((width - before.width) / 2) * 10) / 10, bottomBand: Math.round((height - before.height) * 10) / 10 },
      after: { ...after, sideBand: Math.round(((width - after.width) / 2) * 10) / 10, bottomBand: Math.round((height - after.top - after.height) * 10) / 10 },
      chromiumNoInsets: plain,
    })
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  console.table(bands.map(row => ({ 画面: row.name, 前: `${row.before.width}×${row.before.height} 左右${row.before.sideBand}`, 後: `${row.after.width}×${row.after.height} 左右${row.after.sideBand} 下${row.after.bottomBand}`, 余白なし: `${row.chromiumNoInsets.width}×${row.chromiumNoInsets.height}` })))

  // ---- 2. キャラクター選択（667×375 と 1280×720）----
  await menuOf(page).getByRole('button', { name: /^新しい旅/ }).click()
  const start = page.getByRole('button', { name: 'ゲームを開始する' })
  await expect(start).toBeEnabled({ timeout: 15_000 })
  const roster = page.getByRole('navigation', { name: 'キャラクター', exact: true })
  const pages: Record<string, { size: string; name: string; tabbed: boolean; spill: number[]; spillSkills?: number[] }[]> = {}
  for (const [width, height] of [[667, 375], [1280, 720]]) {
    await page.setViewportSize({ width, height })
    const size = `${width}×${height}`
    pages[size] = []
    for (const name of CAST) {
      await roster.getByRole('button', { name: new RegExp(name) }).click()
      await expect(page.locator('.kv-select__detail .kv-select__name')).toContainText(name)
      await page.waitForTimeout(250)
      const spill = () => page.locator('.kv-select__detail .kv-select__abilities').evaluateAll(lists => lists.map(list => list.scrollHeight - list.clientHeight))
      const tabs = page.getByRole('tablist', { name: '特性・戦技・奥義' })
      const tabbed = await tabs.count() > 0
      const row: { size: string; name: string; tabbed: boolean; spill: number[]; spillSkills?: number[] } = { size, name, tabbed, spill: await spill() }
      if (tabbed) {
        if (name === 'シルヴィ' && width === 667) await page.screenshot({ path: path.join(OUT, 'select-667x375-tabs-trait.png') })
        await tabs.getByRole('tab', { name: '戦技・奥義' }).click()
        row.spillSkills = await spill()
        if (name === 'シルヴィ' && width === 667) await page.screenshot({ path: path.join(OUT, 'select-667x375-tabs-skill.png') })
      }
      pages[size].push(row)
    }
  }
  console.table(Object.values(pages).flat())
  // 大きい画面でタブになった人（字の読み込みに失敗して代わりの字で出ている時は、ガーディアンが数 px 入りきらずにタブになる。記録だけ）。
  console.log('1280×720 でタブ:', pages['1280×720'].filter(row => row.tabbed).map(row => row.name).join('・') || 'なし')

  // ---- 3. 位相の形の印（戦闘）----
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.route('**/api/v1/**', async route => {
    const response = await route.fetch()
    const type = response.headers()['content-type'] ?? ''
    if (!type.includes('json')) return route.fulfill({ response })
    const text = await response.text()
    let body: unknown
    try { body = JSON.parse(text) } catch { return route.fulfill({ response, body: text }) }
    return route.fulfill({ response, json: addPhase(body) })
  })
  await start.click()
  await pressNode(page, 'here')
  await takeRelic(page)
  await pressNode(page, 'next')
  const battle = page.locator('.kv-battle')
  await expect(battle).toHaveAttribute('data-turn', 'mine', { timeout: 40_000 })
  await expect(page.getByRole('img', { name: '位相: 静' }).first()).toBeVisible()
  await expect(page.getByRole('img', { name: '位相: 動' }).first()).toBeVisible()
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(OUT, 'phase-mark-1280x720.png') })
  const marks = await page.locator('.kv-phasemark').evaluateAll(items => items.map(item => {
    const rect = item.getBoundingClientRect()
    return { label: item.getAttribute('aria-label'), x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) }
  }))
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: path.join(OUT, 'phase-mark-844x390.png') })

  fs.writeFileSync(path.join(OUT, 'measure.json'), JSON.stringify({ bands, pages, marks }, null, 2))
  console.log(JSON.stringify({ marks }))
})
