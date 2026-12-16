import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import {
  chooseStartRelics,
  expectClean,
  reopenSeat,
  startRoomRun as openRoomRun,
  type Seat,
} from './room'

/**
 * ルームのラン（番号で集まる協力プレイ）を、2 つのブラウザ（別々のアカウント）で通す。
 * ロビー → 各自のレリック → 行き先の票 → 1 人 1 キャラの戦闘 → 各自の報酬、ゲストの切断と復帰、ホストの不在。
 * E2E 用のサーバーは、切断の猶予 2 秒・ホスト不在の猶予 6 秒にしてある（playwright.config.ts）。
 */

test.setTimeout(300_000)
// 押せないボタンを待ち続けて全体の時間切れになる前に、どの操作で止まったかを出す。
test.use({ actionTimeout: 20_000 })

/** ルームを作って開始し、各自が最初のレリックを選ぶところまで。 */
async function startRoomRun(browser: Browser, tag: string): Promise<{ host: Seat; guest: Seat; code: string }> {
  const room = await openRoomRun(browser, tag)
  await chooseStartRelics(room.host, room.guest)
  return room
}

test('the map: face pins, lines drawn for each other, and a look at a teammate', async ({ browser }) => {
  const { host, guest } = await startRoomRun(browser, 'draw')

  // ---- メンバーは左に縦に並ぶ（ACT・FLOOR の札の下） ----
  for (const seat of [host, guest]) {
    const bar = seat.page.locator('.room-members')
    await expect(bar.locator('.room-member')).toHaveCount(2)
    const boxes = await bar.locator('.room-member').evaluateAll(els => els.map(el => el.getBoundingClientRect()))
    // 行の大きさは、名前の長さによらず同じ。
    expect(Math.abs(boxes[1].width - boxes[0].width)).toBeLessThan(0.5)
    expect(Math.abs(boxes[1].height - boxes[0].height)).toBeLessThan(0.5)
    expect(boxes[1].top).toBeGreaterThan(boxes[0].bottom - 1)
    expect(Math.abs(boxes[1].left - boxes[0].left)).toBeLessThan(2)
    const badge = await seat.page.locator('.map-screen__act-badge').boundingBox()
    expect(boxes[0].top).toBeGreaterThan(badge!.y + badge!.height - 1)
  }

  // ---- ピン: ホストが地図を押すと、ゲストの画面に、ホストのキャラの顔と名前が出る ----
  const stageBox = (await host.page.locator('.map-screen__stage').boundingBox())!
  const at = (fx: number, fy: number) => ({ x: stageBox.x + stageBox.width * fx, y: stageBox.y + stageBox.height * fy })
  await host.page.mouse.click(at(0.7, 0.8).x, at(0.7, 0.8).y)
  const pin = guest.page.getByTestId('tap-pin-player:0')
  await expect(pin).toBeVisible()
  await expect(pin).toContainText(host.accountId)
  await expect(pin.locator('img')).toHaveJSProperty('complete', true)
  expect(await pin.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)

  // ---- 線: 右ボタンを押したまま動かすと、自分にも相手にも出る ----
  const drag = async (page: Page, button: 'left' | 'right', from: [number, number], to: [number, number]) => {
    await page.mouse.move(at(...from).x, at(...from).y)
    await page.mouse.down({ button })
    await page.mouse.move(at((from[0] + to[0]) / 2, (from[1] + to[1]) / 2).x, at(0, (from[1] + to[1]) / 2).y, { steps: 4 })
    await page.mouse.move(at(...to).x, at(...to).y, { steps: 4 })
    await page.mouse.up({ button })
  }
  await drag(host.page, 'right', [0.55, 0.55], [0.8, 0.7])
  await expect(host.page.locator('.map-drawings polyline[data-member="player:0"]')).toHaveCount(1)
  await expect(guest.page.locator('.map-drawings polyline[data-member="player:0"]')).toHaveCount(1)
  // ゲストはペンを入れて、左ボタンで引く。色は席ごとに違う。
  await guest.page.getByRole('button', { name: 'ペン' }).click()
  await drag(guest.page, 'left', [0.6, 0.75], [0.85, 0.6])
  await drag(guest.page, 'left', [0.6, 0.85], [0.85, 0.8])
  await guest.page.getByRole('button', { name: 'ペン' }).click()
  const guestLines = host.page.locator('.map-drawings polyline[data-member="player:1"]')
  await expect(guestLines).toHaveCount(2)
  expect(await guestLines.first().getAttribute('stroke'))
    .not.toBe(await host.page.locator('.map-drawings polyline[data-member="player:0"]').getAttribute('stroke'))
  await host.page.screenshot({ path: 'test-results/room-draw-host.png' })
  await guest.page.screenshot({ path: 'test-results/room-draw-guest.png' })

  // ひとつ戻る → 全て削除（自分の線だけ）。
  await guest.page.getByRole('button', { name: '線をひとつ戻す' }).click()
  await expect(guestLines).toHaveCount(1)
  await guest.page.getByRole('button', { name: '自分の線を全て削除' }).click()
  await expect(guestLines).toHaveCount(0)
  await expect(host.page.locator('.map-drawings polyline')).toHaveCount(1)
  await expect(guest.page.getByRole('button', { name: '線をひとつ戻す' })).toBeDisabled()

  // ---- 味方の様子: 左の一覧を押すと、デッキ・レリック・ポーションが見られる ----
  await guest.page.locator('.room-members').getByRole('button', { name: new RegExp(host.accountId) }).click()
  const info = guest.page.getByRole('dialog', { name: new RegExp(host.accountId) })
  await expect(info).toBeVisible()
  await expect(info.getByRole('list', { name: /^デッキ/ }).locator('.card').first()).toBeVisible()
  await expect(info.getByRole('list', { name: /^レリック/ }).getByRole('listitem')).toHaveCount(1)
  await guest.page.screenshot({ path: 'test-results/room-member-info.png' })
  await info.getByRole('button', { name: '閉じる' }).click()
  await expect(info).toBeHidden()

  // ---- 行き先の票は、押し直して外せる・別のマスへ替えられる ----
  const nodes = host.page.locator('[data-selectable="true"]')
  const firstLabel = await nodes.nth(0).getAttribute('aria-label')
  const secondLabel = await nodes.nth(1).getAttribute('aria-label')
  const votesOn = (page: Page, label: string | null) => page.locator(`[aria-label="${label}"] .map-screen__votes`)
  await nodes.nth(0).click({ force: true })
  await expect(votesOn(guest.page, firstLabel)).toHaveCount(1)
  await expect(votesOn(host.page, firstLabel)).toHaveCount(1)
  // 票の印は、キャラの顔。
  await expect(votesOn(host.page, firstLabel).locator('img')).toHaveCount(1)
  await host.page.locator(`[aria-label="${firstLabel}"]`).click({ force: true })
  await expect(votesOn(host.page, firstLabel)).toHaveCount(0)
  await expect(votesOn(guest.page, firstLabel)).toHaveCount(0)
  await host.page.locator(`[aria-label="${firstLabel}"]`).click({ force: true })
  await expect(votesOn(guest.page, firstLabel)).toHaveCount(1)
  await host.page.locator(`[aria-label="${secondLabel}"]`).click({ force: true })
  await expect(votesOn(guest.page, secondLabel)).toHaveCount(1)
  await expect(votesOn(guest.page, firstLabel)).toHaveCount(0)
  // マスを押したので、ピンがマスに重なっている: 重なった所だけ半透明にする（自分のピンも出る）。
  for (const page of [host.page, guest.page]) {
    const onNode = page.getByTestId('tap-pin-player:0')
    await expect(onNode).toHaveAttribute('data-overlapping', '')
    expect(await onNode.evaluate(el => getComputedStyle(el).maskImage)).toContain('radial-gradient')
  }
  await host.page.screenshot({ path: 'test-results/room-pin-on-node.png' })
  await host.page.locator(`[aria-label="${secondLabel}"]`).click({ force: true })
  await expect(votesOn(guest.page, secondLabel)).toHaveCount(0)
  // 何も無い所のピンは、そのまま。
  await host.page.mouse.click(at(0.5, 0.9).x, at(0.5, 0.9).y)
  await expect(guest.page.getByTestId('tap-pin-player:0')).not.toHaveAttribute('data-overlapping', '')

  // ---- 入り直しても、残っている線が出る ----
  expectClean(host, guest)
  await guest.context.close()
  const back = await reopenSeat(browser, guest)
  await back.page.getByRole('button', { name: 'ルームに戻る' }).click()
  await expect(back.page.locator('.map-drawings polyline[data-member="player:0"]')).toHaveCount(1, { timeout: 20_000 })

  expectClean(host, back)
  await host.context.close()
  await back.context.close()
})

