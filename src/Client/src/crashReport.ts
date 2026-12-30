// src/Client/src/crashReport.ts
// 画面が落ちた時の 1 行の知らせ（2026-12-30〜）。受け皿（CrashBoundary.tsx）で受け止めた描画中の例外と、
// window の error・unhandledrejection（ボタンを押した時の処理・通信の中の例外など）を、感想と同じ受け口へ 1 行だけ送る（api/feedback.ts の kind: crash）。
//
// 送るのは、版の印・今の画面（setCrashScreen で画面が教える。分からなければ unknown）・例外の頭（名前と文と、いちばん上の関数の名前。160 字まで）だけ。
// 例外の全文・呼び出しの並び・URL は送らない（URL は「(URL)」に置き換える）。
//
// 決まり:
// - 起動のプログラム（v2/boot.tsx・bootV1.tsx）が installCrashReporter を呼んだ時だけ動く。テスト（Vitest）では、テストが自分で入れない限り何もしない。
// - ログインしている（アカウント ID が分かる）時だけ送る。サーバーが感想を受け付けない時（fetchFeedbackLink が connected でない）は送らない。
// - 同じ頭の例外は、ページを開いている間に 1 回だけ。1 回のページで送るのは 5 件まで。送り直しはしない。
// - ここから例外を投げない（知らせを送る処理が、さらに画面を落とさないように）。
import { fetchFeedbackLink, sendCrashReport } from './api/feedback'

/** 1 回のページで送る数の上限。 */
export const CRASH_REPORTS_PER_PAGE = 5
/** 例外の頭の長さの上限（受け皿の画面に出す 1 行と同じ）。 */
const HEAD_MAX = 160

const SCREEN_NAME = /^[a-z][a-z0-9-]{0,23}$/
/** 送っても手がかりにならない、ブラウザーが出す知らせ（別のサイトの例外・ResizeObserver の知らせ）。 */
const NOISE = /^(?:Script error\.?|ResizeObserver loop.*)$/i

const STORAGE_ACCOUNT = 'rcg.accountId'

type Options = {
  /** 今のアカウント ID（既定はログインの保存先。context/AccountContext.tsx と同じ場所）。 */
  readAccountId?: () => string | null
  /** 送る相手（テスト用）。 */
  send?: typeof sendCrashReport
  /** サーバーが受け付けるか（テスト用）。 */
  link?: typeof fetchFeedbackLink
}

type Reporter = Required<Options> & { seen: Set<string>; sent: number; accepting: Promise<boolean> | null }

let reporter: Reporter | null = null
let uninstall: (() => void) | null = null
let screen = 'unknown'

/** 今の画面の呼び名（map・battle・menu など）。画面が替わるたびに呼ぶ。形が合わない名前は unknown にする。 */
export function setCrashScreen(name: string | null | undefined): void {
  screen = name && SCREEN_NAME.test(name) ? name : 'unknown'
}

function defaultAccountId(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_ACCOUNT)
  } catch {
    return null
  }
}

/** いちばん上の関数の名前（Chrome「at Foo (…)」・Firefox / Safari「Foo@…」）。無名・読めない時は null。 */
function topFunction(stack: unknown): string | null {
  if (typeof stack !== 'string') return null
  for (const line of stack.split('\n')) {
    const found = /^\s*at (?:async )?([A-Za-z_$][\w$.]*) \(/.exec(line) ?? /^\s*([A-Za-z_$][\w$.]*)@/.exec(line)
    if (found) return found[1].slice(0, 40)
  }
  return null
}

/** 例外の頭の 1 行。名前と文（空白は 1 つにまとめ、URL は伏せる）と、いちばん上の関数の名前。160 字まで。 */
export function crashHead(error: unknown): string {
  let text: string
  let where: string | null = null
  if (error instanceof Error) {
    text = `${error.name}: ${error.message}`
    where = topFunction(error.stack)
  } else {
    text = typeof error === 'string' ? error : (() => { try { return String(error) } catch { return 'unknown' } })()
  }
  // 制御文字は空白にする（サーバーは、改行以外の制御文字を含む文を受け取らない）。
  text = [...text].map(c => c.charCodeAt(0) <= 0x1f || c.charCodeAt(0) === 0x7f ? ' ' : c).join('')
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S*/gi, '(URL)')
    .replace(/\s+/g, ' ')
    .trim()
  if (where) text = `${text} @${where}`
  return text.length > HEAD_MAX ? `${text.slice(0, HEAD_MAX)}…` : text
}

/** サーバーが感想を受け付けるか。ページを開いている間に 1 回だけ問い合わせる（落ちた時に初めて聞く）。 */
function accepting(current: Reporter): Promise<boolean> {
  current.accepting ??= current.link().then(link => link === 'connected', () => false)
  return current.accepting
}

/** 落ちた知らせを 1 行送る（入っていない時・ログインしていない時・同じ頭の 2 回目・上限の後は、何もしない）。投げない。 */
export function reportCrash(error: unknown): void {
  const current = reporter
  if (!current) return
  try {
    const head = crashHead(error)
    if (!head || NOISE.test(head)) return
    const accountId = current.readAccountId()
    if (!accountId) return
    if (current.seen.has(head) || current.sent >= CRASH_REPORTS_PER_PAGE) return
    current.seen.add(head)
    current.sent += 1
    const where = screen
    void accepting(current)
      .then(ok => ok ? current.send(accountId, { text: head, screen: where }) : undefined)
      .catch(() => undefined)
  } catch {
    // 知らせを作れなくても、ここで止める。
  }
}

/**
 * 落ちた知らせを始める（起動のプログラムが 1 度だけ呼ぶ）。window の error・unhandledrejection を聞く。
 * 戻り値で止める（テスト用）。2 回目からは前のものを止めて入れ直す。
 */
export function installCrashReporter(options: Options = {}): () => void {
  uninstall?.()
  const current: Reporter = {
    readAccountId: options.readAccountId ?? defaultAccountId,
    send: options.send ?? sendCrashReport,
    link: options.link ?? fetchFeedbackLink,
    seen: new Set(),
    sent: 0,
    accepting: null,
  }
  const onError = (event: ErrorEvent) => reportCrash(event.error ?? event.message)
  const onRejection = (event: PromiseRejectionEvent) => reportCrash(event.reason)
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  reporter = current
  const stop = () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
    if (reporter === current) reporter = null
    if (uninstall === stop) uninstall = null
  }
  uninstall = stop
  return stop
}
