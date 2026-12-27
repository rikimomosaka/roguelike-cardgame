# 管理画面 段階4「登場人物」実装結果

2026-12-26　Codex

[実装指示 v1](2026-12-26-codex-admin-stage4.md) と [再構築仕様書](2026-12-25-admin-page-rebuild-spec.md) の表を照合した。行10〜16の番号・種別名にずれはない。7行を実装し、入力、表示内容、隔離試遊での発動、開発反映・復元を自動テストで確認した。**実ブラウザの通し操作と目視確認は未了**。

## 到達点

| 行 | 対象 | 入力・確認できること |
|---|---|---|
| 10 | プレイヤーキャラ・チュートリアル専用キャラ | 既存4クラス、管理番号、表示順、名前・説明・能力、初期金、準備中・教材専用、初期デッキと表示画像。キャラ選択・図鑑、本人の初期状態からの手動／AUTO、1〜4人の試遊 |
| 11 | 個人特性・常時効果・追加発動条件 | 主条件、しきい値・回数、追加条件、条件付きの常時効果。現行の条件候補と説明生成を共用し、発動者・契機・回数を記録 |
| 12 | 戦技・奥義、召喚ユニットのスキル | 戦技・奥義の各枠、召喚のスキル、消費・回数・手札・位相の制限、共通効果と位相別効果。戦闘と同じ使用可否と理由、召喚の CPU 行動 |
| 13 | 初期・行動デッキ、登場時行動、旧 Move 互換 | 初期札を1枚ずつ追加。行動札は枚数・強化・優先度、登場時行動は別の順序列。敵の旧行動は開始 ID・種類・効果・次 ID、複製・編集・切替。初手・手札の推移と行動遷移 |
| 14 | 敵 | 生息地・強さ、説明、画像・大きさ、能力・エナジー・ドロー・手札上限、AI、個別サモン率。敵図鑑、単体対戦・複数配置、予告・対象・撃破、味方としての召喚 |
| 15 | 敵編成 | 敵の順序と同種複数、編成の層・抽選区分、イベント限定。実際の戦闘開始画面で配置を表示。地図の該当マス直前から移動し、戦闘・勝利報酬まで確認 |
| 16 | 召喚ユニット | デッキ・登場時行動・スキル・所持レリック・消耗品・特性文・画像。召喚表示・図鑑。仮の召喚札を使い、登場時行動、直後の初手・CPU の技と札、攻撃予約、退場まで確認 |