test('two accounts: lobby, relics, a destination vote, a battle with one hero each, and rewards', async ({ browser }) => {
  const { host, guest } = await startRoomRun(browser, 'room')
  await host.page.screenshot({ path: 'test-results/room-map-host.png' })

  // 後で、戦闘の画面の一覧・窓と比べる（同じ位置・同じ大きさで出す）。
  const rowBoxes = (page: Page) => page.locator('.room-members .room-member')
    .evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height] }))
  const infoBox = async (page: Page) => {
    await page.locator('.room-members').getByRole('button', { name: new RegExp(`^${host.accountId}（`) }).click()
    const dialog = page.getByRole('dialog', { name: new RegExp(host.accountId) })
    await expect(dialog.getByRole('list', { name: /^デッキ/ }).locator('.card').first()).toBeVisible()
    // 出る時の動きが終わってから測る。
    await page.waitForTimeout(600)
    const box = await dialog.evaluate(el => {
      const r = (el.querySelector('.popup__panel') ?? el).getBoundingClientRect()
      return [r.left, r.top, r.width, r.height]
    })
    await dialog.getByRole('button', { name: '閉じる' }).click()
    await expect(dialog).toBeHidden()
    return box
  }
  const near = (actual: number[], expected: number[]) =>
    actual.forEach((value, i) => expect(Math.abs(value - expected[i]), `${actual} vs ${expected}`).toBeLessThan(1.5))
  const mapRows = await rowBoxes(guest.page)
  const mapInfo = await infoBox(guest.page)

  // ---- 行き先の票: ホストだけ押しても進まない。ゲストも同じマスを押すと進む ----
  const hostNode = host.page.locator('[data-selectable="true"]').first()
  await expect(hostNode).toBeVisible()
  const nodeLabel = await hostNode.getAttribute('aria-label')
  await hostNode.click({ force: true })
  await expect(guest.page.locator('.map-screen__votes')).toBeVisible()
  await expect(guest.page.locator('.map-screen__votes')).toHaveAttribute('aria-label', `票: ${host.accountId}`)
  await expect(host.page.locator('.map-screen__room-status')).toContainText(`${guest.accountId} を待っています`)
  await expect(host.page.locator('.battle-screen')).toHaveCount(0)
  await guest.page.screenshot({ path: 'test-results/room-vote-guest.png' })
  await guest.page.locator(`[data-selectable="true"][aria-label="${nodeLabel}"]`).click({ force: true })

  // ---- 戦闘: 1 人 1 キャラ ----
  for (const seat of [host, guest]) {
    await expect(seat.page.locator('.battle-screen')).toBeVisible({ timeout: 20_000 })
    await expect(seat.page.getByRole('button', { name: 'READY', exact: true })).toBeEnabled({ timeout: 30_000 })
    await expect(seat.page.locator('.battle__side--player .battle__slot[data-occupied="1"]')).toHaveCount(2)
    // 帯は表示だけ。「全員 READY」は無く、AUTO は自分のキャラにだけ出る。
    const strip = seat.page.locator('.room-members')
    await expect(strip.getByRole('button', { name: /を操作する/ })).toHaveCount(0)
    await expect(strip.getByRole('button', { name: '全員 READY' })).toHaveCount(0)
    await expect(strip.getByRole('button', { name: /AUTO で進める/ })).toHaveCount(1)
    // 自分の行は顔の枠で見分ける（「あなた」の字・HP は出さない）。
    await expect(strip.locator('.room-member.is-self')).toHaveCount(1)
    await expect(strip.getByText('あなた')).toHaveCount(0)
    // 参加者は左に縦に並ぶ。ほかの人の「行動」は、ここから見る。
    const rows = await strip.locator('.room-member').evaluateAll(els => els.map(el => el.getBoundingClientRect()))
    expect(rows).toHaveLength(2)
    expect(rows[1].top).toBeGreaterThan(rows[0].bottom - 1)
    await expect(strip.getByRole('button', { name: /の行動を見る/ })).toHaveCount(1)
    await expect(seat.page.locator('.battle__side--player .status-replay-button')).toHaveCount(0)
    await expect(strip.getByRole('button', { name: /AUTO で進める/ })).toHaveText('AUTO')
  }
  // ---- 一覧と「様子を見る」窓は、マップの時と同じ位置・同じ大きさ ----
  const battleRows = await rowBoxes(guest.page)
  expect(battleRows).toHaveLength(mapRows.length)
  battleRows.forEach((box, i) => near(box, mapRows[i]))
  near(await infoBox(guest.page), mapInfo)
  // ---- 「行動」は、もう一度押すと戻る ----
  const actions = guest.page.locator('.room-members').getByRole('button', { name: /の行動を見る/ })
  await actions.click()
  await expect(actions).toHaveAttribute('aria-pressed', 'true')
  await expect(guest.page.locator('.battle-replay-close')).toBeVisible()
  await actions.click()
  await expect(actions).toHaveAttribute('aria-pressed', 'false')
  await expect(guest.page.locator('.battle-replay-close')).toHaveCount(0)
  // ---- 対象を選んでも、READY・AUTO・「行動」は止まらない（点滅しない） ----
  const flicker = await guest.page.evaluate(async () => {
    // ボタンが止まる（disabled）・「行動」や READY の表示が消える／出る、を数える。
    const changes: string[] = []
    const watchedNode = (node: Node) => node instanceof HTMLElement
      && /status-replay-button|status-readiness|room-member__button|end-turn/.test(String(node.className))
    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'attributes') changes.push(`disabled:${(record.target as HTMLElement).className}`)
        else [...record.addedNodes, ...record.removedNodes].filter(watchedNode)
          .forEach(node => changes.push(`node:${(node as HTMLElement).className}`))
      }
    })
    observer.observe(document.querySelector('.battle-screen')!, {
      subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'],
    })
    const targets = document.querySelectorAll<HTMLElement>('.battle__side--player .battle__slot[data-occupied="1"]')
    targets[targets.length - 1].click()
    await new Promise(resolve => setTimeout(resolve, 900))
    targets[0].click()
    await new Promise(resolve => setTimeout(resolve, 900))
    observer.disconnect()
    return { targets: targets.length, changes }
  })
  expect(flicker.targets).toBe(2)
  expect(flicker.changes).toEqual([])
  await host.page.screenshot({ path: 'test-results/room-battle-host.png' })
  // 左のメンバー一覧は、味方の表示（HP・名前・状態）・エナジー・山札・中央の操作のどれにもかからない。
  const interference = await host.page.evaluate(() => {
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
    }
    const rows = [...document.querySelectorAll('.room-members--battle .room-member')].map(rect)
    const others = [...document.querySelectorAll(
      '.battle__side--player .status-hp, .battle__side--player .status-name, .battle__side--player .status-buffs > *, '
      + '.energy, .pile--draw, .battle__combo-controls [data-combo-skill], .battle__combo, .combo-gauge, .finisher-record-button',
    )].map(el => ({ what: el.className.toString(), ...rect(el) }))
    return {
      rows: rows.length,
      clashes: others.filter(o => rows.some(row =>
        row.left < o.right && o.left < row.right && row.top < o.bottom && o.top < row.bottom)).map(o => o.what),
    }
  })
  expect(interference.rows).toBe(2)
  expect(interference.clashes).toEqual([])
  // 人数が少ない時は、それぞれの側の真ん中へ寄せて立つ（中央に詰めない）: 空いた枠 1 つにつき 53px 外へ。
  // 味方 2 人は 106px 左へ。敵は出た数による（1 体なら 159px、2 体なら 106px 右へ）。
  const spread = await host.page.evaluate(() => ({
    player: getComputedStyle(document.querySelector('.battle__side--player')!).left,
    enemy: getComputedStyle(document.querySelector('.battle__side--enemy')!).left,
    enemies: document.querySelectorAll('.battle__side--enemy > .battle__slot[data-occupied="1"]').length,
  }))
  expect(spread.enemies).toBeGreaterThan(0)
  expect(spread.player).toBe('-106px')
  expect(spread.enemy).toBe(`${(4 - spread.enemies) * 53}px`)
  // 中央の操作（コンボ表示〜プレイ履歴）は、手札のカードの下に隠れない。
  const underHand = await host.page.evaluate(() => {
    const rect = (el: Element) => el.getBoundingClientRect()
    const cards = [...document.querySelectorAll('.hand > .card')].map(rect)
    return {
      cards: cards.length,
      hidden: [...document.querySelectorAll(
        '.battle__combo-controls [data-combo-skill], .battle__combo, .combo-gauge, .finisher-record-button')]
        .filter(el => cards.some(card => {
          const r = rect(el)
          return r.left < card.right && card.left < r.right && r.top < card.bottom && card.top < r.bottom
        })).map(el => el.className.toString()),
    }
  })
  expect(underHand.cards).toBeGreaterThan(0)
  expect(underHand.hidden).toEqual([])
  // 手札は各自の物（別のキャラ）。
  const handOf = async (page: Page) => (await page.locator('.hand > .card .card__name').allInnerTexts()).join('|')
  expect(await handOf(host.page)).not.toBe(await handOf(guest.page))

  // ゲストがカードを使うと、ホストの画面で「ゲストが使ったカード」の演出が出る。
  await host.page.evaluate(() => {
    const flags = window as unknown as { __remoteCardSeen?: boolean; __remoteCardOverhead?: boolean }
    flags.__remoteCardSeen = false
    new MutationObserver(() => {
      const card = document.querySelector('[data-remote-action="card"]')
      if (!card) return
      flags.__remoteCardSeen = true
      // 画面の中央ではなく、使ったキャラの頭上（そのキャラの絵の上）に出る。
      const actor = card.getAttribute('data-overhead-actor')
      const sprite = actor ? document.querySelector(`[data-actor-id="${actor}"] .sprite`) : null
      if (sprite && card.getAttribute('data-play-stage') === 'holding') {
        const c = card.getBoundingClientRect()
        const sp = sprite.getBoundingClientRect()
        const overlapX = c.left < sp.right && c.right > sp.left
        if (overlapX && c.top < sp.top) flags.__remoteCardOverhead = true
      }
    }).observe(document.body, { childList: true, subtree: true, attributes: true })
  })
  const playable = (page: Page) => page.locator('.hand > .card.is-playable:not(.is-playing-hidden):not(.is-leaving)')
  await expect(playable(guest.page).first()).toBeVisible()
  const handBefore = await guest.page.locator('.hand > .card').count()
  await playable(guest.page).first().click()
  await expect.poll(
    () => host.page.evaluate(() => (window as unknown as { __remoteCardSeen?: boolean }).__remoteCardSeen),
    { timeout: 15_000 },
  ).toBe(true)
  await host.page.waitForTimeout(300)
  await host.page.screenshot({ path: 'test-results/room-battle-host.png' })
  await expect.poll(
    () => host.page.evaluate(() => (window as unknown as { __remoteCardOverhead?: boolean }).__remoteCardOverhead),
    { timeout: 15_000 },
  ).toBe(true)
  expect(await guest.page.locator('.hand > .card').count()).toBeLessThanOrEqual(handBefore)

  // ---- AUTO（ホスト）: CPU が使ったカードを 1 枚ずつ再生して READY。操作は手動のまま ----
  const watchPlayedCards = (page: Page) => page.evaluate(() => {
    const flags = window as unknown as { __autoCards?: string[] }
    flags.__autoCards = []
    new MutationObserver(() => {
      const name = document.querySelector('[data-remote-action="card"] .card__name')?.textContent
      if (name && flags.__autoCards!.at(-1) !== name) flags.__autoCards!.push(name)
    }).observe(document.body, { childList: true, subtree: true, characterData: true })
  })
  const playedCards = (page: Page) => page.evaluate(() => (window as unknown as { __autoCards?: string[] }).__autoCards ?? [])
  // ゲストが自分で使ったカードの演出が終わってから（終わる前だと、ゲストの画面はホストの 1 枚目を自分の演出の後に流す）。
  await expect(guest.page.getByRole('button', { name: 'READY', exact: true })).toBeEnabled({ timeout: 15_000 })
  // ホストの画面に出ている「ゲストが使ったカード」の演出も消えてから（残っていると、AUTO の 1 枚目として数えてしまう）。
  await expect(host.page.locator('[data-remote-action="card"]')).toHaveCount(0, { timeout: 15_000 })
  await expect(host.page.getByRole('button', { name: 'READY', exact: true })).toBeEnabled({ timeout: 15_000 })
  await watchPlayedCards(host.page)
  await watchPlayedCards(guest.page)
  const hostMembers = host.page.locator('.room-members')
  const hostHandBefore = await host.page.locator('.hand > .card').count()
  await hostMembers.getByRole('button', { name: /AUTO で進める/ }).click()
  // 終わると READY。AUTO は自動で外れる（CPU の印が残らず、ボタンも押した状態でない）。
  // READY は頭上に出る（一覧には出さない）。
  await expect(host.page.locator('.battle__side--player .status-readiness.is-ready')).toHaveCount(1, { timeout: 60_000 })
  await expect(hostMembers.locator('.room-member.is-cpu')).toHaveCount(0)
  await expect(hostMembers.getByRole('button', { name: /AUTO で進める/ })).toHaveAttribute('aria-pressed', 'false')
  expect(await host.page.locator('.hand > .card').count()).toBeLessThan(hostHandBefore)
  // 自分の画面でも、ほかの人の画面でも、使ったカードが順に流れる。
  const hostSaw = await playedCards(host.page)
  expect(hostSaw.length).toBeGreaterThan(0)
  await expect.poll(() => playedCards(guest.page), { timeout: 30_000 }).toEqual(hostSaw)
  await expect(guest.page.locator('.room-members .room-member.is-cpu')).toHaveCount(0, { timeout: 15_000 })
  await expect(host.page.locator('.battle-state-ribbon__turn')).toHaveText('TURN 1')
  // READY は自分で外せる（表示は「UNDO」）。外すと、そのまま自分で続けられる。
  const hostUnready = host.page.getByRole('button', { name: 'READY 解除', exact: true })
  await expect(hostUnready).toHaveText('UNDO')
  // READY でほかの人を待っている間は、そのことが出る（操作できない間は「待機中」）。操作できるゲストには出ない。
  await expect(host.page.locator('.battle-wait')).toContainText('WAITING')
  await expect(host.page.locator('.battle-wait')).toContainText('For other players')
  await expect(guest.page.locator('.battle-wait')).toHaveCount(0)
  await host.page.screenshot({ path: 'test-results/room-battle-auto.png' })
  await hostUnready.click()
  await expect(host.page.getByRole('button', { name: 'READY', exact: true })).toBeEnabled({ timeout: 15_000 })
  await expect(host.page.locator('.battle__side--player .status-readiness.is-ready')).toHaveCount(0)
  await expect(host.page.locator('.battle-wait')).toHaveCount(0)

  // ゲストが READY にすると、ホストの帯に READY が出る。ホストも READY でターンが進む。
  const confirm = (page: Page) => page.getByRole('button', { name: '確定', exact: true })
  const candidates = (page: Page) =>
    page.locator('.ccm-hand__card.is-candidate:not(.is-selected), .ccm-list__row.is-candidate:not(.is-selected)')
  const readyOf = (page: Page) => page.getByRole('button', { name: 'READY', exact: true })
  const quick = { timeout: 2000 }
  const usable = async (button: ReturnType<typeof readyOf>) =>
    await button.isVisible().catch(() => false) && await button.isEnabled({ timeout: 300 }).catch(() => false)
  // カードの選択が開いていたら片付けてから READY を押す。
  const pressReady = async (page: Page) => {
    await expect(async () => {
      if (await confirm(page).isVisible().catch(() => false)) {
        if (await usable(confirm(page))) await confirm(page).click(quick)
        else await candidates(page).first().click(quick)
      }
      await readyOf(page).click(quick)
    }).toPass({ timeout: 20_000 })
  }
  await pressReady(guest.page)
  await expect(host.page.locator('.battle__side--player .status-readiness.is-ready')).toHaveCount(1, { timeout: 15_000 })
  await expect(host.page.locator('.battle-state-ribbon__turn')).toHaveText('TURN 1')
  await pressReady(host.page)
  // ターンの解決を流している間は操作できないので、「待機中」が出る（流し終わると消える）。
  await expect(guest.page.locator('.battle-wait')).toContainText('Resolving turn', { timeout: 15_000 })
  await guest.page.screenshot({ path: 'test-results/room-battle-wait.png' })
  for (const seat of [host, guest]) {
    await expect(seat.page.locator('.battle-state-ribbon__turn')).toHaveText('TURN 2', { timeout: 30_000 })
    await expect(seat.page.locator('.battle-wait')).toHaveCount(0, { timeout: 30_000 })
  }

  // ---- ほかの人のカードを流している間も、自分の操作は止まらない（押すと再生を打ち切って、すぐ通る） ----
  for (const seat of [host, guest]) await expect(readyOf(seat.page)).toBeEnabled({ timeout: 30_000 })
  await expect(playable(guest.page).first()).toBeVisible()
  const guestHandBefore = await guest.page.locator('.hand > .card').count()
  // ゲストの画面: ホストのカードが流れ始めたら、その場で手札のカードを押し、自分のカードが動き出すまでの時間を測る。
  await guest.page.evaluate(() => {
    const flags = window as unknown as { __yield?: { clickedAt: number; startedAfterMs: number | null; waitShown: boolean } }
    const observer = new MutationObserver(() => {
      if (!flags.__yield) {
        if (!document.querySelector('[data-remote-action="card"]')) return
        const card = document.querySelector<HTMLElement>('.hand > .card.is-playable:not(.is-playing-hidden):not(.is-leaving)')
        if (!card) return
        flags.__yield = { clickedAt: performance.now(), startedAfterMs: null, waitShown: !!document.querySelector('.battle-wait') }
        card.click()
        return
      }
      if (flags.__yield.startedAfterMs === null && document.querySelector('.playing-card:not(.replay-playing-card)')) {
        flags.__yield.startedAfterMs = performance.now() - flags.__yield.clickedAt
        observer.disconnect()
      }
    })
    observer.observe(document.body, { childList: true, subtree: true, attributes: true })
  })
  await hostMembers.getByRole('button', { name: /AUTO で進める/ }).click()
  const yielded = () => guest.page.evaluate(() =>
    (window as unknown as { __yield?: { startedAfterMs: number | null; waitShown: boolean } }).__yield ?? null)
  await expect.poll(async () => (await yielded())?.startedAfterMs ?? null, { timeout: 30_000 }).not.toBeNull()
  const yieldResult = (await yielded())!
  // 1 枚の再生は 0.66 秒以上掛かる。流し終わるのを待たずに、自分のカードが動き出している。
  expect(yieldResult.startedAfterMs!).toBeLessThan(500)
  // ほかの人のカードを流しているだけの間は「待機中」を出さない（操作できるので）。
  expect(yieldResult.waitShown).toBe(false)

  // 決着まで: 各自が使えるカードを左から使って READY。
  const reward = (page: Page) => page.getByRole('dialog', { name: '報酬' })
  const result = (page: Page) => page.locator('[role="dialog"][aria-label="Run Result"]')
  const over = async (page: Page) =>
    await reward(page).isVisible().catch(() => false) || await result(page).isVisible().catch(() => false)
  // 押したカードは使われている（その前にホストのカードで決着した時は、手札ごと無くなる）。
  await expect.poll(
    async () => await over(guest.page) || await guest.page.locator('.hand > .card').count() < guestHandBefore,
    { timeout: 30_000 },
  ).toBe(true)
  for (let step = 0; step < 600; step++) {
    if (await over(host.page) && await over(guest.page)) break
    for (const seat of [host, guest]) {
      const page = seat.page
      if (await over(page)) continue
      if (await confirm(page).isVisible().catch(() => false)) {
        if (await usable(confirm(page))) await confirm(page).click(quick).catch(() => {})
        else await candidates(page).first().click(quick).catch(() => {})
      } else if (await usable(readyOf(page))) {
        if (await playable(page).count() > 0) await playable(page).first().click(quick).catch(() => {})
        else await readyOf(page).click(quick).catch(() => {})
      }
    }
    await host.page.waitForTimeout(150)
  }

  // ---- 報酬: 各自の物が各自に出る ----
  for (const seat of [host, guest]) {
    await expect(reward(seat.page), `最初の戦闘に勝って報酬が出る (${seat.accountId})`).toBeVisible({ timeout: 20_000 })
  }
  await host.page.screenshot({ path: 'test-results/room-reward-host.png' })
  for (const seat of [host, guest]) {
    await reward(seat.page).locator('button', { hasText: /^閉じる$/ }).last().click()
    await expect(reward(seat.page)).toBeHidden()
    await expect(seat.page.locator('[data-selectable="true"]').first()).toBeVisible()
  }

  expectClean(host, guest)
  await host.context.close()
  await guest.context.close()
})

