import { expect, test } from '@playwright/test'

// 位相（静・動）で変わっている間、ブロックの数字と頭上のアタックの予告を位相の色で出す（静 = 青、動 = 赤）。
test('block and attack numbers changed by a phase are shown in the phase colour', async ({ page }) => {
  await page.route('**/api/v1/runs/current/battle', async route => {
    const state = await page.evaluate(async () => (await import('/e2e/phase-numbers.fixture.tsx')).state)
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(state) })
  })
  await page.goto('/?ui=v1')
  await page.evaluate(async () => {
    const fixture = await import('/e2e/phase-numbers.fixture.tsx')
    await fixture.mountPhaseNumbersFixture()
  })
  await page.waitForFunction(() => document.documentElement.dataset.phaseNumbersReady === 'true')

  const CALM = 'rgb(142, 197, 255)'
  const MOTION = 'rgb(255, 143, 115)'
  const blockNum = (id: string) => page.locator(`[data-actor-id="${id}"] .status-block__num`)
  const attackNum = (id: string) => page.locator(`[data-actor-id="${id}"] .intent .intent__seg--attack .intent__num`).first()

  // 主人公（静）: ブロックは倍率を入れた 18、色は青。アタックの予告も青。
  await expect(blockNum('hero-0')).toHaveText('18')
  await expect(blockNum('hero-0')).toHaveCSS('color', CALM)
  await expect(attackNum('hero-0')).toHaveCSS('color', CALM)
  // 敵（動）: ブロック 6、色は赤。アタックの予告も赤。
  await expect(blockNum('enemy-0')).toHaveText('6')
  await expect(blockNum('enemy-0')).toHaveCSS('color', MOTION)
  await expect(attackNum('enemy-0')).toHaveCSS('color', MOTION)
  // 位相なしの敵: どちらも位相の色にしない。
  await expect(blockNum('enemy-1')).toHaveText('5')
  await expect(blockNum('enemy-1')).toHaveCSS('color', 'rgb(255, 255, 255)')
  await expect(attackNum('enemy-1')).not.toHaveCSS('color', CALM)
  await expect(attackNum('enemy-1')).not.toHaveCSS('color', MOTION)

  // ブロックの印の説明に、位相が無ければの値も出す。
  await page.locator('[data-actor-id="hero-0"] .status-block').hover()
  await expect(page.locator('.tip').filter({ hasText: 'ブロック' }).last()).toContainText('位相が無ければ12')
  await page.screenshot({ path: 'test-results/phase-numbers.png' })
})