- 既存の認可、未完成の下書き保存、開発反映、参照・差分、履歴・復元、同一 ID の JSON 取込を利用する。作成・複製・取込は試遊のみ。操作手順は [現行仕様](../current-content-workbench-spec.md#登場人物を作って試す) に追記した。
- 一覧の既存部品を使用した。初期表示は画像付き。「名前」「画像」で切替。キャラは選択時の顔絵、敵・召喚は立ち姿、編成は先頭の敵。登録 PNG を優先し、絵がなければ一覧に「画像なし」、試遊に仮の姿を出す。行のクリックは選択だけ。既存の固定操作と先頭5個の作成ボタンの順序を維持した。
- 試遊は専用シード・操作列とメモリ上のセーブで再構成する。キャラ・敵・召喚・図鑑の DTO と描画部品はゲーム側と共用し、候補の画像・カタログ・操作をプレビュー枠に分離した。手札・発動・退場の記録は試遊の応答に限る。本番の乱数や非公開の山札順を CPU に渡す変更はない。
- 通常登場では選択した変更だけを反映済みの版に重ねる。画像、参照、選択許可、取得枠、編成の抽選列、イベント開始先、召喚・生成元を検証する。試遊限定の依存先や、入口のない召喚同士の循環だけでは反映できない。試遊中もローダーの必須項目と実行に必要な参照の検査は行う。

## 判断した点

- 新規の選択候補はサーバーの既存許可を必要とし、取得枠は各レアリティ20種、ユニバーサル別枠10種、ストライカーの内訳とボス3枠を検査する。既存クラスの不足は悪化させない。準備中は `preparing` で選択不可・初期デッキ非公開。教材専用は `hidden`。新しい案内役は指定試遊できる。教材への通常割当は現行のつかさに限定し、新しい割当は段階10に残した。新クラスは段階8。環境の選択許可は変更していない。
- 編成の `eventOnly` は省略時に偽。真なら通常の抽選列に入らず、通常登場にはイベントの `startBattle` が必要。地図試遊の指定時は該当列の先頭を試す編成に合わせる。通常抽選時はゲームの列のまま進める。
- 独立召喚は行動デッキ必須。敵由来は既存の `UnitFromEnemy` を使う。独立召喚のローダーにも登場時行動と位相別スキルを接続した。旧 `lifetimeTurns` は [現行の戦闘参加者仕様](../current-participant-cpu-replay-spec.md) と既存テストに従い互換表示に限る。新規入力の候補には出さず、HP が尽きた時の退場を検証した。
- 登場人物のプレビューは v2。旧画面の切替ボタンは同じ場所に残し、対象外では無効にした。組込カード・キャラ・敵などの JSON、原画・音、実データの上書きは変更していない。このツリーに `data-local/dev-overrides/` はなかった。

## 確認結果

| 確認 | 最終結果 |
|---|---|
| Client の `npx tsc -b`、`npm run lint` | ともに成功 |
| 関連 Vitest | 13ファイル、193件成功。空の文書から特性、常時効果、追加条件、戦技・奥義、行動・登場時の札、旧行動を作成。参照改名、画像の隔離、既存の一覧と図鑑も確認 |
| Core の関連 xUnit | 671件成功、スキップ0。カタログ、キャラ、召喚、編成、取得枠、報酬、`CpuSearchContentSmokeTests` を含む |
| Server の関連 xUnit | 109件成功、スキップ0。`AdminActorsTests` 6件、従来の管理認可・作業一式、通常カタログ、図鑑、ラン開始・リプレイ等を含む |
| API 応答と画面部品の組合せ | 検証用の一時テスト5件成功。下記の新規定義の実応答を jsdom でキャラ選択・人物図鑑・敵図鑑・召喚・召喚図鑑に渡し、名前・技・発動・予約・退場の表示を照合。一時テストと応答ファイルは確認後に削除 |
| 組込の一覧画像 | キャラ12人、敵34体、独立召喚1体の画像ファイルと描画用情報に欠損なし。編成33件を含め既存の登場人物関係の全原本を候補として読み直せた |
| Vite 本番ビルド | 成功。Node の native ローダー用に設定ファイル内のローカル import 2件に `.ts` を明示した一時コピーを使い、`tmp/vite-stage4` に出力。500 kB 超のチャンク警告あり。出力 JS 4本に管理 API パス・再認証と作成の文言がないことを検索で確認 |
| Playwright | `npx playwright test content-workbench --list` で対象を検出。実行時に検証用サーバーの起動が `spawn EPERM` で停止し、権限申請も成立しなかった。5115・5174 に待受の残存なし |

### 空からの発動確認と未確認範囲

手動操作の代わりに、フォーム入力を Vitest、複製を使わない新規定義でのプレビューと発動をテスト用ホスト上の管理 API で確認した。試作剣士は戦闘開始時のゲージ、受動のコスト軽減、追加発動、戦技の位相別ブロック、奥義による勝利を確認。試作獣は同一 ID の2体を区別し、登場時の防御、予約後の対象変更と命中、旧行動の遷移を確認。試作精霊は下書き保存・再読込後、召喚・初手・登場時行動・CPU の技と札・退場を確認した。通常カタログや通常セーブに試作が残らないこと、反映時の依存関係、通常抽選とイベント限定の差、反映と復元も検査した。

実ブラウザで管理入口から操作する一連の確認、Canvas の描画、画像の実寸・見切れ、スマホ幅、4人配置の視認性、全条件・全シードの組合せは未確認。jsdom では Canvas の描画を確認できない。全件テスト・長時間の対戦計測は行っていない。ブラウザで再確認する場合は、専用ポート5115・5174を使う既存の Playwright 設定で `src/Client` から `npx playwright test content-workbench` を実行する。新規操作は `e2e/adminActors.ts` にまとめた。

<details>
<summary>関連テストの再実行コマンド</summary>

リポジトリ直下で実行する。依存関係は復元済みを前提とする。Windows のプロセス起動制約があるため .NET は単一ビルドノード、Vitest は native 設定ローダーとスレッドを使用した。

```powershell
dotnet test tests/Core.Tests --no-restore -m:1 -nr:false -p:UseSharedCompilation=false --filter "FullyQualifiedName~Catalog|FullyQualifiedName~Character|FullyQualifiedName~BattleCpuSkill|FullyQualifiedName~EnemyJsonLoader|FullyQualifiedName~Encounter|FullyQualifiedName~UnitJsonLoader|FullyQualifiedName~Opening|FullyQualifiedName~Summon|FullyQualifiedName~CpuSearchContentSmokeTests|FullyQualifiedName~CardCode|FullyQualifiedName~CardPool|FullyQualifiedName~BattleEngineSkill|FullyQualifiedName~RewardGenerator"
dotnet test tests/Server.Tests --no-restore -m:1 -nr:false -p:UseSharedCompilation=false --filter "FullyQualifiedName~Admin|FullyQualifiedName~CatalogController|FullyQualifiedName~Bestiary|FullyQualifiedName~RunStartService|FullyQualifiedName~CharacterTrial|FullyQualifiedName~CharacterAvailability|FullyQualifiedName~BattleReplayDto|FullyQualifiedName~DevContent"
Set-Location src/Client
npx tsc -b
npm run lint
npx vitest run --configLoader native --pool=threads --maxWorkers=2 src/admin src/screens/dev/StructuredJsonEditor src/screens/battleScreen/actorVisualManifest src/v2/screens/CodexScreen src/v2/battle/Sprite src/v2/screens/SelectScreen src/api/catalog src/party/partyView src/v2/battle/battleModel src/v2/run/Summon src/screens/battleScreen/partyControl src/screens/characterPickCatalog src/presentation/assets src/v2/ui/StandingHero
```

</details>

## 基準版と統合方法

- 基点は 2026-12-26 09:43 送付版の `tmp/admin-stage4-20261226`。共有側の HEAD は `2f84400d7da3b18595e92c12f0796243e7c755fb`。受領時の未コミット分と一覧改修途中の内容も含むため、HEAD 単体との比較では送付前の変更が混ざる。
- このツリー内の `tmp/stage4.git` に作業開始時の関係ファイルだけを保存した。比較用のローカル基点は `389025e5be283fd6ee4964bef4b0007d8abb5aea`。共有リポジトリのインデックスとブランチは変更していない。共有側へのコミット、bundle、push はなし。
- 受け渡しは **この作業ツリーの `tmp/admin-stage4.patch`**。この報告書、現行仕様書、実装、テストを含む40ファイルの差分。出力物・依存パッケージ・比較用リポジトリは含めない。空白検査と、比較用基点の別インデックスへの適用検査・適用後のツリー一致を確認した。
- 統合担当者は送付版相当の作業内容を保全した上で、統合先のルートから次の順で確認する。事前確認が失敗したら該当ファイルを個別に照合し、先行改修を保持して対応する。

```powershell
$patch = 'C:\Users\Metaverse\projects\roguelike-cardgame\tmp\admin-stage4-20261226\tmp\admin-stage4.patch'
git apply --stat $patch
git apply --check $patch
if ($LASTEXITCODE -eq 0) { git apply $patch }
```

- **Claude の一覧改修との関係**　受領時に `Listing.tsx` と `listView.ts` があり、変更せずに再利用した。`workspace.css` も変更していない。主な競合候補は `src/Client/src/admin/pictures.ts` の分類別画像解決、`Workspace.tsx` の分類・作成と参照、`model.ts` の種別・空文書・改名。先行側が一覧を整理した場合は先行の部品と表示切替を保ち、登場人物4分類の登録と画像解決を移す。`presentation/assets.ts`、`StructuredJsonEditor.tsx`、`Trial.tsx`、管理 API と現行仕様書の重複編集にも注意する。
- 本体・他作業ツリーへの適用は行っていない。開発用5114・5173、スマホ配信4173は停止・更新していない。
