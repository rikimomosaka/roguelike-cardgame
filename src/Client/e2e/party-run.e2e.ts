import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'
import { presetMotionLevel } from './motion'

/**
 * 複数キャラのラン（1 人で 2 人を動かす）を、開始から最初の戦闘の報酬の後まで通す。
 * キャラ選択 → 2 人ともレリックを選ぶ → 戦闘（操作キャラの切り替え・AUTO（その場で CPU に任せる）・全員 CPU の「進める」・
 * 手動に戻す）→ 2 人とも報酬を閉じる → 次のマスへ進める、まで。
 */

test.setTimeout(240_000)

const HOST = '残光剣士セラ'
const GUEST = '転相拳士シオン'

async function chooseRelic(page: Page) {
  const relicDialog = page.getByRole('dialog', { name: 'レリックを選ぶ' })
  await expect(relicDialog).toBeVisible()
  await relicDialog.locator('button[aria-pressed]').first().click()
  await relicDialog.getByRole('button', { name: '決定' }).click()
}

test('a two-character run: both pick relics, fight with per-character control, and both take rewards', async ({ page }) => {
  const pageErrors: string[] = []
  const serverErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))
  page.on('response', response => {
    if (response.status() >= 500 && response.url().includes('/api/')) {
      serverErrors.push(`${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`)
    }
  })
  await presetMotionLevel(page, 'off')
  await page.goto('/')
  await createAccountAndOpenMenu(page, 'party-e2e')

  // ---- キャラ選択: 2 人選んで始める ----
  await page.getByRole('button', { name: 'はじめから' }).click()
  await page.getByRole('tab', { name: /^ストライカー/ }).click()
  await page.getByRole('button', { name: `${HOST}を選択`, exact: true }).click()
  await page.getByRole('button', { name: `${GUEST}を選択`, exact: true }).click()
  await page.screenshot({ path: 'test-results/party-pick.png' })
  await page.getByRole('button', { name: 'この 2 人で開始' }).click()

  // ---- 層の最初のレリック: 2 人とも選ぶ（1 人目が決めると、まだの人へ替わる） ----
  await page.locator('[data-start-entry="true"]').click({ force: true })
  const partyBar = page.locator('.party-bar')
  await expect(partyBar.getByRole('button')).toHaveCount(2)
  await chooseRelic(page)
  await page.screenshot({ path: 'test-results/party-relic-second.png' })
  await chooseRelic(page)

  // ---- 最初の戦闘 ----
  const firstFight = page.locator('[data-selectable="true"]').first()
  await expect(firstFight).toBeVisible()
  await firstFight.click({ force: true })
  await expect(page.locator('.battle-screen')).toBeVisible()
  const ready = page.getByRole('button', { name: 'READY', exact: true })
  const advance = page.getByRole('button', { name: '進める', exact: true })
  const strip = page.locator('.battle-party')
  const hostChip = strip.getByRole('button', { name: `${HOST} を操作する` })
  const guestChip = strip.getByRole('button', { name: `${GUEST} を操作する` })
  const turn = page.locator('.battle-state-ribbon__turn')
  await expect(ready).toBeEnabled({ timeout: 30_000 })
  await expect(turn).toHaveText('TURN 1')

  // 主人公が 2 人並び、最初はホストを操作している。
  await expect(page.locator('.battle__side--player .battle__slot[data-occupied="1"]')).toHaveCount(2)
  await expect(hostChip).toHaveAttribute('aria-pressed', 'true')
  const hostHand = await page.locator('.hand > .card .card__name').allInnerTexts()
  await page.screenshot({ path: 'test-results/party-battle-host.png' })

  // 帯でゲストを押すと、ゲストの手札・絵に替わる。
  await guestChip.click()
  await expect(guestChip).toHaveAttribute('aria-pressed', 'true')
  await expect(ready).toBeEnabled()
  const guestHand = await page.locator('.hand > .card .card__name').allInnerTexts()
  expect(guestHand.length).toBeGreaterThan(0)
  expect(guestHand.join('|')).not.toBe(hostHand.join('|'))
  await page.screenshot({ path: 'test-results/party-battle-guest.png' })

  // ゲストを AUTO にする: その場で CPU に替わり、残りの手札を CPU が使って READY まで済ませる。ターンはまだ進まない。
  const guestAuto = strip.getByRole('button', { name: `${GUEST} を CPU に任せる` })
  await expect(guestAuto).toHaveText('AUTO')
  await guestAuto.click()
  await expect(strip.locator('.battle-party__member.is-cpu')).toHaveCount(1, { timeout: 30_000 })
  await expect(strip.getByRole('button', { name: `${GUEST} を手動に戻す` })).toHaveAttribute('aria-pressed', 'true')
  await expect(strip.getByText('次のターンから CPU')).toHaveCount(0)
  await expect(turn).toHaveText('TURN 1')
  // 操作はホストに戻る。ゲストは選べない。
  await expect(hostChip).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 })
  await expect(guestChip).toBeDisabled()
  await page.screenshot({ path: 'test-results/party-battle-guest-auto.png' })
  await expect(ready).toBeEnabled({ timeout: 15_000 })
  await ready.click()
  await expect(turn).toHaveText('TURN 2', { timeout: 30_000 })

  // ターン 2: ホストも AUTO にする。全員の READY がそろうので、その場でターンが解決する。
  await expect(ready).toBeEnabled({ timeout: 15_000 })
  await strip.getByRole('button', { name: `${HOST} を CPU に任せる` }).click()
  await expect(turn).toHaveText('TURN 3', { timeout: 30_000 })

  // ターン 3: 全員 CPU。READY の代わりに「進める」。ホストを手動に戻すと、その場で自分の番になる。
  await expect(advance).toBeEnabled({ timeout: 15_000 })
  await expect(ready).toHaveCount(0)
  await expect(strip.locator('.battle-party__member.is-cpu')).toHaveCount(2)
  await page.screenshot({ path: 'test-results/party-battle-all-cpu.png' })
  await strip.getByRole('button', { name: `${HOST} を手動に戻す` }).click()
  await expect(strip.locator('.battle-party__member.is-cpu')).toHaveCount(1, { timeout: 15_000 })
  await expect(advance).toHaveCount(0)
  await expect(ready).toBeEnabled({ timeout: 15_000 })
  await expect(turn).toHaveText('TURN 3')

  // ターン 3 から: ホストは手動。使えるカードを左から使って READY、を決着まで繰り返す（ゲストは CPU のまま）。
  const reward = page.getByRole('dialog', { name: '報酬' })
  const result = page.locator('[role="dialog"][aria-label="Run Result"]')
  const playable = page.locator('.hand > .card.is-playable:not(.is-playing-hidden):not(.is-leaving)')
  const confirm = page.getByRole('button', { name: '確定', exact: true })
  const candidates = page.locator('.ccm-hand__card.is-candidate:not(.is-selected), .ccm-list__row.is-candidate:not(.is-selected)')
  const quick = { timeout: 2000 }
  // 無いボタンを待ち続けないよう、「見えていて押せる」をすぐ答える。
  const usable = async (button: typeof ready) =>
    await button.isVisible().catch(() => false) && await button.isEnabled({ timeout: 300 }).catch(() => false)
  let returnedToManual = false
  for (let step = 0; step < 400; step++) {
    if (await reward.isVisible().catch(() => false) || await result.isVisible().catch(() => false)) break
    if (await confirm.isVisible().catch(() => false)) {
      if (await usable(confirm)) await confirm.click(quick).catch(() => {})
      else await candidates.first().click(quick).catch(() => {})
    } else if (await usable(advance)) {
      // ホストがダウンした時などは全員 CPU になる。
      await advance.click(quick).catch(() => {})
    } else if (await usable(ready)) {
      if (!returnedToManual) {
        returnedToManual = true
        await expect(hostChip).toHaveAttribute('aria-pressed', 'true')
        await expect(strip.locator('.battle-party__member.is-cpu')).toHaveCount(1)
        await page.screenshot({ path: 'test-results/party-battle-manual-again.png' })
      }
      if (await playable.count() > 0) await playable.first().click(quick).catch(() => {})
      else await ready.click(quick).catch(() => {})
    }
    await page.waitForTimeout(200)
  }
  await expect(reward, '最初の戦闘に勝って報酬が出る').toBeVisible({ timeout: 15_000 })

  // ---- 報酬: 2 人ぶん。1 人目が閉じると、まだの人の報酬に替わる。2 人とも閉じたら次のマスへ進める ----
  await page.screenshot({ path: 'test-results/party-reward-first.png' })
  await expect(partyBar.getByRole('button')).toHaveCount(2)
  // マップで見ているメンバーは、レリックを最後に選んだ人のまま（戦闘で操作していた人とは別に覚えている）。
  const viewed = partyBar.getByRole('button', { pressed: true })
  const firstViewed = await viewed.locator('.party-bar__name').innerText()
  const other = firstViewed === HOST ? GUEST : HOST
  await reward.locator('button', { hasText: /^閉じる$/ }).last().click()
  await expect(viewed.locator('.party-bar__name')).toHaveText(other)
  await expect(reward).toBeVisible()
  await page.screenshot({ path: 'test-results/party-reward-second.png' })
  await reward.locator('button', { hasText: /^閉じる$/ }).last().click()
  await expect(reward).toBeHidden()
  const next = page.locator('[data-selectable="true"]').first()
  await expect(next).toBeVisible()
  // 2 人とも済んだので、次のマスへ移れる（サーバーが移動を受け付ける）。
  const moved = page.waitForResponse(response => response.request().method() === 'POST'
    && new URL(response.url()).pathname === '/api/v1/runs/current/move')
  await next.click({ force: true })
  expect((await moved).ok()).toBeTruthy()

  expect(pageErrors, 'no script errors').toEqual([])
  expect(serverErrors, 'the server never answers 5xx').toEqual([])
})
