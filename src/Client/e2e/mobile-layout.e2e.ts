import { expect, test } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'

// スマホの画面（iPhone を縦に持った時、ゲームは 90 度回した 664×390 ほどの枠に出る）での配置。
// ゲームは 1280×720 以上の舞台を丸ごと縮めて出すので、ブラウザの窓の幅で配置を切り替えたり、
// 窓の大きさ（vw / vh）で部品の大きさを決めたりすると、スマホだけ崩れる（2026-12-05 に直した不具合の再発防止）。
test.use({ viewport: { width: 664, height: 390 } })

test('phone-sized screen keeps the bestiary layout and scales the description popup with the stage', async ({ page }) => {
  await page.goto('/?ui=v1')
  await createAccountAndOpenMenu(page, 'mobile')
  await page.getByRole('button', { name: '図鑑' }).click()
  await expect(page.locator('.achievements__character-grid')).toBeVisible()

  const stageScale = await page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>('.app-stage')!
    return stage.getBoundingClientRect().width / stage.offsetWidth
  })
  expect(stageScale).toBeGreaterThan(0.3)
  expect(stageScale).toBeLessThan(0.6)

  // キャラクターの枠: 左に立ち絵、右に説明の 2 列のまま。説明の各欄がつぶれない。
  const cell = page.locator('.achievements__character-cell:not(.is-locked)').first()
  await expect(cell).toBeVisible()
  const layout = await cell.evaluate(element => {
    const summary = element.querySelector<HTMLElement>('.achievements__character-summary')!
    const details = element.querySelector<HTMLElement>('.achievements__character-details')!
    return {
      // offsetLeft / offsetHeight は舞台の中の（縮める前の）大きさ。
      sideBySide: details.offsetLeft >= summary.offsetLeft + summary.offsetWidth - 1,
      sectionHeights: [...element.querySelectorAll<HTMLElement>('.achievements__character-section')]
        .map(section => section.offsetHeight),
      gridColumns: getComputedStyle(element.parentElement!).gridTemplateColumns.split(' ').length,
    }
  })
  expect(layout.gridColumns).toBe(2)
  expect(layout.sideBySide).toBe(true)
  expect(layout.sectionHeights.length).toBeGreaterThan(0)
  for (const height of layout.sectionHeights) expect(height).toBeGreaterThanOrEqual(40)

  // 説明のポップ: 舞台と同じ割合で縮む（等倍の 300px のままだと、画面の半分近くを覆ってしまう）。
  // （新しいアカウントでも見える、キャラクターの説明文の中の用語で確かめる。）
  const term = cell.locator('.achievements__character-details .achievements__character-term').first()
  await expect(term).toBeVisible()
  await term.hover()
  const tip = page.getByRole('tooltip')
  await expect(tip).toBeVisible()
  const tipBox = await tip.evaluate(element => {
    const rect = element.getBoundingClientRect()
    return { width: rect.width, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, layoutWidth: (element as HTMLElement).offsetWidth }
  })
  expect(tipBox.layoutWidth).toBe(300)
  expect(tipBox.width).toBeCloseTo(300 * stageScale, 0)
  expect(tipBox.left).toBeGreaterThanOrEqual(0)
  expect(tipBox.top).toBeGreaterThanOrEqual(0)
  expect(tipBox.right).toBeLessThanOrEqual(664)
  expect(tipBox.bottom).toBeLessThanOrEqual(390)
})
