# CPUのゲージあふれ回避・封印とタイプ制限の画面契約・見切のアイコン登録（2027-01-02）

指定ツリー `tmp/cpu-gauge-codex-20270102` で master `198c5b7439dc44fdebf21c4559be1a4c19f92f71` から作業。実装コミットは `a46d60cd82b018514c4c792d2920d3baa1ab9c6c`。この報告書はその直後のコミットに含める。cti本体、他の作業ツリー、開発・公開サーバー、公開版、ローカル調整データは変更していない。

## CPUの判断と暫定値

- AUTO・マルチ代理・味方の共通評価で、将来収入2.5を先に差し引くと実残量8～10が同点になっていた。上限10を適用した実残量のうち7.5までは従来の1点、見込み収入と重なる残りは1につき暫定0.1点。ゲージ技のない味方は半分。技の配分上乗せは従来どおり。残量9で3増える時に入る1だけを評価し、捨てる2には加点しない。
- 0.1点は1手の加点0.05より大きく、温存を過大評価しないための暫定値。重なる部分にも1点を付けると、調合の固定局面 `CpuBatch_fixed` で補充の奥義を使わなくなった。調整後はこの局面も合格。強い技を後に残す、攻勢を付けてから発動するなどの比較は通常の探索で行う。
- 敵と味方化した敵の自動技、ジャストガード調整のために末尾で使う技は `CpuTurnSearch.Gauge.cs` で同じ組の技と札を別順でも試す。上限に達した札以降で、同じ対象のまま先払いでき、行動後とターン解決後の実残量がともに増え、防御調整の結果が変わらず評価が下がらない時だけ移す。敵の奥義の必要量確保、戦技→奥義の順、各1回の制限を維持。実際の予約順でイベント・残量・再生用の前後状態を記録する。敵の通常札の点にはゲージの将来点を加えていない。
- 停滞中はあふれ回避の前倒しをせず、通常探索も同点なら札を先にする。終撃の追加ゲージだけ停滞を無視していたため、実行側も修正。コンボリセットと技の支払いは維持した。
- 追加の順序比較は上記の末尾に技をまとめる場合だけで、両順の先読みに1組2ノードを使う。上限は据え置き。ドローや乱数を含む未確定の手順、残り予算不足、貪欲法への切替時にはこの追加比較をしない。探索用乱数のみを使用。速度・バランスの実測は行っていない。

## 画面側への引き継ぎ

既存DTOで判定できるため追加フィールドはない。参加者の `actorInstanceId` と `allies[].instanceId` を照合し、本人の `statuses` を使う。各状態値が残りターンで、キーなしは0として扱う。

| 対象 | 判定 |
|---|---|
| 戦技・奥義 | `participants[].characterSkillsRestricted` は実行と同じ `SleepRules.CharacterSkillsRestricted`。封印の鎖は `statuses.seal > 0` で両技に付く。休眠だけでも禁止フラグが立つ。`skillRestrictions` は技ごとの効果条件。予約済みの敵の技は封印で取り消さない。 |
| カード | 本人の `hand[].cardPlayRestricted` と `cardPlayRestrictionReason` は `PlayCard` と同じ `BattleCardCostCalculator.GetPlayRestrictionReason`。理由 `bind` はアタック、`silence` は非アタック。全カード禁止・休眠が重なると `curse`・`sleep` が優先。重複中の残りターンは `statuses.bind`・`statuses.silence` から取得。 |
| 見切 | 状態ID `mikiri`。共通の `statusIcon('mikiri')` が `/assets/icons/status/mikiri.png` を返す。堅陣は `defensiveStance` → `defensive_stance.png` のまま。 |

競合注意箇所は `src/Client/src/presentation/assets.ts`（堅陣への別名を解除）、`src/Client/src/screens/battleScreen/dtoAdapter.test.ts`（期待パス）、`docs/current-battle-status-spec.md`。画像原本 `art/source/icons/status/mikiri.png` と配信用 `src/Client/public/assets/icons/status/mikiri.png` はClaude側で統合する。このツリーにはPNGがないため、単独では画像を表示できない。画面の描画・演出・管理画面は変更していない。

## 確認

- Core 560件、Server 84件、いずれも失敗・スキップ0。上限・一部あふれ・コンボ途中で満タン・戦技と奥義の両方・温存・条件付き効果・停滞・終撃・防御調整・敵の二重予約防止・味方化した敵・参加者別DTOと休眠の重複を含む。初回のServer並列ビルドは復元後に進まず、残ったMSBuildワーカーを終了。単一ワーカーで再確認した。
- Vitest 3ファイル71件成功。通常起動の `spawn EPERM` と権限申請の `approval request failed` を受け、nativeローダーとスレッドで実行。Client変更2ファイルのESLint、差分の空白検査も成功。
- 指示範囲に合わせ、全件テスト・バランス計測・ラン通し試遊・統合E2E・画像の実表示確認は未実施。

```powershell
dotnet test tests/Core.Tests --no-restore -m:1 -p:UseSharedCompilation=false --filter "FullyQualifiedName~CpuGaugePlanningTests|FullyQualifiedName~CpuJustGuardTests|FullyQualifiedName~CpuTurnSearch|FullyQualifiedName~CpuProxyReviewTests|FullyQualifiedName~CpuAlchemyTests|FullyQualifiedName~CpuNextTurnTests|FullyQualifiedName~CpuSearchContentSmokeTests|FullyQualifiedName~AutoTargetingParityTests|FullyQualifiedName~AutoReplayTargetingTests|FullyQualifiedName~EnemyJudgementTests|FullyQualifiedName~BattleCpuSkillUseTests|FullyQualifiedName~BattleCpuPlanningCoordinatorTests|FullyQualifiedName~BattlePartyCpuHeroTests|FullyQualifiedName~CpuCardPlayPolicyTests|FullyQualifiedName~EnemyCardPlannerTests|FullyQualifiedName~SummonActsAtOnceTests|FullyQualifiedName~BattleEngineCardAbilityRuntimeTests|FullyQualifiedName~ExpandedBattleStatusTests|FullyQualifiedName~ClassTraitTests|FullyQualifiedName~GuardianCombatRulesTests"
dotnet test tests/Server.Tests --no-restore -m:1 -p:UseSharedCompilation=false --filter "FullyQualifiedName~BattleStateDtoMapperTests|FullyQualifiedName~BattleReplayDtoMapperTests|FullyQualifiedName~CpuSearchLoggingTests|FullyQualifiedName~BattleActionJournalComposerTests|FullyQualifiedName~EnemySkillDtoTests|FullyQualifiedName~BattleControllerComboSkillTests"
Set-Location src/Client
npx vitest run src/screens/battleScreen/dtoAdapter.test.ts src/v2/battle/battleModel.test.ts src/v2/battle/checkBoard.test.ts --configLoader native --pool=threads --maxWorkers=3
npx eslint src/presentation/assets.ts src/screens/battleScreen/dtoAdapter.test.ts
```

## 受け渡し

元の `.git` は `index.lock` を作成できず、ステージの権限申請も `approval request failed` となった。元のHEADとインデックスを維持し、書き込み可能な同一ツリー内の `.artifacts/cpu-gauge/delivery.git` でコミットした。元のツリーにはファイル差分が残る。未追跡の指示書・ローカルデータ・作業用ファイルはコミット対象外。

- bundle は `.artifacts/cpu-gauge/2027-01-02-codex-cpu-gauge.bundle`
- 参照は `refs/heads/codex/cpu-gauge-20270102`。起点 `198c5b74` を持つリポジトリ向け。実装と報告書の2コミットを含む。
