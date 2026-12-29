import { expect, test, type Locator, type Page } from '@playwright/test'
import { menuOf, pressNode, signUp, takeRelic, watchFailures } from './v2'

/**
 * ふだんの画面「ドットファンタジー」（v2。2026-12-24 に既定）: 1 ターン遊び、従来の画面（?ui=v1）でも同じ戦闘を続けて、また戻れる。
 * RCG_V2_SHOTS=1 を付けると、通った画面を test-results/ui-v2/ に撮る（見た目を目で確かめる用）。
 */
const wantShots = (process.env.RCG_V2_SHOTS ?? '').trim() !== ''
async function shot(page: Page, name: string) {
  if (!wantShots) return
  // 場面の切り替えや手札の動きが落ち着いてから撮る。
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `test-results/ui-v2/${name}.png` })
}

/** デッキの一覧は、どの窓でも 1 行 5 枚（6 枚目から次の行）。 */
async function expectFiveAcross(window: Locator) {
  const cards = window.locator('.kv-shelf > *')
  await expect(cards.first()).toBeVisible()
  const rows = await cards.evaluateAll(all => {
    const counts = new Map<number, number>()
    for (const card of all as HTMLElement[]) counts.set(card.offsetTop, (counts.get(card.offsetTop) ?? 0) + 1)
    return [...counts.values()]
  })
  expect(rows.slice(0, -1).every(count => count === 5), `行ごとの枚数 ${rows.join('・')}`).toBe(true)
  expect(rows[0]).toBe(5)
}

