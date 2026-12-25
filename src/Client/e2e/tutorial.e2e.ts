import { expect, test, type Locator, type Page } from '@playwright/test'
import { TUTORIAL_BATTLE_ROWS, TUTORIAL_WAITS, type TutorialWait } from '../src/dialogue/scripts/tutorialBattle'

test.use({ actionTimeout: 10_000 })

// 指定時だけ、文字送りが終わった実画面を保存する。
const screenshotDir = process.env.TUTORIAL_SCREENSHOTS
async function checkPage(page: Page, name: string, text: string, expression: string) {
  await expect(page.getByTestId('dialogue-text')).toHaveText(text, { timeout: 20_000 })
  await expect(page.locator('.dlg__actor img')).toHaveAttribute('src', `/assets/dialogue/tsukasa_${expression}.webp`)
  if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/${name}.png` })
  await page.getByTestId('dialogue-layer').getByRole('button', { name: '次へ' }).click()
}

async function checkBattlePage(page: Page, name: string, id: string) {
  const row = TUTORIAL_BATTLE_ROWS.find(row => row.id === id)!
  await checkPage(page, name, row.text, row.expression)
}

// 早送りは会話ごとに解除される。会話が続く場合も、操作待ちが直結する場合も、
// 次の操作先が見えて会話の層が消えるまで待つ。SKIP は練習を終了するので使わない。
async function advanceTo(page: Page, target: Locator) {
  const dialogue = page.getByTestId('dialogue-layer')
  const fast = dialogue.getByRole('button', { name: /早送り/, pressed: false })
  await expect.poll(async () => {
    if (await fast.isVisible()) await fast.click()
    return !(await dialogue.isVisible()) && !(await page.locator('[data-storage-flight]').isVisible())
      && await target.isVisible()
  }, { message: `会話後の操作先: ${target}`, timeout: 20_000, intervals: [100, 200] }).toBe(true)
}

async function perform(page: Page, wait: TutorialWait) {
  switch (wait.kind) {
    case 'play-card':
      await page.locator(`.hand [data-card-def="${wait.cardId}"]`).first().click()
      break
    case 'ready':
      await page.getByRole('button', { name: 'READY', exact: true }).click()
      break
    case 'tactical':
    case 'ultimate':
      await page.locator(`.combo-skill-control--${wait.kind}`).getByRole('button').click()
      if (wait.kind === 'tactical') {
        await expect(page.locator('.character-skill-burst--tactical .character-skill-burst__portrait'))
          .toHaveAttribute('src', '/assets/portraits_hd/tutorial_tsukasa_pick.webp')
        if (screenshotDir) {
          await page.waitForTimeout(650) // 帯と立ち絵が入り切った時点
          await page.screenshot({ path: `${screenshotDir}/L52-cutin.png` })
        }
      }
      break
    case 'potion': {
      // 初回は廃棄領域から収納し、開き直してもその位置から使用できる。
      const openPack = page.locator('.pack-button--battle').first()
      await openPack.click()
      const pack = page.locator('.pack-panel')
      const guide = pack.getByLabel('バックパックの使い方')
      const use = pack.getByRole('button', { name: '使用', exact: true })
      await expect(guide).toContainText('消耗品を手に入れると、まず下の領域に出るよ。')
      await expect(guide).toContainText('バトル中に「手札に加える」で取り出せるの！')
      await expect(guide).toContainText('そのバトルが終わると消えちゃうんだ～。')
      await expect(guide.locator('[data-current=true]')).toContainText('緑のマス')
      await expect(use).toBeDisabled()
      if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/backpack-first-open.png` })
      await pack.getByRole('button', { name: 'ヘルスポーション', exact: true }).click()
      await pack.getByRole('button', { name: '空き 3列 1行' }).click()
      await expect(use).toBeEnabled()
      await pack.getByRole('button', { name: '閉じる', exact: true }).click()
      await openPack.click()
      const stored = pack.getByRole('button', { name: /ヘルスポーション 3列/ })
      await expect(stored).toHaveCount(2)
      if (screenshotDir) await page.screenshot({ path: `${screenshotDir}/backpack-reopened.png` })
      await stored.first().dragTo(pack.locator('.pack-tray'))
      await expect(use).toBeDisabled()
      await pack.getByRole('button', { name: 'ヘルスポーション', exact: true }).click()
      await pack.getByRole('button', { name: '空き 2列 1行' }).click()
      await expect(pack.getByRole('button', { name: 'ヘルスポーション 2列' })).toHaveCount(2)
      await expect(guide.locator('[data-current=true]')).toContainText('「使用」')
      await use.click()
      // 狙っている間は画面全体を覆う層がクリックを受けて、その位置の相手を選ぶ。
      await expect(page.getByRole('dialog', { name: 'ポーションを使う相手を選ぶ' })).toBeVisible()
      const hero = page.locator('.battle__side--player .battle__slot[data-occupied="1"]')
      await expect(hero).toBeVisible()
      const used = page.waitForResponse('**/api/v1/runs/current/battle/use-potion', { timeout: 10_000 })
      await hero.click({ force: true })
      const response = await used
      expect(response.ok()).toBe(true)
      expect(response.request().postDataJSON()).toMatchObject({ potionId: wait.potionId })
      break
    }
  }
}

