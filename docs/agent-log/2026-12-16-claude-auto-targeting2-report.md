# AUTO対象修正の続き: 残撃・残光の確認とシミュレーション（2026-12-16）

指示書: `docs/agent-log/2026-12-16-claude-auto-targeting2-instruction.md`
前回の報告: `docs/agent-log/2026-12-16-claude-auto-targeting-report.md`

## 結論

| 依頼 | 結果 |
|---|---|
| 1. 前提と実装の一致 | 一致している。直す所は無かった |
| 2. AUTO が残光の移り先まで最適化できているか | ほぼできていた。探索が上限で打ち切られた時の見落としを 1 つ直した |
| 3. 仕様書 | 書いた |
| 4. シミュレーションの測り直し | **できていない。** 実行が、この作業環境の許可設定で止められた |
| 5. コミットできる形 | 作業フォルダーに未コミットで残した。対象ファイルは下の一覧 |

## 1. 前提と実装の一致

- **予約した単体アタック**: 選んでいる 1 体に固定。倒れたら残りは無駄。
- **残光の再実行**: 保存したカード 1 枚ごとに改めて始まる。始まる時に対象がもういなければ、残っている一番前の敵へ当たる。
  1 枚の中の連続攻撃は、その 1 枚の対象に固定。

前回の修正は予約した攻撃だけに掛かり、残光の移り先には触れていない。どちらもテストで確かめた。

「残撃」という用語は、ゲームのデータ・仕様書・コードに見つからなかった。
残光のほかに「その時点で改めて始まる攻撃」に当たる物は次のとおりで、どれも始まる時に対象を決め直す。

- ヒットした時の効果で出る単体アタック
- 敵の攻撃の前に発動した伏策の単体アタック
- 自分の番が後から来る味方（召喚ユニットなど）の攻撃
- 追撃で対象が倒れた後に始まる、予約の攻撃（追撃そのものは敵全体への攻撃）

別の物を指していたら教えてほしい。

## 2. AUTO の最適化

AUTO は、エンジンの本物の解決でターン終了まで先読みして点を付ける。残光の移り先は、はじめから点に入っていた。

**総当たりとの比較**: 敵 2〜3 体・残光 1〜3 の 9 場面で、手動でできる全部の使う順と全部の対象を試し、AUTO の計画と比べた。
9 場面とも、手動の最善と同じ点だった（取りこぼしも、手動でできない手も無い）。

**直した見落とし**: 探索が上限で打ち切られた時は、最後に計画の対象を別の敵へ移して確かめる。
この時、計画の終わりに残る敵しか試さず、残光で倒れる敵を先に狙う計画を見ていなかった。

- 例: 攻撃の合計 20（最後の 1 枚が 10）+ 残光 2、敵は A（HP 10）・B（20）・C（10）。
  A から狙うと C が残る。B から狙うと、残光が A と C に届いて全滅できる。
- 倒れる敵も試すようにした（`CpuTurnSearch.TargetVariants`）。この場面のテストは、修正なしで失敗し、修正ありで通る。

## 3. 仕様書

- `docs/current-battle-status-spec.md`: 「攻撃の対象」の節を足した。予約は固定、改めて始まる攻撃の決め直しは正しい挙動、と明記。
- `docs/current-cpu-card-play-policy.md`: §2 の 7 に、探索での扱いを書いた。
- `CLAUDE.md`: 残光の決め直しを潰さないよう書いた。

## 4. シミュレーション（未実施）

環境変数（`RCG_SIM_OUT` など）を付けた実行が、許可の要る操作として止められた。
1 回目は変数を使った繰り返し、2 回目は変数の無い 1 本の形で、どちらも止められたので、別の形では流していない。
修正後の勝率・ターン数・残り HP は分からない。仕様書の数字には「修正前の計測」という注記を残してある。

### 修正前の数字（比べる相手）

12-13 の計測を使える。その後に変わったストライカー 3 人の初期デッキのカードは決着斬りだけで、採用した案 A はセラについて計測済み。

- セラ: `docs/agent-log/2026-12-13-balance-prep/results/fs-a.md`
- シオン・カイン: `docs/agent-log/2026-12-13-balance-prep/results/base.md`

