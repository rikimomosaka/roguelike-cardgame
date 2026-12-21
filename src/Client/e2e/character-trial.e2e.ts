import { expect, test } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'
import { presetMotionLevel } from './motion'

for (const [id, group, name, tactical, ultimate] of [
  ['yuno', 'タクティシャン', '作戦参謀ユノ', '策を巡らす', '二重の備え'],
  ['theo', 'タクティシャン', '連環道化テオ', '空中継ぎ', '大車輪'],
  ['lilith', 'エンハンサー', '吸魂妖魔リリス', '惑いの吐息', '魂の簒奪'],
]) {
  test(`${name}で戦闘を開始し、本人の戦技と奥義を確認できる`, async ({ page }) => {
    await presetMotionLevel(page, 'off')
    await page.goto('/')
    await createAccountAndOpenMenu(page, id)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('はじめから').click()
    await page.getByRole('tab', { name: new RegExp('^' + group) }).click()
    await button(`${name}を選択`).click()
    await button('このキャラクターで開始').click()
    await page.locator('[data-start-entry="true"]').click({ force: true })
    const relic = page.getByRole('dialog', { name: 'レリックを選ぶ' })
    await relic.locator('button[aria-pressed]').first().click()
    await relic.getByRole('button', { name: '決定' }).click()
    await page.locator('[data-selectable="true"]').first().click({ force: true })
    await expect(button('READY')).toBeEnabled({ timeout: 20_000 })
    await expect(page.getByRole('button', { name: new RegExp(tactical) })).toBeVisible()
    await expect(page.getByRole('button', { name: new RegExp(ultimate) })).toBeVisible()
  })
}