test('a guest who drops is played by the CPU and can come back', async ({ browser }) => {
  const { host, guest } = await startRoomRun(browser, 'drop')
  const hostBar = host.page.locator('.room-members')

  // ゲストの画面を閉じる → 猶予の後、ホストの帯でゲストが CPU になる。
  await guest.context.close()
  await expect(hostBar.locator('.room-member__tag--cpu')).toHaveCount(1, { timeout: 20_000 })
  await host.page.screenshot({ path: 'test-results/room-guest-cpu.png' })

  // ホストだけで進める（CPU の人の票は待たない）。
  await host.page.locator('[data-selectable="true"]').first().click({ force: true })
  await expect(host.page.locator('.battle-screen')).toBeVisible({ timeout: 20_000 })
  const hostReady = host.page.getByRole('button', { name: 'READY', exact: true })
  await expect(hostReady).toBeEnabled({ timeout: 30_000 })
  await expect(host.page.locator('.room-members .room-member.is-cpu')).toHaveCount(1)

  // ゲストが同じアカウントで開き直す →「ルームに戻る」→ 自分の席で続きから。
  const back = await reopenSeat(browser, guest)
  await back.page.getByRole('button', { name: 'ルームに戻る' }).click()
  await expect(back.page.locator('.battle-screen')).toBeVisible({ timeout: 20_000 })
  const backStrip = back.page.locator('.room-members')
  await expect(backStrip.locator('.room-member.is-self')).toBeVisible()
  await back.page.screenshot({ path: 'test-results/room-guest-back.png' })

  // 戻った人の操作は次のターンから（見張りが気付くと、一覧に「NEXT · MANUAL」が出る）。
  // ホストが READY にするとターンが進み、ゲストが自分で READY を押せる。
  const returningGuest = hostBar.locator('.room-member.is-cpu .room-member__tag--pending')
  await expect(returningGuest).toBeVisible({ timeout: 20_000 })
  await expect(returningGuest).toHaveText('NEXT · MANUAL')
  await hostReady.click()
  await expect(back.page.locator('.battle-state-ribbon__turn')).toHaveText('TURN 2', { timeout: 30_000 })
  const backReady = back.page.getByRole('button', { name: 'READY', exact: true })
  await expect(backReady).toBeEnabled({ timeout: 30_000 })
  await expect(host.page.locator('.room-members .room-member.is-cpu')).toHaveCount(0, { timeout: 15_000 })
  await backReady.click()
  await expect(host.page.locator('.battle__side--player .status-readiness.is-ready')).toHaveCount(1, { timeout: 15_000 })

  expectClean(host, back)
  await host.context.close()
  await back.context.close()
})