最初の層で敵が 2 体以上の 10 戦闘（golems・cave_bats3・goblin_gang・mushrooms・slime_rush・thugs・wildlife・cave_bats・louse_pair・small_slimes）の平均。
上の表の丸めた値から計算した。

| 修正前 | 勝率 | ターン | 残り HP |
|---|---:|---:|---:|
| セラ | 100% | 3.23 | 93.5% |
| シオン | 100% | 3.07 | 91.1% |
| カイン | 100% | 3.12 | 94.9% |

### 流すコマンド（Git Bash、リポジトリの直下）

12-13 と同じ種・同じ 200 回。前回の実績は、セラが 5 分半、カインが 10 分 23 秒、3 人まとめて 17 分ほど。
10 分を超えそうなら `RCG_SIM_RUNS=100` を付ける（修正前とは回数が違うので、小さい差は読めなくなる）。

```bash
DOTNET_gcServer=1 RCG_SIM_CHARACTERS=default RCG_SIM_OUT=C:/Users/Metaverse/projects/roguelike-cardgame/tmp/auto-targeting-sim/after-sera.md dotnet test tests/Core.Tests -c Release --artifacts-path tmp/auto-targeting-artifacts-release --filter "FullyQualifiedName~Writes_the_comparison_table_when_requested"
DOTNET_gcServer=1 RCG_SIM_CHARACTERS=striker_shion RCG_SIM_OUT=C:/Users/Metaverse/projects/roguelike-cardgame/tmp/auto-targeting-sim/after-shion.md dotnet test tests/Core.Tests -c Release --artifacts-path tmp/auto-targeting-artifacts-release --filter "FullyQualifiedName~Writes_the_comparison_table_when_requested"
DOTNET_gcServer=1 RCG_SIM_CHARACTERS=striker_cain RCG_SIM_OUT=C:/Users/Metaverse/projects/roguelike-cardgame/tmp/auto-targeting-sim/after-cain.md dotnet test tests/Core.Tests -c Release --artifacts-path tmp/auto-targeting-artifacts-release --filter "FullyQualifiedName~Writes_the_comparison_table_when_requested"
```

## 5. テスト結果

| 範囲 | 結果 |
|---|---|
| Core の全テスト | 2,902 件合格・失敗 0 |
| サーバーの全テスト | 637 件合格・失敗 0・スキップ 2 |

クライアントは変更が無いので流していない。E2E も流していない。

## 6. コミット対象（前回と今回の修正一式）

前回ブランチの作成が止められたので、今回は試していない。下のファイルだけを対象にする。

```
CLAUDE.md
docs/current-battle-status-spec.md
docs/current-cpu-card-play-policy.md
docs/agent-log/2026-12-16-claude-auto-targeting-instruction.md
docs/agent-log/2026-12-16-claude-auto-targeting-report.md
docs/agent-log/2026-12-16-claude-auto-targeting2-instruction.md
docs/agent-log/2026-12-16-claude-auto-targeting2-report.md
src/Core/Battle/Engine/BattleEngine.PlayCard.cs
src/Core/Battle/Engine/BattleEngine.SetTarget.cs
src/Core/Battle/Engine/BattleEngine.UsePotion.cs
src/Core/Battle/Engine/Cpu/CpuTurnSearch.cs
src/Core/Battle/Engine/CpuCardPlayPolicy.cs
src/Core/Battle/Engine/EffectApplier.cs
src/Core/Battle/Engine/PlayerAttackingResolver.cs
tests/Core.Tests/Battle/Engine/Cpu/AutoReplayTargetingTests.cs
tests/Core.Tests/Battle/Engine/Cpu/AutoTargetingParityTests.cs
tests/Core.Tests/Battle/Engine/Cpu/CpuTurnSearchGimmickTests.cs
tests/Core.Tests/Battle/Engine/Cpu/CpuTurnSearchTargetAndRolloutTests.cs
tests/Core.Tests/Battle/Engine/SingleAttackTargetLockTests.cs
```

`blink-spec` と `shion-closed-eye` の未追跡ファイルは別の作業の物なので、含めない。

## 提案（実装していない）

- **残光で再実行するカードの弱体**: 対象がもう倒れている時、アタックは別の敵へ移るが、同じカードの「敵 1 体を弱体」は移らず、倒れた敵を選んだままになる（コードを読んだ範囲。テストはしていない）。
  アタックと同じく移すかどうかは、決めてもらえれば直せる。
