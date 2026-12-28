import { spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { appendFileSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'

const started = new Date()
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(started)
const root = path.resolve(import.meta.dirname, '..').replace(/^[a-z]:/, drive => drive.toUpperCase())
const client = path.join(root, 'src/Client')
const list = path.join(root, 'tools/e2e-core.txt')
const targets = readFileSync(list, 'utf8').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
const report = path.join(root, 'docs/agent-log', `${day}-e2e-core-result.md`)
const parent = path.join(root, '.artifacts/e2e-core')
mkdirSync(parent, { recursive: true })
const dir = mkdtempSync(path.join(parent, `${day}-`))
const log = path.join(dir, 'playwright.log')
const json = path.join(dir, 'results.json')

// OS に空きポートを選ばせ、両方そろうまで片方を解放しない。
async function ports() {
  const sockets = [createServer(), createServer()]
  try {
    for (const socket of sockets) {
      socket.listen(0, '127.0.0.1')
      await once(socket, 'listening')
    }
    return sockets.map(socket => String(socket.address().port))
  } finally {
    for (const socket of sockets) socket.close()
  }
}

function firstLine(error) {
  return stripVTControlCharacters(error.message || error.value || String(error)).trim().split(/\r?\n/)[0]
}

const failures = []
const missing = new Set(targets)
let passed = 0
let failed = 0
let exitCode = 1
const fd = openSync(log, 'w')
try {
  const [api, web] = await ports()
  console.log(`E2E core  API ${api} / Vite ${web}\n${log}`)
  // 既存テストが相対パス test-results/ に撮る画像も、今回の出力先にまとめる。
  const run = spawnSync(process.execPath, [
    path.join(client, 'node_modules/@playwright/test/cli.js'), 'test',
    '--config', path.join(client, 'playwright.config.ts'), '--test-list', list,
    '--output', path.join(dir, 'test-results/e2e-artifacts'), '--reporter', 'list,json',
  ], {
    cwd: dir, stdio: ['ignore', fd, fd],
    env: {
      ...process.env, RCG_NET: '', RCG_WALK: '', DEBUG: 'pw:webserver',
      RCG_E2E_CORE_DIR: dir, RCG_E2E_API_PORT: api, RCG_E2E_CLIENT_PORT: web,
      PLAYWRIGHT_JSON_OUTPUT_FILE: json,
    },
  })
  if (run.error) throw run.error
  if (!existsSync(json)) {
    const reason = readFileSync(log, 'utf8').split(/\r?\n/).find(line => /Error:/.test(line))
    throw new Error(reason ?? 'Playwright の JSON レポートがありません。')
  }
  const result = JSON.parse(readFileSync(json, 'utf8'))
  for (const error of result.errors) failures.push(firstLine(error))
  // 1 プロジェクト・各ファイル直下の 1 件ずつ。CI の再試行は最後の結果で数える。
  for (const spec of result.suites.flatMap(suite => suite.specs)) {
    const name = `${spec.file} > ${spec.title}`
    for (const test of spec.tests) {
      const last = test.results.at(-1)
      if (!last || last.status === 'skipped') continue
      missing.delete(name)
      if (last.status === 'passed' && test.status !== 'unexpected') passed++
      else {
        failed++
        const error = test.results.find(attempt => attempt.error)?.error
        failures.push(`${name} — ${firstLine(error ?? last.status)}`)
      }
    }
  }
  // --test-list は項目の改名による未検出だけでは失敗しない。
  if (missing.size && result.suites.length) {
    for (const name of missing) failures.push(`未実行 — ${name}`)
  }
  if (run.status !== 0 && !failures.length) failures.push(`Playwright の終了コード ${run.status}`)
  if (!failures.length && passed === targets.length && passed > 0) exitCode = 0
} catch (error) {
  appendFileSync(fd, '\n' + error.stack + '\n')
  failures.push(firstLine(error))
} finally {
  closeSync(fd)
}

const seconds = ((Date.now() - started.getTime()) / 1000).toFixed(1)
const location = path.relative(root, dir).split(path.sep).join('/')
const summary = [
  `# E2E 統合確認 ${day}（${exitCode ? '失敗' : '成功'}）`, '',
  `- コミット \`${process.argv[2] || '不明'}\``,
  `- 対象 ${targets.length} 件、実行 ${passed + failed} 件、成功 ${passed} 件、失敗 ${failed} 件、未実行 ${missing.size} 件`,
  `- 所要時間 ${seconds} 秒`,
  `- 全文ログ・JSON・画像・トレースの保存先 \`${location}/\``,
  ...failures.map(message => `- ${message}`), '',
].join('\n')
writeFileSync(report, summary)
console.log(summary, report)
process.exitCode = exitCode
