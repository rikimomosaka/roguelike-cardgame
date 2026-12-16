# カード1枚の中での対象統一（2026-12-16）

指示書: `docs/agent-log/2026-12-16-claude-card-target-instruction.md`
前回の報告: `docs/agent-log/2026-12-16-claude-auto-targeting2-report.md`

## 結論

| 依頼 | 結果 |
|---|---|
| 1. 弱体もアタックの移り先へ | 直した。残光の再実行では、弱体もアタックも同じ敵に付く |
| 2. 同種の問題 | ほかに 4 種類見つかり、全部直した（下の表） |
| 3. テスト | 21 件を新設。修正前は 18 件が失敗、修正後は全部合格 |
| 4. 仕様書 | 「攻撃の対象」の節に決まりを書いた |
| 5. コミット | していない。対象ファイルは最後の一覧（前々回からの 3 回分） |

**決めてほしいこと**が 1 つある（「残っている点」の 1）。

## 1. 原因と直し方

アタックは、選んでいる敵が倒れていれば別の敵を選び直していた。
弱体などは、倒れているかどうかを見ずに、選んでいる敵へそのまま付けていた。

カードの実行を始める時に、対象を 1 回だけ決めるようにした。アタック・弱体・位相・条件は、どれもその対象を見る。
決め方は新しい `CardTargetRules` の 1 か所にまとめた。
選び直す時の相手は今までのアタックと同じで、残っている敵のうち一番前の枠の敵。

## 2. 同種の問題の確認

### 直した物

| 場面 | 修正前 |
|---|---|
| 残光の再実行 | 弱体・毒・位相の変更が、倒れた敵に付いていた |
| 敵の攻撃の前に発動する伏策 | 同じ。カードに刻印した弱体も、倒れた敵に付いていた |
| アーツ・レリック・特性（敵を倒した時など） | 同じ |
| 味方の登場時行動 | 敵の登場時行動の間に対象が倒れると、同じ |
| 敵のカードの単体弱体 | アタックは一番前の味方に当たるのに、弱体は**プレイヤーが選んでいる味方**に付いていた |

- 手動・AUTO・CPU のメンバー・召喚ユニットは同じエンジンの処理を通るので、まとめて直っている。AUTO の先読みにも入る。
- 召喚ユニットの再実行で対象が変わっても、主人公が選んでいる敵は変わらない。
- 敵のカードの件は、今のデータでは起きない（敵のアタックと弱体は、今は全部「全体」）。単体の弱体を作った時に出る不具合だった。

### もとから合っていた物

- ふつうに使ったカード・ポーション・戦技・奥義・再演
- 途中で手札などを選ぶカード（選んでいる間は、対象を変えられない）

### 変えなかった物

- **「当たった敵に弱体」だけの効果**（今あるのはレリック 2 つ: `claw_earring`・`nyango_bell`）は、当たった敵に付く。
  その敵が倒れても、当たっていない敵へは移さない。同じ効果に単体アタックもあって、それが移る時だけ一緒に移す。
- **残光・再演で再実行するのはカード本来の効果だけ**で、刻印した効果は含まない（前からの仕様）。
- 敵の弱体は、アタックした味方が同じ行動の途中で倒れたら無駄になる（アタックの残りと同じ扱い）。

## 3. 今のカードへの影響

「アタック + 敵 1 体の弱体」のカードは 5 枚ある。

- ユニバーサル: `universal_rare_deterrence`・`universal_epic_breakthrough`
- タクティシャン: `tactician_basic_disrupting_shot`・`tactician_rare_virulent_shot`・`tactician_epic_venomous_finale`

`tmp/auto-targeting-sim/` のシミュレーションは 11:17 に終わっていて、今回の修正より前の物。
計測したストライカー 3 人の初期デッキに上の 5 枚は入っていないので、数字は動かない見込み（指示どおり、こちらでは流していない）。

## 4. テスト結果

| 範囲 | 結果 |
|---|---|
| 新しいテスト `CardTargetUnityTests`（修正前） | 21 件中 18 件失敗。合格した 3 件は、変えてはいけない挙動の見張り |
| 同（修正後） | 21 件合格 |
| Core の全テスト | 2,923 件合格・失敗 0 |
| サーバーの全テスト | 637 件合格・失敗 0・スキップ 2 |

新しいテストの 1 件は、途中で差し替えた。はじめは「残光で刻印も再実行される」と思い込んで書いていたが、仕様では再実行しない。
代わりに「刻印した弱体 + 伏策」のテストにし、修正を外すと失敗することも確かめた。

