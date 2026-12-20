import { expect, test } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'
import { presetMotionLevel } from './motion'

test('アルルが戦技で試薬を作り、同じ窓でドラッグ調合して使う', async ({ page }) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await presetMotionLevel(page, 'off')
  await page.goto('/')
  await createAccountAndOpenMenu(page, 'arle-e2e')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('はじめから').click()
  await page.getByRole('tab', { name: /^タクティシャン/ }).click()
  await button('錬成術師アルルを選択').click()
  await page.screenshot({ path: 'test-results/arle-select.png' })
  await button('このキャラクターで開始').click()
  await page.locator('[data-start-entry="true"]').click({ force: true })
  const relic = page.getByRole('dialog', { name: 'レリックを選ぶ' })
  await relic.locator('button[aria-pressed]').first().click()
  await relic.getByRole('button', { name: '決定' }).click()
  await page.locator('[data-selectable="true"]').first().click({ force: true })
  await expect(button('READY')).toBeEnabled({ timeout: 20_000 })
  await expect(button('バックパック')).toContainText('0/12')
  const tactical = page.locator('[data-combo-skill="tactical"] .combo-skill-button')
  for (const turn of [1, 2]) {
    // 初手のコストの組み合わせを問わず、毎ターン1枚目でゲージを1得る。
    const played = page.waitForResponse('**/battle/play-card')
    await page.locator('.hand > .card.is-playable:not(.is-playing-hidden):not(.is-leaving)').first().click()
    if (!await Promise.race([played.then(() => true), page.waitForTimeout(400).then(() => false)])) {
      await page.locator('.battle__side--enemy .battle__slot[data-occupied="1"]').first().click({ force: true })
    }
    expect((await played).ok()).toBeTruthy()
    await expect(tactical).toBeEnabled()
    await tactical.click()
    await expect(button('バックパック')).toContainText(`${2 * turn}/12`)
    if (turn === 1) {
      await button('READY').click()
      await expect(page.locator('.battle-state-ribbon__turn')).toHaveText('TURN 2', { timeout: 20_000 })
      await expect(button('バックパック')).toContainText('2/12')
    }
  }
  await button('バックパック').click()
  await button('調合').click()
  const mixer = page.getByRole('group', { name: '調合領域' })
  await expect(mixer.locator('[data-item-id]')).toHaveCount(1)
  await expect(page.locator('.pack-piece')).toHaveCount(1)
  await page.screenshot({ path: 'test-results/arle-mix.png' })
  await button('取消').click()
  await expect(page.locator('.pack-piece')).toHaveCount(2)
  await button('調合').click()
  const mixed = page.waitForResponse('**/battle/backpack')
  await page.locator('.pack-board [data-ingredient]').first().dragTo(mixer)
  expect((await mixed).ok()).toBeTruthy()
  await expect(mixer).toHaveCount(0)
  await expect(page.locator('.pack-piece')).toHaveCount(1)
  await expect(page.locator('.pack-brewed')).toHaveText('調合')
  await button('使用').click()
  await expect(page.getByRole('dialog', { name: 'ポーションを使う相手を選ぶ' })).toBeVisible()
  const response = page.waitForResponse(r => r.url().endsWith('/battle/use-potion'))
  await page.locator('.battle__side--player .battle__slot[data-occupied="1"]').first().click({ force: true })
  const used = await response
  expect(used.ok()).toBeTruthy()
  const { state, steps } = await used.json()
  expect(state.backpack.items).toHaveLength(0)
  expect(steps.some((step: { event: { kind: string } }) => step.event.kind === 'GainEnergy')).toBeTruthy()
  expect(errors).toEqual([])
})
