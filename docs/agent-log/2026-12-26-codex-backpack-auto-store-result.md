# 消耗品の自動収納　実装結果

2026-12-26　[指示書](2026-12-26-codex-backpack-auto-store.md)　基点 `tmp/cti` の `master`・`2f84400d`

実装・関連テスト・スマホ用クライアントの更新を完了した。**開発 Server 5114 は旧版のまま。** 再起動の権限申請が実行環境で拒否され、コマンドは実行されなかった。4173 と 5173 はどちらも 5114 を使うため、自動収納を実際のランへ反映するには 5114 の再起動が残っている。

## 動作と判断

- 試薬と同じ `BackpackState.FindSpace` を使い、本人の盤面を下から上、各行を左から右に調べる。形全体が収まる最初の場所に自動収納し、ほかの品は動かさない。収納済みの品はその場で保存・入手記録を確定し、整理画面は開かない。
- 「まとめて受け取る」はゴールド、レリック、消耗品の順。拡張レリック取得後の盤面でサーバーが判定する。入らない品は個体を作らず、入手演出も出さずに未受取で残す。サモンカードと同様にそのまま先へ進める。個別に押せば入らない時だけ廃棄欄から整理でき、外に残して閉じると再度選べる。
- イベントの薬と「一戦の英雄譚」の消耗カードも自動収納する。入らなければ整理でき、外に残して閉じると見送りになる。以前の受取必須の窓は廃止した。工房の薬は従来の支払いと抽選を維持する。選択式の通常カードは初めて収納した時に消耗カードになるため、従来の行き先選択・整理・選び直しを維持した。
- 新旧両画面の商店で、入らない品の購入前に「バックパックがいっぱいですが購入しますか？」と表示する。キャンセルでは購入要求を送らない。サーバーでも再判定し、満杯かつ未確認なら409で拒否し、所持金・在庫を変えない。
- 「買ったけど捨てる」を購入確定後の廃棄と解釈した。了承後は代金を一度引いて売り切れにする。廃棄欄から移動・入れ替え・使用でき、捨てる場合は廃棄確認を出す。捨てても返金・再入荷はない。更新前の整理途中の取引だけは従来どおり保存額で取り消せるよう、旧 `Merchant` と新 `Purchased` を区別した。保存形式は v12 のまま。
- 確認中に、協力イベントの確定時に既存品を外へ出していると、一時的な空きへの収納で復帰用座標が未確定になるケースを見つけた。既存品を外に出した状態で届いた品は同じ整理画面に残し、保存再開・CPU交代後の復元をテストした。自動収納後にも「閉じる」を送って409になっていたサーバーテストの補助処理も修正した。

## 検証

| 対象 | 結果 |
|---|---|
| Core | 関連335件合格。バックパック、報酬、商人、イベント、薬、調合、保存、パーティ進行。形が合わない空き、1マス品、拡張後の受取、複数入手、二重取得防止、旧取引の返金も確認 |
| Server | 関連71件合格、既存の2件スキップ。報酬、店、野営地の薬、入れ替え・使用・廃棄、パーティ、休憩、次の層への遷移など。スキップは `NonBattleMoveTests` の Event と Treasure。各テストの既存指定で、イベントマスの扱いと固定シードで宝箱が遠いことが理由 |
| 型検査・ESLint | `src/Client` で `npx tsc -b` と `npm run lint` 成功 |
| Vitest | 関連21ファイル320件合格。新旧の商店、報酬、イベント、ラン画面、バックパックの移動・廃棄確認、チュートリアルなど。ラン画面はAPI応答を模擬。通常起動は Vite 設定読込時に `spawn EPERM`、権限申請も失敗したため、`--configLoader native --pool threads --maxWorkers 4` で実行。従来画面のテストで React の `act` 警告あり |
| Playwright | **未実行**。既存の E2E データを残すため別出力の一時設定で `merchant`・`ui-v2-touch`・`ui-v2-tutorial` を指定したが、起動時に `spawn EPERM`。権限付き再実行も `approval request failed` で拒否。`--list` で3ファイル4件を確認。5115・5174の待受なし |
| 本番ビルド | 成功。既存 `vite.config.ts` の相対 import 2件に拡張子を補った一時設定で `vite build --configLoader native` を実行。別出力先と500 kB超のチャンクの警告あり。確認用の一時設定は削除済み |
| 差分 | 担当ファイルの `git diff --check` 成功。既存の未コミット変更とローカルデータを作業対象に含めず、ステージ・コミット・push は行っていない |

