import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'

// サモンカードのドロップ演出: 誰が落としたか → レアリティ → コスト → 追加効果（上から）の順に決まり、
// 出そろってから入手するか見送るかを選ぶ。運がよい結果ほど派手に出る。

async function mountFixture(page: Page, cardId: string) {
  await page.evaluate(async id => {
    const load = (path: string) => import(path)
    const fixture = await load('/e2e/summon-reveal.fixture.tsx')
    await fixture.mountSummonRevealFixture(id)
  }, cardId)
  await expect(page.locator('html')).toHaveAttribute('data-summon-reveal-ready', cardId)
}

type RevealMoment = { settled: number; flying: number; applied: string | null }

/**
 * 演出の途中の一瞬（行が決まって、結果がカードへ飛んでいる間）を、画面の中で記録しておく。
 * その一瞬は数百ミリ秒しか無く、テスト側から見に行くと、重い時に通り過ぎてしまう（全部を続けて流した時に落ちていた）。
 */
async function recordRevealMoments(page: Page) {
  await page.evaluate(() => {
    const log: RevealMoment[] = []
    ;(window as unknown as { __revealMoments: RevealMoment[] }).__revealMoments = log
    const snap = () => {
      const card = document.querySelector('[data-testid="summon-reveal-card"]')
      if (!card) return
      log.push({
        settled: document.querySelectorAll('[data-testid="summon-reveal-row"][data-state="settled"]').length,
        flying: document.querySelectorAll('.summon-reveal__fly').length,
        applied: card.getAttribute('data-applied'),
      })
    }
    new MutationObserver(snap).observe(document.documentElement, {
      subtree: true, childList: true, attributes: true, attributeFilter: ['data-applied', 'data-state'],
    })
  })
}

const revealMoments = (page: Page) =>
  page.evaluate(() => (window as unknown as { __revealMoments: RevealMoment[] }).__revealMoments)

const settledKinds = (page: Page) => page.locator('[data-testid="summon-reveal-row"][data-state="settled"]')
  .evaluateAll(rows => rows.map(row => (row as HTMLElement).dataset.kind))

test('the drop is decided one item at a time, and the choice comes only at the end', async ({ page }) => {
  await page.goto('/?ui=v1')
  await createAccountAndOpenMenu(page, 'reveal-e2e')
  await recordRevealMoments(page)
  await mountFixture(page, 'summon.slime_king.r4.c2.hf.own_strength_1+own_draw_1')
  const dialog = page.getByRole('dialog', { name: 'サモンカード' })
  await expect(dialog).toBeVisible()

  // 最初はカードの枠と、数字の無いコストの台だけ。絵・名前・文も、入手のボタンも無い。
  const card = dialog.getByTestId('summon-reveal-card')
  await expect(card.locator('.card')).toBeVisible()
  await expect(card.locator('.card-owner-art')).toHaveCount(0)
  await expect(card.locator('.card__name')).toHaveText('')
  await expect(card.locator('.card__cost-n')).toHaveText('')
  await expect(card.locator('.card__desc')).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: '入手する' })).toHaveCount(0)
  await page.screenshot({ path: 'test-results/summon-reveal-0-sealed.png' })

  const order = ['source', 'rarity', 'cost', 'bonus', 'bonus']
  for (let i = 0; i < order.length; i++) {
    // 画面を撮るのに時間が掛かることがあるので、順は「ここまで決まった」で見る（先に進んでいてもよい）。
    await expect.poll(async () => (await settledKinds(page)).slice(0, i + 1), { timeout: 9000 }).toEqual(order.slice(0, i + 1))
    if (i === 0) {
      // 行が決まった直後は、結果がカードへ飛んでいる（まだカードに入っていない）。画面の中で取った記録で見る。
      await expect.poll(async () => (await revealMoments(page))
        .some(moment => moment.settled === 1 && moment.flying === 1 && moment.applied === '0')).toBe(true)
      await page.waitForTimeout(300)
      await page.screenshot({ path: 'test-results/summon-reveal-1-source-fly.png' })
      // カードに入ると、その部分が光る。
      await expect(dialog.getByTestId('summon-reveal-card')).toHaveAttribute('data-applied', '1')
      await expect(dialog.getByTestId('summon-reveal-card')).toHaveAttribute('data-flash', 'source')
      // 落とした敵で入るのは、絵・白い名前・文の 1 行目（背景・名前の色・コストはまだ）。
      await expect(card.locator('.card-owner-art')).toHaveAttribute('data-owner', 'slime_king')
      await expect(card.locator('.card__desc')).toContainText('召喚')
      await expect(card.locator('.card__name')).toHaveText('キング・スライム')
      await expect(card.locator('.card')).toHaveClass(/card--rarity-c/)
      await expect(card.locator('.summon-reveal-art-bg')).toHaveCount(0)
      await expect(card.locator('.card__cost-n')).toHaveText('')
      await page.waitForTimeout(250)
      await page.screenshot({ path: 'test-results/summon-reveal-1-source-in.png' })
    }
    await page.screenshot({ path: `test-results/summon-reveal-${i + 1}-${order[i]}.png` })
    if (i < order.length - 1) await expect(dialog.getByRole('button', { name: '入手する' })).toHaveCount(0)
  }

  // 出そろうと、カードは全部入っている。決まった所を線で囲む部品は無い。
  await expect(card.locator('.card__name')).toHaveText('キング・スライム')
  await expect(card.locator('.card')).toHaveClass(/card--rarity-l/)
  await expect(card.locator('.summon-reveal-art-bg')).toHaveAttribute('data-rarity', 'l')
  await expect(card.locator('.card__cost-n')).toHaveText('2')
  await expect(dialog.locator('.summon-reveal__mark, .summon-reveal__ring, .summon-reveal__sealed')).toHaveCount(0)
  // ボス・レジェンダリーは最高の演出。カードは呼ぶ相手の絵で出る。
  await expect(dialog.locator('[data-kind="rarity"]')).toHaveAttribute('data-luck', '3')
  await expect(dialog.locator('.summon-reveal__card .card')).toBeVisible()
  // 当たりかどうかの判定は出さない（決めるのはプレイヤー）。
  await expect(dialog.getByText(/当たり/)).toHaveCount(0)
  await expect(page.locator('html')).toHaveAttribute('data-summon-reveal-done', 'true')

  // 窓・カード・項目が舞台からはみ出さない。
  const box = (await dialog.locator('.popup__panel').boundingBox())!
  const viewport = page.viewportSize()!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)

  await page.waitForTimeout(700)
  await page.screenshot({ path: 'test-results/summon-reveal-done-jackpot.png' })
  await dialog.getByRole('button', { name: '見送る' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-summon-reveal-choice', 'pass')
})

