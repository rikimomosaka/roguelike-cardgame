import { expect, test } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'

// 日本語のアカウント ID でも、作った後の通信が通り、開き直しても続けられる。
// （ヘッダーには日本語をそのまま入れられないので、画面は ID を % の形で送り、サーバーが元に戻す。）
test('an account with a Japanese ID can be created, used and reopened', async ({ page }) => {
  const failures: string[] = []
  page.on('pageerror', error => failures.push(`pageerror ${error.message}`))
  page.on('response', response => {
    if (response.url().includes('/api/') && response.status() >= 400) {
      failures.push(`${response.status()} ${response.request().method()} ${response.url()}`)
    }
  })
  page.on('requestfailed', request => {
    if (request.url().includes('/api/')) failures.push(`failed ${request.method()} ${request.url()}`)
  })

  await page.goto('/?ui=v1')
  await createAccountAndOpenMenu(page, 'にほんご太郎')
  const start = page.getByRole('button', { name: 'はじめから' })
  await expect(start).toBeVisible()

  // 作った後の通信（設定・図鑑など）が通っている。
  await page.getByRole('button', { name: '図鑑' }).click()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'test-results/japanese-account-bestiary.png' })

  // 開き直しても、同じアカウントのままメニューに戻れる。
  await page.reload()
  await expect(page.getByRole('button', { name: 'はじめから' })).toBeVisible()
  await expect(page.getByText(/にほんご太郎/).first()).toBeVisible()

  expect(failures).toEqual([])
})
