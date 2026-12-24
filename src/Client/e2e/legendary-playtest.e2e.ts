import { expect, test } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'
import type { Page, Response } from '@playwright/test'

test.setTimeout(120_000)

function isBattleAction(response: Response, action: 'start' | 'play-card' | 'set-ready' | 'end-turn') {
  const url = new URL(response.url())
  return response.request().method() === 'POST' && url.pathname === `/api/v1/runs/current/battle/${action}`
}

async function waitForPlayerInput(page: Page) {
  await expect(page.getByRole('button', { name: 'READY' })).toBeEnabled({ timeout: 30_000 })
}

// テストプレイ（開発用の入口）: 歌言つかさ + レジェンダリー全部入りのデッキでランを始め、
// 戦闘でレジェンダリーカードを使うと、効果の前にカットインが入る。
test('the playtest run starts with every legendary card, and playing one shows the legendary cut-in first', async ({ page }) => {
  await page.goto('/?ui=v1')
  await createAccountAndOpenMenu(page, 'playtest-e2e')
  await page.getByRole('button', { name: /テストプレイ/ }).click()

  await page.locator('[data-start-entry="true"]').click({ force: true })
  const relicDialog = page.getByRole('dialog', { name: 'レリックを選ぶ' })
  await expect(relicDialog).toBeVisible()
  await relicDialog.locator('button[aria-pressed]').first().click()
  await relicDialog.getByRole('button', { name: '決定' }).click()

  const firstFight = page.locator('[data-selectable="true"]').first()
  await expect(firstFight).toBeVisible()
  const startResponsePromise = page.waitForResponse(response => isBattleAction(response, 'start'))
  await firstFight.click({ force: true })
  const start = await (await startResponsePromise).json() as {
    state: { hand: { cardDefinitionId?: string }[]; drawPile: unknown[]; discardPile: unknown[] }
  }
  await expect(page.locator('.battle-screen')).toBeVisible()
  await waitForPlayerInput(page)
  // つかさの初期デッキ 16 枚 + レジェンダリー 8 枚 + サモンカード 3 枚。
  expect(start.state.hand.length + start.state.drawPile.length + start.state.discardPile.length).toBe(27)

  // レジェンダリーが手札に来て使えるターンまで進める。
  const legendary = page.locator('.hand > .card.card--legendary.is-playable:not(.is-playing-hidden):not(.is-leaving)')
  for (let turn = 0; turn < 8 && await legendary.count() === 0; turn++) {
    const ready = page.waitForResponse(response => isBattleAction(response, 'set-ready') || isBattleAction(response, 'end-turn'))
    await page.getByRole('button', { name: 'READY' }).click()
    await ready
    await waitForPlayerInput(page)
  }
  await expect(legendary.first()).toBeVisible()
  const name = (await legendary.first().locator('.card__name').innerText()).replace('+', '')

  await legendary.first().click()
  // 効果の前に、使ったカードが金の光を背に弾む短い演出が入る（画面は暗くならず、文字も出ない）。
  const cutin = page.locator('.legend-cutin')
  await expect(cutin.locator('.legend-cutin__card .card--legendary')).toBeVisible()
  // 演出は 1 秒足らずで消えるので、中身の確認を先に済ませる（撮影を先にすると、重い時に消えた後を見てしまう）。
  await expect(cutin).toHaveAttribute('data-card-id', /legend/)
  await expect(cutin.locator('.legend-cutin__card .card__name')).toContainText(name)
  await page.screenshot({ path: 'test-results/legend-cutin.png' })
  await expect(page.getByText('LEGENDARY')).toHaveCount(0)
  // すぐ終わって、戦闘が続く。
  await expect(cutin).toHaveCount(0, { timeout: 3_000 })
})
