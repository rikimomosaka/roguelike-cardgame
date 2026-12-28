// src/Client/src/api/feedback.ts
// 「感想を送る」（旅の途中のメニュー）の接続点。
//
// サーバーとの約束（2026-12-28 に決まった形）は、このファイルにまとめてある。名前が変わったら、ここを合わせる。
//
//   1. 使えるかの合図 … GET /catalog/party の応答に `feedbackEnabled: true`
//      （もうある問い合わせの 1 項目。無い道を叩いて 404 を出さないため）。
//   2. 送る … POST /feedback（X-Account-Id。パスワードのある ID は X-Account-Token も）
//      本文 `{ text, build, screen, room }`
//        text   … 書いた文（前後の空白を除いて 1〜FEEDBACK_MAX 字）
//        build  … 版の印（例 `12-28 a1b2c3d`。src/buildStamp.ts）
//        screen … 開いていた画面（map・battle・event・reward・merchant・rest・relic）
//        room   … ルームの旅か
//      応答は 200 `{ ok: true }`。受け取ったと出すのは、この返事が来た時だけ。
//      断る時は ProblemDetails: 400 = 中身が決まりに合わない（空・長すぎる等）、429 = 続けて送りすぎ。
//      その title を、そのまま画面に出す（api/client.ts が ApiError の文にする。5xx は中の事情を出さず「HTTP 500」）。
//      ランの ID は、旅の途中の画面は持っていない（RunSnapshotDto に無い）ので、送らない。
//      記録は、自分のサーバーの中だけに置く（外のサービスへ送らない）。
//
// 出し分け（publicPlay.ts と同じ考え）:
//   - 合図がある            → connected（書いて、送れる）
//   - 合図が無い・開発サーバー → preview（画面だけ。送るボタンは押せず、まだ送れないと書く）
//   - 合図が無い・配る版      → hidden（メニューに出さない）
import { BUILD_STAMP } from '../buildStamp'
import { publicPlay } from '../publicPlay'
import { ApiError, apiRequest } from './client'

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

/** 続けて送りすぎて、断られた（429）。少し待てば送れる。 */
export const isFeedbackTooSoon = (error: unknown): boolean => error instanceof ApiError && error.status === 429