test('a first visit opens the pixel-fantasy UI, and the same battle goes on in the old UI and back', async ({ page }) => {
  test.setTimeout(180_000)
  const failures = watchFailures(page)

  // 何も付けずに開くと、新しい画面。従来の画面への入口は、画面の中には無い。
  await signUp(page, 'ui-v2')
  const menu = menuOf(page)
  const ui = page.locator('html')
  await expect(page.getByText('従来')).toHaveCount(0)
  await shot(page, '02-hub')
  await menu.getByRole('button', { name: /^新しい旅/ }).click()
  await expect(page.getByRole('button', { name: 'ゲームを開始する' })).toBeEnabled({ timeout: 15_000 })
  await shot(page, '03-select')
  await page.getByRole('button', { name: /初期デッキ/ }).click()
  await expectFiveAcross(page.getByRole('dialog', { name: /初期デッキ/ }))
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'ゲームを開始する' }).click()

  // 地図: 出発点でレリックを選び、次のマスへ進む。
  const legacy = process.env.Run__FirstActPattern === 'legacy'
  const world = page.locator('.kv-world')
  await expect(world).toHaveAttribute('data-place', legacy ? 'act1' : 'shrine_approach', { timeout: 20_000 })
  await shot(page, '04-map')
  await pressNode(page, 'here')
  await shot(page, '05-relic')
  await takeRelic(page)
  await pressNode(page, 'next')

  // 戦闘: 手札の 1 枚目を使い、READY で次のターンへ。
  const battle = page.locator('.kv-battle')
  const hand = page.locator('.kv-hand__slot')
  await expect(battle).toHaveAttribute('data-turn', 'mine', { timeout: 30_000 })
  await expect(world).toHaveAttribute('data-place', legacy ? 'field1' : 'shrine_path')
  await expect.poll(() => hand.count()).toBeGreaterThan(0)
  await shot(page, '06-battle')
  // 枚数では見ない（「見切り」のように、使うと 1 枚引くカードがある）。
  const played = await hand.first().getAttribute('data-instance-id')
  await page.keyboard.press('1')
  await expect(page.locator(`.kv-hand__slot[data-instance-id="${played}"]`)).toHaveCount(0, { timeout: 15_000 })
  await page.getByRole('button', { name: 'READY' }).click()
  await expect(page.getByLabel('ターン 2')).toBeVisible({ timeout: 30_000 })
  await expect(battle).toHaveAttribute('data-turn', 'mine', { timeout: 30_000 })
  await shot(page, '07-turn2')

  // 前のターンに起きた事を、元からたどれる。見ている間は、キーを押しても何も起こらない。
  const commands: string[] = []
  page.on('request', request => {
    if (request.method() !== 'GET' && request.url().includes('/battle')) commands.push(request.url())
  })
  // 入口は、エナジーと山札の間の「LOG」（行動の記録）の窓の見出し。右上の「前のターン」「行動の記録」「ターン」は無くした。
  await expect(page.locator('.kv-turnbar, .kv-turnmark, .kv-head__heart')).toHaveCount(0)
  const logButton = page.getByRole('button', { name: 'LOG（行動の記録）', exact: true })
  const boxOf = async (selector: string) => (await page.locator(selector).first().boundingBox())!
  const [energyBox, logBox, drawBox] = [await boxOf('.kv-energy'), await boxOf('.kv-logbtn'), await boxOf('.kv-pile[data-pile="draw"]')]
  expect(energyBox.y + energyBox.height).toBeLessThanOrEqual(logBox.y + 1)
  expect(logBox.y + logBox.height).toBeLessThanOrEqual(drawBox.y + 1)
  // 上の帯の真ん中に「TURN 2」。
  const stageBox = await boxOf('.kv-stage')
  const turnBox = await boxOf('.kv-head__turn')
  expect(Math.abs(turnBox.x + turnBox.width / 2 - (stageBox.x + stageBox.width / 2))).toBeLessThan(3)
  await logButton.click()
  const log = page.getByRole('dialog', { name: '行動の記録' })
  await expect(log.getByRole('heading', { name: 'ターン1' })).toBeVisible()
  await expect(log.getByRole('heading', { name: 'ターン2' })).toBeVisible()
  await shot(page, '07-log')
  await log.getByRole('button', { name: '前のターン', exact: true }).click()
  const record = page.getByRole('dialog', { name: 'ターン1に起きた事' })
  await expect(record.locator('.kv-rec__plate').first()).toBeVisible()
  await record.locator('.kv-rec__plate').first().click()
  await expect(page.locator('.kv-actor[data-kv-lit]')).toHaveCount(1)
  await shot(page, '07-record')
  await page.keyboard.press('1')
  await page.keyboard.press('e')
  await page.keyboard.press('Escape')
  await expect(record).toHaveCount(0)
  await expect(page.locator('[data-kv-lit]')).toHaveCount(0)
  expect(commands).toEqual([])
  await expect(battle).toHaveAttribute('data-turn', 'mine')

  // 戦いの途中でも、今いる場所を地図で見られる。戻ると、戦場はそのまま続く。
  await page.getByRole('button', { name: '地図（第1層）' }).click()
  await expect(page.locator('.kv-node[aria-current="location"]')).toBeVisible()
  await shot(page, '08-map-peek')
  await page.getByRole('button', { name: '戦いに戻る' }).click()
  await expect(page.locator('.kv-map')).toHaveCount(0)
  await expect(battle).toHaveAttribute('data-turn', 'mine')

  // 従来の画面（?ui=v1。比べる・戻すための、URL だけの入口）で開いても、同じ戦闘の続きになる。
  await page.goto('/?ui=v1')
  await expect(ui).toHaveAttribute('data-ui', 'v1')
  await expect(page.getByLabel('進行中のラン')).toBeVisible({ timeout: 20_000 })
  await shot(page, '09-v1-menu')
  await page.getByRole('button', { name: 'つづきから' }).click()
  await expect(page.locator('.battle-state-ribbon__turn')).toHaveText('TURN 2', { timeout: 30_000 })
  await expect(page.locator('.battle')).toHaveCSS('background-image', legacy ? /battle_forest\.png/ : /shrine_path\.png/)

  // ?ui=v1 の間は、読み直しても従来の画面。その設定からは、新しい画面へ戻れる。
  await page.reload()
  await expect(ui).toHaveAttribute('data-ui', 'v1')
  await page.getByRole('button', { name: '設定' }).click()
  await page.getByRole('group', { name: '画面のデザイン' }).getByRole('button', { name: /^ドットファンタジー/ }).click()
  await expect(ui).toHaveAttribute('data-ui', 'v2')
  expect(new URL(page.url()).search).toBe('')
  await menu.getByRole('button', { name: /^続きから/ }).click({ timeout: 20_000 })
  await expect(battle).toHaveAttribute('data-turn', 'mine', { timeout: 30_000 })
  await expect(page.getByLabel('ターン 2')).toBeVisible()

  // 横持ちのスマホの大きさ: 舞台を縮めて収め、端の物にフォーカスが移っても画面ごとずれない（スクロールできる所が無い）。
  await page.setViewportSize({ width: 844, height: 390 })
  await expect.poll(() => page.locator('.kv-stage').evaluate(stage => Math.round(stage.getBoundingClientRect().height))).toBe(390)
  const slid = await page.evaluate(() => [document.documentElement, document.body, document.getElementById('root')!].map(element => {
    element.scrollTop = 80
    return element.scrollTop
  }))
  expect(slid).toEqual([0, 0, 0])

  expect(failures).toEqual([])
})

/**
 * 進行中の旅に、カードの報酬の場面をかぶせる（戦闘に勝つ所からやると長いので、報酬の画面だけを確かめる）。
 * 受け取る命令は、数えるだけで通す。サーバーの中身は変えない。
 */
