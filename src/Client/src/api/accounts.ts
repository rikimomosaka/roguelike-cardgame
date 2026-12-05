import { apiRequest } from './client'
import type { AccountDto } from './types'

/** 応答の token を以後の API 呼び出しに付ける（AccountContext の login に渡す）。 */
export function createAccount(accountId: string, password: string): Promise<AccountDto> {
  return apiRequest<AccountDto>('POST', '/accounts', { body: { accountId, password } })
}

/**
 * パスワードを照合する。まだパスワードの無いアカウント（照合を入れる前に作ったもの）は、
 * ここで送ったパスワードがそのまま設定される。
 */
export function loginAccount(accountId: string, password: string): Promise<AccountDto> {
  return apiRequest<AccountDto>('POST', '/accounts/login', { body: { accountId, password } })
}

/** 保存中のトークンも一緒に送るので、トークンが無効なら 401 になる（起動時の確認に使う）。 */
export function getAccount(accountId: string): Promise<AccountDto> {
  return apiRequest<AccountDto>('GET', `/accounts/${encodeURIComponent(accountId)}`, { accountId })
}
