import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import type { Page } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'
import { presetMotionLevel } from './motion'
import { expectClean, startRoomRun } from './room'

/**
 * ランを最初から結果画面まで自動で歩く（2026-12-06）。出てきた画面に合わせて決まった操作をするだけの単純な手順で、
 * 戦闘・報酬・カード選び・イベント・休憩・商人・マップを通して「画面のエラーが出ない」「サーバーが 5xx を返さない」
 * 「どこかで進めなくなって止まらない」ことを確かめる。1 人あたり 10 分ほど掛かるので、ふだんの E2E では飛ばす。
 *
 *   RCG_WALK=all npx playwright test run-walk          （ストライカー 3 人）
 *   RCG_WALK=断絶鎌魔カイン npx playwright test run-walk  （名前で 1 人。カンマ区切りで複数）
 *   RCG_WALK=party npx playwright test run-walk        （ストライカー 3 人を 1 つのランで動かす。30 分ほど）
 *   RCG_WALK=残光剣士セラ+断絶鎌魔カイン npx playwright test run-walk  （+ でつなぐと、その人たちで 1 つのラン）
 *   RCG_WALK=room npx playwright test run-walk         （ルームのラン。2 つのブラウザ・別々のアカウントで 1 人 1 キャラ）
 *
 * 途中の画面は test-results/walk/ に残る（画面の種類ごとに最初の 2 枚と、最後の 1 枚）。
 * 手順は人より下手なので、たいてい強敵かボスで負けて終わる。負けて結果画面が出るのも「最後まで歩けた」に数える。
 */
const STRIKERS = ['残光剣士セラ', '転相拳士シオン', '断絶鎌魔カイン']
const requested = (process.env.RCG_WALK ?? '').trim()
const roomWalk = requested === 'room'
/** 歩くラン 1 つぶんのキャラ（1 人のランは 1 人、パーティは 2〜4 人）。 */
const walks: string[][] = requested === '' || roomWalk ? []
  : requested === 'all' ? STRIKERS.map(name => [name])
  : requested === 'party' ? [STRIKERS]
  : requested.split(',').map(entry => entry.split('+').map(name => name.trim()).filter(Boolean)).filter(names => names.length > 0)
const OUT = 'test-results/walk'
const SHORT = { timeout: 2500 }

async function visible(page: Page, selector: string) {
  return await page.locator(selector).first().isVisible().catch(() => false)
}

type Walker = {
  /** 今の画面に合わせて 1 回動く。'acted' = 何か押した、'idle' = 押す物が無い（待ち）、'result:…' = 結果画面に着いた。 */
  step: () => Promise<string>
  log: string[]
  lastKind: () => string
}

/**
 * 1 つの画面を歩く手順。roomSeatName を渡すと、ルームのランの歩き方になる
 * （マップは票: 票が入っているマスに合わせ、自分の票が入っていたら待つ。イベントは選んだら待つ）。
 */
