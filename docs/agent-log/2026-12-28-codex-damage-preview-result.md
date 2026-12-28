# 頭上のダメージ予告 作業報告（2026-12-28）

## 受け渡し

- 基点は `tmp/cti` の `master`、`8f838ef92cf6e962129b1f11819a069423baa9e4`（保全 8/8 後の報告書）。
- 作業ツリーは `C:\Users\Metaverse\AppData\Local\Temp\damage-preview-20261228`、ブランチは `damage-preview-20261228`。先端は `297cb273c91df7f1e72b3fa3846ffda117bad706`。
- `git worktree add` は元の `.git/refs/heads` にロックを書けず、権限申請の自動審査も `approval request failed` で拒否された。元のオブジェクトを読み取り専用で参照する独立した Git 作業ツリーを Temp に作り、そこでブランチを作成した。新しいコミットはこの作業ツリーだけにある。**取り込みまで Temp のこのフォルダーを保持すること。** push・元のブランチへの取り込み・bundle 作成は行っていない。`tmp/cti` に書いたファイルは本報告だけ。
- 5114・5173・4173 の停止・占有はしていない。既存のローカルデータ、カード・敵の設定、CPU の評価、演出には変更なし。

|コミット|内容|
|---|---|
| `899192d2` | 対象別にヒットごとの威力を合計。残光・予約弱体と解決の照合テスト |
| `636b644f` | 操作中のメンバー・ルームの席で現在と再生の予告を選択。API テスト |
| `e6cd6ce7` | 主人公交代と行動の見直しで閲覧者の視点を維持。画面テスト |
| `94ea13f5` | 先に行動する敵の単体弱体の対象を本番と共有。かばう側の手薄も検査 |
| `297cb273` | 現行仕様と表示範囲の更新 |

## 変更と判断の根拠

- 味方の主人公・召喚ユニットは攻撃者それぞれの選択を使う。`BattleEngine.SetTarget.cs` の `SelectEnemyTarget` が本人の単体予約だけを付け替えるため、他者の予約を閲覧者の選択に付け替えない。未選択・退場時は `IntentTarget.SelectedEnemy` から解決と同じ `CardTargetRules.LivingEnemyIndex` で最小の生存 SlotIndex を選ぶ。敵が残っていなければ従来の攻撃側補正まで。
- 単体は選択先への合計、全体はその相手の分、ランダムは全弾命中の仮定。通常予約・追撃・敵の計画・旧 Move・残光を `DealDamageHelper.UnblockedPower` に通す。将来の「受ける合計」でも 1 撃のこの入口を使える。乱数も本番の状態も動かさない。
- 例にあった萎縮は付いている側が**与える**アタックの補正。受ける側で防御を引く前の威力に直接掛かるのは手薄。残光と敵の予定効果で付く手薄、先行する敵の胞子雲など、耐性による無効化と先行デバフでの耐性消費を反映。敵自身の単体弱体は同じ行動の攻撃とともに自分が対象と仮定する。別の敵が先に使う単体弱体は本来の対象のみ。
- 味方の手薄は `BattleEngine.EndTurn.cs:263` で敵行動より前に減る。入力時に残り 1 ならその時点で消え、残り 2 なら効く。`SideStatusCountdown.Remaining` を共有し、敵行動中は二度減らさない。ヒットごとに端数処理。例として 3 と 5 の 2 撃は手薄なら 4 ＋ 7 で 11。
- 実戦の順は本人のブロック（守勢、位相、補充、消費保持を含む）、護衛、手薄、バリア、かばう側の防御。予告は防御を引かず、元の受け手に手薄を 1 回だけ適用する。`GuardianCombatRules.cs:208` では転送する残量に元の対象の手薄を掛け、転送先に二重適用しない。肩代わり額、ジャストガード、反射、吸血、残り HP・復活・救護はこの段階の威力を変えない。
- 先の命中や撃破、ランダムな弱体、攪乱による失敗、他のキャラの未確定な操作、残光の選択待ちなどの結果を推測しない。敵の未実行の位相変更は従来の現行仕様どおり現在の位相で表示する。

### 閲覧者・再生・旧 UI

