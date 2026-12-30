// src/Client/src/api/feedback.ts
// 「感想を送る」（旅の途中のメニュー・旅の結果・メインメニュー）と、画面が落ちた時の 1 行の知らせ（crashReport.ts）の接続点。
//
// サーバーとの約束（2026-12-28 に決まった形。2026-12-30 に kind と画面 result・menu を足した）は、このファイルにまとめてある。名前が変わったら、ここを合わせる。
//
//   1. 使えるかの合図 … GET /catalog/party の応答に `feedbackEnabled: true`
//      （もうある問い合わせの 1 項目。無い道を叩いて 404 を出さないため）。
//   2. 送る … POST /feedback（X-Account-Id。パスワードのある ID は X-Account-Token も）
//      本文 `{ text, build, screen, room, kind? }`
//        text   … 書いた文（前後の空白を除いて 1〜FEEDBACK_MAX 字）
//        build  … 版の印（例 `12-28 a1b2c3d`。src/buildStamp.ts）
//        screen … 開いていた画面（感想は map・battle・event・reward・merchant・rest・relic・result・menu。
//                 落ちた知らせは、画面の呼び名なら何でもよい: 英小文字・数字・ハイフンの 24 字まで。分からなければ unknown）
//        room   … ルームの旅か（感想は必須。落ちた知らせは省いてよい）
//        kind   … 省略 = 人が書いた感想（note）。crash = 画面が落ちた時の自動の 1 行（URL にも `?kind=crash` を付ける。
//                 サーバーは本文を読む前に回数を数えるので、枠は URL で選ぶ。本文と URL が食い違うと断られる）。サーバーは種類ごとに別の枠で回数を数える
//                 （落ちた知らせが続いても、人の感想は断られない）。古い画面は kind を送らないので、感想として扱われる。
//      応答は 200 `{ ok: true }`。受け取ったと出すのは、この返事が来た時だけ。
//      サーバーは、中身や回数で断る時も 200 `{ ok: true }` を返す（理由も残りの回数も知らせない。断った文は残さない）。
//      本人確認の失敗などは ProblemDetails（400・401・404）。その title を、そのまま画面に出す（api/client.ts が ApiError の文にする。5xx は中の事情を出さず「HTTP 500」）。
//      旅の番号（ランの ID）は画面からは送らない。サーバーが、アカウントと一緒に記録する:
//      旅の途中・メニュー = 進行中の旅（無ければ null）、旅の結果 = いちばん新しい旅の記録（今終わった旅）。
//      記録は、自分のサーバーの中だけに置く（外のサービスへ送らない）。読むのは tools/feedback-summary.mjs。
//
// 出し分け（publicPlay.ts と同じ考え）:
//   - 合図がある            → connected（書いて、送れる）
//   - 合図が無い・開発サーバー → preview（画面だけ。送るボタンは押せず、まだ送れないと書く）
//   - 合図が無い・配る版      → hidden（メニューに出さない）
//   落ちた知らせは connected の時だけ送る。
import { BUILD_STAMP } from '../buildStamp'
import { publicPlay } from '../publicPlay'
import { ApiError, apiRequest, currentRunSlot } from './client'

export type FeedbackLink = 'connected' | 'preview' | 'hidden'

/** 1 回に送れる字数。 */
export const FEEDBACK_MAX = 1000

export async function fetchFeedbackLink(): Promise<FeedbackLink> {
  let advertised = false
  try {
    const result = await apiRequest<{ feedbackEnabled?: boolean }>('GET', '/catalog/party', {})
    advertised = result?.feedbackEnabled === true
  } catch {
    advertised = false
  }
  return advertised ? 'connected' : publicPlay() ? 'hidden' : 'preview'
}

export type FeedbackNote = { text: string; screen: string; room: boolean }

/** 感想を送る（つながっている時だけ呼ぶ）。サーバーが「受け取った」（`{ ok: true }`）と答えなければ、投げる。 */
export async function sendFeedback(accountId: string, note: FeedbackNote): Promise<void> {
  const answer = await apiRequest<{ ok?: boolean } | undefined>('POST', '/feedback', {
    accountId,
    body: { text: note.text.trim(), build: BUILD_STAMP, screen: note.screen, room: note.room },
  })
  if (answer?.ok !== true) throw new Error('サーバーが受け取ったと答えませんでした。')
}

export type CrashNote = { text: string; screen: string }

/**
 * 画面が落ちた時の 1 行を送る（crashReport.ts だけが呼ぶ）。読み込み直しの直前でも届くよう keepalive にする。
 * ルームの旅の間は room を付ける（サーバーが、その旅の番号を記録する）。
 */
export async function sendCrashReport(accountId: string, note: CrashNote): Promise<void> {
  // 回数の枠は URL の ?kind=crash で選ぶ（サーバーは本文を読む前に数える）。本文の kind と合っていないと断られる。
  await apiRequest<unknown>('POST', '/feedback?kind=crash', {
    accountId,
    body: { text: note.text, build: BUILD_STAMP, screen: note.screen, room: currentRunSlot() === 'room', kind: 'crash' },
    keepalive: true,
  })
}

/** 続けて送りすぎて、断られた（429）。少し待てば送れる。 */
export const isFeedbackTooSoon = (error: unknown): boolean => error instanceof ApiError && error.status === 429
