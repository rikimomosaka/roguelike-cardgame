import { expect, test, type Browser, type Page } from '@playwright/test'
import { presetMotionLevel } from './motion'
import { PASSWORD, menuOf, pressNode, signUp, takeRelic, watchFailures } from './v2'

/**
 * 「ドットファンタジー」（v2）で、何人かの主人公と旅をする: 1 人で 2 人を動かす旅と、番号で集まるルームの旅（2 つのブラウザー）。
 * 決まりそのものは、従来の画面の party-run・room-run と、Server.Tests が確かめている。ここでは v2 の画面で最後まで操作できる事を見る。
 * E2E 用のサーバーは、切断の猶予 2 秒・ホスト不在の猶予 6 秒（playwright.config.ts）。
 */
test.setTimeout(240_000)
test.use({ actionTimeout: 20_000 })

const SERA = '残光剣士セラ'
const SHION = '転相拳士シオン'

const seatOf = (page: Page, name: string | RegExp) => page.getByRole('group', { name: 'パーティ' }).getByRole('button', { name })
const mine = (page: Page) => expect(page.locator('.kv-battle')).toHaveAttribute('data-turn', 'mine', { timeout: 40_000 })
const hand = (page: Page) => page.locator('.kv-hand__slot').evaluateAll(slots => slots.map(slot => (slot as HTMLElement).dataset.instanceId ?? ''))
const turn = (page: Page, number: number) => expect(page.getByLabel(`ターン ${number}`, { exact: true })).toBeVisible({ timeout: 40_000 })

test('one player leads two heroes: relics, hands and AUTO per hero, and rewards for both', async ({ page }) => {
  const failures = watchFailures(page)
  await presetMotionLevel(page, 'off')
  await signUp(page, 'ui-v2-party')

  // チームに加えた順に並び、先頭がホストになる。並びの顔をつかんで動かすと、入れ替わる（右の端が先頭）。
  await menuOf(page).getByRole('button', { name: /^新しい旅/ }).click()
  const band = page.locator('.kv-select__band')
  await page.getByRole('button', { name: SERA, exact: true }).click()
  await band.getByRole('button', { name: 'チームに加える' }).click()
  await page.getByRole('button', { name: SHION, exact: true }).click()
  await band.getByRole('button', { name: 'チームに加える' }).click()
  const face = (order: number, name: string) => band.getByRole('button', { name: `${order}人目 ${name}` })
  await face(2, SHION).dragTo(face(1, SERA), { steps: 6 })
  await expect(face(1, SHION)).toBeVisible()
  await face(2, SERA).dragTo(face(1, SHION), { steps: 6 })
  await expect(face(1, SERA)).toBeVisible()
  await page.getByRole('button', { name: 'ゲームを開始する' }).click()

  // 1 人目がレリックを決めると、まだの人へ替わる。
  await pressNode(page, 'here')
  await expect(seatOf(page, new RegExp(SERA))).toHaveAttribute('aria-pressed', 'true')
  await takeRelic(page)
  await expect(seatOf(page, new RegExp(SHION))).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 })
  await takeRelic(page)

  // 戦い: 札を押すと、その人の手札に替わる。
  await pressNode(page, 'next')
  await mine(page)
  const [sera, shion] = [seatOf(page, `${SERA} を操作する`), seatOf(page, `${SHION} を操作する`)]
  await expect(sera).toHaveAttribute('aria-pressed', 'true')
  const hers = await hand(page)
  await shion.click()
  await expect(shion).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => (await hand(page)).filter(id => hers.includes(id)).length + ((await hand(page)).length === 0 ? 1 : 0)).toBe(0)

  // AUTO は、その人のこのターンだけ。終わると、まだの人へ替わる。戻れば、READY を外して自分で続けられる。
  await page.locator('.kv-auto').click()
  await expect(shion).toHaveAccessibleName(/READY/, { timeout: 40_000 })
  await expect(sera).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 })
  await shion.click()
  await page.getByRole('button', { name: '解除', exact: true }).click()
  await expect(shion).not.toHaveAccessibleName(/READY/)
  await page.locator('.kv-auto').click()
  await expect(sera).toHaveAttribute('aria-pressed', 'true', { timeout: 40_000 })
  await page.getByRole('button', { name: 'READY', exact: true }).click()
  await turn(page, 2)

  // 前のターンにだれが何をしたかは、「行動の記録」に残っている（2 人とも）。
  await page.getByRole('button', { name: 'LOG（行動の記録）', exact: true }).click()
  const log = page.getByRole('dialog', { name: '行動の記録' })
  await log.getByRole('group', { name: 'だれの行動を見るか' }).getByRole('button', { name: new RegExp(SHION) }).click()
  await expect(log.locator('.kv-rec__chip').first()).toBeVisible()
  await log.getByRole('button', { name: '閉じる' }).click()

  // 決着まで、残りは AUTO に任せる。
  const reward = page.locator('.kv-reward')
  await expect(async () => {
    if (await reward.count() > 0 || await page.locator('.kv-result').count() > 0) return
    const auto = page.locator('.kv-battle[data-turn="mine"] .kv-auto:not(:disabled)')
    if (await auto.count() > 0) await auto.click({ timeout: 1000 }).catch(() => undefined)
    expect(await reward.count()).toBeGreaterThan(0)
  }).toPass({ timeout: 150_000, intervals: [400] })
  await expect(reward).toBeVisible()

  // 報酬は 2 人ぶん。地図に戻ると、まだの人の報酬に替わる。2 人とも見たら、次のマスへ進める。
  const viewed = page.locator('.kv-seat[aria-pressed="true"]')
  const first = await viewed.getAttribute('data-seat')
  await page.getByRole('button', { name: '地図に戻る' }).click()
  await expect(viewed).not.toHaveAttribute('data-seat', first!, { timeout: 15_000 })
  await expect(reward).toBeVisible()
  await page.getByRole('button', { name: '地図に戻る' }).click()
  await expect(reward).toHaveCount(0)
  const moved = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/runs/current/move')
  await pressNode(page, 'next')
  expect((await moved).ok()).toBe(true)
  expect(failures).toEqual([])
})

