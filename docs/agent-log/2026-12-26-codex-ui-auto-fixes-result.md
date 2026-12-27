# UI・AUTO 修正結果（2026-12-26）

[依頼書](2026-12-26-codex-ui-auto-fixes.md)の7項目を `tmp/cti` の `master`（基点 `2f84400d`）に実装。4173 のクライアントは更新済み。**5114 は停止禁止のため旧 Core のまま稼働中。シルヴィの判断変更は次の Server ビルド・再起動で有効になる。実ブラウザーでの7項目の目視は未了。**

既存の未コミット変更に今回分を加えた。ステージ・コミット・push なし。管理画面の調整、カードやキャラの定義、通常のセーブは変更していない。

## 変更と確認

| 項目 | 変更内容 | 確認できたこと |
|---|---|---|
| 1 商人 | 消耗品の用語を下の窓の効果文の右、購入ボタンの左に配置。長い用語欄は縦スクロール。カードとレリックは従来位置を維持 | ホバーで下の説明と用語が一緒に切り替わり、中央右に重複しないことを DOM で確認 |
| 2 ゲージ | 数字を2px上げ、棒や目印より前面に表示。記録を開く操作は通す | 描画した数字と目印の重なり順、ポインター指定を検査 |
| 3 持ち物 | 通常・小画面ともバッグ右の下段5個、その真上に上段5個。11個以上は最後の枠に残数を表示し、新しい調合品を優先 | 座標、10個と超過時、ドラッグ判定、飛行先を確認。足元の体力・状態が品に隠れる時だけ位置を調整。戦闘終了時に上段が画面下に残る問題も修正 |
| 4 形状 | 消耗品の説明にマス図と必要数を追加。収納済みは個体、商人や報酬ではカタログの形を使用 | 穴のある形を含め、向きと占有数を確認 |
| 5 離して調合 | 盤面と戦闘の持ち物列でホバーと同じ説明部品を使用。完成品の効果・用語・形・レア度・使用回数を表示。複製は複製先、未確定の抽選は2本引くことと1本の形を表示 | ドラッグ中に効果と用語が出ること、離す前に合成を送らないこと、対象から外れると消えることを確認 |
| 6 AUTO 調合 | 本人の `autoEntries` の各操作前後を比較し、手動と同じ飛行処理を使用。奥義の本人動作と泡は1回、品は80msずつずらす | 奥義→合成→即使用、着地順、省略時の中断、見せ直しの二重再生防止を確認。API でも技のイベント、合成前後、使用順を検査 |
| 7 シルヴィ | 札・品を先に使い、技なしも含めターン終了までの被害と本人のジャストガードを比較 | 防御4の札→戦技2回→READY の API 応答でゲージ10から8、6ダメージ2連撃を2回ともジャストガード。攻撃なし・十分な防御・撃破・連撃・守勢・奥義・探索上限を Core でも検査 |

### 判断を補った点

- 既存の確定勝利、敗北・味方の戦闘不能の回避を優先。そのうえで、本人のジャストガードと味方全体の被害を「成立して無傷」「無傷」「成立して被害あり」「不成立で被害あり」の順で比較する。先読みの実際の防御判定を使い、攻撃のたびに残るブロックや奥義の補充も反映する。
- 同順位なら被害、持込品の消失、消費ゲージ、技の回数が少ない順。ゲージ7で同じ結果なら戦技7回を奥義1回にまとめ、戦技6回で足りる場面はゲージを節約する。先読みを打ち切った後は防御調整用の技を温存する。手動の使用上限は変えていない。
- 共通探索の対象はジャストガードで特性が発動し、技が防御と補充のみの味方。シルヴィの AUTO と味方 CPU に適用される。

## テストと配信

| 実行範囲 | 結果 |
|---|---|
| Client の `npx tsc -b`、`npm run lint` | 両方成功 |
| Vitest の共通 Tooltip・Backpack、v2 戦闘全体・商人・アイテム、従来版の商人・報酬 | **42ファイル 669件成功**。通常起動の `spawn EPERM` を受け `--configLoader native --pool threads --maxWorkers=3` を使用。一部の既存テストに React の `act` 警告 |
| Core の `Battle.Engine.Cpu`、`GuardianTrialTests`、`GuardianCombatRulesTests`、`BattleCpu`、`BattlePartyCpuHeroTests` | **246件成功**。コンテンツの探索スモークを含む。修正前に新規4件の失敗を確認し、追加の同コスト比較も修正前に失敗を再現 |
| Server の `GuardianTrialApiTests`、`AlchemyApiTests`、`BattleActionJournalComposerTests`、`AutoPlay` | **26件成功**。出力を `.artifacts/ui-auto-fixes/server-tests` に分け、新 Core とテスト専用データで HTTP 応答を検証 |
| Vite 本番ビルドと配信版 CSS | 成功。通常設定から一時設定を作り、相対 import の解決先を明示し native 読込と `preserveSymlinks` を使用。500 kB 超のチャンク警告あり。通常と compact の CSS を jsdom で読み、用語欄、数字、形状、調合窓、終了時の移動を検査 |
| Playwright | `ui-v2.e2e.ts` と `guardian-trial.e2e.ts` の2ファイル5件を隔離設定で列挙。起動前に停止し実行0件 |
| 差分 | 対象ファイルの `git diff --check` 成功。未追跡ファイルも個別に検査。ステージ済み差分なし |