test('the run ends for everyone when the host stays away', async ({ browser }) => {
  const { host, guest, code } = await startRoomRun(browser, 'away')

  // ホストの画面を閉じる → ゲストに残り時間が出る。
  await host.context.close()
  await expect(guest.page.locator('.map-screen__room-status')).toContainText('ホストの接続を待っています', { timeout: 20_000 })
  await guest.page.screenshot({ path: 'test-results/room-host-away.png' })

  // 猶予の後、ゲストはメニュー（か結果画面）へ移る。
  const menuNotice = guest.page.getByText('ホストが戻らなかったため、ランを終了しました。')
  const result = guest.page.locator('[role="dialog"][aria-label="Run Result"]')
  await expect(menuNotice.or(result)).toBeVisible({ timeout: 30_000 })
  if (await result.isVisible().catch(() => false)) {
    await result.getByRole('button').last().click()
  }

  // お知らせを閉じる。番号は使えなくなる。
  const notice = guest.page.getByRole('dialog', { name: 'お知らせ' })
  if (await notice.isVisible().catch(() => false)) await notice.getByRole('button', { name: '閉じる' }).click()
  await guest.page.getByRole('button', { name: 'マルチ' }).click()
  const joinDialog = guest.page.getByRole('dialog', { name: 'マルチプレイ' })
  await joinDialog.getByLabel('ルーム番号').fill(code)
  await joinDialog.getByRole('button', { name: '入る' }).click()
  await expect(joinDialog.getByRole('alert')).toBeVisible()

  expectClean(guest)
  await guest.context.close()
})