- `BattleStateDtoMapper.cs:419` で Core の予告を取得。主人公ごとに値が異なる敵だけ `intentByMember` を保存。`BattleController.Viewer` と `BattleIntentView` がルームなら認証済みの席、それ以外は `?memberId=`、命令の `participantId`、先頭主人公の順で選ぶ。再生を絞り込む `participantId` と閲覧者は別。ルームの応答には他席の候補を含めない。
- 操作キャラの切替は通信なしなので、パーティではサーバー計算済みの値を `partyControl.ts:80` で選択。再生中に消した予告を再表示しないよう、表示用の写しに候補を残さない。`ActionLog.tsx:147` と `projector.ts` で、見直す人の手札と敵の威力の視点を分けた。敵の「行動」から見直す時にもこの処理を使う。`projector.test.ts` の「仲間の手札と敵の行動を見直す間も、敵の威力は自席の記録から選ぶ」で確認。
- **記録の前後状態にある頭上の予告は変更**。当時の状態ごとに求めた値が必要で、今の手薄を過去に掛け直すと食い違うため。共有の記録自体は読み出す時に書き換えない。開始前、行動前後、AUTO、ターン解決、再送にも適用。実績の `AttackFire`（攻撃側の威力）、`DealDamage`（防御後）、予約追加量や行動の記録の差分は従来どおり。前のターンの実績と仮定の予告は別の数字になる場合がある。
- 旧 UI は共通の `intent` と `partyControl` 経由で新しい値を受け取る。専用の作り込みなし。旧 UI の実ブラウザーでの見え方は未確認。

### 既に正しかった部分の証拠

|対象|根拠|
|---|---|
|攻勢・位相・萎縮・元気の順序| `AttackDamageMath.AdjustForAttacker`（11行目）を維持。`AttackDamageMathPhaseTests.Motion_MultipliesBeforeWeak`、`Motion_StacksWithVigor`、`Intent_ShowsMotionDamage`、`CombatIntentProjectorTests.Move_effect_order_applies_strength_and_weak_per_later_hit` |
|追撃・拡散・攪乱・残光| `CombatIntentProjector.ProjectQueuedCardAttacks` と `AttackScopeRules.Resolve` の範囲・回数を維持。`DisruptionRuntimeTests.Intent_projection_uses_random_scope_and_preserves_omnistrike_priority`、`PlayerAttackingAfterimageHookTests.Afterimage_resolves_each_attack_before_changing_or_releasing_phase` |
|防御順と転送| `GuardianCombatRulesTests.Vulnerable_is_applied_only_after_target_and_cover_block`、`Barrier_runs_after_all_block_and_does_not_refund_cover`。かばう側だけが手薄でも転送は 7、元の対象だけが手薄なら 10 を新テストで確認 |
|表示・位相の色| `Actor.tsx:78–91` と `intentSummary.ts` は従来のまま。敵の 10 アタックに萎縮で 7、手薄が残れば 10。画面テストでは下記の数字を確認 |
|ターン解決| `playback.ts:102,148` の予告消去と次ターンの切替は維持。`playback.test.ts` の「行動を始めた敵の予告は消え、まだの敵の予告は残る」「手札を捨て、敵の番の幕を 1 度だけ出し、新しいターンで手札と予告が替わる」 |


## 確認結果

全件は .NET、Vitest ともに各 1 回。途中の対象テストと失敗時の再確認は全件の合計に足していない。ログは上記作業ツリーの `.artifacts/` にある。

