import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import type { CDPSession, Page } from '@playwright/test'
import { createAccountAndOpenMenu } from './account'

/**
 * 画面ごとの通信の回数と量を数える（2026-12-12）。友達に URL で遊んでもらう時と同じ「本番ビルド + vite preview」を相手に、
 * ログイン → メインメニュー → 図鑑 → キャラクター選択 → マップ → 戦闘 と進み、タブを開き直してもう一度入る所まで測る。
 * 絵や音を軽くした・キャッシュの指定を変えた時に、前後を比べるのに使う。ふだんの E2E と CI では飛ばす。
 *
 *   RCG_NET=after npx playwright test network-usage
 *
 * RCG_NET に書いた名前で test-results/network/<名前>.json に結果を残す（表は画面にも出る）。
 * RCG_NET がある時は playwright.config.ts が、開発サーバーの代わりに本番ビルドを vite preview で出す。
 * 数えるのはブラウザが実際に送った通信（キャッシュの確認だけの 304 も 1 回）。キャッシュから出た分は別に数える。
 * 曲（audio/bgm）は流しながら少しずつ読むので、待った時間で量が変わる。絵やプログラムと分けて数える。
 */
const label = (process.env.RCG_NET ?? '').trim()
const OUT_DIR = 'test-results/network'

type Entry = {
  step: number
  url: string
  api: boolean
  status: number
  /** 中身は送られず、キャッシュの確認だけだった（サーバーの返事が 304）。 */
  revalidated: boolean
  /** 通信せずにキャッシュから出た（メモリ・ディスク）。 */
  cached: boolean
  /** 回線を流れた量（ヘッダー込み・圧縮後）。 */
  bytes: number
  finished: boolean
}

/** CDP で、ページの通信を 1 件ずつ記録する。 */
async function recordNetwork(page: Page, currentStep: () => number): Promise<{ cdp: CDPSession; collect: () => Entry[]; inFlight: () => number; lastActivity: () => number }> {
  const cdp = await page.context().newCDPSession(page)
  const entries = new Map<string, Entry>()
  const open = new Set<string>()
  const revalidatedIds = new Set<string>()
  let last = Date.now()
  await cdp.send('Network.enable')
  cdp.on('Network.requestWillBeSent', (event) => {
    if (!/^https?:/.test(event.request.url)) return
    const path = new URL(event.request.url).pathname
    // リダイレクトなどで同じ ID がもう一度来た時は上書きする（最後の 1 件を数える）。
    entries.set(event.requestId, {
      step: currentStep(), url: path, api: path.startsWith('/api/') || path.startsWith('/hubs/'),
      status: 0, revalidated: false, cached: false, bytes: 0, finished: false,
    })
    open.add(event.requestId)
    last = Date.now()
  })
  cdp.on('Network.requestServedFromCache', (event) => {
    const entry = entries.get(event.requestId)
    if (entry) entry.cached = true
  })
  cdp.on('Network.responseReceived', (event) => {
    const entry = entries.get(event.requestId)
    if (!entry) return
    entry.status = event.response.status
    if (event.response.fromDiskCache || event.response.fromPrefetchCache) entry.cached = true
    last = Date.now()
  })
  // 304 の時、responseReceived の status は手元に残っていた返事の物（200）になる。回線を流れた返事はこちらで分かる
  // （requestWillBeSent より先に届くことがあるので、ID だけ覚えておいて最後に付ける）。
  cdp.on('Network.responseReceivedExtraInfo', (event) => {
    if (event.statusCode === 304) revalidatedIds.add(event.requestId)
  })
  cdp.on('Network.dataReceived', (event) => {
    const entry = entries.get(event.requestId)
    if (entry && !entry.finished) entry.bytes += event.encodedDataLength
    last = Date.now()
  })
  cdp.on('Network.loadingFinished', (event) => {
    const entry = entries.get(event.requestId)
    if (entry) { entry.bytes = event.encodedDataLength; entry.finished = true }
    open.delete(event.requestId)
    last = Date.now()
  })
  cdp.on('Network.loadingFailed', (event) => {
    open.delete(event.requestId)
    last = Date.now()
  })
  const collect = () => {
    for (const id of revalidatedIds) {
      const entry = entries.get(id)
      if (entry) entry.revalidated = true
    }
    return [...entries.values()]
  }
  return { cdp, collect, inFlight: () => open.size, lastActivity: () => last }
}

/** 通信が落ち着くまで待つ（流れている通信が無く、1.5 秒なにも起きない。長い曲などで終わらない時は 30 秒で切り上げる）。 */
async function settle(page: Page, net: { inFlight: () => number; lastActivity: () => number }) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (net.inFlight() === 0 && Date.now() - net.lastActivity() >= 1500) return
    await page.waitForTimeout(250)
  }
}

type StepSummary = {
  name: string
  /** 絵・効果音・プログラムなど（API と曲を除く）で、実際に通信した回数。 */
  requests: number
  /** そのうち、中身は送られずキャッシュの確認だけだった回数（304）。 */
  revalidated: number
  kilobytes: number
  /** 通信せずにキャッシュから出た数。 */
  fromCache: number
  /** 曲（audio/bgm）。流しながら読むので、量は待った時間で変わる。 */
  musicRequests: number
  musicKilobytes: number
  apiRequests: number
  apiKilobytes: number
  largest: { url: string; kilobytes: number }[]
}

