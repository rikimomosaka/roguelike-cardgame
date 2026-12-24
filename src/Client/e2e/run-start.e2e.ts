import { expect, test } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'

test('account creation unlocks the first route after choosing an act-start relic', async ({ page }) => {
  await page.goto('/?ui=v1')

  await createAccountAndOpenMenu(page, 'e2e')

  await expect(page.getByRole('button', { name: 'はじめから' })).toBeVisible()
  await page.getByRole('button', { name: 'はじめから' }).click()

  await expect(page.getByRole('heading', { name: 'キャラクター選択' })).toBeVisible()
  // キャラの枠そのものが選択ボタン（押すと選択、もう一度で解除）。
  await page.getByRole('button', { name: '残光剣士セラを選択', exact: true }).click()
  await page.getByRole('button', { name: 'このキャラクターで開始' }).click()

  const startNode = page.locator('[data-start-entry="true"]')
  await expect(startNode).toHaveCount(1)
  await expect(page.locator('[data-selectable="true"]')).toHaveCount(0)
  // The current-location marker intentionally pulses, so the node never
  // becomes geometrically stable even though it is the intended entry action.
  await startNode.click({ force: true })

  const relicDialog = page.getByRole('dialog', { name: 'レリックを選ぶ' })
  await expect(relicDialog).toBeVisible()
  const relicChoice = relicDialog.locator('button[aria-pressed]').first()
  await relicChoice.click()
  await expect(relicChoice).toHaveAttribute('aria-pressed', 'true')
  await relicDialog.getByRole('button', { name: '決定' }).click()

  await expect(relicDialog).toBeHidden()
  const currentNode = page.locator('[aria-current="location"][data-visited="true"]')
  await expect(currentNode).toHaveCount(1)
  await expect(currentNode.locator('.map-screen__current-marker')).toHaveText('現在地')
  await expect.poll(async () => page.locator('[data-selectable="true"]').count()).toBeGreaterThan(0)

  const nextNode = page.locator('[data-selectable="true"]').first()
  const [currentVisual, nextVisual] = await Promise.all([
    currentNode.evaluate((element) => {
      const nodeRect = element.getBoundingClientRect()
      const marker = element.querySelector<HTMLElement>('.map-screen__current-marker')
      if (!marker) throw new Error('current-location marker was not rendered')
      const markerRect = marker.getBoundingClientRect()
      const computed = getComputedStyle(element)
      return {
        animationName: computed.animationName,
        borderColor: computed.borderColor,
        markerRight: markerRect.right,
        nodeLeft: nodeRect.left,
        markerCenterY: markerRect.top + markerRect.height / 2,
        nodeCenterY: nodeRect.top + nodeRect.height / 2,
      }
    }),
    nextNode.evaluate((element) => {
      const computed = getComputedStyle(element)
      return {
        animationName: computed.animationName,
        borderColor: computed.borderColor,
        hasCurrentMarker: element.querySelector('.map-screen__current-marker') !== null,
      }
    }),
  ])

  expect(currentVisual.animationName).toContain('map-current-arrive')
  // 金縁のマップでは、縦に連なる次のマスと重ならないよう現在地の左にタグを置く。
  expect(currentVisual.markerRight).toBeLessThan(currentVisual.nodeLeft)
  expect(currentVisual.markerCenterY).toBeCloseTo(currentVisual.nodeCenterY, 0)
  expect(nextVisual.animationName).toContain('map-next-pulse')
  expect(nextVisual.hasCurrentMarker).toBe(false)
  expect(currentVisual.borderColor).not.toBe(nextVisual.borderColor)
  await expect(page.getByLabel(/レリック \(1個\)/)).toBeVisible()

  // マップのデッキ: 能力値を参照する数は「5(自身のA)」のように、今の数と括弧で出す（2026-12-08〜）。
  await page.getByLabel(/^デッキ \([0-9]+枚\)/).click()
  const deck = page.getByRole('dialog', { name: '現在のデッキ' })
  await expect(deck.locator('.card-desc').filter({ hasText: /^敵単体に[0-9]+\(自身のA\)アタック。$/ }).first()).toBeVisible()
  await expect(deck.locator('.card-desc').filter({ hasText: /^自身に[0-9]+\(自身のD\)ブロック。$/ }).first()).toBeVisible()
  // 枚数が少ない時: 行の間を空けず、窓はカードの分だけの高さにする（2026-12-08〜）。
  const deckLayout = await deck.evaluate((element) => {
    const tops = [...element.querySelectorAll<HTMLElement>('.topbar__deck-item .card')].map(item => item.getBoundingClientRect())
    const firstRow = tops[0]
    const secondRow = tops.find(rect => rect.top > firstRow.top + 1)
    const list = element.querySelector<HTMLElement>('.topbar__deck-list')!.getBoundingClientRect()
    return {
      rowGap: secondRow ? secondRow.top - firstRow.bottom : 0,
      spaceBelowCards: list.bottom - Math.max(...tops.map(rect => rect.bottom)),
    }
  })
  expect(deckLayout.rowGap).toBeLessThan(16)
  expect(deckLayout.spaceBelowCards).toBeLessThan(24)
  if (process.env.RCG_SHOT) await page.screenshot({ path: process.env.RCG_SHOT })
})
