import { expect, test, type Page } from '@playwright/test'
import type { TutorialWait } from '../src/dialogue/scripts/tutorialBattle'
import { MAP_TASKS, REWARD_TASKS, battleSteps } from '../src/v2/lesson/lessonScript'
import { presetMotionLevel } from './motion'
import { answerTalk } from './v2'

/**
 * 「ドットファンタジー」（v2）のチュートリアルを、初めてログインした人として、声をかけられる所から最後まで通す。
 * 戦闘は本物（サーバーの上の、練習用の保存先）。操作のたびに、注目の枠が、押す物の上に出ていることも確かめる。
 * 動きは「控えめ」（「なし」ではカードパックが開いた所から始まるので、開ける案内を通らない）。
 */
test.use({ actionTimeout: 10_000 })

/** 話している間は送り、次の案内（帯）が出るまで進む。 */
async function toAsk(page: Page, band: string) {
  const talk = page.locator('.kv-talk:not([hidden])')
  await expect.poll(async () => {
    if (await talk.isVisible()) await page.keyboard.press('Enter')
    return await page.locator('.kv-band__text').textContent({ timeout: 100 }).catch(() => null)
  }, { message: `案内: ${band}`, timeout: 60_000, intervals: [100] }).toBe(band)
  await expect(page.locator('.kv-spot[data-on]')).toHaveCount(1)
}

async function obey(page: Page, wait: TutorialWait) {
  if (wait.kind === 'play-card') {
    await page.locator(`.kv-hand__slot[data-card-id="${wait.cardId}"] .kv-hand__card`).first().click()
  } else if (wait.kind === 'ready') {
    await page.locator('.kv-ready').click()
  } else if (wait.kind === 'potion') {
    // 瓶をつかんで、つかさの上で離す（バックパックは開かない）。
    const middle = async (selector: string) => {
      const box = await page.locator(selector).first().boundingBox()
      if (!box) throw new Error(`見えない: ${selector}`)
      return [box.x + box.width / 2, box.y + box.height / 2] as const
    }
    await page.mouse.move(...await middle(`.kv-vial[data-potion-id="${wait.potionId}"]`))
    await page.mouse.down()
    await page.mouse.move(...await middle('.kv-actor[data-side="Ally"] .kv-actor__hit'), { steps: 8 })
    await expect(page.locator('.kv-aimnote')).toBeVisible()
    await page.mouse.up()
  } else {
    await page.locator(`.kv-skill[data-skill="${wait.kind}"]`).click()
  }
}

test('a newcomer is offered the tutorial in the pixel-fantasy UI and can finish it', async ({ page }) => {
  test.setTimeout(300_000)
  const failures: string[] = []
  page.on('pageerror', error => failures.push(`pageerror ${error.message}`))
  page.on('response', response => { if (response.status() >= 500) failures.push(`${response.status()} ${response.url()}`) })
  await presetMotionLevel(page, 'reduced')

  await page.goto('/')
  const id = `ui-v2-lesson-${Date.now()}`
  await page.getByLabel('アカウント ID').fill(id)
  await page.getByLabel('パスワード').fill('e2e-password')
  await page.getByRole('button', { name: 'アカウントを作る' }).click()
  await answerTalk(page, 'やる！')

  // 地図: 出発点 → レリック → 強敵のマス。押せるマスは光っていて動きが止まらないので、force で押す。
  await toAsk(page, MAP_TASKS.depart.band)
  await page.locator('.kv-node[data-state="here"]').click({ force: true })
  await toAsk(page, MAP_TASKS.relic.band)
  await page.locator('.kv-stand').nth(1).click()
  await page.getByRole('button', { name: 'これを持っていく' }).click()
  await toAsk(page, MAP_TASKS.move.band)
  await page.locator('.kv-node[data-state="next"][data-kind="Elite"]').click({ force: true })

  // 戦闘: 台本の 20 の操作。違うカードは通らず、理由を言われる。
  const steps = battleSteps()
  for (const [index, step] of steps.entries()) {
    if (!step.wait) throw new Error(`待つ操作が無い: ${step.id}`)
    await toAsk(page, step.band)
    if (index === 0) {
      const cards = await page.locator('.kv-hand__slot').count()
      await page.locator('.kv-hand__slot[data-card-id="universal_basic_defense"] .kv-hand__card').first().click()
      await expect(page.locator('.kv-band__text')).toContainText('そのカードはまた今度')
      expect(await page.locator('.kv-hand__slot').count()).toBe(cards)
    }
    await obey(page, step.wait)
  }

  // 報酬: まとめて受け取り、カードパックを開けて 1 枚ずつめくり、カードを選び、サモンカードをめくる。
  await toAsk(page, REWARD_TASKS.loot.band)
  await page.getByRole('button', { name: 'まとめて受け取る' }).click()
  await toAsk(page, REWARD_TASKS.pack.band)
  await page.getByRole('button', { name: 'カードパックを開ける' }).click()
  await expect(page.locator('.kv-reward__fan')).toHaveAttribute('data-stage', 'backs')
  const backs = page.locator('.kv-deal[data-face="back"] > .kv-deal__back')
  for (let left = await backs.count(); left > 0; left--) {
    await expect(page.locator('.kv-band__text')).toHaveText(REWARD_TASKS.pack.band)
    await backs.first().click()
    await expect(backs).toHaveCount(left - 1)
  }
  await toAsk(page, REWARD_TASKS.card.band)
  await page.locator('.kv-pick').last().click()
  await page.getByRole('button', { name: 'デッキに加える' }).click()
  await toAsk(page, REWARD_TASKS.summon.band)
  await page.locator('.kv-loot[data-loot="summon"] .kv-btn').click()
  await toAsk(page, REWARD_TASKS.answer.band)
  await page.getByRole('button', { name: '手に入れる' }).click()

  // 見送られて、メニューへ（旅の間の「持ち物とメニュー」とは別の物）。サーバーにも「済み」と残る。
  const menu = page.getByRole('navigation', { name: 'メニュー', exact: true })
  await expect.poll(async () => {
    if (await page.locator('.kv-talk:not([hidden])').isVisible()) await page.keyboard.press('Enter')
    return await menu.isVisible()
  }, { message: 'メニューへ戻る', timeout: 60_000, intervals: [100] }).toBe(true)
  const status = await page.evaluate(async account => {
    const headers = { 'X-Account-Id': account, 'X-Account-Token': localStorage.getItem('rcg.accountToken') ?? '' }
    return await (await fetch('/api/v1/tutorial/status', { headers })).json() as unknown
  }, id)
  expect(status).toMatchObject({ offered: true, completed: true })
  // 練習の旅は残らない。
  await expect(menu.getByRole('button', { name: /^続きから/ })).toHaveCount(0)
  expect(failures).toEqual([])
})