test('a plain drop stays quiet, and pressing the stage fast-forwards', async ({ page }) => {
  await page.goto('/?ui=v1')
  await createAccountAndOpenMenu(page, 'reveal-plain-e2e')
  await mountFixture(page, 'summon.jaw_worm.r1.c1.hf')
  const dialog = page.getByRole('dialog', { name: 'サモンカード' })

  // 1 項目につき 2 回（行を決める・カードに入れる）。出そろうと押す所が無くなる。
  const skip = dialog.getByRole('button', { name: '演出を進める' })
  for (let i = 0; i < 20 && await skip.count() > 0; i++) await skip.click().catch(() => {})

  await expect.poll(() => settledKinds(page)).toEqual(['source', 'rarity', 'cost', 'bonus-none'])
  await expect(dialog.locator('[data-luck="1"], [data-luck="2"], [data-luck="3"]')).toHaveCount(0)
  await page.waitForTimeout(600)
  await page.screenshot({ path: 'test-results/summon-reveal-done-plain.png' })
  await dialog.getByRole('button', { name: '入手する' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-summon-reveal-choice', 'take')
})

test('the reward row stands out before the reveal and takes the rarity colour after it', async ({ page }) => {
  await page.goto('/?ui=v1')
  await createAccountAndOpenMenu(page, 'reveal-row-e2e')
  const cardId = 'summon.jaw_worm.r3.c1.hf.own_strength_1'
  await page.evaluate(async id => {
    const load = (path: string) => import(path)
    const fixture = await load('/e2e/summon-reveal.fixture.tsx')
    await fixture.mountSummonRewardFixture(id)
  }, cardId)
  await expect(page.locator('html')).toHaveAttribute('data-summon-reward-ready', cardId)
  const reward = page.getByRole('dialog', { name: '報酬' })
  const row = reward.locator('.rw-row--summon')

  // 決まる前: サモンカード用のアイコン・「サモンカード」とだけ・レアリティの色は無い。
  await expect(row.locator('[data-icon="summon-card"]')).toBeVisible()
  await expect(row.locator('img')).toHaveCount(0)
  await expect(row).not.toHaveAttribute('data-rarity', /./)
  await expect(row.locator('.rw-tile')).toHaveText('サモンカード')
  const before = await row.locator('.rw-tile').evaluate(el => getComputedStyle(el).borderTopColor)
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'test-results/summon-reward-row-before.png' })

  // レアリティが決まる時、行からは字ではなく色の玉が飛ぶ。
  await row.locator('.rw-tile').click()
  const dialog = page.getByRole('dialog', { name: 'サモンカード' })
  const skip = dialog.getByRole('button', { name: '演出を進める' })
  await skip.click()
  await skip.click()
  await skip.click()
  const orb = dialog.locator('.summon-reveal__fly--orb')
  await expect(orb).toHaveCount(1)
  await expect(orb).toHaveAttribute('data-rarity', 'e')
  await expect(orb).toHaveText('')
  await page.screenshot({ path: 'test-results/summon-reveal-rarity-orb.png' })
  for (let i = 0; i < 20 && await skip.count() > 0; i++) await skip.click().catch(() => {})
  await dialog.getByRole('button', { name: '見送る' }).click()

  // 決まった後: 名前が付き、エピックの色になる。
  await expect(row).toHaveAttribute('data-rarity', 'e')
  await expect(row.locator('.rw-tile')).toContainText('ジョウ・ワーム')
  const after = await row.locator('.rw-tile').evaluate(el => getComputedStyle(el).borderTopColor)
  expect(after).not.toBe(before)
  expect(after).toBe('rgb(201, 149, 240)')
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'test-results/summon-reward-row-after.png' })
})

