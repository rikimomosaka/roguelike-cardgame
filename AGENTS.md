# The Karmic Summoner

ソロ・協力プレイ対応のローグライクカードゲーム（PvE）。

## 作業の進め方

- 途中経過と報告は日本語で書く。依頼ごとの指示書があれば、基点・作業範囲・テスト範囲・受け渡し方法を先に確認する。関係のない作業中の差分やローカルデータを巻き込まない。
- 作業前に [CLAUDE.md](CLAUDE.md) の「必ず守る決まり」と「仕様の目次」、[開発の手引き](docs/current-dev-guide.md)の「テスト実行の注意」、担当箇所の `docs/current-*.md` を読む。現行仕様は `current-*`、提案は `proposed-*`、過去の記録は `docs/archive/` と `docs/agent-log/` にある。
- 仕様変更時は対応する現行仕様書、一覧、テスト、作業手順の該当箇所を一緒に更新する。報告には実行した確認、未確認の範囲、判断を補った箇所を残す。コミット・bundle の作成は依頼の受け渡し方法に合わせる。

## ビルド・実行

```bash
# バックエンド（.NET 10）
dotnet build
dotnet run --project src/Server

# フロントエンド（React + Vite）
cd src/Client && npm run dev

# テスト
dotnet test
```

- 作業中は `dotnet test tests/Core.Tests --filter "FullyQualifiedName~CardPool"` などで関係範囲に絞る。カード・データの変更時はコミット前に Core のカタログ・戦闘・報酬と Server の取得経路を確認する。全件確認が必要な時は最後に 1 回。CI 待ちや長い対戦シミュレーションは依頼に合わせる。
- 開発サーバーは Server 5114、Vite 5173。起動中の Server と出力先が競合する時は `dotnet test tests/Server.Tests --artifacts-path tmp/server-tests` を使う。試遊用 `test` の認証情報は記録しない。サーバーを止めた場合は作業後に最新の状態で起動し直す。
- Client の確認は `src/Client` で `npx vitest run <対象>`、画面を変更した時は関係する `npx playwright test <対象>` も実行する。Windows はドライブ名を大文字にし、ソースの比較では改行を LF にそろえる。中断した E2E が起動した 5115 のプロセスは片付ける。
- 統合のたびにリポジトリ直下で `.\tools\e2e-core.cmd` を1回流す（CI も同じ8件が必須、残りは試験運用）。
  結果は `docs/agent-log/<日付>-e2e-core-result.md`（同日は最新の1回）、全文ログと画像は `.artifacts/e2e-core/` に残る。

- 開発版は通常12人のラン開始を許可し、Share はストライカー3人に限定する。試遊の9人は `appsettings.Development.json` の `Characters:PlayableIds` にだけ登録する。変更後は `CharacterTrialTests`、`CharacterTrialApiTests`、`PlaytestRunTests` で初期デッキと公開範囲を確認する。
- [商人の取引](docs/current-gold-spec.md)はソロ・ルームとも2人以上。ソロでのキャラ切替と承認、ルームでの承認とCPU宛のみ即時決済、削除の取引禁止を `MerchantTradeTests` と両画面で確認する。

## カードと管理画面

