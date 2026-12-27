# 管理画面 段階5「所持品」作業報告

2026-12-26　[実装指示 v1](2026-12-26-codex-admin-stage5.md) に対する受け渡し。実装、対象テスト、現行仕様の更新を完了。実ブラウザーでの E2E と UI レビュー、本体統合は未了。

## 対象と到達点

[再構築仕様書](2026-12-25-admin-page-rebuild-spec.md) の §4.1 で所持品に該当する3行を対象とした。旧工程表の段階番号は今回の送付版と異なるため、送付版の「所持品」を優先した。

| 原本 | 入力・検証 | プレビューと隔離試遊 |
|---|---|---|
| `Relics/` 53件 | 空から作成、版の追加・複製・比較・切替・未使用版の削除、レア度、説明、実装状態、常時効果・発動条件・回数、画像 | 図鑑、取得時の変化、所持列、商店の割引、入店・休憩・戦闘時の発動、通常入手と層開始限定の区別 |
| `Potions/` 18件 | 薬15件と薬以外3件。空から作成、薬扱い、マス目での形状編集、対象、戦闘外可否、回数、強化後の指定と未指定時の比較 | 図鑑、本人の盤面、移動・廃棄・戦闘外使用、商人、工房の強化、戦闘での対象選択・使用、残りマスと発動記録 |
| `RelicsActStart/` 3件 | 第1〜3層を固定し、候補を空から作成。名前と ID で検索、追加・移動・削除、別の層からの複製、基準版へ戻す、重複・不足・参照を検査 | 3択の幕開け、選択後の所持品、取得時の発動。候補の和集合を全層の通常入手から除外 |

