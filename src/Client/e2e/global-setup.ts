import { readdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

export default async function globalSetup() {
  const e2eDirectory = path.dirname(fileURLToPath(import.meta.url))
  const dataDirectory = path.resolve(e2eDirectory, '..', '.e2e-data')
  // サーバーはこの処理より先に起動していて、起動確認の通信の時にトークンの秘密鍵（auth/token-secret.txt）を作って覚えている。
  // 鍵まで消すと、別プロセスで行う管理者の登録（--register-admin）が新しい鍵を作ってサーバーの鍵と食い違い、
  // 管理の API が全部 404 になる。鍵の入った auth だけ残して、ほかを消す。
  const entries = await readdir(dataDirectory).catch(() => [] as string[])
  await Promise.all(entries.filter(entry => entry !== 'auth')
    .map(entry => rm(path.join(dataDirectory, entry), { recursive: true, force: true })))
}
