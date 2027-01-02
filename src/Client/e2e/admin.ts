import { expect, type Locator, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { answerTalk, menuOf } from './v2'

/**
 * データ管理（管理者ページ）の E2E で使う手順。
 * `test` アカウントを作り、E2E の一時領域にだけ管理者として登録し、設定の見出しを 7 回押して再認証し、管理画面を開く。
 * 返すのは管理画面（`.admin`）。1 回の実行（1 つの保存先）につき 1 回だけ呼ぶ（`test` は 1 つしか作れない）。
 */
export async function openAdmin(page: Page): Promise<Locator> {
  const password = randomUUID()
  await page.goto('/')
  await page.getByLabel('アカウント ID').fill('TEST')
  await page.getByLabel('パスワード').fill(password)
  await page.getByRole('button', { name: 'アカウントを作る' }).click()
  await answerTalk(page, '大丈夫')
  const offer = page.locator('.kv-offer')
  await expect(async () => {
    if (await offer.count()) await offer.locator('.kv-talk').click({ timeout: 500 })
    await expect(offer).toHaveCount(0, { timeout: 500 })
  }).toPass()
  await expect(menuOf(page)).toBeVisible()
  // E2E の一時領域にのみ、別プロセスで明示登録する。
  const dataDirectory = path.resolve('.e2e-data')
  execFileSync('dotnet', [process.env.RCG_E2E_SERVER_DLL!, '--register-admin'], {
    cwd: path.resolve('../Server'), input: password + '\n',
    env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'E2E', DataStorage__RootDirectory: dataDirectory },
  })
  await menuOf(page).getByRole('button', { name: /設定/ }).click()
  const heading = page.locator('h1.kv-settings__title button')
  await expect(heading).toBeVisible()
  await heading.focus()
  for (let i = 0; i < 6; i++) await page.keyboard.press('Enter')
  await expect(page.getByText('管理者の再認証')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await page.getByLabel('パスワード').fill(password)
  await page.getByText('管理を開く').click()
  const admin = page.locator('.admin')
  await expect(admin).toBeVisible()
  // 「空から作る」は、ふだん畳んである。中のボタンを使う手順のために、開いてから返す。
  const create = admin.getByRole('button', { name: 'カードを空から作る', exact: true })
  await expect(create).toHaveCount(0)
  await admin.getByRole('button', { name: '作る物の一覧を開く' }).click()
  await expect(create).toBeVisible()
  return admin
}