async function enterBattle(page: Page) {
  const tsukasa = page.getByRole('button', { name: '歌言つかさを選択', exact: true })
  await advanceTo(page, tsukasa)
  const start = page.getByRole('button', { name: 'このキャラクターで開始' })
  await expect(start).toBeDisabled()
  await tsukasa.click()
  await expect(page.getByRole('button', { name: '歌言つかさを選択解除' })).toBeVisible()
  await start.click()

  const entry = page.locator('[data-start-entry="true"]')
  await advanceTo(page, entry)
  await expect(page.locator('[data-selectable="true"]')).toHaveCount(0)
  // マスは常に脈動するため、会話が閉じた後に位置を指定して押す。
  await entry.click({ force: true })
  const relics = page.getByRole('dialog', { name: 'レリックを選ぶ' })
  const lens = relics.getByRole('button', { name: '賢者のレンズ' })
  await advanceTo(page, lens)
  await lens.click()
  await expect(lens).toHaveAttribute('aria-pressed', 'true')
  await relics.getByRole('button', { name: '決定' }).click()
  await checkPage(page, 'L16-1', '好きな道を選んで先に進めるよ～！', 'talk')
  await checkPage(page, 'L16-2', 'でも今回は、黄色い道の先の「強敵」を押そう！', 'talk')

  const elite = page.locator('[data-selectable="true"]')
  await advanceTo(page, elite)
  await expect(relics).toBeHidden()
  await expect(elite).toHaveAccessibleName(/強敵との戦闘/)
  await elite.click({ force: true })
  await checkBattlePage(page, 'L17', '0-4')
}

async function collectRewards(page: Page) {
  const reward = page.getByRole('dialog', { name: '報酬', exact: true })
  const gold = reward.getByRole('button', { name: /300 ゴールド/ })
  await advanceTo(page, gold)
  const balance = page.locator('.topbar__gold .topbar__num')
  const bar = page.locator('.topbar')
  const packBox = (await bar.getByRole('button', { name: 'バックパック' }).boundingBox())!
  for (const selector of ['.topbar__relics', '.topbar__btn--deck']) {
    const neighbor = (await bar.locator(selector).boundingBox())!
    expect(packBox.height).toBeCloseTo(neighbor.height, 1)
    expect(packBox.y).toBeCloseTo(neighbor.y, 1)
  }
  const before = Number(await balance.innerText())
  await gold.click()
  const potion = reward.getByRole('button', { name: 'ヘルスポーション' })
  await advanceTo(page, potion)
  await expect(balance).toHaveText(String(before + 300))
  await potion.click()

  const pack = page.getByRole('dialog', { name: 'バックパック' })
  await expect(pack).toBeVisible()
  await expect(page.getByTestId('dialogue-layer')).toBeHidden()
  await pack.getByRole('button', { name: '閉じる', exact: true }).click()
  await expect(pack).toBeHidden()
  await expect(reward.getByRole('button', { name: 'カード報酬' })).toBeDisabled()
  await potion.click()
  await expect(pack).toBeVisible()
  await expect(page.getByTestId('dialogue-layer')).toBeHidden()
  await pack.getByRole('button', { name: 'ヘルスポーション', exact: true }).click()
  await pack.getByRole('button', { name: '空き 1列 1行' }).click()
  await expect(pack.getByRole('button', { name: 'ヘルスポーション 1列' })).toHaveCount(2)
  await pack.getByRole('button', { name: '閉じる', exact: true }).click()
  await expect(pack).toBeHidden()

  const cards = reward.getByRole('button', { name: 'カード報酬' })
  await advanceTo(page, cards)
  await expect(reward.locator('.rw-row--potion.is-claimed').getByRole('button', { name: 'ヘルスポーション' })).toBeDisabled()
  await cards.click()

  const picker = page.getByRole('dialog', { name: 'カードを選ぶ' })
  await advanceTo(page, picker)
  await expect(picker.locator('.rw-picker__card')).toHaveCount(4)
  const closeBox = (await picker.getByRole('button', { name: '閉じる' }).boundingBox())!
  const card = picker.getByRole('button', { name: '三段突き' })
  await card.click()
  await expect(picker.locator('.rw-picker__card')).toHaveCount(4)
  await expect(card).toHaveAttribute('aria-pressed', 'true')
  const toPack = picker.getByRole('button', { name: 'バックパックへ' })
  const toDeck = picker.getByRole('button', { name: 'デッキへ' })
  const backBox = (await picker.getByRole('button', { name: '戻る' }).boundingBox())!
  expect(backBox).toEqual(closeBox)
  expect((await toPack.boundingBox())!.x).toBeLessThan(backBox.x)
  expect((await toDeck.boundingBox())!.x).toBeGreaterThan(backBox.x)

  // 報酬カードだけを「廃棄」に残して閉じると、同じ候補から選び直せる。
  await toPack.click()
  await expect(pack.getByRole('button', { name: '三段突き' })).toBeVisible()
  await pack.getByRole('button', { name: '閉じる' }).click()
  await expect(pack).toBeHidden()
  await expect(card).toHaveAttribute('aria-pressed', 'false')
  await card.click()
  await toDeck.click()
  // 受取直後に報酬一覧が復帰し、デッキへの移動演出が終わってから次の会話が始まる。
  const arrivalDialogue = page.getByTestId('dialogue-layer')
  await expect(arrivalDialogue).toBeVisible()
  const reveal = reward.getByRole('button', { name: 'サモンカードを表示' })
  await advanceTo(page, reveal)
  await reveal.click()
  const summon = page.getByRole('dialog', { name: 'サモンカード' })
  const take = summon.getByRole('button', { name: '入手する' })
  await advanceTo(page, take)
  await expect(summon).toContainText('ホブゴブリン')
  await take.click()
  await expect(arrivalDialogue).toBeVisible()
  const close = reward.getByRole('button', { name: '閉じる', exact: true })
  await advanceTo(page, close)
  await expect(reward.locator('.rw-row.is-claimed')).toHaveCount(4)
  await close.click()

  const finish = page.getByRole('button', { name: '練習を終える' })
  await advanceTo(page, finish)
  await page.getByLabel(/^デッキ \([0-9]+枚\)/).click()
  const deck = page.getByRole('dialog', { name: '現在のデッキ' })
  await expect(deck.locator('.card__name').filter({ hasText: '三段突き' })).toBeVisible()
  await expect(deck.locator('.card__name').filter({ hasText: 'ホブゴブリン' })).toBeVisible()
  await deck.getByRole('button', { name: 'デッキを閉じる' }).click()
  await finish.click()
}