function createWalker(page: Page, tag: string, roomSeatName: string | null = null): Walker {
  const seen: Record<string, number> = {}
  const log: string[] = []
  let lastKind = ''
  /** 画面の種類が変わった時に、記録して 1 枚撮る（種類ごとに 2 枚まで）。 */
  const mark = async (kind: string) => {
    if (kind === lastKind) return
    lastKind = kind
    log.push(kind)
    seen[kind] = (seen[kind] ?? 0) + 1
    if (seen[kind] > 2) return
    await page.waitForTimeout(350)
    await page.screenshot({ path: `${OUT}/${tag}-${kind}-${seen[kind]}.png` })
  }
  let triedTiles = new Set<string>()

  const step = async (): Promise<string> => {
    let acted = true
    const reward = page.getByRole('dialog', { name: '報酬' })
    const relicDialog = page.getByRole('dialog', { name: 'レリックを選ぶ' })
    if (await visible(page, '[role="dialog"][aria-label="Run Result"]')) {
      await mark('result')
      return `result:${await page.locator('.rr').getAttribute('data-outcome')}`
    } else if (await visible(page, '.summon-reveal')) {
      // サモンカードの演出: 早送りし、出そろったら入手する。
      await mark('summon-reveal')
      const skip = page.getByRole('button', { name: '演出を進める' })
      if (await skip.isVisible().catch(() => false)) await skip.click(SHORT).catch(() => {})
      else await page.getByRole('button', { name: '入手する' }).click(SHORT).catch(() => {})
    } else if (await visible(page, '.pack-panel')) {
      if (await visible(page, '.pack-danger')) await page.locator('.pack-danger').click(SHORT)
      else await page.locator('.pack-panel').getByRole('button', { name: '閉じる', exact: true }).click(SHORT)
    } else if (await visible(page, '.rw-picker__card[aria-pressed="true"]')) {
      await page.getByRole('button', { name: 'デッキへ' }).click(SHORT)
    } else if (await visible(page, '.rw-picker__card')) {
      // カード報酬: 左の 1 枚を取る。
      await mark('card-pick')
      await page.locator('.rw-picker__card').first().click(SHORT).catch(() => {})
    } else if (await reward.isVisible().catch(() => false)) {
      // 報酬: 受け取れるものを上から 1 回ずつ押し、押す物が無くなったら閉じる。
      await mark('reward')
      const tiles = reward.locator('.rw-tile:enabled')
      let clicked = false
      for (let i = 0; i < await tiles.count(); i++) {
        const text = (await tiles.nth(i).innerText()).trim()
        if (triedTiles.has(text)) continue
        triedTiles.add(text)
        await tiles.nth(i).click(SHORT).catch(() => {})
        clicked = true
        break
      }
      if (!clicked) {
        triedTiles = new Set()
        await reward.locator('button', { hasText: /^(閉じる|次の層へ)$/ }).last().click(SHORT).catch(() => {})
      }
    } else if (await relicDialog.isVisible().catch(() => false)) {
      await mark('relic')
      await relicDialog.locator('button[aria-pressed]').first().click(SHORT).catch(() => {})
      await relicDialog.getByRole('button', { name: '決定' }).click(SHORT).catch(() => {})
    } else if (await visible(page, '.ev-frame')) {
      // イベント: 選べる一番上の選択肢。選択肢が無くなったら閉じる。
      await mark('event')
      const choice = page.locator('.ev-choices button:enabled').first()
      const close = page.locator('.ev-close-wrap button:enabled').first()
      if (roomSeatName && await page.getByText('みんなを待っています').first().isVisible().catch(() => false)) {
        // ルーム: 自分は選んだ。全員が選ぶまで待つ。
        acted = false
      } else if (await choice.isVisible().catch(() => false)) await choice.click(SHORT).catch(() => {})
      else if (await close.isVisible().catch(() => false)) await close.click(SHORT).catch(() => {})
      else acted = false
    } else if (await visible(page, 'button[aria-label="Heal"]')) {
      // 休憩: 休息して閉じる。
      await mark('rest')
      const heal = page.locator('button[aria-label="Heal"]:enabled')
      if (await heal.count() > 0) await heal.click(SHORT).catch(() => {})
      else await page.locator('button[aria-label="Close"]:enabled').first().click(SHORT).catch(() => {})
    } else if (await visible(page, 'button[aria-label="Leave"]')) {
      // 商人: 何も買わずに立ち去る。
      await mark('merchant')
      await page.locator('button[aria-label="Leave"]').click(SHORT).catch(() => {})
    } else if (await visible(page, '.battle-screen')) {
      // 戦闘: 奥義 → 戦技 → 使えるカードを左から → READY。カードを選ぶ窓が出たら上から選んで決定。
      await mark('battle')
      const ready = page.getByRole('button', { name: 'READY', exact: true })
      // パーティ: 全員 CPU になった時（人が動かすキャラが居ない）は「進める」で進める。
      const advance = page.getByRole('button', { name: '進める', exact: true })
      const confirm = page.getByRole('button', { name: '確定', exact: true })
      if (await confirm.isVisible().catch(() => false)) {
        // カードを選ぶ窓（刻印の対象など）: まだ選んでいない候補を左から選び、枚数がそろったら確定。
        const candidates = page.locator('.ccm-hand__card.is-candidate:not(.is-selected), .ccm-list__row.is-candidate:not(.is-selected)')
        if (await confirm.isEnabled({ timeout: 300 }).catch(() => false)) await confirm.click(SHORT).catch(() => {})
        else if (await candidates.count() > 0) await candidates.first().click(SHORT).catch(() => {})
        else acted = false
      } else if (await advance.isVisible().catch(() => false)) {
        if (await advance.isEnabled({ timeout: 300 }).catch(() => false)) await advance.click(SHORT).catch(() => {})
        else acted = false
      } else if (!(await ready.isEnabled({ timeout: 300 }).catch(() => false))) {
        acted = false
      } else {
        const tactical = page.getByRole('button', { name: /^戦技：/ })
        const ultimate = page.getByRole('button', { name: /^奥義：/ })
        const playable = page.locator('.hand > .card.is-playable:not(.is-playing-hidden):not(.is-leaving)')
        if (await ultimate.isEnabled({ timeout: 300 }).catch(() => false)) await ultimate.click(SHORT).catch(() => {})
        else if (await tactical.isEnabled({ timeout: 300 }).catch(() => false)) await tactical.click(SHORT).catch(() => {})
        else if (await playable.count() > 0) await playable.first().click(SHORT).catch(() => {})
        else await ready.click(SHORT).catch(() => {})
        await page.waitForTimeout(200)
      }
    } else if (await visible(page, '[data-selectable="true"]')) {
      await mark('map')
      if (roomSeatName) {
        // ルーム: マスを押すのは票。票が入っているマスがあればそこへ合わせ、自分の票が入っていたら待つ
        // （同じマスをもう一度押すと取り消しになるため）。
        const voted = page.locator('[data-selectable="true"]:has(.map-screen__votes)').first()
        if (await voted.isVisible().catch(() => false)) {
          const voters = await voted.locator('.map-screen__votes').getAttribute('aria-label').catch(() => null)
          if (voters?.includes(roomSeatName)) acted = false
          else await voted.click({ force: true, ...SHORT }).catch(() => {})
        } else {
          await page.locator('[data-selectable="true"]').first().click({ force: true, ...SHORT }).catch(() => {})
        }
      } else {
        // マップ: 進めるマスの最初の 1 つ（マップは現在地に寄るので、画面の中にある）。
        await page.locator('[data-selectable="true"]').first().click({ force: true, ...SHORT }).catch(() => {})
      }
    } else if (await visible(page, '[data-start-entry="true"]')) {
      await mark('map-start')
      await page.locator('[data-start-entry="true"]').click({ force: true, timeout: 1500 }).catch(() => {})
    } else if (await visible(page, '.party-bar:not(.party-bar--room) .party-bar__member--todo:not(.is-viewed)')) {
      // パーティ: まだ選んでいないメンバーが残っていて進めない時は、その人に替える。
      await mark('party-switch')
      await page.locator('.party-bar:not(.party-bar--room) .party-bar__member--todo:not(.is-viewed)').first().click(SHORT).catch(() => {})
    } else {
      acted = false
    }
    return acted ? 'acted' : 'idle'
  }

  return { step, log, lastKind: () => lastKind }
}

