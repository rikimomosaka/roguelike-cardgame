import { expect, test, type Page } from '@playwright/test'
import { presetMotionLevel } from './motion'
import { pressNode, signUp, takeRelic, watchFailures } from './v2'

/**
 * 「ドットファンタジー」（v2）でサモンカードを使う: 呼んだ味方は、主人公を動かさずに、その斜め後ろの高い所に立ち、呼んだターンから行動する（2026-12-24）。
 * 決まりそのものは Server.Tests の SummonBattleApiTests が、8 人までの並びは src/v2/battle/places.test.ts が確かめている。
 * テストプレイのデッキに、サモンカードが 3 枚入っている（playwright.config.ts の Playtest__Deck__N）。
 */
test.setTimeout(240_000)
test.use({ actionTimeout: 20_000 })

/** 味方の立つ所（舞台の px。景色と一緒にずれる分は入らない）。 */
const allies = (page: Page) => page.locator('.kv-actor[data-side="Ally"]').evaluateAll(all => (all as HTMLElement[]).map(({ dataset, style }) => (
  { id: dataset.actorId ?? '', x: parseFloat(style.left), ground: parseFloat(style.top) }
)))

test('a summoned ally stands behind the hero without moving anyone, and acts in the turn it arrives', async ({ page }) => {
  const failures = watchFailures(page)
  await presetMotionLevel(page, 'off')
  await signUp(page, 'ui-v2-summon')
  await page.getByRole('button', { name: 'テストプレイ' }).click()
  await pressNode(page, 'here')
  await takeRelic(page)
  await pressNode(page, 'next')

  const hand = page.locator('.kv-hand__slot')
  const summons = page.locator('.kv-hand__slot[data-card-id^="summon."]')
  const ready = page.getByRole('button', { name: 'READY', exact: true })
  const turnIs = (number: number) => page.getByLabel(`ターン ${number}`, { exact: true })
  const dealt = async () => {
    await expect(page.locator('.kv-battle')).toHaveAttribute('data-turn', 'mine', { timeout: 40_000 })
    await expect.poll(() => hand.count()).toBeGreaterThan(0)
  }
  // サモンカードを引くまで、ターンを進める。
  let turn = 1
  await dealt()
  for (; turn < 10 && await summons.count() === 0; turn++) {
    await ready.click()
    await expect(turnIs(turn + 1)).toBeVisible({ timeout: 40_000 })
    await dealt()
  }

  const before = await allies(page)
  expect(before).toHaveLength(1)
  const [hero] = before
  const at = await hand.evaluateAll(all => (all as HTMLElement[]).findIndex(({ dataset }) => dataset.cardId?.startsWith('summon.')))
  expect(at, 'サモンカードを引いた').toBeGreaterThanOrEqual(0)
  await page.keyboard.press(`${(at + 1) % 10}`)
  await expect.poll(async () => (await allies(page)).length, { timeout: 20_000 }).toBe(2)

  // 主人公は動かない。呼んだ味方は、斜め後ろ（左）の、高い所に立つ。
  const after = await allies(page)
  const unit = after.find(({ id }) => id !== hero.id)!
  expect(after.find(({ id }) => id === hero.id)).toEqual(hero)
  expect(unit.x).toBeLessThan(hero.x)
  expect(unit.ground).toBeLessThan(hero.ground)

  // 呼んだターンの中で、もう行動を決めている。
  await page.getByRole('button', { name: '行動の記録', exact: true }).click()
  const log = page.getByRole('dialog', { name: '行動の記録' })
  await log.getByRole('group', { name: 'だれの行動を見るか' }).getByRole('button').nth(1).click()
  await expect(log.locator('.kv-rec__chip').first()).toBeVisible()
  await log.getByRole('button', { name: '閉じる' }).click()

  // 呼んだ味方を待たずに、READY だけでターンが終わる（倒しきって、報酬へ進んでもよい）。
  await ready.click()
  const over = page.locator('.kv-reward, .kv-result')
  await expect(turnIs(turn + 1).or(over).first()).toBeVisible({ timeout: 40_000 })
  if (await over.count() === 0) {
    await dealt()
    expect((await allies(page)).find(({ id }) => id === hero.id)).toEqual(hero)
  }
  expect(failures).toEqual([])
})
