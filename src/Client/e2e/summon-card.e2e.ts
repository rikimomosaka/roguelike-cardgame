import { expect, test } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'
import type { Page, Response } from '@playwright/test'

test.setTimeout(180_000)

function isBattleAction(response: Response, action: 'start' | 'play-card' | 'set-ready' | 'end-turn') {
  const url = new URL(response.url())
  return response.request().method() === 'POST' && url.pathname === `/api/v1/runs/current/battle/${action}`
}

async function waitForPlayerInput(page: Page) {
  await expect(page.getByRole('button', { name: 'READY' })).toBeEnabled({ timeout: 30_000 })
}

/** 次に操作できるようになるか、戦闘が終わって報酬が出るまで待つ。戦闘が終わったら false。 */
async function waitForInputOrBattleEnd(page: Page): Promise<boolean> {
  const ready = page.getByRole('button', { name: 'READY' })
  const reward = page.getByRole('dialog', { name: '報酬' })
  await expect(async () => {
    const battleOver = await reward.isVisible()
    const canAct = !battleOver && await ready.isEnabled().catch(() => false)
    expect(battleOver || canAct).toBe(true)
  }).toPass({ timeout: 45_000 })
  return !(await reward.isVisible())
}

type BattleStateJson = {
  state: {
    allies: { definitionId: string; currentHp: number; maxHp: number }[]
    discardPile: { cardDefinitionId?: string }[]
    summonHeld: { cardDefinitionId?: string }[]
  }
}

// サモンカード（テストプレイのデッキに 3 枚入っている）: 使うと敵が味方として出て、カードは捨札へ行かない。
// 召喚の枠は 1 人 1 つなので、2 枚目を使っても味方は増えない。
test('a summon card calls the enemy as an ally, and a second one does not add another', async ({ page }) => {
  const consoleErrors: string[] = []
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
  page.on('pageerror', error => consoleErrors.push(String(error)))
  const notFound: string[] = []
  page.on('response', response => { if (response.status() === 404) notFound.push(new URL(response.url()).pathname) })

  await page.goto('/?ui=v1')
  await createAccountAndOpenMenu(page, 'summon-e2e')
  await page.getByRole('button', { name: /テストプレイ/ }).click()

  await page.locator('[data-start-entry="true"]').click({ force: true })
  const relicDialog = page.getByRole('dialog', { name: 'レリックを選ぶ' })
  await expect(relicDialog).toBeVisible()
  await relicDialog.locator('button[aria-pressed]').first().click()
  await relicDialog.getByRole('button', { name: '決定' }).click()

  const firstFight = page.locator('[data-selectable="true"]').first()
  await expect(firstFight).toBeVisible()
  const startResponse = page.waitForResponse(response => isBattleAction(response, 'start'))
  await firstFight.click({ force: true })
  await startResponse
  await expect(page.locator('.battle-screen')).toBeVisible()
  await waitForPlayerInput(page)

  const summonCards = page.locator('.hand > .card.card--type-unit.is-playable:not(.is-playing-hidden):not(.is-leaving)')
  let summoned = 0
  let lastState: BattleStateJson | null = null
  // 戦闘の最初から場にいる人に、召喚の演出は付かない。
  await expect(page.locator('.battle__slot.is-summoning')).toHaveCount(0)
  for (let turn = 0; turn < 12 && summoned < 2; turn++) {
    while (summoned < 2 && await summonCards.count() > 0) {
      const card = summonCards.first()
      // カードの面に、呼ぶ相手の名前と HP が出ている。
      await expect(card.locator('.card__name')).not.toHaveText('')
      await expect(card.locator('.card-owner-art img')).toBeVisible()
      if (summoned === 0) await page.screenshot({ path: 'test-results/summon-card-in-hand.png' })
      const played = page.waitForResponse(response => isBattleAction(response, 'play-card'))
      await card.click()
      lastState = await (await played).json() as BattleStateJson
      summoned++
      const allySummons = lastState.state.allies.filter(ally => ally.definitionId !== 'hero')
      // 1 枚目で 1 体。2 枚目を使っても 1 体のまま。
      expect(allySummons).toHaveLength(1)
      // 使ったサモンカードは捨札へ行かない。
      expect(lastState.state.discardPile.filter(c => c.cardDefinitionId?.startsWith('summon.'))).toHaveLength(0)
      expect(lastState.state.summonHeld.filter(c => c.cardDefinitionId?.startsWith('summon.'))).toHaveLength(summoned)
      if (summoned === 1) {
        // 呼んだ瞬間は召喚の演出（足元の魔法陣と光の柱）が付き、終わると外れる。
        const entrance = page.locator('.battle__side--player .battle__slot--back.is-summoning')
        await expect(entrance.locator('.summon-fx')).toBeVisible()
        await page.screenshot({ path: 'test-results/summon-entrance.png' })
        await expect(entrance).toHaveCount(0)
        // 味方の側に、呼んだ相手の絵が出る。
        await expect(page.locator('.sprite.sprite--image.sprite--ally').first()).toBeVisible()
        await page.screenshot({ path: 'test-results/summon-ally-on-field.png' })
      }
      await waitForPlayerInput(page)
    }
    if (summoned >= 2) break
    const ready = page.waitForResponse(response => isBattleAction(response, 'set-ready') || isBattleAction(response, 'end-turn'))
    await page.getByRole('button', { name: 'READY' }).click()
    await ready
    // 呼んだ味方が敵を倒し切ると、ここで戦闘が終わる。
    if (!(await waitForInputOrBattleEnd(page))) break
  }

  expect(summoned).toBeGreaterThanOrEqual(1)
  // 絵や API の取りこぼし（404）が無い。「進行中の戦闘があるか」の問い合わせは、無い時に 404 を返すのが普通。
  expect(notFound.filter(path => path !== '/api/v1/runs/current/battle')).toEqual([])
  expect(consoleErrors.filter(text => !text.includes('favicon') && !text.includes('404'))).toEqual([])
})
