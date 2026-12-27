import { readAccountToken } from '../api/client'
import { adminAccountId } from './accountId'

export class AdminError extends Error {
  readonly status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
export async function adminRequest<T>(route: string, session?: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const id = adminAccountId(localStorage.getItem('rcg.accountId'))
  const token = readAccountToken()
  if (!id || !token) throw new AdminError(401, 'ログインし直してください')
  const response = await fetch('/api/v1/admin/' + route, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'X-Account-Id': id, 'X-Account-Token': token, 'X-Admin-Session': session ?? '', 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal, keepalive: route === 'logout',
  })
  const text = await response.text()
  if (!response.ok) {
    if (session && [401, 404].includes(response.status)) window.dispatchEvent(new Event('admin-expired'))
    let reason = '認証または通信に失敗しました'
    try { reason = JSON.parse(text).error ?? reason } catch { /* 閉鎖時の空応答 */ }
    throw new AdminError(response.status, reason)
  }
  if(session) window.dispatchEvent(new Event('admin-active'))
  return text && JSON.parse(text)
}
