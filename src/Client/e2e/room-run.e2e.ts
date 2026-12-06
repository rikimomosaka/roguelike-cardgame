import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import {
  chooseStartRelics,
  expectClean,
  reopenSeat,
  startRoomRun as openRoomRun,
  type Seat,
} from './room'

/**
 * ルームのラン（番号で集まる協力プレイ）を、2 つのブラウザ（別々のアカウント）で通す。
 * ロビー → 各自のレリック → 行き先の票 → 1 人 1 キャラの戦闘 → 各自の報酬、ゲストの切断と復帰、ホストの不在。
 * E2E 用のサーバーは、切断の猶予 2 秒・ホスト不在の猶予 6 秒にしてある（playwright.config.ts）。
 */

test.setTimeout(300_000)
// 押せないボタンを待ち続けて全体の時間切れになる前に、どの操作で止まったかを出す。
test.use({ actionTimeout: 20_000 })

/** ルームを作って開始し、各自が最初のレリックを選ぶところまで。 */
async function startRoomRun(browser: Browser, tag: string): Promise<{ host: Seat; guest: Seat; code: string }> {
  const room = await openRoomRun(browser, tag)
  await chooseStartRelics(room.host, room.guest)
  return room
}

test('two accounts: lobby, relics, a destination vote, a battle with one hero each, and rewards', async ({ browser }) => {
  const { host, guest } = await startRoomRun(browser, 'room')
  await host.page.screenshot({ path: 'test-results/room-map-host.png' })

  // ---- 行き先の票: ホストだけ押しても進まない。ゲストも同じマスを押すと進む ----
  const hostNode = host.page.locator('[data-selectable="true"]').first()
  await expect(hostNode).toBeVisible()
  const nodeLabel = await hostNode.getAttribute('aria-label')
  await hostNode.click({ force: true })
  await expect(guest.page.locator('.map-screen__votes')).toBeVisible()
  await expect(guest.page.locator('.map-screen__votes')).toHaveAttribute('aria-label', `票: ${host.accountId}`)
  await expect(host.page.locator('.map-screen__room-status')).toContainText(`${guest.accountId} を待っています`)
  await expect(host.page.locator('.battle-screen')).toHaveCount(0)
  await guest.page.screenshot({ path: 'test-results/room-vote-guest.png' })
  await guest.page.locator(`[data-selectable="true"][aria-label="${nodeLabel}"]`).click({ force: true })

  // ---- 戦闘: 1 人 1 キャラ ----
  for (const seat of [host, guest]) {
    await expect(seat.page.locator('.battle-screen')).toBeVisible({ timeout: 20_000 })
    await expect(seat.page.getByRole('button', { name: 'READY', exact: true })).toBeEnabled({ timeout: 30_000 })
    await expect(seat.page.locator('.battle__side--player .battle__slot[data-occupied="1"]')).toHaveCount(2)
    // 帯は表示だけ。「全員 READY」は無く、「CPU に任せる」は自分のキャラにだけ出る。
    const strip = seat.page.locator('.battle-party')
    await expect(strip.getByRole('button', { name: /を操作する/ })).toHaveCount(0)
    await expect(strip.getByRole('button', { name: '全員 READY' })).toHaveCount(0)
    await expect(strip.getByRole('button', { name: /CPU に任せる/ })).toHaveCount(1)
    await expect(strip.getByText('あなた')).toHaveCount(1)
  }
  // 手札は各自の物（別のキャラ）。
  const handOf = async (page: Page) => (await page.locator('.hand > .card .card__name').allInnerTexts()).join('|')
  expect(await handOf(host.page)).not.toBe(await handOf(guest.page))

  // ゲストがカードを使うと、ホストの画面で「ゲストが使ったカード」の演出が出る。
  await host.page.evaluate(() => {
    const flags = window as unknown as { __remoteCardSeen?: boolean }
    flags.__remoteCardSeen = false
    new MutationObserver(() => {
      if (document.querySelector('[data-remote-action="card"]')) flags.__remoteCardSeen = true
    }).observe(document.body, { childList: true, subtree: true })
  })
  const playable = (page: Page) => page.locator('.hand > .card.is-playable:not(.is-playing-hidden):not(.is-leaving)')
  await expect(playable(guest.page).first()).toBeVisible()
  const handBefore = await guest.page.locator('.hand > .card').count()
  await playable(guest.page).first().click()
  await expect.poll(
    () => host.page.evaluate(() => (window as unknown as { __remoteCardSeen?: boolean }).__remoteCardSeen),
    { timeout: 15_000 },
  ).toBe(true)
  await host.page.screenshot({ path: 'test-results/room-battle-host.png' })
  expect(await guest.page.locator('.hand > .card').count()).toBeLessThanOrEqual(handBefore)

  // ゲストが READY にすると、ホストの帯に READY が出る。ホストも READY でターンが進む。
  const confirm = (page: Page) => page.getByRole('button', { name: '確定', exact: true })
  const candidates = (page: Page) =>
    page.locator('.ccm-hand__card.is-candidate:not(.is-selected), .ccm-list__row.is-candidate:not(.is-selected)')
  const readyOf = (page: Page) => page.getByRole('button', { name: 'READY', exact: true })
  const quick = { timeout: 2000 }
  const usable = async (button: ReturnType<typeof readyOf>) =>
    await button.isVisible().catch(() => false) && await button.isEnabled({ timeout: 300 }).catch(() => false)
  // カードの選択が開いていたら片付けてから READY を押す。
  const pressReady = async (page: Page) => {
    await expect(async () => {
      if (await confirm(page).isVisible().catch(() => false)) {
        if (await usable(confirm(page))) await confirm(page).click(quick)
        else await candidates(page).first().click(quick)
      }
      await readyOf(page).click(quick)
    }).toPass({ timeout: 20_000 })
  }
  await pressReady(guest.page)
  await expect(host.page.locator('.battle-party .battle-party__mark.is-ready')).toHaveCount(1, { timeout: 15_000 })
  await expect(host.page.locator('.battle-state-ribbon__turn')).toHaveText('TURN 1')
  await pressReady(host.page)
  for (const seat of [host, guest]) {
    await expect(seat.page.locator('.battle-state-ribbon__turn')).toHaveText('TURN 2', { timeout: 30_000 })
  }

  // 決着まで: 各自が使えるカードを左から使って READY。
  const reward = (page: Page) => page.getByRole('dialog', { name: '報酬' })
  const result = (page: Page) => page.locator('[role="dialog"][aria-label="Run Result"]')
  const over = async (page: Page) =>
    await reward(page).isVisible().catch(() => false) || await result(page).isVisible().catch(() => false)
  for (let step = 0; step < 600; step++) {
    if (await over(host.page) && await over(guest.page)) break
    for (const seat of [host, guest]) {
      const page = seat.page
      if (await over(page)) continue
      if (await confirm(page).isVisible().catch(() => false)) {
        if (await usable(confirm(page))) await confirm(page).click(quick).catch(() => {})
        else await candidates(page).first().click(quick).catch(() => {})
      } else if (await usable(readyOf(page))) {
        if (await playable(page).count() > 0) await playable(page).first().click(quick).catch(() => {})
        else await readyOf(page).click(quick).catch(() => {})
      }
    }
    await host.page.waitForTimeout(150)
  }

  // ---- 報酬: 各自の物が各自に出る ----
  for (const seat of [host, guest]) {
    await expect(reward(seat.page), `最初の戦闘に勝って報酬が出る (${seat.accountId})`).toBeVisible({ timeout: 20_000 })
  }
  await host.page.screenshot({ path: 'test-results/room-reward-host.png' })
  for (const seat of [host, guest]) {
    await reward(seat.page).locator('button', { hasText: /^閉じる$/ }).last().click()
    await expect(reward(seat.page)).toBeHidden()
    await expect(seat.page.locator('[data-selectable="true"]').first()).toBeVisible()
  }

  expectClean(host, guest)
  await host.context.close()
  await guest.context.close()
})

