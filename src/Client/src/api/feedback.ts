// src/Client/src/api/feedback.ts
// 「感想を送る」（旅の途中のメニュー）の接続点。
//
// 【未接続】2026-12-28 の時点で、サーバーにはまだ受け口が無い。
// 画面が先に出来ているので、サーバーとつなぐ時に直す所は、このファイルだけにしてある。
// 下の名前（合図・道・項目）は、画面の側で仮に決めた物。サーバーの決めた名前が違えば、ここを合わせる。
//
//   1. 使えるかの合図 … GET /catalog/party の応答に `feedbackEnabled: true`
//      （もうある問い合わせに 1 項目を足す。無い道を叩いて 404 を出さないため）。
//   2. 送る … POST /feedback（X-Account-Id。パスワードのある ID は X-Account-Token も）
//      本文 `{ text, build, screen, room }`
//        text   … 書いた文（前後の空白を除いて 1〜FEEDBACK_MAX 字）
//        build  … 版の印（例 `12-28 a1b2c3d`。src/buildStamp.ts）
//        screen … 開いていた画面（map・battle・event・reward・merchant・rest・relic）
//        room   … ルームの旅か
//      応答は 2xx（本文は無くてよい）。断る時は 4xx・5xx と文（その文を画面に出す）。
//      ランの ID は、旅の途中の画面は持っていない（RunSnapshotDto に無い）。送り主の進行中のランから、サーバーが添える想定。
//      記録は、自分のサーバーの中だけに置く（外のサービスへ送らない）。
//
// 出し分け（publicPlay.ts と同じ考え）:
//   - 合図がある            → connected（書いて、送れる）
//   - 合図が無い・開発サーバー → preview（画面だけ。送るボタンは押せず、まだ送れないと書く）
//   - 合図が無い・配る版      → hidden（メニューに出さない）
import { BUILD_STAMP } from '../buildStamp'
import { publicPlay } from '../publicPlay'
import { apiRequest } from './client'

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

/** 感想を送る（つながっている時だけ呼ぶ）。送れなければ投げる。 */
export async function sendFeedback(accountId: string, note: FeedbackNote): Promise<void> {
  await apiRequest<unknown>('POST', '/feedback', {
    accountId,
    body: { text: note.text.trim(), build: BUILD_STAMP, screen: note.screen, room: note.room },
  })
}
