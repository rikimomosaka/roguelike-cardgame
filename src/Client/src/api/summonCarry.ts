// src/Client/src/api/summonCarry.ts
// サモンカードの持ち込み（出発の時に、コレクションから 1 枚をデッキに入れて行く）の接続点。
// サーバーとの約束（2026-12-28 に決まった形）は、このファイルにまとめてある。名前が変わったら、ここを合わせる。
//
//   1. 使えるかの合図 … GET /catalog/party の応答に `summonCarryEnabled: true`。
//   2. 選べる札の一覧 … GET /bestiary（X-Account-Id）の `summonCarryOptions: [{ cardId, canCarry, reason }]`。
//      コレクション（`summonCollection`）と同じ順・同じ枚数（同じ札を 2 枚持っていれば、2 行ある）。
//      持ち込めるか（レアリティ・コストの上限など）は、サーバーが決めて canCarry で返す（だめな時は reason に文）。画面は決めない。
//   3. 1 人の旅 … POST /runs/new の本文 `{ characterIds, summonCardId }`（選ばなければ、今までどおりの本文）。
//      札の行き先（`summonMemberId`）は送らない = 先頭のメンバーのデッキに入る。
//   4. ルーム … POST /rooms/current/character の本文 `{ characterId, summonCardId }` → RoomDto（席に `summonCardId`）。
//      キャラクターを選ぶ受け口と同じ。summonCardId を付けずに送ると、持ち込みは外れる（キャラクターを替える時は、今の 1 枚を添えて送る）。
//      キャラクターを選んでいない席には、持ち込めない。送るたびに、その席の「準備できた」は外れる。開始の時に、全員の分をもう一度調べる。
//   5. 断られた時 … ProblemDetails の title をそのまま画面に出す（api/client.ts が ApiError の文にする）。
//      400 = ID が違う・上限を超える・行き先が違う、409 = もう持っていない・使った後・開始が重なった。409 の時は、一覧（と席）を取り直す。
//   6. 決まり … 持ち込んだ札は、コレクションから減る。クリア・途中帰還で、生き残っていれば満タンで戻る。倒れた札・敗北・あきらめた時は失う。
//
// 出し分け（publicPlay.ts と同じ考え）:
//   - 合図がある            → connected（選べて、送る）
//   - 合図が無い・開発サーバー → preview（画面だけ。選んでも送らない。その事を画面に書く）
//   - 合図が無い・配る版      → hidden（何も出さない。押しても何も起きないボタンを、友達に見せない）
import { publicPlay } from '../publicPlay'
import { getBestiary } from './bestiary'
import { ApiError, apiRequest } from './client'
import type { RoomDto, RoomSeatDto, RunSnapshotDto } from './types'

export type SummonCarryLink = 'connected' | 'preview' | 'hidden'

/** コレクションの 1 枚（同じ札を何枚か持っていれば、その枚数だけ並ぶ）。 */
export type SummonCarryOption = {
  cardId: string
  /** 持ち込めるか（サーバーが決める）。 */
  allowed: boolean
  /** 持ち込めない時の、サーバーの言う理由。 */
  reason?: string
}

export type SummonCarryOffer = { link: SummonCarryLink; options: readonly SummonCarryOption[] }

/** 選ぶ窓に並べる 1 種類（同じ札は 1 つにまとめて、枚数を添える）。 */
export type SummonCarryChoice = SummonCarryOption & { count: number }

/** 持ち込んだ札がどうなるかの決まり（つながっている時だけ出す）。選ぶ窓には全文、枠には 1 行に収まる短い文。 */
export const SUMMON_CARRY_RULE = '持ち込むとコレクションから減ります。クリア・帰還で戻り、敗北・放棄では失います。'
export const SUMMON_CARRY_RULE_SHORT = 'クリア・帰還で戻り、敗北・放棄で失います'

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
    const open = await advertised()
    if (!open && publicPlay()) return HIDDEN
    const bestiary = await getBestiary(accountId)
    if (open) {
      // 合図があるのに一覧が無いサーバーでは、出さない（持ち込めるかを、画面で決めない）。
      if (!bestiary.summonCarryOptions) return HIDDEN
      return {
        link: 'connected',
        options: bestiary.summonCarryOptions.map(({ cardId, canCarry, reason }) => (canCarry || !reason ? { cardId, allowed: canCarry } : { cardId, allowed: false, reason })),
      }
    }
    // 画面だけの確認: コレクションをそのまま並べる（持ち込めるかは決めない。全部を選べる札として見せる）。
    return { link: 'preview', options: (bestiary.summonCollection ?? []).map(cardId => ({ cardId, allowed: true })) }
  } catch {
    return HIDDEN
  }
}

/** 同じ札を 1 つにまとめて、枚数を添える（並びは、最初に出てきた順）。 */
export function carryChoices(options: readonly SummonCarryOption[]): SummonCarryChoice[] {
  const byId = new Map<string, SummonCarryChoice>()
  for (const option of options) {
    const known = byId.get(option.cardId)
    if (known) known.count += 1
    else byId.set(option.cardId, { ...option, count: 1 })
  }
  return [...byId.values()]
}

/** その札を、今も持ち込めるか（一覧を取り直した後に、選んでいた札が残っているかを見る）。 */
export const canCarry = (offer: SummonCarryOffer | null, cardId: string): boolean =>
  !!offer?.options.some(option => option.cardId === cardId && option.allowed)

/** サーバーが「もう持っていない・使った後・開始が重なった」と断った（一覧と席を取り直す合図）。 */
export const isCarryConflict = (error: unknown): boolean => error instanceof ApiError && error.status === 409

/** 1 人の旅を、サモンカードを 1 枚持ち込んで始める（つながっている時だけ呼ぶ）。札は、先頭のメンバーのデッキに入る。 */
export function startRunCarrying(accountId: string, force: boolean, characterIds: readonly string[], summonCardId: string): Promise<RunSnapshotDto> {
  return apiRequest<RunSnapshotDto>('POST', force ? '/runs/new?force=true' : '/runs/new', {
    accountId,
    body: { characterIds, summonCardId },
  })
}

/**
 * ルームの待合で、自分のキャラクターと、持ち込む 1 枚をいっしょに決める（つながっている時だけ呼ぶ）。
 * summonCardId が null なら、持ち込まない（外す）。サーバーは、送るたびにその席の「準備できた」を外す。
 */
export function setRoomSummonCarry(accountId: string, characterId: string, summonCardId: string | null): Promise<RoomDto> {
  return apiRequest<RoomDto>('POST', '/rooms/current/character', { accountId, body: summonCardId ? { characterId, summonCardId } : { characterId } })
}

/** 席に載っている、持ち込む 1 枚（選んでいない・古いサーバーでは null）。 */
export function carriedOf(seat: RoomSeatDto | null | undefined): string | null {
  return seat?.summonCardId ?? null
}