test('a guest who drops is played by the CPU and can come back', async ({ browser }) => {
  const { host, guest } = await startRoomRun(browser, 'drop')
  const hostBar = host.page.locator('.party-bar')

  // ゲストの画面を閉じる → 猶予の後、ホストの帯でゲストが CPU になる。
  await guest.context.close()
  await expect(hostBar.locator('.party-bar__tag--cpu')).toHaveCount(1, { timeout: 20_000 })
  await host.page.screenshot({ path: 'test-results/room-guest-cpu.png' })

  // ホストだけで進める（CPU の人の票は待たない）。
  await host.page.locator('[data-selectable="true"]').first().click({ force: true })
  await expect(host.page.locator('.battle-screen')).toBeVisible({ timeout: 20_000 })
  const hostReady = host.page.getByRole('button', { name: 'READY', exact: true })
  await expect(hostReady).toBeEnabled({ timeout: 30_000 })
  await expect(host.page.locator('.battle-party .battle-party__member.is-cpu')).toHaveCount(1)

  // ゲストが同じアカウントで開き直す →「ルームに戻る」→ 自分の席で続きから。
  const back = await reopenSeat(browser, guest)
  await back.page.getByRole('button', { name: 'ルームに戻る' }).click()
  await expect(back.page.locator('.battle-screen')).toBeVisible({ timeout: 20_000 })
  const backStrip = back.page.locator('.battle-party')
  await expect(backStrip.locator('.battle-party__member.is-controlled').getByText('あなた')).toBeVisible()
  await back.page.screenshot({ path: 'test-results/room-guest-back.png' })

  // 戻った人の操作は次のターンから（見張りが気付くと、帯に「次のターンから手動」が出る）。
  // ホストが READY にするとターンが進み、ゲストが自分で READY を押せる。
  await expect(host.page.locator('.battle-party').getByText('次のターンから手動')).toBeVisible({ timeout: 20_000 })
  await hostReady.click()
  await expect(back.page.locator('.battle-state-ribbon__turn')).toHaveText('TURN 2', { timeout: 30_000 })
  const backReady = back.page.getByRole('button', { name: 'READY', exact: true })
  await expect(backReady).toBeEnabled({ timeout: 30_000 })
  await expect(host.page.locator('.battle-party .battle-party__member.is-cpu')).toHaveCount(0, { timeout: 15_000 })
  await backReady.click()
  await expect(host.page.locator('.battle-party .battle-party__mark.is-ready')).toHaveCount(1, { timeout: 15_000 })

  expectClean(host, back)
  await host.context.close()
  await back.context.close()
})