クライアントは変更が無いので、クライアントのテストと E2E は流していない。

## 5. 仕様書

- `docs/current-battle-status-spec.md`: 「攻撃の対象」の節に「カード 1 枚の対象は、いつも同じ 1 体」を足した（経路ごとの決まりと例も）。
- `docs/current-enemy-card-ai-spec.md`: 敵の単体弱体は、アタックと同じ味方に付くと書いた。
- `docs/current-cpu-card-play-policy.md`・`CLAUDE.md`: 同じ決まりを短く書いた。

## 6. 残っている点（実装していない）

1. **カードを使った後に対象が変わった時**（決めてほしいこと）: ふつうに使ったカードの弱体はその場で付き、アタックはターンの終わりに当たる。
   そのため、カードを使った後で対象を選び直した時や、先に動いた味方が対象を倒した時は、アタックだけが別の敵へ移り、付いた弱体は元の敵に残る。
   **今のままを勧める。** 弱体はもう効いた後で、移すと「別の敵を弱体してから攻撃する」という使い方ができなくなるため。
2. **アタックがランダムや全体に変わる時**（攪乱・全体化）: 弱体は、選んでいる敵に付く。
3. **敵が自分の仲間 1 体を強化・回復するカード**: 今のデータには無いが、作るとプレイヤーが選んでいる敵に効く。作る時に、誰に効くかを決める必要がある。
4. **敵がカースなどを山へ混ぜる行動**: パーティ・ルームでは、いつも先頭のメンバーの山に入る（コードを読んだ範囲。対象の指定とは別の話なので触っていない）。

## 7. コミット対象（3 回分の一式）

```
CLAUDE.md
docs/current-battle-status-spec.md
docs/current-cpu-card-play-policy.md
docs/current-enemy-card-ai-spec.md
docs/agent-log/2026-12-16-claude-auto-targeting-instruction.md
docs/agent-log/2026-12-16-claude-auto-targeting-report.md
docs/agent-log/2026-12-16-claude-auto-targeting2-instruction.md
docs/agent-log/2026-12-16-claude-auto-targeting2-report.md
docs/agent-log/2026-12-16-claude-card-target-instruction.md
docs/agent-log/2026-12-16-claude-card-target-report.md
src/Core/Battle/Engine/BattleEngine.CardAbilities.cs
src/Core/Battle/Engine/BattleEngine.PlayCard.cs
src/Core/Battle/Engine/BattleEngine.SetTarget.cs
src/Core/Battle/Engine/BattleEngine.UsePotion.cs
src/Core/Battle/Engine/CardTargetRules.cs
src/Core/Battle/Engine/CharacterTraitRuntime.cs
src/Core/Battle/Engine/ContingencyResolutionEngine.cs
src/Core/Battle/Engine/Cpu/CpuTurnSearch.cs
src/Core/Battle/Engine/CpuCardPlayPolicy.cs
src/Core/Battle/Engine/EffectApplier.cs
src/Core/Battle/Engine/EffectConditionEvaluator.cs
src/Core/Battle/Engine/EnemyAttackingResolver.cs
src/Core/Battle/Engine/EnemyOpeningActions.cs
src/Core/Battle/Engine/PlayerAttackingResolver.cs
src/Core/Battle/Engine/PowerTriggerProcessor.cs
src/Core/Battle/Engine/RelicTriggerProcessor.cs
tests/Core.Tests/Battle/Engine/CardTargetUnityTests.cs
tests/Core.Tests/Battle/Engine/Cpu/AutoReplayTargetingTests.cs
tests/Core.Tests/Battle/Engine/Cpu/AutoTargetingParityTests.cs
tests/Core.Tests/Battle/Engine/Cpu/CpuTurnSearchGimmickTests.cs
tests/Core.Tests/Battle/Engine/Cpu/CpuTurnSearchTargetAndRolloutTests.cs
tests/Core.Tests/Battle/Engine/SingleAttackTargetLockTests.cs
```

`2026-12-16-codex-*`・`2026-12-16-blink-spec/`・`2026-12-16-shion-closed-eye/` は別の作業の物なので、含めない。

## 8. 開発サーバー

この作業環境ではポートの確認が許可されていないので、5114・5173 が動いているかは分からない。
動いていても、今回の修正はサーバーを再起動するまで反映されない。