|確認|結果|
|---|---|
|Core 関連|開発途中に 205 件、追加後に 207 件合格。かばう側のみ手薄のケースも含む最終版は全件で確認|
|Server 関連|81 件合格。単独・パーティは `BattleIntentApiTests.Solo_or_selected_party_member_sees_own_power`、ルームは `Same_room_journal_is_projected_for_each_authenticated_seat`。萎縮した敵の 10 × 2 撃を同じ記録でホスト 14 → ゲスト 20 → ホスト 14 と確認|
|Client 関連|開発途中に 9 ファイル 176 件合格。画面テストを詰めた後に 2 ファイル 27 件合格。交代・記録・ターン再生を含む|
|`dotnet test -m:1 --no-restore`|Core 3,408 件全件合格。Server 755 件中 749 件合格、4 件失敗、2 件は既存のスキップ。初回の終了コードは 1（`dotnet-all.log`）|
|Server 失敗分|保存失敗を意図的に起こす `BattleFinalizeFailureTests` で Windows イベントログへの書き込みが拒否された。テストプロセスだけ `Logging__EventLog__LogLevel__Default=None` にして同じバイナリで該当 4 件を再実行し全件合格（`server-retry.log`）。残る 2 件は `NonBattleMoveTests` の Event / Treasure の既存スキップ|
|`npx.cmd vitest run --configLoader native --pool threads --maxWorkers=3`|257 ファイル中 256 成功、3,323 件合格。残りは `skinBundles.test.ts` の本番ビルド前処理が `spawn EPERM` で失敗して 3 件スキップ。終了コード 1（`vitest-all.log`）|
|Vitest 失敗分|Vite の Windows パス確認用子プロセスが起動不可。権限申請も自動審査で `approval request failed`。一時設定で `vite.config.ts` を直接読み込み、シンボリックリンクの解決を省いて当該ファイルだけ再実行。実際の本番ビルドを含む 5 件すべて合格（`skin-native.log`）。アサーションは変更なし。一時設定は `.artifacts/local-test.mts` に移動し、納品差分には含めていない|
|`npm.cmd run lint` / `npx.cmd tsc -b`|両方成功、終了コード 0|
|差分|`git -c core.whitespace=cr-at-eol diff --check 8f838ef9 HEAD` 成功。既存の CRLF を維持した仕様書を含む|

`TargetDamagePreviewTests` の 15 件でテストした。予告と本番を照合する際は、手薄適用前に記録する `AttackFire` の代わりに、防御なし・十分な HP での `DealDamage` を使った。

- `Changing_target_matches_each_scope_in_resolved_turn` は選択を A / B にした同じ状態で `BattleEngine.EndTurn` を実行。ランダムはテスト用乱数を固定し全弾をその敵に当てた。別途、ブロック 15・バリアあり・残り HP 1 の敵でも 9 の予告は手薄で 13。
- `Pursuit_and_converted_hits_round_individually` は位相、攻勢、元気、追撃と全体化または攪乱。召喚ユニット自身の選択、退場時の選び直しと全滅時も確認。
- `Enemy_weak_and_viewer_vulnerable_match_turn_after_countdown` は手薄残り 0 / 1 / 2 と閲覧者の変更。単体の仮定と実際のかばう転送、先行弱体と残光の耐性あり・なしも解決と照合。

### 実画面とスクリーンショット

**実画面の確認と指定の 4 枚は未取得。画像ファイルはない。** 専用ポート 5361 / 5362 と作業ツリー内の `src/Client/.e2e-data` を指定。`ui-v2-together` と `ui-v2.e2e` は 2 ファイル 5 件の列挙まで成功。Playwright は起動時に `spawn EPERM` となり実行 0 件（`pw.log`、試行設定は `.artifacts/playwright.damage.config.ts`）。Chrome 単独の起動も同じエラー。Playwright と Chrome の権限申請は自動審査が `approval request failed` で拒否し、詳細な理由は返らなかった。Computer Use でもブラウザー接続が使えず、Chrome の操作は未承認だった。

以下は `BattleView.party.test.tsx` の「敵の選択で味方の3種類の威力が、操作する人の切替で敵の威力が変わる」。API 応答を模した React / jsdom の画面で、敵と操作キャラをクリックし、実際に描画した `.kv-intent__line .kv-digits` の `aria-label` を読んだ結果。レイアウト、色、実サーバー接続はここでは確認できない。

|操作|味方の単体|ランダム|全体|敵 A の頭上|
|---|---:|---:|---:|---:|
|手薄の A を選択|11|13|16|7|
|手薄のない B に変更|8|9|11|7|
|B のまま手薄が残る主人公に交代|8|9|11|10|

## 取り込み手順（親の次の指示後）

1. 取り込み先の作業ツリーで作業中の差分と同名ブランチの有無を確認する。下記は未実行。通信は不要で、ローカルの Git リポジトリからブランチを受け取る。
2. 先端が `297cb273` で、基点から上記 5 コミットだけであることを確認する。差分を確認してから親の指定した方法で取り込む。例では 5 コミットを残す。

```powershell
git fetch --no-tags 'C:\Users\Metaverse\AppData\Local\Temp\damage-preview-20261228' refs/heads/damage-preview-20261228:refs/heads/damage-preview-20261228
git log --oneline 8f838ef9..damage-preview-20261228
git diff --stat 8f838ef9..damage-preview-20261228
git merge --no-ff damage-preview-20261228
```