dotnet は 5114 と出力を分け、`--artifacts-path tmp/backpack-auto/core` と `--artifacts-path tmp/backpack-auto/server1` で `-m:1 -nodeReuse:false -p:NuGetAudit=false` を使用した。最初の Server.Tests の並列ビルドは `tmp/backpack-auto/server` で進まず、テスト開始前に終了コード1で終了した。別出力先の単一ノードで再実行した結果だけを集計した。

## 4173 と 5114

- [配信手順](../current-sharing.md#自分のスマホで開く2026-12-24)どおり、現在の作業ツリーから `.artifacts/ui-v2-served-1226-backpack/dist` へビルドした。配信中の未コミットのアニメーションも維持した。既存の `src/Client/test-results/v2-tools/release.mjs` で事前確認し、JS 3本・CSS 2本を先に、最後に `index.html` を反映した。旧ファイルは削除していない。配信先と候補は全922ファイル一致。
- 4173 から HTTP 取得したトップ、JS 4本、CSS 2本、アイコン1枚の計8件が候補と SHA-256 で一致した。入口は `index-BUPQ1WAA.js`、新画面は `boot-DCIjk-HF.js`、旧画面は `bootV1-C50bz7ix.js`。旧入口 `index-Db5j3fhL.js` と中継先のキャラ一覧も取得できた。
- 5114 の実行元がこのツリーの Server であることを確認し、対象を限定して再起動と応答確認を権限付きで申請した。自動承認処理から `Rejected("approval request failed")` が返り、停止も起動も実行されていない。5114 の `/openapi/v1.json` に `autoOnly`・`confirmFull` がないことを再確認した。5114、5173、4173 は作業前と同じプロセスで稼働中。
- 残る確認は、開発 Server 5114 をこのツリーの最新版で再起動し、上記2項目が出ることを確認後、4173 を再読み込みして実ブラウザー・実機で操作すること。全件テスト、長時間の対戦計測、CI 待ちは行っていない。仕様上の判断待ちはない。

## 変更ファイル

| ディレクトリ | ファイル |
|---|---|
| `src/Core/Run/` | `BackpackActions.cs`、`BackpackState.cs` |
| `src/Core/` | `Events/EventResolver.cs`、`Merchant/MerchantActions.cs`、`Rewards/RewardApplier.cs` |
| `src/Server/` | `Controllers/MerchantController.cs`、`Controllers/RunsController.cs`、`Dtos/MerchantBuyRequestDto.cs` |
| `src/Client/src/api/` | `merchant.ts`、`rewards.ts`、`types.ts` |
| `src/Client/src/components/` | `Backpack.tsx`、`Backpack.css`、`Backpack.test.tsx`、`packLayout.ts` |
| `src/Client/src/screens/` | `EventScreen.tsx`、`MapScreen.tsx`、`MerchantScreen.tsx`、`MerchantScreen.test.tsx` |
| `src/Client/src/v2/` | `run/EventLayer.tsx`、`run/MerchantLayer.tsx`、`run/MerchantLayer.test.tsx`、`run/RewardLayer.tsx`、`run/RewardLayer.test.tsx`、`run/RunScreen.party.test.tsx`、`styles/compact.css` |
| `tests/Core.Tests/Events/` | `EventExpansionTests.cs`、`LegendaryConsumableEventTests.cs` |
| `tests/Core.Tests/Merchant/` | `MerchantActionsTests.cs`、`MerchantActionsBestiaryTests.cs` |
| `tests/Core.Tests/Rewards/` | `RewardApplierTests.cs`、`RewardApplierBestiaryTests.cs` |
| `tests/Server.Tests/Controllers/` | `BattleTestHelpers.cs`、`EventControllerTests.cs`、`PotionDiscardTests.cs` |
| `docs/` | `current-backpack-spec.md`、`current-events.md`、`current-gold-spec.md`、本報告書 |