- 入力には共通の `StructuredJsonEditor` と効果・状態の選択肢を使う。既存の名前／画像一覧に `pictures.ts` で登録した。開始候補は先頭の品、強化品は原本と同じ画像を使う。専用 PNG のない新規は一覧で「画像なし」、ゲームの枠では仮アイコン。組込71件の画像は流用先も含め全件存在した。
- 3分類とも下書き、JSON 入出力、参照・差分、反映前の検証、反映履歴と復元に接続した。新規・取込・層の作り直しは試遊のみ。新規 ID の変更は作業中の型付き参照に追従し、消耗品の `+` は保持する。開始候補の原本には ID を追加せず、作業上だけ `act1` 〜 `act3` とする。
- 通常登場では反映済みの版と選択した変更を照合する。画像、レリックの旧版、消耗品の明示的な強化後、召喚・生成先、既存イベント・ユニットの参照、教材の必須品、開始限定品のイベント指定入手などを検査する。通常のラン、図鑑、ルームに試遊結果を書き込まない。
- 手順は[ワークベンチ現行仕様](../current-content-workbench-spec.md#所持品を作って試す)に記載。[バックパック](../current-backpack-spec.md)、[所持品一覧](../current-relic-potion-event-catalog.md)、[戦闘](../current-battle-status-spec.md)、[CPU](../current-cpu-card-play-policy.md)の関連箇所も更新した。

## 判断した点

- 指定試遊では先頭の主人公に取得処理を通して持たせる。初期盤面は3〜9列・行で指定でき、拡張を適用してから収納カード、指定消耗品、試作品の順で配置する。試作品が収まらなければ廃棄ゾーンから整理する。左下原点・回転なし・重なり不可・連結形状などは既存の Core と同じ。実ランの初期盤面は変更していない。
- 指定試遊の商人は価格表にある試作品を品揃えに含め、工房では購入時の薬の抽選先を試作の薬に固定する。価格抽選、支払い、強化、満杯確認、廃棄は既存処理を通す。購入確定後の廃棄は現行仕様どおり返金なし。通常抽選では試作品の自動付与と品揃えの固定を外す。価格表、報酬配分、地図生成の編集は対象外。
- レリックは版ごとの `usesPerTurn` を所有者・戦闘効果ごとの上限とした。省略と0は無制限。常時・戦闘外には適用しない。戦闘条件とコンボを効果ごとに判定し、命中時は既存の確率判定を使う。条件不成立や確率不発は数えず、ターン開始時に戻す。捨札・除外で同じ効果が処理中に自分を呼び直す循環を防いだ。味方の探索では発動回数の違いを区別する。
- 消耗品は現行の単体対象を維持し、戦闘外使用は固定回復に限定した。強化後が未指定または空なら通常の効果列を2回実行する。キャラの特性専用であるアタックの実 HP 減少量を使った回復、カード固有の選択待ちなどは所持品の効果候補に出さない。調合は既存の戦闘処理を利用し、Core が生成する調合品10種の ID は予約する。調合レシピ自体は変更していない。
- 既存の開発用上書きは読取対象とし、レリックでは `RelicOverrideMerger` を使う。このツリーには `data-local/dev-overrides/` と `src/Server/data-local/dev-overrides/` がなく、実際のオーナー上書きとの突合は未確認。組込 JSON、原画、音、通常の保存先は変更していない。

## 確認結果

| 確認 | 結果 |
|---|---|
| Client の型・ESLint | `npx tsc -b`、`npm run lint` とも成功 |
| 関連 Vitest | 21ファイル243件成功。空からのフォーム、版・強化、形状、層候補、画像、参照、対象と個体番号、操作失敗時の再試行、図鑑、商人、イベント、休憩所、バックパックなど |
| Core の関連 xUnit | 730件成功、スキップ0。全45種の状態を両分類で作成可能。形状不備、候補不足、旧版・強化版の不正参照、回数リセット、再帰防止、戦闘・報酬・取得経路、`CpuSearchContentSmokeTests` を含む |
| Server の関連 xUnit | 244件成功、スキップ0。新規 `AdminInventoryTests` 6件を含む。74原本一括検証、試遊、反映・復元、通常カタログと通常セーブへの非混入を確認 |
| 実際の管理 API 応答を画面に渡す追加確認 | 一時テストで応答を生成し jsdom で9件成功。両図鑑、幕開け、所持レリック、鞄、商人、工房、開戦時ブロック5、薬の使用後ブロック6・0/9マスを確認。Canvas は jsdom 未対応。検証用ファイルはパッチ外 |
| Vite 本番向けビルド | 成功。native ローダー用の一時設定でローカル import 2件に `.ts` を明示し、静的素材の再コピーを省いて `tmp/vite-stage5` に出力。JS 4本に管理 API パス、再認証・作成・所持品記録の文言なし。500 kB 超のチャンク警告あり |
| Playwright | `npx playwright test content-workbench --list` で1件検出。既存シナリオに空から作る所持品3分類の操作を追加。実行時は専用サーバー起動で `spawn EPERM`。サーバー起動を外してもテストワーカーの生成で同じエラー。サンドボックス外での実行申請は `approval request failed` で却下され、詳細理由は返らなかった。ブラウザー操作ツールも対話承認を利用できず、実ブラウザー未確認 |

試作指輪は幕開け取得で1000Gから1120G、割引後の基準額800G、HP条件成立時にブロック17、札2枚で1回だけ増えて24。L字の試作薬は強化指定なしで回復9と戦闘限定ブロック11を各2回、戦闘外は回復のみ。明示強化は工房で HP 5 から36。収納カードと試作の1マス品を入れた4×3盤面では、使用後の空き6マスをアタックの値に使った。購入時の満杯確認、廃棄後の所持金と売却済み表示、無効な対象・個体の拒否も確認した。

全件テスト・長時間の対戦計測・CI は実施していない。dotnet test では VSTEST_ARTIFACTS_DIRECTORY 未指定の一時領域へのフォールバック通知が出た。作業用 TEMP・TMP はこのツリー内。5114・5173・4173の停止・更新なし。5115・5174に確認用プロセスの待受残存なし。

### 再実行

対象を絞った最終確認は次のコマンドで実行した。依存関係と .NET の復元が済んだツリーで実行する。

```powershell
dotnet test tests/Core.Tests --no-restore -m:1 -nr:false -p:NuGetAudit=false -p:UseSharedCompilation=false --filter "FullyQualifiedName~AuthoringInventory|FullyQualifiedName~Catalog|FullyQualifiedName~CardPool|FullyQualifiedName~Relic|FullyQualifiedName~Potion|FullyQualifiedName~Backpack|FullyQualifiedName~Merchant|FullyQualifiedName~Alchemy|FullyQualifiedName~ActStart|FullyQualifiedName~EventResolver|FullyQualifiedName~RewardGenerator|FullyQualifiedName~CpuSearchContentSmokeTests|FullyQualifiedName~EffectCondition|FullyQualifiedName~TurnStartProcessor|FullyQualifiedName~NodeEffectResolver|FullyQualifiedName~PassiveModifiers|FullyQualifiedName~PackShape|FullyQualifiedName~CardTargetRules|FullyQualifiedName~CpuStateFingerprint"
dotnet test tests/Server.Tests --no-restore -m:1 -nr:false -p:NuGetAudit=false -p:UseSharedCompilation=false --filter "FullyQualifiedName~Admin|FullyQualifiedName~CatalogController|FullyQualifiedName~Bestiary|FullyQualifiedName~Backpack|FullyQualifiedName~Merchant|FullyQualifiedName~ActStart|FullyQualifiedName~Potion|FullyQualifiedName~Relic|FullyQualifiedName~RunStartService|FullyQualifiedName~Alchemy|FullyQualifiedName~EventController|FullyQualifiedName~DevContent|FullyQualifiedName~BattleReplayDto|FullyQualifiedName~BattleStateDtoMapper|FullyQualifiedName~RestController"
Set-Location src/Client
npx tsc -b
npm run lint
npx vitest run --configLoader native --pool=threads --maxWorkers=2 src/admin src/screens/dev/StructuredJsonEditor src/api/catalog src/presentation/adoptedArt src/presentation/hdAssets src/components/Backpack src/hooks/useRelicCatalog src/hooks/useEventCatalog src/v2/run/ActStartLayer src/v2/run/MerchantLayer src/v2/run/RestLayer src/v2/run/EventLayer src/v2/run/RunScreen src/v2/screens/CodexScreen src/screens/ActStartRelicScreen src/screens/MerchantScreen
```

実ブラウザーの再確認は、既存の `.e2e-data` を再利用しない隔離した作業コピーで、5115・5174 が空いている時に `src/Client` から `npx playwright test content-workbench` を実行する。今回の試行では既存の保存領域に触れないよう、一時設定で保存先を専用の空ディレクトリに切り替えた。

## 受け渡しと統合方法

- 基点は2026-12-26 18:08送付版の `tmp/admin-stage5-20261226`。受領時に見えた共有側 HEAD は `18dc0e04409f85aabedfd6c03b43f2208725cf33`。送付時点のファイルに対する差分を作るため、このツリー内だけの比較用 `tmp/stage5.git` に関係ファイルの開始状態を記録した。比較基点は `c7f9092d81585a770e915a45de6fcd14f3ee062d`。
- **受け渡しファイルは作業ツリー内の `tmp/admin-stage5.patch`**。実装、テスト、現行仕様、この報告書を含む47ファイル。依存パッケージ、一時試験、ビルド結果、比較用リポジトリは含まない。空白検査、比較基点の別インデックスへの適用検査、適用後のツリー一致を確認した。
- 共有側のインデックス、ブランチ、`tmp/cti`、`tmp/cpu` は変更していない。共有側へのコミット、bundle、push なし。次のコマンドは統合担当者が統合先ルートで実行する。先行変更を保全し、適用検査が失敗した場合は該当箇所を個別に照合する。

```powershell
$patch = 'C:\Users\Metaverse\projects\roguelike-cardgame\tmp\admin-stage5-20261226\tmp\admin-stage5.patch'
git apply --stat $patch
git apply --check $patch
if ($LASTEXITCODE -eq 0) { git apply $patch }
```

競合候補は管理画面の `Workspace.tsx`、`Fields.tsx`、`Trial.tsx`、`model.ts`、`pictures.ts`、`workspace.css`、`StructuredJsonEditor.tsx`、`frame.tsx`、画像・カタログのキャッシュ、管理 E2E。Server は `AdminWorkspace`、`AdminTrial` のレコードと操作分岐、管理・カタログの両コントローラー。Core はカタログ検証、`BattleState`、`RelicTriggerProcessor`、`TurnStartProcessor`、`BattleEngine.UsePotion`、`CpuStateFingerprint`、商人の値付け。現行仕様書5件の同時編集にも注意する。統合後は上記の対象テストと実ブラウザーの確認を行う。

## マスターの実画面確認項目

1. 一覧の画像／名前の切替、画像なし、専用 PNG 割当、強化品の同じ絵、幕開け先頭の絵を確認する。狭い窓の3枠切替と全画面・等倍でも名前や効果が読めるかを見る。
2. 空のレリックに「戦闘開始時のブロック」と「常時の商店割引」を設定し、図鑑、所持列、基準額850G、開戦時ブロック5を確認する。版を複製し、差分と使用版を切り替える。
3. L字の薬を作り、穴に1マス品を入れる。戦闘外の回復、工房での強化、満杯時の商人の確認、廃棄後の所持金、戦闘の対象選択とキャンセルを試す。複数人では選んだ本人の盤面を確認する。
4. 第1層を空から作り、試作レリックと既存2種を追加する。候補の順序、未完成時の案内、幕開けで選択後の変化を確認する。新規の絵や依存先を試遊のままにして反映前検証が止まることも確認する。