test.skip(walks.length === 0 && !roomWalk, 'RCG_WALK を指定した時だけ走らせる（1 人 10 分ほど）')

for (const [index, members] of walks.entries()) {
  const character = members.join(' + ')
  test(`walks a whole run to the result screen: ${character}`, async ({ page }) => {
    test.setTimeout(1_500_000 * members.length)
    const tag = `walk${index + 1}`
    const pageErrors: string[] = []
    const serverErrors: string[] = []
    page.on('pageerror', error => pageErrors.push(error.message))
    page.on('response', response => {
      if (response.status() >= 500 && response.url().includes('/api/')) {
        serverErrors.push(`${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`)
      }
    })
    await presetMotionLevel(page, 'off')
    await page.goto('/?ui=v1')
    await createAccountAndOpenMenu(page, tag)
    await page.getByRole('button', { name: 'はじめから' }).click()
    await page.getByRole('tab', { name: /^ストライカー/ }).click()
    for (const member of members) {
      await page.getByRole('button', { name: `${member}を選択`, exact: true }).click()
    }
    await page.getByRole('button', {
      name: members.length > 1 ? `この ${members.length} 人で開始` : 'このキャラクターで開始',
    }).click()

    fs.mkdirSync(OUT, { recursive: true })
    const walker = createWalker(page, tag)
    let idle = 0
    let outcome = 'out of steps'
    for (let step = 0; step < 6000; step++) {
      if (pageErrors.length > 0 || serverErrors.length > 0) { outcome = 'error'; break }
      const did = await walker.step()
      if (did.startsWith('result:')) { outcome = did; break }
      if (did === 'acted') idle = 0
      else if (++idle > 100) { outcome = `stuck at ${walker.lastKind()}`; break }
      await page.waitForTimeout(did === 'acted' ? 150 : 250)
    }
    await page.screenshot({ path: `${OUT}/${tag}-end.png` })
    fs.writeFileSync(`${OUT}/${tag}-log.txt`, [character, outcome, ...walker.log].join(String.fromCharCode(10)))

    expect(pageErrors, 'no script errors on any screen').toEqual([])
    expect(serverErrors, 'the server never answers 5xx').toEqual([])
    expect(outcome, `screens visited: ${walker.log.join(' > ')}`).toMatch(/^result:/)
  })
}

