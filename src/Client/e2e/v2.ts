import { expect, type Locator, type Page } from '@playwright/test'

/**
 * 新しい画面「ドットファンタジー」（v2。2026-12-24 から、何も付けずに開くとこの画面）の E2E で使う手順。
 * 従来の画面の E2E は、'/?ui=v1' で開く（手順は account.ts・room.ts）。
 */
export const PASSWORD = 'e2e-password'

/** 画面のエラーと、失敗した通信を集める。 */
export function watchFailures(page: Page): string[] {
  const failures: string[] = []
  page.on('pageerror', error => failures.push(`pageerror ${error.message}`))
  page.on('response', response => {
    if (response.status() < 400) return
    // 戦闘を始める前に「続きの戦闘があるか」「続きの記録があるか」を聞く GET だけは、無ければ 404 が返る（従来の画面と同じ）。
    const path = new URL(response.url()).pathname
    if (response.status() === 404 && response.request().method() === 'GET' && /\/runs\/current\/battle(\/replay)?$/.test(path)) return
    failures.push(`${response.status()} ${response.request().method()} ${path}`)
  })
  return failures
}

export const menuOf = (page: Page): Locator => page.getByRole('navigation', { name: 'メニュー', exact: true })

/**
 * 話を送り、答えが出たら選ぶ（ページの数は、窓と字の大きさで変わる。話している間の Enter で、答えが選ばれることは無い）。
 * 初めての人には、誘いの前に「音の設定」の窓が出る（lesson/SoundAsk.tsx）。音は鳴らさないまま、閉じて進む。
 */
export async function answerTalk(page: Page, answer: string): Promise<void> {
  const button = page.getByRole('button', { name: answer })
  const soundDone = page.getByRole('dialog', { name: '音の設定' }).getByRole('button', { name: '決定' })
  await expect.poll(async () => {
    if (await button.isVisible()) return true
    if (await soundDone.isVisible()) await soundDone.click({ timeout: 2000 }).catch(() => undefined)
    else if (await page.locator('.kv-talk:not([hidden])').isVisible()) await page.keyboard.press('Enter')
    return false
  }, { message: `答えが出る: ${answer}`, timeout: 30_000, intervals: [200] }).toBe(true)
  await button.click()
}

/** 表紙（at で開く所）から新しいアカウントを作り、チュートリアルの誘いを断って、メニューを操作できる所まで進む。返すのは、作った ID。 */
export async function signUp(page: Page, idPrefix: string, at = '/'): Promise<string> {
  const id = `${idPrefix}-${Date.now()}`
  await page.goto(at)
  await expect(page.locator('html')).toHaveAttribute('data-ui', 'v2')
  await page.getByLabel('アカウント ID').fill(id)
  await page.getByLabel('パスワード').fill(PASSWORD)
  await page.getByRole('button', { name: 'アカウントを作る' }).click()
  await answerTalk(page, '大丈夫')
  const offer = page.locator('.kv-offer')
  await expect(async () => {
    if (await offer.count() > 0) await offer.locator('.kv-talk').click({ timeout: 500 })
    await expect(offer).toHaveCount(0, { timeout: 500 })
  }).toPass()
  await expect(menuOf(page)).toBeVisible()
  return id
}

/** 地図のマスを押す。押せるマスは光っていて動きが止まらないので、見えてから force で押す。 */
export async function pressNode(page: Page, state: 'here' | 'next', index = 0): Promise<void> {
  const node = page.locator(`.kv-node[data-state="${state}"]:not([aria-disabled])`).nth(index)
  await expect(node).toBeVisible({ timeout: 20_000 })
  await node.click({ force: true })
}

/** 層のはじめのレリック: 左の 1 つを持っていく。 */
export async function takeRelic(page: Page): Promise<void> {
  await page.locator('.kv-stand').first().click()
  await page.getByRole('button', { name: 'これを持っていく' }).click()
}