全件テスト、長時間の性能計測、CI は実施していない。テスト合計は最後の実行分のみで、再実行を重複集計していない。

### スマホ配信

- [共有手順](../current-sharing.md)に従い、最終版を `.artifacts/ui-auto-fixes/dist-final` にビルド。922ファイルを照合し、差のあるファイルを先に、最後に `index.html` を `src/Client/dist` にコピー。旧ファイルは維持した。
- 4173 でルート、`index-BjT6Wkwm.js`、`boot-QUWr_J9M.js`、`boot-BPFHnbAG.css`、従来版 JS・CSS の6件が HTTP 200。配信された全6件の SHA-256 が最終ビルドと一致。旧エントリも200。消耗品・キャラカタログは200、管理 API は想定どおり404。
- 5114 のキャラカタログと5173のルートも200。5114、5173、4173 はそれぞれ元の PID 93468、17396、44720 を維持。5115・5174・5129 に待受なし。

### 実画面確認の制約

Playwright と Chrome の起動は `spawn EPERM`。Computer Use のブラウザー接続先は利用できず、Chrome 操作も許可されなかった。Playwright、Chrome、通常の Vitest、curl、別ポート5129での検証用 Server 起動の権限申請は、自動承認処理が `approval request failed` で拒否し、詳細な理由は返らなかった。配信確認には PowerShell の HTTP 取得、サーバー側には隔離した ASP.NET Core の API テストを使用。**実ブラウザー・実機のピクセル配置、操作感、動きの目視は未確認**。スクリーンショットは保存していない。

## マスター確認用

1. 4173 を再読み込みし、商人で用語付き消耗品を選ぶ。効果文の右で説明を読め、購入ボタンや品が隠れないことを確認する。ゲージが2桁でも下端が見えることを確認する。
2. 横向きスマホで持ち物を6〜10個にして、バッグの真上が空き、味方の体力や状態が見えることを確認する。ホバーとドラッグで形、マス数、完成品の効果と用語を確認する。
3. アルルの AUTO で奥義・合成・即使用を確認する。本人が1回動き、各瓶が順に届いてから次の操作が始まることを確認する。
4. **5114 を停止できる保守時**に最新ソースで Server をビルドして起動し、5114 と4173のキャラカタログの応答、シルヴィの AUTO を確認する。攻撃なし、既に防御十分、連撃で防御不足の場面を見比べる。現在の5114は18:46の Core を読み込んでいるため、この判断変更はまだ配信に反映されていない。

## 変更ファイル

以下は今回手を入れた範囲。作業前からの差分があるファイルを含む。

| ディレクトリ | ファイル |
|---|---|
| `src/Client/src/components/` | `Tooltip.tsx`、`Tooltip.css`、`potionTooltip.ts`、`MixPreview.tsx`（新規）、`Backpack.tsx`、`Backpack.css`、`Backpack.test.tsx` |
| `src/Client/src/v2/battle/` | `Actor.tsx`、`BattleView.tsx`、`Controls.test.tsx`、`PackShelf.tsx`、`PackShelf.test.tsx`、`layout.ts`、`packRow.ts`、`packRow.test.ts`、`director.ts`、`director.brew.test.ts`（既存の未追跡ファイルに追記） |
| `src/Client/src/v2/` | `ui/items.tsx`、`run/MerchantLayer.tsx`、`run/MerchantLayer.test.tsx`、`styles/battle.css`、`styles/compact.css`、`styles/run.css` |
| `src/Client/src/screens/` | `MerchantScreen.tsx`、`RewardPopup.tsx` |
| `src/Core/Battle/Engine/` | `BattleEngine.EndTurn.cs`、`CpuCardPlayPolicy.cs`、`Cpu/CpuTurnSearch.cs`、`Cpu/CpuTurnSearch.Selection.cs` |
| `tests/` | `Core.Tests/Battle/Engine/Cpu/CpuJustGuardTests.cs`（新規）、`Server.Tests/Controllers/GuardianTrialApiTests.cs`、`Server.Tests/Controllers/AlchemyApiTests.cs` |
| `docs/` | `current-ui-v2-spec.md`、`current-backpack-spec.md`、`current-cpu-card-play-policy.md`、`current-characters-and-class-cards.md`、本報告書 |
