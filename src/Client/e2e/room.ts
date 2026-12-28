import { expect } from '@playwright/test'
import type { Browser, BrowserContext, Page } from '@playwright/test'
import { declineTutorialOffer, openStartRelic } from './account'
import { presetMotionLevel } from './motion'

/**
 * ルームのラン（番号で集まる協力プレイ）の E2E で使う手順。
 * 1 人 = ブラウザの文脈 1 つ（別々のアカウント）。
 */

export const ROOM_HOST_HERO = '残光剣士セラ'
export const ROOM_GUEST_HERO = '転相拳士シオン'
const PASSWORD = 'e2e-password'

export type Seat = {
  context: BrowserContext
  page: Page
  accountId: string
  pageErrors: string[]
  serverErrors: string[]
}

function watch(seat: Seat, page: Page) {
  page.on('pageerror', error => seat.pageErrors.push(error.message))
  page.on('response', response => {
    if (response.status() >= 500 && response.url().includes('/api/')) {
      seat.serverErrors.push(`${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`)
    }
  })
}

/** 新しいアカウントを作って、メインメニューまで進める。 */
export async function openSeat(browser: Browser, idPrefix: string): Promise<Seat> {
  const context = await browser.newContext()
  const page = await context.newPage()
  const seat: Seat = {
    context, page, accountId: `${idPrefix}-${Date.now()}`, pageErrors: [], serverErrors: [],
  }
  watch(seat, page)
  await presetMotionLevel(page, 'off')
  await page.goto('/?ui=v1')
  await page.getByLabel('アカウント ID').fill(seat.accountId)
  await page.getByLabel('パスワード').fill(PASSWORD)
  await page.getByRole('button', { name: 'アカウント作成' }).click()
  await declineTutorialOffer(page)
  return seat
}

/** 同じアカウントで、新しいブラウザから入り直す。 */
export async function reopenSeat(browser: Browser, seat: Seat): Promise<Seat> {
  const context = await browser.newContext()
  const page = await context.newPage()
  const next: Seat = { ...seat, context, page }
  watch(next, page)
  await presetMotionLevel(page, 'off')
  await page.goto('/?ui=v1')
  await page.getByRole('tab').nth(1).click()
  await page.getByLabel('アカウント ID').fill(seat.accountId)
  await page.getByLabel('パスワード').fill(PASSWORD)
  await page.getByRole('button', { name: 'ログイン' }).click()
  return next
}

/** 開いているレリックの選択で、左の 1 つを選んで決める。 */
export async function chooseRelic(page: Page) {
  const relicDialog = page.getByRole('dialog', { name: 'レリックを選ぶ' })
  await expect(relicDialog).toBeVisible()
  await relicDialog.locator('button[aria-pressed]').first().click()
  await relicDialog.getByRole('button', { name: '決定' }).click()
  await expect(relicDialog).toBeHidden()
}

/** ルームを作って 2 人で入り、別々のキャラで開始して、2 人ともランの画面に居るところまで。 */
export async function startRoomRun(browser: Browser, tag: string): Promise<{ host: Seat; guest: Seat; code: string }> {
  const host = await openSeat(browser, `${tag}-host`)
  const guest = await openSeat(browser, `${tag}-guest`)

  // ホストがルームを作る。
  await host.page.getByRole('button', { name: 'マルチ' }).click()
  await host.page.getByRole('dialog', { name: 'マルチプレイ' }).getByRole('button', { name: 'ルームを作る' }).click()
  const codeButton = host.page.locator('.room-lobby__code')
  await expect(codeButton).toHaveText(/^\d{6}$/)
  const code = (await codeButton.innerText()).trim()

  // ゲストが番号で入る。
  await guest.page.getByRole('button', { name: 'マルチ' }).click()
  const joinDialog = guest.page.getByRole('dialog', { name: 'マルチプレイ' })
  await joinDialog.getByLabel('ルーム番号').fill(code)
  await joinDialog.getByRole('button', { name: '入る' }).click()
  await expect(host.page.getByRole('list', { name: '席' }).getByRole('listitem')).toHaveCount(2)

  // 別々のキャラを選ぶ。ほかの人が選んだキャラは押せず、誰の物かが出る。
  await host.page.getByRole('button', { name: `${ROOM_HOST_HERO}を選択`, exact: true }).click()
  const taken = guest.page.locator(`[aria-label="${ROOM_HOST_HERO}（${host.accountId} が選択中）"]`)
  await expect(taken).toBeVisible()
  await expect(taken).toHaveAttribute('aria-disabled', 'true')
  await guest.page.getByRole('button', { name: `${ROOM_GUEST_HERO}を選択`, exact: true }).click()

  // 準備 → 開始。
  const start = host.page.getByRole('button', { name: '開始', exact: true })
  await expect(start).toBeDisabled()
  await host.page.getByRole('button', { name: '準備できた' }).click()
  await guest.page.getByRole('button', { name: '準備できた' }).click()
  await expect(start).toBeEnabled()
  await start.click()

  // 2 人ともランの画面へ移る。
  for (const seat of [host, guest]) {
    await expect(seat.page.locator('.room-members')).toBeVisible({ timeout: 20_000 })
    await expect(seat.page.locator('.room-members .room-member.is-self')).toBeVisible()
  }
  return { host, guest, code }
}

/** 開始のマスを踏んで、各自が最初のレリックを選ぶ。 */
export async function chooseStartRelics(host: Seat, guest: Seat) {
  // ホストが開始のマスを踏むと、全員にレリックの選択が出る（ゲストの画面にも自動で開く）。
  // マップが出た直後は開始マスを押しても届かないことがあるので、開くまで押し直す（account.ts）。
  await openStartRelic(host.page)
  await chooseRelic(host.page)
  await chooseRelic(guest.page)
}

export function expectClean(...seats: Seat[]) {
  for (const seat of seats) {
    expect(seat.pageErrors, `no script errors (${seat.accountId})`).toEqual([])
    expect(seat.serverErrors, `the server never answers 5xx (${seat.accountId})`).toEqual([])
  }
}
