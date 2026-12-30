import { expect, test } from '@playwright/test'
import { openAdmin } from './admin'

test.use({ trace: 'off', screenshot: 'off' })
// 管理画面の試し戦闘の「場面へ飛ぶ」: 編成・ターン・HP を選んで、実画面の戦闘を 3 ターン目から始める（保存しない）。
test('場面へ飛ぶで、選んだ編成の 3 ターン目から高い HP で戦闘を始める', async ({ page }) => {
  test.setTimeout(180000)
  const failures: string[] = []
  page.on('pageerror', e => failures.push(e.message))
  const admin = await openAdmin(page)
  const writes: string[] = []
  page.on('request', r => { if (r.method() !== 'GET' && r.url().includes('/api/') && !r.url().includes('/admin/')) writes.push(r.url()) })
  const frame = page.frameLocator('iframe[name="candidate-stage"]')
  // 試遊の枠は、文書を 1 つ開くと出る（ここでは敵編成の先頭）。
  await admin.getByLabel('分類', { exact: true }).selectOption('encounters')
  await admin.locator('.rows .tile').first().click()
  await expect(admin.getByRole('status')).toContainText('検証済み', { timeout: 15000 })
  await admin.locator('summary').filter({ hasText: '場面へ飛ぶ' }).click()
  const form = admin.locator('details.scene')
  await form.locator('label').filter({ hasText: /^編成/ }).locator('select').selectOption('enc_b_oaths')
  await form.getByRole('spinbutton', { name: 'ターン' }).fill('3')
  await form.getByRole('spinbutton', { name: 'HP（0 で変えない）', exact: true }).fill('9999')
  await form.getByRole('button', { name: 'この場面から始める' }).click()
  await expect(admin.locator('.trial-state')).toContainText('ターン 3', { timeout: 30000 })
  await expect(admin.locator('.trial-state')).toContainText('HP 9999/9999')
  // 実画面の枠には、その編成の敵が出ている（ターンの数は、枠の外の試遊の状態の行で見る）。
  await expect(frame.locator('.kv-foe').first()).toBeVisible({ timeout: 15000 })
  await expect(admin.locator('.trial-run')).toContainText('場面へ飛ぶ（3 ターン目から）')
  await admin.getByRole('button', { name: '試遊を終了', exact: true }).click()
  expect(failures).toEqual([])
  expect(writes).toEqual([])
})
