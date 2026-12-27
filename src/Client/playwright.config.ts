import { defineConfig, devices } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const configDirectory = path.dirname(fileURLToPath(import.meta.url))
const e2eDataDirectory = path.join(configDirectory, '.e2e-data')
const e2eArtifactsDirectory = path.resolve(configDirectory, '..', '..', '.artifacts', `e2e-${process.pid}`)
process.env.RCG_E2E_SERVER_DLL ??= path.join(e2eArtifactsDirectory,'bin','Server','debug','Server.dll')
const browserChannel = process.env.PLAYWRIGHT_BROWSER_CHANNEL === 'msedge'
  ? 'msedge'
  : process.env.PLAYWRIGHT_BROWSER_CHANNEL === 'chromium'
    ? 'chromium'
    : 'chrome'

/**
 * RCG_NET=<名前> がある時（通信の量を測る network-usage.e2e.ts）は、開発サーバーの代わりに本番ビルドを vite preview で出す。
 * 友達に URL で遊んでもらう時（tools/share.ps1）と同じ出し方。手元の 127.0.0.1 でもキャッシュの指定が付くよう RCG_PREVIEW_CACHE を渡す。
 */
const measureNetwork = (process.env.RCG_NET ?? '').trim() !== ''

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list']],
  outputDir: 'test-results/e2e-artifacts',
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: 'http://127.0.0.1:5174',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      // Use the installed stable Chrome. This avoids a multi-hundred-MB browser
      // download every time a developer clones and runs the one-click smoke test.
      use: { ...devices['Desktop Chrome'], channel: browserChannel },
    },
  ],
  webServer: [
    {
      // Use an isolated artifacts directory so a normal dev Server on 5114
      // cannot lock this run's assemblies while Playwright builds them.
      command: `dotnet run --project ../Server --artifacts-path "${e2eArtifactsDirectory}" --no-launch-profile --urls http://127.0.0.1:5115`,
      url: 'http://127.0.0.1:5115/api/v1/catalog/cards',
      // CI のまっさらな環境では、パッケージの復元とビルドからになるので長めに待つ。
      timeout: process.env.CI ? 300_000 : 120_000,
      reuseExistingServer: false,
      env: {
        // A distinct environment keeps local data-local/dev-overrides out of E2E.
        ASPNETCORE_ENVIRONMENT: 'E2E',
        Admin__Origin: 'http://127.0.0.1:5174',
        DataStorage__RootDirectory: e2eDataDirectory,
        // カードのテストプレイ（開発用の入口）を E2E でも使えるようにする（既定は無効）。
        Playtest__Enabled: 'true',
        Playtest__AccountIds__0: '*',
        // デッキ: つかさの初期デッキ + レジェンダリー全部 + サモンカード 3 枚（開発サーバーの設定と同じ）。
        Playtest__Deck__0: '@character',
        Playtest__Deck__1: '@legendary',
        Playtest__Deck__2: 'summon.jaw_worm.r2.c1.hf.own_strength_1',
        Playtest__Deck__3: 'summon.cave_bat_a.r1.c1.hf',
        Playtest__Deck__4: 'summon.slime_king.r4.c2.hf.own_strength_3+own_draw_1',
        // 既定で選べるのはストライカーと試遊用のシルヴィ・バルド・ユノ・テオ・アルル・リリス。E2E は全クラスの戦闘を確かめるので全部開ける。
        Characters__PlayableClasses__0: 'Striker',
        Characters__PlayableClasses__1: 'Guardian',
        Characters__PlayableClasses__2: 'Tactician',
        Characters__PlayableClasses__3: 'Enhancer',
        // 複数キャラのラン（1 人で 2〜4 人を動かす）を E2E で確かめる。共有用のサーバーの既定は 1 人。
        Party__MaxMembers: '4',
        // ルーム（番号で集まる協力プレイ）。切断の確認が速く終わるよう、猶予を短くする。
        Rooms__Enabled: 'true',
        Rooms__DisconnectGraceSeconds: '2',
        Rooms__HostGraceSeconds: '6',
      },
    },
    {
      command: measureNetwork
        ? 'npx vite build --logLevel warn && npx vite preview --port 5174 --strictPort --host 127.0.0.1'
        : 'npm run dev -- --host 127.0.0.1 --strictPort',
      url: 'http://127.0.0.1:5174',
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        VITE_DEV_PORT: '5174',
        VITE_API_TARGET: 'http://127.0.0.1:5115',
        RCG_PREVIEW_CACHE: 'always',
      },
    },
  ],
})
