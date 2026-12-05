import { expect, type Page } from '@playwright/test'

/**
 * ログイン画面から新しいアカウントを作り、メインメニューを操作できる状態にする。
 * 新しいアカウントには「チュートリアル、やっていきませんか？」の会話が出るので、断って閉じるところまで行う。
 */
export async function createAccountAndOpenMenu(page: Page, idPrefix: string): Promise<void> {
  await page.getByLabel('アカウント ID').fill(`${idPrefix}-${Date.now()}`)
  await page.getByLabel('パスワード').fill('e2e-password')
  await page.getByRole('button', { name: 'アカウント作成' }).click()
  await declineTutorialOffer(page)
}

/** 初回の案内を「大丈夫」で断り、続く一言も送って会話を閉じる。 */
export async function declineTutorialOffer(page: Page): Promise<void> {
  const dialogue = page.getByTestId('dialogue-layer')
  const advance = dialogue.getByRole('button', { name: '次へ' })
  const decline = dialogue.getByRole('button', { name: '大丈夫' })

  // 台詞は 1 文字ずつ出る。選択肢が出るまで「次へ」で送る。
  await expect(dialogue).toBeVisible()
  await expect(async () => {
    if (!(await decline.isVisible())) await advance.click({ timeout: 500 })
    await expect(decline).toBeVisible({ timeout: 500 })
  }).toPass()
  await decline.click()

  // 断った後の「わかった！…」が出てから、閉じるまで送る（2 つの会話の間で一瞬消えるので、出るのを待ってから）。
  await expect(dialogue).toContainText('わかった')
  await expect(async () => {
    if (await dialogue.isVisible()) await advance.click({ timeout: 500 })
    await expect(dialogue).toBeHidden({ timeout: 500 })
  }).toPass()
}
