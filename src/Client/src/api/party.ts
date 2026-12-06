import { apiRequest } from './client'

/**
 * 1 つのランで選べるキャラの数（サーバーの設定 `Party:MaxMembers`、1〜4）。
 * 取れない時は 1（今までどおり 1 人のラン）。
 */
export async function fetchPartyLimit(): Promise<number> {
  try {
    const result = await apiRequest<{ maxMembers?: number }>('GET', '/catalog/party', {})
    const limit = Math.trunc(result?.maxMembers ?? 1)
    return Math.min(4, Math.max(1, Number.isFinite(limit) ? limit : 1))
  } catch {
    return 1
  }
}
