import { expect, test, type Page } from '@playwright/test'
import { createAccountAndOpenMenu, openStartRelic } from './account'
import { presetMotionLevel } from './motion'

async function openWithReagents(page: Page) {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await presetMotionLevel(page, 'off')
  await page.goto('/?ui=v1')
  await createAccountAndOpenMenu(page, 'arle-e2e')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('はじめから').click()
  await page.getByRole('tab', { name: /^タクティシャン/ }).click()
  await button('錬成術師アルルを選択').click()
  await page.screenshot({ path: 'test-results/arle-select.png' })
  await button('このキャラクターで開始').click()
  const relic = await openStartRelic(page)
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
      // ターンの解決を流している間は、カードを押しても届かない。
      await expect(button('READY')).toBeEnabled({ timeout: 20_000 })
    }
  }
  await button('バックパック').click()
  return { button, errors }
}

test('素材を盤上の試薬に重ねて予告を確認し、離すと調合元に完成品が残る', async ({ page }) => {
  const { errors } = await openWithReagents(page)
  const base = page.locator('.pack-board [data-pack-x="0"][data-pack-y="0"]')
  const material = page.locator('.pack-board [data-pack-x="1"][data-pack-y="1"]')
  const itemId = Number(await base.getAttribute('data-pack-owner'))
  const secondItemId = Number(await material.getAttribute('data-pack-owner'))
  await material.hover()
  await page.mouse.down()
  await base.hover({ force: true })
  await expect(page.locator('.pack-mix-hint')).toHaveText(/離して調合(紅蓮|氷壁|宵星)の霊薬/)
  await expect(page.locator('.pack-piece')).toHaveCount(2)
  const mixed = page.waitForResponse('**/battle/backpack')
  await page.mouse.up()
  const response = await mixed
  expect(response.ok()).toBeTruthy()
  expect(response.request().postDataJSON()).toMatchObject({ action: 'mix', itemId, secondItemId })
  await expect(page.locator('.pack-piece')).toHaveCount(1)
  await expect(base).toHaveAttribute('data-pack-owner', String(itemId))
  await expect(page.locator('.pack-mix-hint')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('アルルが戦技で試薬を作り、同じ窓でドラッグ調合して使う', async ({ page }) => {
  const { button, errors } = await openWithReagents(page)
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
  await expect(page.locator('.pack-brewed')).toHaveText('調合品')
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
