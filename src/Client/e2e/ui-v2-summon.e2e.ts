import { expect, test, type Locator, type Page, type Request } from '@playwright/test'
import type { BattleReplayDto, BattleStateDto } from '../src/api/types'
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

/** 実際の参加者リプレイと扇の並びを照合。確認から戻っても自分の札と選択は変わらない。 */
async function watchTurn(page: Page, actor: Locator, side: 'enemy' | 'ally') {
  await actor.locator('.kv-actor__hit').click()
  const button = actor.getByRole('button', { name: /の行動確認$/ })
  await expect(button).toBeVisible()
  const ids = () => page.locator('.kv-hand__slot').evaluateAll(slots => slots.map(slot => slot.getAttribute('data-instance-id')))
  const selected = () => page.locator('.kv-actor[data-target]').evaluateAll(all => all.map(actor => actor.getAttribute('data-actor-id')))
  const original = { cards: await ids(), targets: await selected() }
  const writes: string[] = []
  const record = (request: Request) => {
    const path = new URL(request.url()).pathname
    if (path.includes('/runs/current/battle') && request.method() !== 'GET') writes.push(path)
  }
  page.on('request', record)
  const replay = page.waitForResponse(res => new URL(res.url()).pathname.endsWith('/battle/replay'))
  await button.click()
  const feed: BattleReplayDto = await (await replay).json()
  const entries = feed.entries.filter(entry => entry.viewKind === 'action' && entry.kind !== 'ready')
  const cardsOf = (state?: BattleStateDto | null) => state?.participants?.find(p => p.participantId === feed.participantId)?.hand.map(card => card.instanceId)
  const start = cardsOf(entries[0]?.stateBefore)
  expect(start?.length).toBeGreaterThan(0)
  const bar = page.locator('.kv-take')
  await expect(page.locator('.kv-battle')).toHaveAttribute('data-take', side)
  await expect(bar.getByRole('button', { name: '再生' })).toBeEnabled()
  await expect.poll(ids).toEqual(start)
  await expect(page.locator('.kv-ready, .kv-auto, .kv-head:visible, .kv-sheet')).toHaveCount(0)
  await expect(page.locator('.kv-actor__hit[aria-disabled="true"]').first()).toBeVisible()
  const cards = page.locator('.kv-hand__card')
  if (start && start.length > 1) {
    await expect.poll(async () => {
      const angles = await cards.evaluateAll(all => all.map(slot => new DOMMatrix(getComputedStyle(slot).transform).b))
      return Math.min(...angles) < 0 && Math.max(...angles) > 0
    }).toBe(true)
  }
  if (process.env.RCG_WATCH_SHOTS) await page.screenshot({ path: `${process.env.RCG_WATCH_SHOTS}/${side}.png` })
  await cards.first().hover()
  await expect(page.locator('.kv-hand__slot[data-raised]')).toHaveCount(1)
  await cards.first().click()
  // 敵と、味方にした敵の画面は、敵向けの姿。主人公の持ち物（バックパック）は出さない。
  await expect(page.locator('.kv-battle')).toHaveAttribute('data-desk', 'foe')
  await expect(page.locator('html')).toHaveAttribute('data-kv-hero', 'foe')
  await expect(page.locator('.kv-packrow')).toHaveCount(0)
  for (const key of ['1', 'q', 'w', 'e', 'a', 'm']) await page.keyboard.press(key)
  await expect.poll(ids).toEqual(start)
  await bar.getByRole('button', { name: '再生' }).click()
  await expect(bar).toContainText('再生終了', { timeout: 30_000 })
  await expect.poll(ids).toEqual(cardsOf(entries.at(-1)?.stateAfter))
  await bar.getByRole('button', { name: '最初から' }).click()
  await expect.poll(ids).toEqual(start)
  await bar.getByRole('button', { name: '解除' }).click()
  await expect(bar).toHaveCount(0)
  await expect.poll(ids).toEqual(original.cards)
  expect(await selected()).toEqual(original.targets)
  await expect(button).toBeVisible()
  page.off('request', record)
  expect(writes).toEqual([])
}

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
  await expect(page.locator('.kv-actor[data-side="Ally"] .kv-actor__check')).toHaveCount(0)
  await watchTurn(page, page.locator('.kv-actor[data-side="Enemy"]').first(), 'enemy')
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
  await watchTurn(page, page.locator(`.kv-actor[data-actor-id="${unit.id}"]`), 'ally')

  // 呼んだターンの中で、もう行動を決めている。
  await page.getByRole('button', { name: 'LOG（行動の記録）', exact: true }).click()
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
