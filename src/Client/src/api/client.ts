export class ApiError extends Error {
  readonly status: number
  readonly body: string

  constructor(status: number, body: string) {
    super(problemDetailsMessage(status, body))
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

const MAX_PROBLEM_TEXT_LENGTH = 500

function readableProblemText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const withoutControlCharacters = [...value]
    .map(character => {
      const code = character.charCodeAt(0)
      return code <= 0x1f || code === 0x7f ? ' ' : character
    })
    .join('')
  const normalized = withoutControlCharacters
    .replace(/\s+/g, ' ')
    .trim()
  if (normalized.length === 0) return null
  return normalized.slice(0, MAX_PROBLEM_TEXT_LENGTH)
}

/**
 * RFC 9457/7807 title/detail are safe to surface for client errors. Server
 * errors deliberately keep the generic status so internal details cannot leak.
 */
function problemDetailsMessage(status: number, body: string): string {
  const fallback = `HTTP ${status}`
  if (status < 400 || status >= 500 || body.trim().length === 0) return fallback

  try {
    const parsed: unknown = JSON.parse(body)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return fallback
    const problem = parsed as Record<string, unknown>
    const title = readableProblemText(problem.title)
    const detail = readableProblemText(problem.detail)
    if (title && detail && title !== detail) return `${title}：${detail}`
    return title ?? detail ?? fallback
  } catch {
    return fallback
  }
}

/**
 * 戦闘 API の保存先（チュートリアル中だけ 'tutorial'）。チュートリアルの戦闘は通常のランとは別の保存先で、
 * 既存の戦闘 API をそのまま使う（サーバーは X-Run-Slot ヘッダで切り替える）。
 */
let battleRunSlot: string | null = null
export function setBattleRunSlot(slot: string | null): void {
  battleRunSlot = slot
}

/**
 * ログインで受け取ったトークンの保存先。パスワードを設定済みのアカウントは、
 * これを X-Account-Token ヘッダで付けないとサーバーが 401 を返す。
 */
export const ACCOUNT_TOKEN_STORAGE_KEY = 'rcg.accountToken'

/** 保存中のトークンがサーバーに拒否された（別の端末でパスワードを変えた等）ときに window へ流すイベント名。 */
export const UNAUTHORIZED_EVENT = 'rcg:unauthorized'

export function readAccountToken(): string | null {
  try {
    return localStorage.getItem(ACCOUNT_TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export type ApiRequestOptions = {
  accountId?: string
  body?: unknown
  keepalive?: boolean
}

export async function apiRequest<T>(
  method: string,
  path: string,
  opts?: ApiRequestOptions,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (opts?.accountId) {
    headers['X-Account-Id'] = opts.accountId
    const token = readAccountToken()
    if (token) headers['X-Account-Token'] = token
  }
  if (battleRunSlot && path.startsWith('/runs/current/battle')) {
    headers['X-Run-Slot'] = battleRunSlot
  }

  const response = await fetch(`/api/v1${path}`, {
    method,
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    keepalive: opts?.keepalive,
  })

  if (!response.ok) {
    const text = await response.text()
    // ログイン中の操作が 401 になったら、画面側でログインへ戻せるように知らせる。
    if (response.status === 401 && opts?.accountId && typeof window !== 'undefined') {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    }
    throw new ApiError(response.status, text)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}