async function mockCardReward(page: Page, cards: readonly string[]): Promise<string[]> {
  const claims: string[] = []
  await page.route('**/api/v1/runs/current/reward/**', async route => {
    const request = route.request()
    claims.push(`${request.method()} ${new URL(request.url()).pathname} ${request.postData() ?? ''}`)
    await route.fulfill({ status: 204 })
  })
  await page.route('**/api/v1/runs/current', async route => {
    if (route.request().method() !== 'GET') return await route.fallback()
    const response = await route.fetch()
    const snapshot = await response.json() as {
      run: { visitedNodeIds: number[] } & Record<string, unknown>
      map: { nodes: { id: number; kind: string }[] }
    }
    const node = snapshot.map.nodes.find(({ kind }) => kind === 'Enemy')!
    Object.assign(snapshot.run, {
      currentNodeId: node.id,
      visitedNodeIds: [...snapshot.run.visitedNodeIds, node.id],
      activeActStartRelicChoice: null,
      activeReward: {
        gold: 0, goldClaimed: true, potionId: null, potionClaimed: true, relicId: null, relicClaimed: true,
        cardChoices: cards, cardStatus: claims.length > 0 ? 'Claimed' : 'Pending',
        isBossReward: false, rerollUsed: false, rerollAvailable: false, summonCardId: null, summonCardClaimed: true,
      },
    })
    await route.fulfill({ response, json: snapshot })
  })
  return claims
}

test('a card pack is opened by hand, and nothing is taken until one card is confirmed', async ({ page }) => {
  test.setTimeout(120_000)
  const failures = watchFailures(page)
  await signUp(page, 'ui-v2-pack')
  const menu = menuOf(page)
  await menu.getByRole('button', { name: /^新しい旅/ }).click()
  await page.getByRole('button', { name: 'ゲームを開始する' }).click({ timeout: 15_000 })
  await expect(page.locator('.kv-map')).toBeVisible({ timeout: 20_000 })

  const cards = ['striker_basic_finishing_slash', 'striker_rare_composure', 'striker_legend_peerless', 'striker_epic_battle_breath']
  const claims = await mockCardReward(page, cards)
  await page.reload()
  await menu.getByRole('button', { name: /^続きから/ }).click({ timeout: 20_000 })
  const fan = page.locator('.kv-reward__fan')
  await expect(fan).toHaveAttribute('data-stage', 'sealed', { timeout: 20_000 })
  await shot(page, '10-pack')

  const boxOf = async (target: Locator) => {
    const box = await target.boundingBox()
    if (!box) throw new Error('見えない')
    return box
  }
  const middle = async (target: Locator) => {
    const { x, y, width, height } = await boxOf(target)
    return [x + width / 2, y + height / 2] as const
  }

  // 少し引いて離しただけでは、開かずに元へ戻る。端から端まで引くと開いて、裏向きに配られる。
  const pull = async (part: number) => {
    const { x, y, width } = await boxOf(page.getByRole('button', { name: 'カードパックを開ける' }))
    await page.mouse.move(x + 6, y + 30)
    await page.mouse.down()
    await page.mouse.move(x + 6 + (width - 12) * part, y + 30, { steps: 8 })
    await page.waitForTimeout(350)
    await page.mouse.up()
  }
  await pull(0.15)
  await page.waitForTimeout(300)
  await expect(fan).toHaveAttribute('data-stage', 'sealed')
  await pull(1)
  await expect(fan).toHaveAttribute('data-stage', 'backs')
  const slots = page.locator('.kv-deal')
  const turned = page.locator('.kv-deal[data-face="face"]')
  await expect(slots).toHaveCount(cards.length)
  await expect(turned).toHaveCount(0)
  await shot(page, '11-backs')

  // なぞると、通った札がめくれる。最後の 1 枚を続けて何度も押しても、その札を選んだことにはならない。
  await page.mouse.move(...await middle(slots.nth(0)))
  await page.mouse.down()
  await page.mouse.move(...await middle(slots.nth(1)), { steps: 10 })
  await page.mouse.up()
  await expect(turned).toHaveCount(2)
  await page.mouse.click(...await middle(slots.nth(2)))
  await expect(turned).toHaveCount(3)
  await page.mouse.click(...await middle(slots.nth(3)), { clickCount: 4 })
  await expect(fan).toHaveAttribute('data-stage', 'open')
  const chosen = page.locator('.kv-deal .kv-pick[aria-pressed="true"]')
  const take = page.getByRole('button', { name: 'デッキに加える' })
  await expect(take).toBeDisabled()
  await expect(chosen).toHaveCount(0)
  await shot(page, '12-faces')

  // 地図へ戻って開き直しても、めくった札は裏へ戻らない。ここまで、受け取る命令は 1 つも送っていない。
  await page.getByRole('button', { name: '地図に戻る' }).click()
  const here = page.locator('.kv-node[data-state="here"]')
  await expect(here).toBeVisible()
  await here.click({ force: true })
  await expect(fan).toHaveAttribute('data-stage', 'open')
  await expect(turned).toHaveCount(cards.length)
  expect(claims).toEqual([])

  // 1 枚を選んで、受け取る。続けて押しても、送るのは 1 回だけ。
  await slots.nth(1).locator('.kv-pick').click()
  await expect(chosen).toHaveCount(1)
  await take.dblclick()
  await expect(page.locator('.kv-reward')).toHaveCount(0)
  expect(claims).toEqual([`POST /api/v1/runs/current/reward/card {"cardId":"${cards[1]}"}`])
  expect(failures).toEqual([])
})