test('the run ends for everyone when the host stays away', async ({ browser }) => {
  const { host, guest, code } = await startRoomRun(browser, 'away')

  // ホストの画面を閉じる → ゲストに残り時間が出る。
  await host.context.close()
  await expect(guest.page.locator('.map-screen__room-status')).toContainText('ホストの接続を待っています', { timeout: 20_000 })
  await guest.page.screenshot({ path: 'test-results/room-host-away.png' })

  // 猶予の後、ゲストはメニュー（か結果画面）へ移る。
  const menuNotice = guest.page.getByText('ホストが戻らなかったため、ランを終了しました。')
  const result = guest.page.locator('[role="dialog"][aria-label="Run Result"]')
  await expect(menuNotice.or(result)).toBeVisible({ timeout: 30_000 })
  if (await result.isVisible().catch(() => false)) {
    await result.getByRole('button').last().click()
  }

  // お知らせを閉じる。番号は使えなくなる。
  const notice = guest.page.getByRole('dialog', { name: 'お知らせ' })
  if (await notice.isVisible().catch(() => false)) await notice.getByRole('button', { name: '閉じる' }).click()
  await guest.page.getByRole('button', { name: 'マルチ' }).click()
  const joinDialog = guest.page.getByRole('dialog', { name: 'マルチプレイ' })
  await joinDialog.getByLabel('ルーム番号').fill(code)
  await joinDialog.getByRole('button', { name: '入る' }).click()
  await expect(joinDialog.getByRole('alert')).toBeVisible()

  expectClean(guest)
  await guest.context.close()
})