test('a fake-out shows a worse result first, then the promotion rewrites it into the real one', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/?ui=v1')
  await createAccountAndOpenMenu(page, 'reveal-promo-e2e')
  const cardId = 'summon.slime_king.r4.c2.hf.own_strength_1+own_draw_1'
  await page.evaluate(async id => {
    const load = (path: string) => import(path)
    const fixture = await load('/e2e/summon-reveal.fixture.tsx')
    await fixture.mountSummonRevealFixture(id, 'all')
  }, cardId)
  await expect(page.locator('html')).toHaveAttribute('data-summon-reveal-ready', cardId)
  const dialog = page.getByRole('dialog', { name: 'サモンカード' })
  const card = dialog.getByTestId('summon-reveal-card')
  const stage = dialog.locator('.summon-reveal')

  // まず悪い方の結果が出そろう: ボスが落とせる一番下のエピック・基本コストの 3・追加効果なし。まだ選べない。
  await expect(card).toHaveAttribute('data-applied', '4', { timeout: 40_000 })
  await expect(dialog.locator('[data-kind="rarity"]')).toHaveText(/エピック/)
  await expect(card.locator('.card')).toHaveClass(/card--rarity-e/)
  await expect(card.locator('.card__cost-n')).toHaveText('3')
  await expect(dialog.locator('[data-kind="bonus-none"]')).toHaveCount(1)
  await expect(dialog.getByRole('button', { name: '入手する' })).toHaveCount(0)
  await page.screenshot({ path: 'test-results/summon-promo-1-fake.png' })

  // 昇格の合図: カードに光が走り、レアリティの行が回り直す。
  await expect(stage).toHaveAttribute('data-promotion', 'on', { timeout: 20_000 })
  await expect(dialog.locator('.summon-reveal__promo')).toHaveCount(1)
  await expect(dialog.locator('[data-kind="rarity"]')).toHaveAttribute('data-state', 'rolling')
  await page.waitForTimeout(350)
  await page.screenshot({ path: 'test-results/summon-promo-2-cue.png' })

  // 本当の結果に書き換わる: レジェンダリー・コスト 2・追加効果 2 つ。
  await expect(card).toHaveAttribute('data-applied', '5', { timeout: 20_000 })
  await expect(card.locator('.card')).toHaveClass(/card--rarity-l/)
  await page.screenshot({ path: 'test-results/summon-promo-3-rarity.png' })
  await expect(card).toHaveAttribute('data-applied', '6', { timeout: 20_000 })
  await expect(card.locator('.card__cost-n')).toHaveText('2')
  await page.screenshot({ path: 'test-results/summon-promo-4-cost.png' })
  await expect(page.locator('html')).toHaveAttribute('data-summon-reveal-done', 'true', { timeout: 40_000 })
  await expect(dialog.locator('[data-kind="bonus"]')).toHaveCount(2)
  await expect(dialog.locator('[data-kind="bonus-none"]')).toHaveCount(0)
  await expect(stage).not.toHaveAttribute('data-promotion', 'on')
  await expect(dialog.getByRole('button', { name: '入手する' })).toBeEnabled()
  await page.waitForTimeout(600)
  await page.screenshot({ path: 'test-results/summon-promo-5-done.png' })
})