if (roomWalk) {
  test('walks a whole room run to the result screen: two accounts, one hero each', async ({ browser }) => {
    test.setTimeout(3_000_000)
    const { host, guest } = await startRoomRun(browser, 'walkroom')
    fs.mkdirSync(OUT, { recursive: true })
    const seats = [
      { seat: host, walker: createWalker(host.page, 'room-host', host.accountId), outcome: '' },
      { seat: guest, walker: createWalker(guest.page, 'room-guest', guest.accountId), outcome: '' },
    ]
    // 2 人とも待ちになった回数（片方が待つのはふつう: 相手の番・相手の票）。
    let bothIdle = 0
    let failure = ''
    for (let step = 0; step < 12000 && !failure; step++) {
      if (seats.every(entry => entry.outcome)) break
      let anyActed = false
      for (const entry of seats) {
        if (entry.outcome) continue
        if (entry.seat.pageErrors.length > 0 || entry.seat.serverErrors.length > 0) { failure = 'error'; break }
        const did = await entry.walker.step()
        if (did.startsWith('result:')) entry.outcome = did
        if (did !== 'idle') anyActed = true
      }
      if (anyActed) bothIdle = 0
      else if (++bothIdle > 100) failure = `stuck at ${seats.map(entry => entry.walker.lastKind()).join(' / ')}`
      await host.page.waitForTimeout(anyActed ? 120 : 250)
    }
    for (const [index, entry] of seats.entries()) {
      const tag = index === 0 ? 'room-host' : 'room-guest'
      await entry.seat.page.screenshot({ path: `${OUT}/${tag}-end.png` })
      fs.writeFileSync(`${OUT}/${tag}-log.txt`,
        [entry.seat.accountId, entry.outcome || failure || 'out of steps', ...entry.walker.log].join(String.fromCharCode(10)))
    }

    expectClean(host, guest)
    expect(failure, seats.map(entry => entry.walker.log.join(' > ')).join(' | ')).toBe('')
    for (const entry of seats) {
      expect(entry.outcome, `screens visited (${entry.seat.accountId}): ${entry.walker.log.join(' > ')}`).toMatch(/^result:/)
    }
    await host.context.close()
    await guest.context.close()
  })
}