1. 管理画面でオーナーが保存した `data-local/dev-overrides/`（Git 管理外）は正式な調整として扱う。編集・査定の前に組込版との差を調べる。カードは `node tools/card-effective.mjs show <ID>` で有効版を確認できる。
2. 確定分は `src/Core/Data/` に取り込む。カードは `CardOverrideMerger` の規則に従い旧バージョンと有効版を保つ。キャラは定義全体を照合する。反映後に一致を確認した重複分だけをローカルに退避し、上書きなしでテストする。`data-local/` 自体は Git に入れない。
3. 追加・削除・改名・分類変更後は `node tools/card-codes.mjs` と `node tools/card-codes.mjs --check` で[管理番号と一覧](docs/current-card-pool-list.md)を更新・検査する。内部 ID はセーブでも参照される。変更・廃止時は `RetiredCards` と既存ランへの影響を確認する。
4. 効果や枚数の変更後は Node 22.18 以降で `node tools/card-value-audit.mjs > docs/card-value-audit.md` を実行して UTF-8 で保存する。[査定基準](docs/current-card-value-baseline.md)と管理画面は `src/Client/src/cardValue/cardValue.ts` を共有する。
5. [取得規則](docs/current-character-class-card-pool-spec.md)に従い、コモン・レア・エピックだけを選択キャラごとに各 20 種、ユニバーサル別枠を各 10 種とする。4クラスとも汎用 11 ＋ 共有 7 ＋ 本人専用 2。つかさはチュートリアル専用で共有・専用の報酬枠を作らない。カードでの連環付与はタクティシャン限定。ボスのレジェンダリーはユニバーサル固定 1 ＋ クラス固定 1 ＋ 設計済みの本人専用 1。初期カード・絵違い・強化版を重複集計しない。

## 戦闘と表示

- 単体攻撃の対象変更は `BattleEngine.SelectEnemyTarget`、カード内の対象確定は `CardTargetRules.BeginAllyCard` を通す。味方・敵への書き戻しは `InstanceId` で探す。同名の `BattleOutcome` は名前空間を明示する。[戦闘仕様](docs/current-battle-status-spec.md)を参照。
- 敵・味方・AUTO は[共通のターン内探索](docs/current-cpu-card-play-policy.md)を使う。本番の乱数や非公開の山札順を読まない。カード効果を変えたら `CpuSearchContentSmokeTests` も確認する。残光を得るアタックはレジェンダリーに限る。
- 説明文には攻勢・守勢・萎縮・手薄・堅陣・アーツ・強敵・ゲージ・カースなど現行の用語を使う。カード表示は図鑑の共通部品と CSS に合わせる。スマホ対応は[共有時の表示規則](docs/current-sharing.md)を参照。
- [素材仕様](docs/current-art-asset-spec.md)に従い原本を `art/source/` に保ち、差し替え前の素材は `_archive/` に残す。主人公は 3.5 頭身の原画を基準とし、カード追加時は絵も用意する。専用には本人を描き、共有・汎用では本人を描かない。音は[水晶と鼓動](docs/current-audio-spec.md)の自作合成音を使う。

## 技術スタック

- **Core**: C# .NET 10 クラスライブラリ（純粋ゲームロジック、将来Udon#移植対象）
- **Server**: ASP.NET Core 10 Web API + SignalR（リアルタイム同期）
- **Client**: React 19 + TypeScript + Vite
- **テスト**: xUnit

## プロジェクト構成

```
roguelike-cardgame/
├── src/
│   ├── Core/              # 純粋ゲームロジック（UI・通信に依存しない）
│   │   ├── Cards/         # カード定義・効果
│   │   ├── Battle/        # バトルシステム（フェーズ進行、ダメージ計算）
│   │   ├── Map/           # マップ・階層進行
│   │   ├── Player/        # プレイヤー状態（HP、デッキ、ゴールド等）
│   │   └── Enemy/         # 敵定義・AI行動
│   ├── Server/            # ASP.NET Core API + SignalR ハブ
│   │   ├── Hubs/          # SignalR ハブ（リアルタイム通信）
│   │   └── Services/      # ルーム管理、ゲームセッション等
│   └── Client/            # React + TypeScript（Vite）
├── tests/
│   ├── Core.Tests/        # ゲームロジックのユニットテスト
│   └── Server.Tests/      # APIテスト
└── docs/                  # 仕様書
```

## 設計方針

- **Core は完全に独立**: Server/Client への依存なし。将来の Udon# 移植を見据え、純粋なC#ロジックのみ
- **Server は薄く**: Core のロジックを呼び出すだけ。ゲームルールは Core に集約
- **テストファースト**: Core のロジックは xUnit でテスト可能な設計

## コーディング規約

- C# は record を積極利用（不変データ）
- 日本語コメントOK
- Core 内では ASP.NET Core やネットワーク関連の using 禁止