test('lines drawn on the map stay through the battle, and the road walked is played back at the end', async ({ page }) => {
  test.setTimeout(150_000)
  const failures = watchFailures(page)
  await signUp(page, 'ui-v2-pen')
  const menu = menuOf(page)
  await menu.getByRole('button', { name: /^新しい旅/ }).click()
  await page.getByRole('button', { name: 'ゲームを開始する' }).click({ timeout: 15_000 })
  await pressNode(page, 'here')
  await takeRelic(page)
  const next = page.locator('.kv-node[data-state="next"]:not([aria-disabled])').first()
  await expect(next).toBeVisible({ timeout: 15_000 })

  // ペンで、次のマスの上から線を引く。マスは押されず、旅は動かない。
  const moves: string[] = []
  page.on('request', request => { if (request.method() === 'POST') moves.push(new URL(request.url()).pathname) })
  const ink = page.locator('.kv-map__ink')
  const pen = page.getByRole('button', { name: 'ペン', exact: true })
  const draw = async (button: 'left' | 'right') => {
    const box = (await page.locator('.kv-node[data-state="next"], .kv-node[data-state="here"]').first().boundingBox())!
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down({ button })
    await page.mouse.move(x + 60, y - 90, { steps: 12 })
    await page.mouse.up({ button })
  }
  await pen.click()
  await expect(pen).toHaveAttribute('aria-pressed', 'true')
  await draw('left')
  await expect(ink).toHaveAttribute('data-lines', '1')
  await shot(page, '13-pen')
  await pen.click()
  await page.waitForTimeout(500)
  expect(moves).toEqual([])

  // 戦いの中で開く地図にも同じ線があり、そこでも（右ボタンのまま）書き足せる。
  await next.click({ force: true })
  const battle = page.locator('.kv-battle')
  await expect(battle).toHaveAttribute('data-turn', 'mine', { timeout: 30_000 })
  await page.getByRole('button', { name: '地図（第1層）' }).click()
  await expect(ink).toHaveAttribute('data-lines', '1')
  await draw('right')
  await expect(ink).toHaveAttribute('data-lines', '2')
  await page.getByRole('button', { name: '線をひとつ戻す' }).click()
  await expect(ink).toHaveAttribute('data-lines', '1')
  await page.getByRole('button', { name: '戦いに戻る' }).click()
  await expect(page.locator('.kv-map')).toHaveCount(0)

  // 旅をあきらめると、歩いた 2 マスが順に灯る。待たずに、いつでもメニューへ戻れる。
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^旅をあきらめる/ }).click()
  await page.getByRole('button', { name: 'あきらめる', exact: true }).click()
  const road = page.locator('.kv-journey__node')
  const lit = page.locator('.kv-journey__node[data-lit]')
  await expect(road).toHaveCount(2, { timeout: 15_000 })
  await expect(lit).toHaveCount(0)
  await expect(lit).toHaveCount(2, { timeout: 15_000 })
  await expect(page.getByText('持ち帰ったサモンカード')).toHaveCount(0)
  await shot(page, '14-result')
  await page.getByRole('button', { name: 'メニューへ戻る' }).click()

  // 図鑑の旅の記録では、好きな時にたどり直せる。
  await menu.getByRole('button', { name: /^図鑑/ }).click({ timeout: 15_000 })
  await page.getByRole('tab', { name: /^旅の記録/ }).click()
  await page.locator('.kv-pastrun').first().click()
  await expect(lit).toHaveCount(2)
  await page.getByRole('button', { name: '歩いた道をたどる' }).click()
  await expect(lit).toHaveCount(0)
  await expect(lit).toHaveCount(1, { timeout: 10_000 })
  await page.getByRole('button', { name: '止める' }).click()
  await expect(lit).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'もう一度たどる' })).toBeVisible()
  await page.getByRole('button', { name: '図鑑に戻る' }).click()
  await expect(page.getByRole('tab', { name: /^旅の記録/ })).toBeVisible()
  expect(failures).toEqual([])
})
