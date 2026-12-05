import { expect, test } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'
import { presetMotionLevel } from './motion'
import type { Page, Response } from '@playwright/test'

/**
 * 断絶鎌魔カイン（3 人目のストライカー）で最初の戦闘に入り、特性のコスト軽減と、
 * カードを使った後に軽減が消えること（現在コンボが 0 でなくなる）を、画面と API の両方で確かめる。
 */

type CostChange = { kind: string; value: number; sourceName: string | null }
type HandCard = { definitionId: string; cost: number | null; costChanges?: CostChange[] | null }
type BattleState = { hand: HandCard[]; exhaustPile: HandCard[]; comboCount: number; comboGauge: number }
type BattleActionResponse = { state: BattleState }

test.setTimeout(90_000)

function isBattleAction(response: Response, action: 'start' | 'play-card') {
  const url = new URL(response.url())
  return response.request().method() === 'POST'
    && url.pathname === `/api/v1/runs/current/battle/${action}`
}

async function waitForPlayerInput(page: Page) {
  await expect(page.getByRole('button', { name: 'READY' })).toBeEnabled({ timeout: 20_000 })
}

const traitReduced = (card: HandCard) => (card.costChanges ?? []).some(change => change.kind === 'trait' && change.value === -1)

test('Cain starts a battle with the zero-combo cost reduction, and it ends after the first card', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await presetMotionLevel(page, 'reduced')
  await page.goto('/')

  await createAccountAndOpenMenu(page, 'cain-e2e')
  await page.getByRole('button', { name: 'はじめから' }).click()
  await expect(page.getByRole('heading', { name: 'キャラクター選択' })).toBeVisible()
  await page.getByRole('tab', { name: /^ストライカー/ }).click()
  await page.getByRole('button', { name: '断絶鎌魔カインを選択', exact: true }).click()
  await page.screenshot({ path: 'test-results/cain-select.png' })
  await page.getByRole('button', { name: 'このキャラクターで開始' }).click()

  await page.locator('[data-start-entry="true"]').click({ force: true })
  const relicDialog = page.getByRole('dialog', { name: 'レリックを選ぶ' })
  await expect(relicDialog).toBeVisible()
  await relicDialog.locator('button[aria-pressed]').first().click()
  await relicDialog.getByRole('button', { name: '決定' }).click()

  const firstFight = page.locator('[data-selectable="true"]').first()
  await expect(firstFight).toBeVisible()
  const startResponsePromise = page.waitForResponse(response => isBattleAction(response, 'start'))
  await firstFight.click({ force: true })
  const startResponse = await startResponsePromise
  expect(startResponse.ok()).toBeTruthy()
  const start = await startResponse.json() as BattleActionResponse

  await expect(page.locator('.battle-screen')).toBeVisible()
  await waitForPlayerInput(page)

  // 戦闘の最初は現在コンボが 0 なので、コストが 1 以上の手札は全部、特性で 1 軽くなっている。
  expect(start.state.comboCount).toBe(0)
  const costed = start.state.hand.filter(card => (card.cost ?? 0) > 0 || traitReduced(card))
  expect(costed.length).toBeGreaterThan(0)
  for (const card of costed) expect(traitReduced(card), card.definitionId).toBe(true)
  expect(costed.flatMap(card => card.costChanges ?? []).find(change => change.kind === 'trait')?.sourceName).toBe('断絶の鎌')

  // カインの戦闘の絵が出ている。
  const heroSprite = page.locator('.battle__side--player .battle__slot[data-occupied="1"] .sprite-sheet__image').first()
  await expect(heroSprite).toHaveAttribute('src', /actors\/heroes\/striker_cain\//)
  await page.screenshot({ path: 'test-results/cain-battle.png' })

  // 1 枚使うと現在コンボが 1 になり、特性の軽減は消える。
  // 手札に代償のカード（罪科の刃）があればそれを使い、手札がもう 1 枚除外されることも確かめる。
  const playable = page.locator('.hand > .card.is-playable:not(.is-playing-hidden):not(.is-leaving)')
  const sacrificeCard = playable.filter({ has: page.locator('.card__name', { hasText: '罪科の刃' }) })
  const usesSacrifice = await sacrificeCard.count() > 0
  const playResponsePromise = page.waitForResponse(response => isBattleAction(response, 'play-card'))
  await (usesSacrifice ? sacrificeCard : playable).first().click()
  const enemy = page.locator('.battle__side--enemy .battle__slot[data-occupied="1"]').first()
  // 対象を選ぶカードなら敵を押す（選ばないカードは、押した時点で発動している）。
  const played = await Promise.race([
    playResponsePromise,
    (async () => { await page.waitForTimeout(600); await enemy.click({ force: true }); return await playResponsePromise })(),
  ])
  expect(played.ok()).toBeTruthy()
  const after = await played.json() as BattleActionResponse
  await waitForPlayerInput(page)
  if (after.state.comboCount > 0) {
    for (const card of after.state.hand) expect(traitReduced(card), card.definitionId).toBe(false)
  }
  if (usesSacrifice) {
    // 使ったカードは捨札へ、代償の 1 枚は除外へ。除外でゲージ +1（1 枚目のコンボの +1 と合わせて 2）。
    expect(after.state.hand).toHaveLength(start.state.hand.length - 2)
    expect(after.state.exhaustPile).toHaveLength(1)
    expect(after.state.comboGauge).toBe(2)
  }
  await page.screenshot({ path: 'test-results/cain-after-play.png' })
  expect(pageErrors).toEqual([])
})
