import { expect, test, type Page } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'

async function checkCharacterRows(page: Page) {
  const cells = page.locator('.achievements__character-cell')
  await expect.poll(() => cells.locator('[data-portrait]').evaluateAll(items =>
    items.map(item => item.getAttribute('data-portrait')))).toEqual([
    'default', 'guardian_mireille', 'tactician_yuno', 'enhancer_lyra',
    'striker_shion', 'guardian_sylvie', 'tactician_theo', 'enhancer_ceres', 'striker_cain', 'guardian_baldo', 'tactician_arle', 'enhancer_lilith',
  ])
  await page.evaluate(() => document.fonts.ready)
  // スクロール前から次の行の立ち絵が見える。
  await expect(cells.nth(2).locator('.achievements__character-portrait')).toBeInViewport({ ratio: 0.1 })
  const measurements = await cells.evaluateAll(elements => elements.map(cell => {
    const energy = cell.querySelector('.actor-stats__item--energyPerTurn')!.getBoundingClientRect()
    const deck = cell.querySelector('.achievements__character-deck')!.getBoundingClientRect()
    const boxes = [...cell.querySelectorAll('.achievements__character-section:not(.achievements__character-deck)')]
      .map(section => section.getBoundingClientRect())
    const classRow = cell.querySelector('.actor-stats__item--class')!
    const label = classRow.querySelector('dt')!.getBoundingClientRect()
    const value = classRow.querySelector('dd')!
    const text = document.createRange()
    text.selectNodeContents(value)
    const name = text.getBoundingClientRect()
    return {
      bottomDiff: Math.abs(energy.bottom - deck.bottom),
      sizes: boxes.map(box => [box.width, box.height]),
      classFits: label.right < name.left && name.right <= classRow.getBoundingClientRect().right,
    }
  }))
  for (const { bottomDiff, sizes, classFits } of measurements) {
    expect(bottomDiff).toBeLessThanOrEqual(1)
    expect(sizes).toHaveLength(4)
    for (const [width, height] of sizes) {
      expect(Math.abs(width - sizes[0][0])).toBeLessThanOrEqual(1)
      expect(Math.abs(height - sizes[0][1])).toBeLessThanOrEqual(1)
    }
    expect(classFits).toBe(true)
  }
  await cells.first().locator('.actor-stats__item--class dd').hover()
  await expect(page.getByRole('tooltip')).toContainText('クラス特性：先駆け')
  await page.mouse.move(0, 0)
  await expect(page.getByRole('tooltip')).toBeHidden()
}

test('図鑑とキャラ選択はエナジーと初期デッキの下端がそろい、3人目が見える', async ({ page }) => {
  await page.goto('/?ui=v1')
  await createAccountAndOpenMenu(page, 'layout')
  await page.getByRole('button', { name: '図鑑' }).click()
  await checkCharacterRows(page)
  const tabs = page.getByRole('tab')
  await expect(tabs).toHaveCount(7)
  for (const height of await tabs.evaluateAll(items => items.map(item => item.clientHeight))) {
    expect(height).toBeLessThanOrEqual(32)
  }

  await page.getByRole('button', { name: '戻る', exact: true }).click()
  await page.getByRole('button', { name: 'はじめから' }).click()
  await checkCharacterRows(page)
  const first = page.locator('.character-pick__tile').first()
  const energy = await first.locator('.actor-stats__item--energyPerTurn').boundingBox()
  const mark = await first.locator('.character-pick__tile-mark').boundingBox()
  expect(mark!.y).toBeGreaterThan(energy!.y + energy!.height)
})
