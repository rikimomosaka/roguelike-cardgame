import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TUTORIAL_BATTLE_ROWS, TUTORIAL_WAITS } from '../src/dialogue/scripts/tutorialBattle'

test.setTimeout(300_000)

/** 帯の文から、台本のその行で待っている操作を引く。 */
function waitForBand(band: string) {
  const row = TUTORIAL_BATTLE_ROWS.find(candidate => candidate.band === band)
  return row ? TUTORIAL_WAITS[row.id] : undefined
}

async function perform(page: Page, band: string) {
  const wait = waitForBand(band)
  if (!wait) throw new Error(`no tutorial action for the band "${band}"`)
  switch (wait.kind) {
    case 'play-card':
      await page.locator(`.hand [data-card-def="${wait.cardId}"]`).first().click()
      break
    case 'ready':
      await page.getByRole('button', { name: 'READY' }).click()
      break
    case 'tactical':
      await page.locator('.combo-skill-control--tactical button').first().click()
      break
    case 'ultimate':
      await page.locator('.combo-skill-control--ultimate button').first().click()
      break
    case 'potion': {
      // ポーションを押す →「使う」→ 使う相手（つかさ）を押す。
      await page.locator('.topbar__potions .potion-slot:not(.potion-slot--empty) .potion-slot__icon').first().click()
      await page.getByRole('menu').getByRole('button', { name: '使う' }).click()
      // 狙っている間は画面全体を覆う層がクリックを受けて、その位置の相手を選ぶ。
      await page.locator('.battle__side--player .battle__slot[data-occupied="1"]').first().click({ force: true })
      break
    }
  }
}

// チュートリアルを台本どおりに最後まで進める: 会話は「次へ」で送り、帯が出たらその操作をする。
// ワイルドのカード（即応）とポーションの使い方を含む全部の操作待ちを通り、メインメニューに戻る。
test('the tutorial can be played from the first line to the end, including the potion step', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('アカウント ID').fill(`tutorial-e2e-${Date.now()}`)
  await page.getByLabel('パスワード').fill('e2e-password')
  await page.getByRole('button', { name: 'アカウント作成' }).click()

  const dialogue = page.getByTestId('dialogue-layer')
  const advance = dialogue.getByRole('button', { name: '次へ' })
  const accept = dialogue.getByRole('button', { name: 'やる！' })
  const band = page.getByTestId('dialogue-band')
  const menuEntry = page.getByRole('button', { name: /チュートリアル/ })

  await expect(dialogue).toBeVisible()
  await expect(async () => {
    if (!(await accept.isVisible())) await advance.click({ timeout: 500 })
    await expect(accept).toBeVisible({ timeout: 500 })
  }).toPass()
  await accept.click()

  const done: string[] = []
  let sawPotionStep = false
  let started = false
  const deadline = Date.now() + 270_000
  while (Date.now() < deadline) {
    const guide = page.getByRole('region', { name: '冒険の手引き' })
    if (await guide.isVisible()) {
      const tsukasa = guide.getByRole('button', { name: /歌言つかさ/ })
      if (await tsukasa.isVisible()) await tsukasa.click()
      await guide.getByRole('button', { name: /^(マップへ|戦闘へ|練習を終える)$/ }).click()
    } else if (await band.isVisible()) {
      started = true
      const text = (await band.innerText()).trim()
      // 指示以外の操作への一言（帯の文が一時的に替わる）は、台本の帯ではないので何もしない。
      if (waitForBand(text)) {
        if (waitForBand(text)?.kind === 'potion') sawPotionStep = true
        await perform(page, text)
        // 最後の連続操作では会話を挟まず次の帯に切り替わる。
        await expect(band.filter({ hasText: text })).toBeHidden({ timeout: 15_000 })
        done.push(text)
      }
    } else if (await advance.isVisible()) {
      started = true
      await advance.click({ timeout: 1_000 }).catch(() => { /* 送った直後に消えることがある */ })
    } else if (started && await menuEntry.isVisible()) {
      break
    }
    await page.waitForTimeout(120)
  }

  const expected = TUTORIAL_BATTLE_ROWS.filter(row => row.band).map(row => row.band!)
  expect(done).toEqual(expected)
  expect(sawPotionStep).toBe(true)
  await expect(menuEntry).toBeVisible()
})
