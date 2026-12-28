// src/Client/src/api/summonCarry.ts
// サモンカードの持ち込み（出発の時に、コレクションから 1 枚をデッキに入れて行く）の接続点。
//
// 【未接続】2026-12-28 の時点で、サーバーにはまだ受け口が無い（Core / Server は別の担当が作っている）。
// 画面が先に出来ているので、サーバーとつなぐ時に直す所は、このファイルだけにしてある。
// 下の名前（合図・道・項目）は、画面の側で仮に決めた物。サーバーの決めた名前が違えば、ここを合わせる。
//
//   1. 使えるかの合図 … GET /catalog/party の応答に `summonCarryEnabled: true`
//      （もうある問い合わせに 1 項目を足す。無い道を叩いて 404 を出さないため）。
//   2. 選べる札の一覧 … GET /summon-carry/options（X-Account-Id）
//      応答 `{ options: [{ cardId, allowed, reason? }] }`。
//      持ち込めるか（レアリティの上限・同じ札の重なりなど）は、サーバーが決めて allowed で返す。画面は決めない。
//   3. 1 人の旅 … POST /runs/new の本文に `carriedSummonCardId` を足す（選ばなければ、今までどおりの本文）。
//      断る時は 4xx と文（その文をそのまま画面に出す）。
//   4. ルーム … POST /rooms/current/summon-carry `{ summonCardId: string | null }` → RoomDto
//      席に `carriedSummonCardId`（自分の席の分だけでよい）。
//
// 出し分け（publicPlay.ts と同じ考え）:
//   - 合図がある            → connected（選べて、送る）
//   - 合図が無い・開発サーバー → preview（画面だけ。選んでも送らない。その事を画面に書く）
//   - 合図が無い・配る版      → hidden（何も出さない。押しても何も起きないボタンを、友達に見せない）
import { publicPlay } from '../publicPlay'
import { getBestiary } from './bestiary'
import { apiRequest } from './client'
import type { RoomDto, RoomSeatDto, RunSnapshotDto } from './types'

export type SummonCarryLink = 'connected' | 'preview' | 'hidden'

export type SummonCarryOption = {
  cardId: string
  /** 持ち込めるか（サーバーが決める）。 */
  allowed: boolean
  /** 持ち込めない時の、サーバーの言う理由。 */
  reason?: string
}

export type SummonCarryOffer = { link: SummonCarryLink; options: readonly SummonCarryOption[] }

const HIDDEN: SummonCarryOffer = { link: 'hidden', options: [] }

async function advertised(): Promise<boolean> {
  try {
    const result = await apiRequest<{ summonCarryEnabled?: boolean }>('GET', '/catalog/party', {})
    return result?.summonCarryEnabled === true
  } catch {
    return false
  }
}

/** 持ち込みの枠を出すか、何を並べるか。聞けない時・配る版でまだつながっていない時は、出さない。 */
export async function fetchSummonCarry(accountId: string): Promise<SummonCarryOffer> {
  try {
    if (await advertised()) {
      const result = await apiRequest<{ options?: SummonCarryOption[] }>('GET', '/summon-carry/options', { accountId })
      return { link: 'connected', options: result?.options ?? [] }
    }
    if (publicPlay()) return HIDDEN
    // 画面だけの確認: コレクションをそのまま並べる（持ち込めるかは決めない。全部を選べる札として見せる）。
    const bestiary = await getBestiary(accountId)
    return { link: 'preview', options: (bestiary.summonCollection ?? []).map(cardId => ({ cardId, allowed: true })) }
  } catch {
    return HIDDEN
  }
}

/** 1 人の旅を、サモンカードを 1 枚持ち込んで始める（つながっている時だけ呼ぶ）。 */
export function startRunCarrying(accountId: string, force: boolean, characterIds: readonly string[], carriedSummonCardId: string): Promise<RunSnapshotDto> {
  return apiRequest<RunSnapshotDto>('POST', force ? '/runs/new?force=true' : '/runs/new', {
    accountId,
    body: { characterIds, carriedSummonCardId },
  })
}

/** ルームの待合で、自分の持ち込む 1 枚を決める（null = 持ち込まない。つながっている時だけ呼ぶ）。 */
export function setRoomSummonCarry(accountId: string, summonCardId: string | null): Promise<RoomDto> {
  return apiRequest<RoomDto>('POST', '/rooms/current/summon-carry', { accountId, body: { summonCardId } })
}

/** 席に載っている、持ち込む 1 枚（サーバーが載せるようになるまでは、いつも null）。 */
export function carriedOf(seat: RoomSeatDto | null | undefined): string | null {
  return (seat as { carriedSummonCardId?: string | null } | null | undefined)?.carriedSummonCardId ?? null
}
