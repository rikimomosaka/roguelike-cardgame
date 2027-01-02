import { expect, test } from '@playwright/test'
import { checkActors } from './adminActors'
import { checkInventory } from './adminInventory'
import { openAdmin } from './admin'

test.use({ trace: 'off', screenshot: 'off' })
test('旧入口を拒否し、登録本人だけが設定からカードを作成して試遊できる', async ({ page }) => {
  test.setTimeout(180000)
  const failures: string[] = []
  page.on('pageerror', e => failures.push(e.message))
  await page.goto('/?dev=cards')
  await expect(page.locator('.admin')).toHaveCount(0)
  const admin = await openAdmin(page)
  const writes: string[] = []
  page.on('request', r => { if (r.method() !== 'GET' && r.url().includes('/api/') && !r.url().includes('/admin/')) writes.push(r.url()) })
  const button = (name: string) => admin.getByRole('button', { name, exact: true })
  const status = admin.getByRole('status')
  const editor = admin.locator('.edit')
  const frame = page.frameLocator('iframe[name="candidate-stage"]')
  // 手札の枠（.kv-hand__slot）は大きさ 0 の置き場なので、押す相手は中のカード。無くなったことは枠の数で見る。
  const slot = frame.locator('.kv-hand__slot[data-card-id="card_0001"]')
  const playFromHand = async () => {
    await slot.locator('.kv-hand__card').click({ timeout: 20000 })
    await expect(slot).toHaveCount(0, { timeout: 15000 })
  }

  // カードを空から作り、枠の中の実画面に出して、試遊で使う。
  await button('カードを空から作る').click()
  await editor.getByLabel('名前', { exact: true }).fill('試作剣')
  await button('単体アタックを追加（A 120%）').click()
  await expect(frame.locator('.card').first()).toBeVisible({ timeout: 20000 })
  await expect(admin.locator('.trial-card')).toContainText('敵単体に(自身のA×1.2)アタック。')
  await button('下書き保存').click()
  await expect(status).toContainText('下書き保存済み')
  await button('試遊を開始').click()
  await playFromHand()

  await test.step('カードを大きく見て探し、選ぶと編集欄で開く', async () => {
    const finder = admin.getByRole('dialog', { name: 'カードを探す' })
    await button('カードを大きく見て探す').click()
    await expect(finder.locator('.finder-card')).toHaveCount(48)
    await finder.getByLabel('クラス', { exact: true }).selectOption('Universal')
    await finder.getByLabel('名前・ID・番号').fill('攻撃の基本')
    await finder.getByRole('button', { name: /^攻撃の基本（.+）を編集$/ }).click()
    await expect(finder).toHaveCount(0)
    await expect(editor.locator('h2')).toContainText('攻撃の基本')
    // 続きから開く。下書きの札へ戻す。
    await button('カードを大きく見て探す').click()
    await expect(finder.getByLabel('名前・ID・番号')).toHaveValue('攻撃の基本')
    await finder.getByLabel('名前・ID・番号').fill('試作剣')
    await finder.getByRole('button', { name: /^試作剣（.+）を編集$/ }).click()
    await expect(editor.locator('h2')).toContainText('試作剣')
  })

  // イベントを空から作り、支払って札を受け取り、次の戦闘でその札を使う。
  await button('イベントを空から作る').click()
  await editor.getByLabel('名前', { exact: true }).fill('贈り物')
  await editor.locator('[data-path="$.tiers"] .content-json-add').click()
  await editor.locator('textarea').first().fill('札をどうぞ。')
  await editor.getByLabel('札を渡す選択肢を追加').selectOption('card_0001')
  await editor.getByLabel('選択肢 1 の支払額 G').fill('10')
  await button('下書き保存').click()
  await expect(status).toContainText('下書き保存済み')
  await frame.getByRole('button', { name: /受け取る.*10 ゴールド/ }).click()
  await expect(admin.locator('.trial-state')).toContainText('990 G')
  await button('次の戦闘へ').click()
  await playFromHand()

  // 通常登場を選ばないまま検証へ進むと、理由を 1 行で伝えて止まる（差分の窓は開かない）。
  await button('反映前の検証・差分').click()
  await expect(status).toContainText('通常登場にした文書がありません')
  await expect(admin.getByRole('dialog')).toHaveCount(0)

  await test.step('登場人物を空から作り、実画面で効果を確認する',()=>checkActors(page,admin))
  await test.step('所持品を空から作り、実画面で効果を確認する',()=>checkInventory(page,admin))

  await test.step('消耗品を空から作り、商人での購入・工房の強化・戦闘を確認する', async () => {
    await button('消耗品を空から作る').click()
    await editor.getByLabel('名前', {exact:true}).first().fill('試作の盾薬')
    await editor.locator('[data-path="$.effects"] > .content-json-add').click()
    await expect(status).toContainText('検証済み', {timeout:15000})
    await expect(editor.getByRole('button', {name:'左から1列・上から2行'})).toHaveAttribute('aria-pressed','true')
    await expect(admin.locator('.rows .tile').filter({hasText:'試作の盾薬'})).toContainText('画像なし')
    await admin.locator('summary').filter({hasText:'試遊条件'}).click()
    await admin.getByLabel('商人から購入して試す').check()
    await expect(admin.locator('.trial-inventory')).toContainText('試作の盾薬+')
    await button('試遊を開始').click()
    await admin.getByRole('button', {name:/^購入 \d+ G$/}).click()
    await expect(frame.locator('.pack-board .pack-piece')).toHaveCount(1, {timeout:15000})
    await button('工房で薬をすべて強化').click()
    await expect(admin.locator('.trial-run')).toContainText('2 手')
    await button('戦闘へ進む').click()
    await expect(admin.locator('.trial-state')).toContainText('ターン 1', {timeout:15000})
    await button('試遊を終了').click()
    await button('下書き保存').click()
    await expect(status).toContainText('下書き保存済み')
  })
  expect(failures).toEqual([])
  expect(writes).toEqual([])
  // 保存済みなので、破棄の確認は出ずに閉じる。
  await button('管理を終了').click()
  await expect(admin).toHaveCount(0)
})