/** 1 人 = ブラウザーの文脈 1 つ（別々のアカウント）。 */
async function comeIn(browser: Browser, idPrefix: string) {
  const page = await (await browser.newContext()).newPage()
  const failures = watchFailures(page)
  await presetMotionLevel(page, 'off')
  return { page, failures, id: await signUp(page, idPrefix) }
}

test('two people gather by number: votes, each other\'s cards, and a guest who drops out and comes back', async ({ browser }) => {
  const host = await comeIn(browser, 'ui-v2-host')
  const guest = await comeIn(browser, 'ui-v2-guest')

  // 番号で集まり、別々のキャラクターを選ぶ。ほかの人が選んだキャラクターは、だれの物かが出て、選べない。
  await menuOf(host.page).getByRole('button', { name: /^マルチプレイ/ }).click()
  await host.page.getByRole('button', { name: 'ルームを作る' }).click()
  const number = host.page.locator('.kv-lobby__code b')
  await expect(number).toHaveText(/^\d{6}$/)
  const code = await number.textContent()
  await menuOf(guest.page).getByRole('button', { name: /^マルチプレイ/ }).click()
  await guest.page.getByLabel('ルーム番号').fill(code!)
  await guest.page.getByRole('button', { name: '入る' }).click()
  await host.page.getByRole('button', { name: SERA, exact: true }).click()
  await expect(guest.page.getByRole('button', { name: `${SERA}（${host.id} が選択中）` })).toBeVisible()
  await guest.page.getByRole('button', { name: SHION, exact: true }).click()
  const start = host.page.getByRole('button', { name: '開始', exact: true })
  await expect(start).toBeDisabled()
  for (const { page } of [host, guest]) await page.getByRole('button', { name: '準備できた' }).click()
  await start.click()

  // 出発はだれが押してもよい。レリックは、めいめいが選ぶ。
  await pressNode(guest.page, 'here')
  for (const { page } of [host, guest]) await takeRelic(page)

  // 行き先は票。同じマスを押すまで進まない。
  await pressNode(host.page, 'next')
  await expect(guest.page.locator('.kv-node[data-state="next"]').first()).toHaveAccessibleName(new RegExp(`票 ${host.id}`))
  await expect(host.page.locator('.kv-battle')).toHaveCount(0)
  await pressNode(guest.page, 'next')
  for (const { page } of [host, guest]) await mine(page)

  // 自分の手札だけが見える。ゲストが使ったカードは、ホストの「行動の記録」にも出る。
  expect((await hand(host.page)).filter(id => id === '')).toEqual([])
  const before = await hand(guest.page)
  expect((await hand(host.page)).filter(id => before.includes(id))).toEqual([])
  await guest.page.keyboard.press('1')
  await expect.poll(async () => (await hand(guest.page)).includes(before[0])).toBe(false)
  await host.page.getByRole('button', { name: 'LOG（行動の記録）', exact: true }).click()
  const log = host.page.getByRole('dialog', { name: '行動の記録' })
  await log.getByRole('group', { name: 'だれの行動を見るか' }).getByRole('button', { name: new RegExp(`${guest.id}|${SHION}`) }).click()
  await expect(log.locator('.kv-rec__chip[data-kind="card"]').first()).toBeVisible()
  await log.getByRole('button', { name: '閉じる' }).click()

  // ゲストを選び、ゲスト自身が READY 後にホストの画面を確認。ホストの READY で自動解除する。
  const other = (page: Page, name: string) => page.locator('.kv-actor[data-side="Ally"]').filter({ hasText: name })
  await other(host.page, guest.id).locator('.kv-actor__hit').click()
  await other(host.page, guest.id).locator('.kv-actor__check').click()
  const bar = host.page.locator('.kv-take')
  await expect(bar).toContainText(guest.id)
  await expect.poll(() => hand(host.page)).toEqual(before)
  await bar.getByRole('button', { name: '再生' }).click()
  await expect(bar).toContainText('再生終了', { timeout: 30_000 })
  await expect.poll(() => hand(host.page)).toEqual(await hand(guest.page))
  await host.page.keyboard.press('Escape')
  await expect(bar).toHaveCount(0)
  await other(guest.page, host.id).locator('.kv-actor__hit').click()

  // 2 人とも READY にすると、ターンが進む。待っている間は、だれを待っているかが出る。
  await guest.page.getByRole('button', { name: 'READY', exact: true }).click()
  await expect(seatOf(host.page, new RegExp(guest.id))).toHaveAccessibleName(/READY/, { timeout: 15_000 })
  await expect(guest.page.locator('.kv-party__wait')).toContainText('待っています')
  await other(guest.page, host.id).locator('.kv-actor__check').click()
  await expect(guest.page.locator('.kv-take')).toContainText(host.id)
  await host.page.getByRole('button', { name: 'READY', exact: true }).click()
  await expect(guest.page.locator('.kv-take')).toHaveCount(0, { timeout: 20_000 })
  for (const { page } of [host, guest]) await turn(page, 2)

  // ゲストの画面が閉じると、猶予の後は CPU が代わる。ホストの READY だけで、次のターンへ進む。
  await mine(host.page)
  await guest.page.context().close()
  await expect(seatOf(host.page, new RegExp(guest.id))).toHaveAccessibleName(/CPU/, { timeout: 20_000 })
  await host.page.getByRole('button', { name: 'READY', exact: true }).click()
  await turn(host.page, 3)

  // ログインし直すと、メニューから同じ戦いへ戻れて、また自分で操作できる。
  const again = await (await browser.newContext()).newPage()
  const failures = watchFailures(again)
  await presetMotionLevel(again, 'off')
  await again.goto('/')
  await again.getByRole('tab', { name: '続きから' }).click()
  await again.getByLabel('アカウント ID').fill(guest.id)
  await again.getByLabel('パスワード').fill(PASSWORD)
  await again.getByRole('button', { name: 'ログイン', exact: true }).click()
  await menuOf(again).getByRole('button', { name: /^ルームに戻る/ }).click()
  await turn(again, 3)

  // このターンの分は CPU が済ませているので、次のターンから。
  await expect(seatOf(host.page, new RegExp(guest.id))).toHaveAccessibleName(/次から手動/, { timeout: 15_000 })
  await host.page.getByRole('button', { name: 'READY', exact: true }).click()
  await turn(again, 4)
  await mine(again)
  await expect(seatOf(host.page, new RegExp(guest.id))).not.toHaveAccessibleName(/CPU|次から手動/, { timeout: 15_000 })
  await expect.poll(async () => (await hand(again)).length).toBeGreaterThan(0)

  expect([...host.failures, ...guest.failures, ...failures]).toEqual([])
  for (const page of [again, host.page]) await page.context().close()
})
