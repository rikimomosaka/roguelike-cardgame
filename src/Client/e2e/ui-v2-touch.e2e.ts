import { expect, test, type Page } from '@playwright/test'
import { menuOf, signUp, watchFailures } from './v2'

/**
 * 指だけで使う時（スマホの大きさ）の、ブラウザーでしか分からない事。外枠（縦持ちの時に回す枠）には入れずに開く。
 * 指で押すと、ブラウザーは離した後に「カーソルが乗った」→「押した」の順で知らせる。乗った時に見た目を変えて、指の下の物を消すと、「押した」が届かなくなる。
 */
test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })
const HOME = '/?shell=0'

type Spot = { x: number; y: number }

/** かばんの外に薬が 1 つある旅を見せる。置いた場所は、この中で覚える（サーバーには送らない）。返すのは、送ろうとした命令。 */
async function mockItemOutside(page: Page): Promise<unknown[]> {
  const sent: unknown[] = []
  let position: Spot | null = null
  await page.route('**/api/v1/runs/current', async route => {
    if (route.request().method() !== 'GET') return route.fallback()
    // 画面を開き直す瞬間に取りに行っていた分は、答えが捨てられる（Response has been disposed）。その分は、何もせずに止める。
    const response = await route.fetch().catch(() => null)
    const snapshot = await response?.json().catch(() => null)
    if (!response || !snapshot) return route.abort().catch(() => undefined)
    const potion = {
      id: 90, definitionId: 'fire_potion', shape: '#/#', isPotion: true, origin: 'Reward', position, lastStored: position,
      card: null, consumable: false, brewed: false,
    }
    for (const owner of [snapshot.run, ...(snapshot.run.partyMembers ?? [])]) owner.backpack = { ...owner.backpack, items: [potion] }
    await route.fulfill({ response, json: snapshot })
  })
  await page.route('**/api/v1/runs/current/backpack', async route => {
    const edit = route.request().postDataJSON() as { position?: Spot }
    sent.push(edit)
    position = edit.position ?? position
    await route.fulfill({ status: 204 })
  })
  return sent
}

test('with a finger, one tap in the middle of a free cell puts the item into the bag', async ({ page }) => {
  test.setTimeout(90_000)
  const failures = watchFailures(page)
  await signUp(page, 'ui-v2-touch', HOME)
  await menuOf(page).getByRole('button', { name: /^新しい旅/ }).tap()
  await page.getByRole('button', { name: 'ゲームを開始する' }).tap({ timeout: 15_000 })
  await expect(page.locator('.kv-map')).toBeVisible({ timeout: 20_000 })

  const sent = await mockItemOutside(page)
  await page.goto(HOME)
  await menuOf(page).getByRole('button', { name: /^続きから/ }).tap({ timeout: 20_000 })
  const bag = page.getByRole('dialog', { name: 'バックパック' })
  await expect(bag).toBeVisible({ timeout: 20_000 })

  // 品を押して選んでから、空いたマスを順に押す。どのマスも、押した 1 回で動く。
  await bag.locator('.pack-tray-items button').tap()
  const spots: Spot[] = [{ x: 0, y: 1 }, { x: 2, y: 0 }, { x: 1, y: 1 }]
  for (const [index, { x, y }] of spots.entries()) {
    await bag.locator(`.pack-board button[data-pack-x="${x}"][data-pack-y="${y}"]`).tap()
    await expect.poll(() => sent.length, { message: `${x + 1} 列 ${y + 1} 行` }).toBe(index + 1)
    await expect(bag.locator('.pack-board button[data-held="item"]')).toHaveCount(2)
    expect(sent.at(-1)).toMatchObject({ action: 'move', itemId: 90, position: { x, y } })
  }
  expect(failures).toEqual([])
})
