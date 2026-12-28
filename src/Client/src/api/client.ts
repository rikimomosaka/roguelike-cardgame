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
 * 「今操作しているメンバー」（複数キャラのラン。ホスト・1 人のランは null）。
 * メンバーごとの API（報酬・ポーション・商人・イベント・休憩・層の最初のレリック選び）に `?memberId=` を付ける。
 * 戦闘の取得・開始・再生では敵の予告の視点。操作の命令は従来どおり本文の participantId で指定する。
 */
let activeRunMember: string | null = null
export function setActiveRunMember(memberId: string | null): void {
  activeRunMember = memberId
}

/**
 * ランの保存先（ルームのランの間だけ 'room'）。ルームのランは、席の全員が同じ保存先を使う
 * （サーバーは X-Run-Slot: room の要求を、その人の席のランへ向ける）。ランの API の全部に付ける。
 */
let runSlot: string | null = null
export function setRunSlot(slot: string | null): void {
  runSlot = slot
}
export function currentRunSlot(): string | null {
  return runSlot
}

/** ランの API（保存先のヘッダを付ける相手）。ルームの API・図鑑・履歴などには付けない。 */
const RUN_API_ROOTS = ['/runs', '/event', '/merchant', '/rest', '/act-start', '/debug']

function isRunApi(path: string): boolean {
  return RUN_API_ROOTS.some(root => path === root || path.startsWith(root + '/') || path.startsWith(root + '?'))
}

const MEMBER_SCOPED_PATHS = [
  '/runs/current/reward/',
  '/runs/current/backpack',
  '/merchant/',
  '/event/',
  '/rest/',
  '/act-start/choose',
]

function withActiveMember(path: string): string {
  if (!activeRunMember) return path
  const battleView = !runSlot && !battleRunSlot && /^\/runs\/current\/battle(?:\/(?:start|replay))?(?:\?|$)/.test(path)
  if (!battleView && !MEMBER_SCOPED_PATHS.some(prefix => path.startsWith(prefix))) return path
  return `${path}${path.includes('?') ? '&' : '?'}memberId=${encodeURIComponent(activeRunMember)}`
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

/**
 * アカウント ID をヘッダーに載せる形にする。ヘッダーには日本語などをそのまま入れられない（ブラウザが送る前に断る）ので、
 * % の形にして送る。サーバー（Program.cs）が元に戻す。英数字だけの ID は変わらない。
 */
export function accountIdHeader(accountId: string): string {
  return encodeURIComponent(accountId)
}

type PreviewTransport = (method:string,path:string,body:unknown)=>Promise<unknown>
let transport: PreviewTransport | undefined
export function setPreviewTransportForFrame(handler: PreviewTransport) {
  if (import.meta.env.DEV && window.parent !== window) transport = handler
}

export async function apiRequest<T>(
  method: string,
  path: string,
  opts?: ApiRequestOptions,
): Promise<T> {
  if (import.meta.env.DEV && transport) return await transport(method,path,opts?.body) as T
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (opts?.accountId) {
    headers['X-Account-Id'] = accountIdHeader(opts.accountId)
    const token = readAccountToken()
    if (token) headers['X-Account-Token'] = token
  }
  if (battleRunSlot && path.startsWith('/runs/current/battle')) {
    headers['X-Run-Slot'] = battleRunSlot
  } else if (runSlot && isRunApi(path)) {
    headers['X-Run-Slot'] = runSlot
  }

  const response = await fetch(`/api/v1${withActiveMember(path)}`, {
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