3. 競合しやすい箇所は、敵の計画と単体対象（`EnemyAttackingResolver`）、手薄・かばう・状態付与（`DealDamageHelper`、`EffectApplier`、`SideStatusCountdown`）、残光、ルームと行動記録の DTO・API、操作切替と記録再生、現行仕様書。並行変更がある場合は対象の選び方とヒット単位の処理、閲覧者と記録上の行動者の区別を確認する。指定の 2 仕様書に加え、退場時の選び直し、召喚の選択と合計値の説明が食い違っていた `current-attack-resolution-spec.md` も整合させた。
4. 実画面の再確認時は専用ポートと専用の `.e2e-data` を使う。試行設定を使う場合は `src/Client` に戻してから、`npx.cmd playwright test --config playwright.damage.config.ts ui-v2-together ui-v2.e2e`。これとは別に A → B の選択前後で味方・敵の頭上を各 2 枚記録し、操作キャラ交代時の敵予告も確かめる。

### 変更ファイル（26 件）

- `docs/current-attack-resolution-spec.md`
- `docs/current-battle-status-spec.md`
- `docs/current-ui-v2-spec.md`
- `src/Client/src/api/client.member.test.ts`
- `src/Client/src/api/client.ts`
- `src/Client/src/api/types.ts`
- `src/Client/src/screens/battleScreen/partyControl.ts`
- `src/Client/src/v2/battle/ActionLog.tsx`
- `src/Client/src/v2/battle/BattleView.party.test.tsx`
- `src/Client/src/v2/battle/director.party.test.ts`
- `src/Client/src/v2/battle/projector.test.ts`
- `src/Client/src/v2/battle/projector.ts`
- `src/Core/Battle/Engine/DealDamageHelper.cs`
- `src/Core/Battle/Engine/EffectApplier.cs`
- `src/Core/Battle/Engine/EnemyAttackingResolver.cs`
- `src/Core/Battle/Engine/SideStatusCountdown.cs`
- `src/Core/Battle/Projection/AfterimageIntentProjector.cs`
- `src/Core/Battle/Projection/CombatIntentProjector.cs`
- `src/Core/Battle/Projection/IntentTarget.cs`
- `src/Server/Controllers/BattleController.cs`
- `src/Server/Dtos/CombatActorDto.cs`
- `src/Server/Dtos/FinisherRecordDto.cs`
- `src/Server/Services/BattleIntentView.cs`
- `src/Server/Services/BattleStateDtoMapper.cs`
- `tests/Core.Tests/Battle/Projection/TargetDamagePreviewTests.cs`
- `tests/Server.Tests/Controllers/BattleIntentApiTests.cs`

## 判断を補った点とマスター判断待ち

- 味方は攻撃者ごとに選択先を持つため、他の主人公と召喚もそれぞれの選択先で計算した。敵は閲覧者への直撃を仮定した。元の対象とかばう側を合算しない。萎縮の例は攻撃側に適用し、受ける側の差は手薄で実現した。
- 入力時点で手薄が残り 1 の主人公は敵行動前に効果が切れる。実戦との一致を優先した。ここが紛らわしければ、状態説明に「敵の行動前に減る」と添える案がある。
- **HP の減りは未実装**。実際のブロックは手薄より先に引く。例えば威力 10、手薄あり、ブロック 4 の時、予告は 15、実際は (10 − 4) × 1.5 = 9。HP の減りを出すなら Core の状態の写しに、本番の `DealDamageHelper` と `GuardianCombatRules` で各ヒットを順に適用する。護衛、バリア、かばう、残り HP を次のヒットに引き継ぐ。単独の行動が全弾命中すると仮定した表示とテストで概算 2〜3 人日。先行者や反応を含むターン全体では、乱数や対象の退場時に何を見せるか決めたうえで概算 4〜6 人日。いずれも本番乱数を消費しない。
- **増減演出は未実装**。位相の色を保ち、同じヒット列の萎縮・手薄がない場合と比較した小さな ▲ / ▼ を数値の横に出す案。両方が付くときは丸め後の差で決め、同値は無印とする。比較基準と採用の要否はマスター判断。