test('the tutorial can be played from the first line to the end, including the potion step', async ({ page }) => {
  test.setTimeout(150_000)
  await page.goto('/?ui=v1')
  await page.getByLabel('アカウント ID').fill(`tutorial-e2e-${Date.now()}`)
  await page.getByLabel('パスワード').fill('e2e-password')
  await page.getByRole('button', { name: 'アカウント作成' }).click()
  const dialogue = page.getByTestId('dialogue-layer')
  await dialogue.getByRole('button', { name: '次へ' }).click()
  await dialogue.getByRole('button', { name: 'やる！' }).click()
  await checkBattlePage(page, 'L03', '0-1')

  await test.step('つかさを選び、開始マスで賢者のレンズを取って強敵へ進む', () => enterBattle(page))

  const band = page.getByTestId('dialogue-band')
  const done: string[] = []
  let usedPotion = false
  for (const { id, band: instruction } of TUTORIAL_BATTLE_ROWS) {
    if (!instruction) continue
    await test.step(`${id} ${instruction}`, async () => {
      await advanceTo(page, band)
      await expect(band).toHaveText(instruction)
      const text = await band.innerText()
      const wait = TUTORIAL_WAITS[id]
      await perform(page, wait)
      if (wait.kind === 'potion') usedPotion = true
      await expect(band.filter({ hasText: instruction })).toBeHidden()
      if (id === '1-5') {
        await checkBattlePage(page, 'L38-1', '1-6')
        await checkBattlePage(page, 'L38-2', '1-6b')
      } else if (id === '2-7') {
        await checkBattlePage(page, 'L58', '2-8')
        await checkBattlePage(page, 'L59-1', '2-10a')
        await checkBattlePage(page, 'L59-2', '2-10')
      } else if (id === '2-16') {
        await checkBattlePage(page, 'L64', '2-18')
        await checkBattlePage(page, 'L65', '2-18b')
      }
      done.push(text.trim())
    })
  }
  expect(done).toHaveLength(20)
  expect(done).toEqual(TUTORIAL_BATTLE_ROWS.flatMap(row => row.band ? [row.band] : []))
  expect(usedPotion).toBe(true)

  await test.step('勝利後の報酬を順に受け取り、デッキを確認して練習を終える', () => collectRewards(page))
  const menu = page.getByRole('button', { name: /チュートリアル/ })
  await advanceTo(page, menu)

  // 途中終了でもメニューに戻れる。再読み込み後にサーバーが勝利を記録したことも確認する。
  const status = page.waitForResponse('**/api/v1/tutorial/status', { timeout: 10_000 })
  await page.reload()
  await expect(menu).toBeVisible()
  expect(await (await status).json()).toMatchObject({ offered: true, completed: true })
})
