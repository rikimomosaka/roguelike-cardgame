import { execFileSync } from 'node:child_process'

/**
 * 版の印（例 `12-28 a1b2c3d` = ビルドした月日 + コミットの短い名前。2026-12-28〜）。
 * vite.config.ts が `__RCG_BUILD_STAMP__` として画面のプログラムへ埋め込み、画面は src/buildStamp.ts から読む。
 *
 * 決め方: 環境変数 RCG_BUILD_STAMP があればそれをそのまま使う（公開用のビルドでは tools/share.ps1 が入れる約束）。
 * 無ければ、今日の月日と git のコミットから自分で作る。git から取れない時（git の無い PC・git の外へ写したフォルダー）は「不明」。
 */
export const UNKNOWN_STAMP = '不明'

/** 画面の隅に小さく出す物なので、長すぎる指定は切る。 */
const MAX_LENGTH = 40

type StampSources = {
  /** 環境変数 RCG_BUILD_STAMP の中身。 */
  env?: string
  now?: Date
  /** コミットの短い名前。取れなければ null。 */
  commit: () => string | null
}

export function makeBuildStamp({ env, now = new Date(), commit }: StampSources): string {
  const given = env?.trim()
  if (given) return given.slice(0, MAX_LENGTH)
  const id = commit()
  if (!id) return UNKNOWN_STAMP
  const two = (value: number) => String(value).padStart(2, '0')
  return `${two(now.getMonth() + 1)}-${two(now.getDate())} ${id}`
}

/** そのフォルダーの git のコミット（短い名前 7 桁）。取れなければ null。 */
export function readCommit(directory: string): string | null {
  try {
    const id = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000, windowsHide: true,
    }).trim()
    return /^[0-9a-f]{7,40}$/.test(id) ? id : null
  } catch {
    return null
  }
}
