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
  // キャラクターの戦技の欄: 「断絶」にカーソルを合わせると、そのカードの絵柄が出る。
  await page.locator('[data-card-ref="curse_severance"]').first().hover()
  const selectTip = page.getByRole('tooltip')
  await expect(selectTip.locator(':scope > .tip__card .card')).toContainText('断絶')
  await page.screenshot({ path: 'test-results/cain-select-card-tip.png' })
  await page.mouse.move(5, 5)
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

  // 戦技の説明: 「断絶」は文章ではなく、カードの絵柄で横に出る。
  await page.getByRole('button', { name: /^戦技：業招き/ }).hover({ force: true })
  const severanceCard = page.getByRole('tooltip').locator('.tip__side .tip__card[data-card-id="curse_severance"] .card')
  await expect(severanceCard).toBeVisible()
  await expect(severanceCard).toContainText('断絶')
  await expect(page.getByRole('tooltip').locator('.tip__ref--card')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/cain-tactical-tip.png' })
  await page.mouse.move(640, 120)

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

/**
 * 最初の戦闘を最後まで戦う: 戦技（手札に「断絶」）・代償・除外・終撃が混ざっても、画面がエラーなく進むこと。
 * 手札は毎回違うので、決まった手順（戦技が使えたら使う → 使えるカードを左から使う → READY）で進める。
 */
test('Cain fights the first battle to the end with skills, sacrifice and severance', async ({ page }) => {
  test.setTimeout(240_000)
  const pageErrors: string[] = []
  page.on('pageerror', error => pageErrors.push(error.message))
  await presetMotionLevel(page, 'off')
  await page.goto('/')

  await createAccountAndOpenMenu(page, 'cain-full-e2e')
  await page.getByRole('button', { name: 'はじめから' }).click()
  await page.getByRole('tab', { name: /^ストライカー/ }).click()
  await page.getByRole('button', { name: '断絶鎌魔カインを選択', exact: true }).click()
  await page.getByRole('button', { name: 'このキャラクターで開始' }).click()
  const relicDialog = page.getByRole('dialog', { name: 'レリックを選ぶ' })
  // マップが出た直後は開始マスがまだ押せないことがあるので、レリックの選択が出るまで押し直す。
  await expect(async () => {
    if (!(await relicDialog.isVisible())) await page.locator('[data-start-entry="true"]').click({ force: true, timeout: 1_000 })
    await expect(relicDialog).toBeVisible({ timeout: 1_500 })
  }).toPass({ timeout: 20_000 })
  await relicDialog.locator('button[aria-pressed]').first().click()
  await relicDialog.getByRole('button', { name: '決定' }).click()
  await page.locator('[data-selectable="true"]').first().click({ force: true })
  await expect(page.locator('.battle-screen')).toBeVisible()

  const ready = page.getByRole('button', { name: 'READY' })
  const reward = page.getByRole('dialog', { name: '報酬' })
  const playable = page.locator('.hand > .card.is-playable:not(.is-playing-hidden):not(.is-leaving)')
  const tactical = page.getByRole('button', { name: /^戦技：業招き/ })
  /** 操作できるようになるか、戦闘が終わるまで待つ。終わったら true。 */
  const settle = async () => {
    await expect(async () => {
      expect(await reward.isVisible() || await ready.isEnabled()).toBe(true)
    }).toPass({ timeout: 30_000 })
    return await reward.isVisible()
  }

  let usedTactical = 0
  let sawSeverance = false
  let sawCurseAura = false
  let finished = false
  for (let turn = 0; turn < 30 && !finished; turn++) {
    finished = await settle()
    for (let step = 0; step < 14 && !finished; step++) {
      if (await tactical.isEnabled().catch(() => false)) {
        await tactical.click()
        usedTactical++
        // 戦技で生まれた「断絶」は、画面中央に現れてから手札へ飛ぶ。
        if (usedTactical === 1) {
          const spawn = page.locator('.card-spawn-sprite[data-card-spawn="curse_severance"]')
          await expect(spawn.first()).toBeAttached({ timeout: 8000 })
          await page.waitForTimeout(350)
          await page.screenshot({ path: 'test-results/cain-card-spawn.png' })
          await expect(spawn).toHaveCount(0, { timeout: 8000 })
        }
        await page.waitForTimeout(250)
        finished = await settle()
        if (!sawSeverance && await page.locator('.hand .card__name', { hasText: '断絶' }).count() > 0) {
          sawSeverance = true
          await page.screenshot({ path: 'test-results/cain-severance-in-hand.png' })
        }
        continue
      }
      if (await playable.count() === 0) break
      // 手札に「断絶」があれば先に使う: 使って喪失（除外）された時にコンボゲージが 1 減り、紫と黒の呪いが体に掛かる（2026-12-08〜。前は現在コンボを 0 に戻した）。
      const severance = playable.filter({ has: page.locator('.card__name', { hasText: '断絶' }) })
      if (!sawCurseAura && await severance.count() > 0) {
        await severance.first().click()
        // ゲージが 0 の時は減らないので、呪いも掛からない。掛かるまで、次の断絶でも確かめる。
        const cursed = await page.locator('.battle__side--player .slot-aura--curse')
          .waitFor({ state: 'attached', timeout: 2500 }).then(() => true, () => false)
        if (cursed) {
          sawCurseAura = true
          await page.waitForTimeout(260)
          await page.screenshot({ path: 'test-results/cain-curse-aura.png' })
        }
        finished = await settle()
        continue
      }
      await playable.first().click()
      await page.waitForTimeout(250)
      finished = await settle()
    }
    if (finished) break
    await ready.click()
    await page.waitForTimeout(400)
  }

  expect(finished, 'the battle should end within 30 turns').toBe(true)
  expect(usedTactical).toBeGreaterThan(0)
  expect(sawSeverance).toBe(true)
  expect(sawCurseAura, 'playing Severance shows the curse aura on the player').toBe(true)
  await page.screenshot({ path: 'test-results/cain-victory.png' })
  expect(pageErrors).toEqual([])
})