function summarize(names: string[], entries: Entry[]): StepSummary[] {
  const kb = (bytes: number) => Math.round(bytes / 102.4) / 10
  return names.map((name, step) => {
    const mine = entries.filter(entry => entry.step === step)
    const isMusic = (entry: Entry) => entry.url.startsWith('/audio/bgm/')
    const files = mine.filter(entry => !entry.api && !isMusic(entry))
    const sent = files.filter(entry => !entry.cached)
    const music = mine.filter(entry => isMusic(entry) && !entry.cached)
    const api = mine.filter(entry => entry.api)
    return {
      name,
      requests: sent.length,
      revalidated: sent.filter(entry => entry.revalidated || entry.status === 304).length,
      kilobytes: kb(sent.reduce((sum, entry) => sum + entry.bytes, 0)),
      fromCache: files.filter(entry => entry.cached).length,
      musicRequests: music.length,
      musicKilobytes: kb(music.reduce((sum, entry) => sum + entry.bytes, 0)),
      apiRequests: api.length,
      apiKilobytes: kb(api.reduce((sum, entry) => sum + entry.bytes, 0)),
      largest: [...sent].sort((a, b) => b.bytes - a.bytes).slice(0, 5).map(entry => ({ url: entry.url, kilobytes: kb(entry.bytes) })),
    }
  })
}

test('screens: number of requests and transferred bytes', async ({ page, context }) => {
  test.skip(label === '', 'RCG_NET=<名前> を付けた時だけ動かす（本番ビルドを相手に測る）')
  test.setTimeout(300_000)

  const names: string[] = []
  const all: Entry[] = []
  let step = -1
  const begin = (name: string) => { names.push(name); step = names.length - 1 }

  // ---- 1 回目（何も持っていない状態から） ----
  let net = await recordNetwork(page, () => step)
  begin('ログイン（最初の表示）')
  await page.goto('/?ui=v1')
  await expect(page.getByLabel('アカウント ID')).toBeVisible()
  await settle(page, net)

  begin('メインメニュー（アカウント作成 + 案内の会話）')
  await createAccountAndOpenMenu(page, 'net')
  await expect(page.getByRole('button', { name: 'はじめから' })).toBeVisible()
  await settle(page, net)

  begin('図鑑')
  await page.getByRole('button', { name: '図鑑' }).click()
  await expect(page.getByRole('tablist')).toBeVisible()
  await settle(page, net)

  begin('メインメニューへ戻る')
  await page.getByRole('button', { name: '戻る', exact: true }).click()
  await expect(page.getByRole('button', { name: 'はじめから' })).toBeVisible()
  await settle(page, net)

  begin('キャラクター選択')
  await page.getByRole('button', { name: 'はじめから' }).click()
  await expect(page.getByRole('heading', { name: 'キャラクター選択' })).toBeVisible()
  await settle(page, net)

  begin('マップ')
  await page.getByRole('button', { name: '残光剣士セラを選択', exact: true }).click()
  await page.getByRole('button', { name: 'このキャラクターで開始' }).click()
  await expect(page.locator('[data-start-entry="true"]')).toHaveCount(1)
  await settle(page, net)

  begin('戦闘')
  await page.locator('[data-start-entry="true"]').click({ force: true })
  const relicDialog = page.getByRole('dialog', { name: 'レリックを選ぶ' })
  await expect(relicDialog).toBeVisible()
  await relicDialog.locator('button[aria-pressed]').first().click()
  await relicDialog.getByRole('button', { name: '決定' }).click()
  await page.locator('[data-selectable="true"]').first().click({ force: true })
  await expect(page.locator('.battle-screen')).toBeVisible()
  await expect(page.getByRole('button', { name: 'READY' })).toBeEnabled({ timeout: 20_000 })
  await settle(page, net)
  all.push(...net.collect())

  // ---- 2 回目（タブを開き直す。ブラウザに残った絵・音がどう使われるか） ----
  await page.close()
  const again = await context.newPage()
  net = await recordNetwork(again, () => step)
  begin('開き直し: メインメニュー')
  await again.goto('/?ui=v1')
  await expect(again.getByRole('button', { name: 'つづきから' }).first()).toBeVisible()
  await settle(again, net)

  begin('開き直し: 戦闘（つづきから）')
  await again.getByRole('button', { name: 'つづきから' }).first().click()
  await expect(again.locator('.battle-screen')).toBeVisible()
  await expect(again.getByRole('button', { name: 'READY' })).toBeEnabled({ timeout: 20_000 })
  await settle(again, net)
  all.push(...net.collect())

  const summary = summarize(names, all)
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.writeFileSync(`${OUT_DIR}/${label}.json`, JSON.stringify({ label, steps: summary }, null, 2))
  console.log(`\n[network-usage] ${label}`)
  console.table(summary.map(row => ({ ...row, largest: row.largest[0]?.url ?? '' })))
  expect(summary.length).toBe(names.length)
})
