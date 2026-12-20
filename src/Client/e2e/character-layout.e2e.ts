import { expect, test, type Page } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'

async function checkCharacterRows(page: Page) {
  const cells = page.locator('.achievements__character-cell')
  await expect(cells.nth(2)).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  // スクロール前から次の行の立ち絵が見える。
  await expect(cells.nth(2).locator('.achievements__character-portrait')).toBeInViewport({ ratio: 0.1 })
  const differences = await cells.evaluateAll(elements => elements.map(cell => {
    const energy = cell.querySelector('.actor-stats__item--energyPerTurn')!.getBoundingClientRect()
    const deck = cell.querySelector('.achievements__character-deck')!.getBoundingClientRect()
    return Math.abs(energy.bottom - deck.bottom)
  }))
  for (const difference of differences) expect(difference).toBeLessThanOrEqual(1)
}

test('図鑑とキャラ選択はエナジーと初期デッキの下端がそろい、3人目が見える', async ({ page }) => {
  await page.goto('/')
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
