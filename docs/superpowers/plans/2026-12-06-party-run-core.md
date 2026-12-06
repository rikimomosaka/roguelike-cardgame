# パーティラン（Core）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Core だけで、2〜4 人のパーティが 1 つのランを戦闘から次のマスまで進められるようにする（画面と API は次の計画）。

**Architecture:** 戦闘は今ある「戦場のキャラ（`CombatActor`）+ 参加者（`BattleParticipantState`）」の作りをそのまま使い、パーティのメンバー 1 人につき主人公の actor 1 体と参加者 1 人を作る。
戦闘の外は、今ある `RunPartyAccess.ProjectMemberToRoot` / `CommitRootToMember`（メンバーを 1 人用の処理に通して戻す）を使い、1 人用の処理を書き直さない。
1 人のランは、乱数の引く順番も含めて今と同じ結果になること（既存のテストを変えずに通す）。

**Tech Stack:** C# .NET 10（`src/Core`）、xUnit（`tests/Core.Tests`）。Core は Server / Client に依存しない。

**Spec:** [docs/proposed-multiplayer.md](../../proposed-multiplayer.md)（§2.3 マップ、§2.5 人数の補正、§4 段階 1）、
[docs/current-party-run-foundation-spec.md](../../current-party-run-foundation-spec.md)（§2 保存モデル、§5 確定済みの将来仕様）、
[docs/current-participant-cpu-replay-spec.md](../../current-participant-cpu-replay-spec.md)。

この計画は段階 1 の前半（Core）。後半（Server の API をメンバー指定にする・戦闘画面でキャラを切り替える・戦闘の外の画面・2〜4 人の開始の解禁）は、
この計画が終わってから別の計画にする。それまで 2〜4 人のラン開始は今までどおり Server が拒否する。

## Global Constraints

- 1 人のランは今と同じ結果。既存の Core テスト 2462 本・Server テスト 523 本を、期待値を書き換えずに通す（書き換えるのは、この計画が意図して変える所だけ）。
- 主人公の actor は全員 `DefinitionId == "hero"`。`InstanceId` はスロット 0 が `"hero_inst"`（今のまま）、スロット n（1〜3）が `"hero_inst_{n}"`。
- 参加者の ID はメンバーの ID と同じ（`"player:0"`〜`"player:3"`）。先頭（`Participants[0]`）はホストで、今までどおり `BattleState` 直下の値と同じ中身を持つ。
- 敵の HP とブロックは人数倍（2 人 200%、3 人 300%、4 人 400%。1 人は 100%）。倍率の計算は切り上げ。倍率はデータで持つ。
- 敗北は「人間が操作する主人公（参加者の `ControllerKind == Human`）が 1 人も生きていない」。
- マップに効く物は全員に効く。？マスの出やすさを変えるレリックは、マスの種類ごとに、メンバーの中で一番強い 1 人分だけ効く（足し算しない）。
- C# は record を使う。Core に ASP.NET・通信の using を入れない。日本語コメント可。
- コミットはタスクごと。メッセージの最後に `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`。push も毎回。

## Review Focus

仕様から出てくるが、放っておくとテストされない所。それぞれ持ち主のタスクにテストを入れてある。

1. **1 人のランが変わらない**（乱数の引く回数が 1 回でも増えると、既存の乱数依存テストが全部ずれる）→ Task 1・Task 5。
2. **勝った戦闘の中で倒れたメンバー**: 次の戦闘へ HP 0 のまま進むと、開始した瞬間に倒れている。HP 1 で戻す → Task 2。
3. **CPU が操作するメンバーだけが生き残った**: 続行せず敗北 → Task 3。
4. **ホスト以外が出した召喚**: 持ち主の参加者に付き、召喚が倒れたらその人の捨札へ戻る（ホストの捨札へ行かない）→ Task 1。
5. **古いセーブ（v8）**: 能力値の補正をメンバーへ移す時、ホストが今の値を受け継ぐ → Task 6。

---

### Task 1: 戦闘の開始でパーティ全員を出す

**Files:**
- Modify: `src/Core/Battle/Engine/BattleEngine.cs`（`Start`）
- Modify: `src/Core/Battle/State/CombatActor.cs`（`CharacterId` を足す）
- Create: `src/Core/Battle/Engine/BattlePartySetup.cs`（メンバー 1 人分の actor と参加者を作る処理を `Start` から出す）
- Test: `tests/Core.Tests/Battle/Engine/BattlePartyStartTests.cs`

**Interfaces:**
- Consumes: `RunPartyAccess.EffectiveMembers(RunState)`、`RunPartyAccess.ProjectMemberToRoot(RunState, string memberId)`、
  `BattleParticipantAccess.InitializePrimary` / `Add`、`RunState.NewPartyRun`（`RunState.cs` の 2〜4 人用の作成。名前は実物に合わせる）。
- Produces:
  - `CombatActor.CharacterId`（`string?`、init。主人公だけ入る。召喚と敵は null）。
  - 主人公の actor: `DefinitionId "hero"`、`InstanceId` は Global Constraints のとおり、`SlotIndex` と `OwnerPlayerSlot` はメンバーの `SlotIndex`、`OwnerActorInstanceId` は自分。
  - 参加者: `ParticipantId == MemberId`、`CharacterId`、`OwnerPlayerSlot`、`OwnedRelicIds`・`Potions` はそのメンバーの物、
    `ControllerKind` はメンバーの `ControlMode`（`Human`→`Human`、`Cpu`→`Cpu`）。並びはスロット順。

- [ ] **Step 1: 失敗するテストを書く**（`BattlePartyStartTests`。カタログは `EmbeddedDataLoader.LoadCatalog()`、キャラは `default`・`striker_shion`・`striker_cain`）

```csharp
[Fact] public void Solo_start_is_unchanged()            // NewSoloRun と「メンバー 1 人の NewPartyRun」で、同じ seed の Start の結果（状態と出来事）が一致する
[Fact] public void Each_member_gets_a_hero_actor()      // 3 人: Allies に hero が 3 体。InstanceId = hero_inst / hero_inst_1 / hero_inst_2、CharacterId と HP・MaxHp が各メンバーの物
[Fact] public void Each_member_gets_its_own_participant() // Participants の ID が player:0..2。山札 + 手札の枚数 = 各メンバーのデッキ枚数。手札 = 各キャラの DrawPerTurn、エナジー = 各キャラの EnergyPerTurn
[Fact] public void Members_do_not_share_cards()         // 全参加者のカードの InstanceId に重複が無い
[Fact] public void Stats_and_relics_are_per_member()    // メンバー 1 だけが攻撃力 +1 のレリックを持つ時、その hero だけ AttackPower が 1 高い。参加者の OwnedRelicIds も各自の物
[Fact] public void Cpu_member_becomes_a_cpu_participant() // ControlMode.Cpu のメンバーの参加者は ControllerKind.Cpu
[Fact] public void Summon_of_a_guest_belongs_to_the_guest() // player:1 が召喚カードを使う → 召喚の OwnerPlayerSlot == 1、カードは player:1 の SummonHeld。召喚が倒れたら player:1 の捨札へ戻る
```

- [ ] **Step 2: 落ちるのを確かめる** — `dotnet test tests/Core.Tests --filter BattlePartyStartTests`。期待: 3 人のテストが「hero が 1 体」などで失敗。
- [ ] **Step 3: 実装**
  - `BattlePartySetup.CreateHero(RunState memberProjectedRun, RunPartyMemberState member, DataCatalog catalog, BattleStartBonuses bonuses) : CombatActor`
    と `BattlePartySetup.CreateDeck(RunPartyMemberState member, IRng rng, bool keepOrder) : ImmutableArray<BattleCardInstance>` を作り、`Start` の今の処理をここへ移す。
    能力値・エナジー・ドローは、今と同じ計算を `ProjectMemberToRoot` したランに掛ける。
  - カードの `InstanceId`: スロット 0 は今のまま `card_inst_{idx}`、スロット n は `card_inst_p{n}_{idx}`。
  - 乱数の順番: ホストの山札のシャッフル → 今までの処理（ターン 1 開始・戦闘開始時レリック）→ その後にスロット順でほかのメンバーの山札のシャッフルと初期手札。
    こうすると 1 人の時の乱数の列が変わらない。
  - ほかのメンバーの初期手札・エナジー・戦闘開始時レリックは、召喚した参加者が初期手札をもらう今の処理と同じ道（参加者を直下へ映して処理し、戻す）を使う。
  - 先制行動（敵 → 味方）は、全員の初期手札が配られた後のまま。
- [ ] **Step 4: 通るのを確かめる** — 上のフィルタで PASS。続けて `dotnet test tests/Core.Tests` が全部 PASS（期待値の書き換えなし）。
- [ ] **Step 5: Commit** — `feat(core): battle start creates a hero and a participant for every party member`

### Task 2: 戦闘の終了を各メンバーへ書き戻す

**Files:**
- Modify: `src/Core/Battle/Engine/BattleEngine.Finalize.cs`、`BattleSummary` の定義ファイル
- Test: `tests/Core.Tests/Battle/Engine/BattlePartyFinalizeTests.cs`

**Interfaces:**
- Consumes: Task 1 の actor・参加者の決まり。
- Produces: `BattleSummary.Members : ImmutableArray<BattleMemberResult>`、
  `record BattleMemberResult(string MemberId, int FinalHp, bool Fell, ImmutableArray<string> ConsumedPotionIds)`。
  `BattleSummary.FinalHeroHp` と `ConsumedPotionIds` はホストの値のまま残す（今の呼び出し側を壊さない）。

- [ ] **Step 1: 失敗するテストを書く**

```csharp
[Fact] public void Victory_writes_hp_and_potions_back_to_each_member() // 各メンバーの CurrentHp = その hero の HP、Potions = その参加者の Potions
[Fact] public void A_member_who_fell_in_a_won_battle_returns_with_1_hp() // 勝利時に HP 0 の hero のメンバーは CurrentHp == 1、Fell == true
[Fact] public void Defeat_ends_the_run_for_everyone()                  // Progress == GameOver。HP は 0 のまま書く
[Fact] public void Solo_finalize_is_unchanged()                        // 1 人: 今のテストと同じ値、Members は 1 件
```

- [ ] **Step 2: 落ちるのを確かめる** — `--filter BattlePartyFinalizeTests`。
- [ ] **Step 3: 実装** — `Finalize` の hero の探し方を「`OwnerPlayerSlot` がメンバーのスロットと同じ `hero`」に変え、メンバーごとに書き戻す。
  最後に `RunPartyAccess` でホストを直下へ映し直す（直下はホストの写し、の決まりを保つ）。
- [ ] **Step 4: 通るのを確かめる** — フィルタと全体。
- [ ] **Step 5: Commit** — `feat(core): battle finalize writes results back to each party member`

### Task 3: 敗北の決まりと、倒れた主人公の扱い

**Files:**
- Modify: `src/Core/Battle/Engine/BattleOutcomeResolver.cs`（97 行目付近）、`src/Core/Battle/Engine/BattleEngine.Ready.cs`、`src/Core/Battle/Engine/BattleEngine.SetTarget.cs`（20 行目付近）
- Test: `tests/Core.Tests/Battle/Engine/BattlePartyOutcomeTests.cs`

**Interfaces:**
- Produces: 「生きている参加者」= 自分の hero が生きている参加者。倒れた主人公の参加者は、READY の待ち合わせに数えず、コマンドを受け付けない。

- [ ] **Step 1: 失敗するテストを書く**

```csharp
[Fact] public void Battle_continues_while_one_human_hero_lives()     // 3 人中 2 人が倒れても Outcome は Pending
[Fact] public void Battle_is_lost_when_only_cpu_heroes_remain()      // 人間 1 + CPU 1 で人間が倒れる → Defeat
[Fact] public void A_fallen_hero_is_not_waited_for()                 // 倒れた人が READY でなくても、残り全員の READY でターンが解決する
[Fact] public void A_fallen_hero_cannot_act()                        // 倒れた参加者の PlayCard は InvalidOperationException
[Fact] public void Default_ally_target_skips_fallen_heroes()         // 味方の既定の対象は、生きている hero のうちスロットが一番小さい物
```

- [ ] **Step 2: 落ちるのを確かめる。**
- [ ] **Step 3: 実装** — 敗北の判定を Global Constraints のとおりにする。hero は倒れても Allies に残す（召喚と違い片付けない。今も `SummonCleanup` は hero を除いている）。
- [ ] **Step 4: 通るのを確かめる** — フィルタと全体。
- [ ] **Step 5: Commit** — `feat(core): party defeat rule and fallen heroes`

### Task 4: 人数による敵の補正

**Files:**
- Create: `src/Core/Data/Party/scaling.json`（組み込みリソース。ほかの `Data/*` と同じ登録の仕方）
- Create: `src/Core/Data/PartyScaling.cs`（record と読み込み）
- Modify: `src/Core/Data/DataCatalog.cs` と `EmbeddedDataLoader`（`PartyScaling` を持たせる）
- Modify: `src/Core/Battle/Engine/BattleEngine.cs`（敵の HP）、`src/Core/Battle/State/BattleState.cs`（`EnemyScalePercent`）、
  敵の召喚で HP を決めている所、`src/Core/Battle/Engine/EffectApplier.cs`（敵側のブロック獲得）
- Test: `tests/Core.Tests/Battle/Engine/BattlePartyScalingTests.cs`

**Interfaces:**
- Produces:
  - `scaling.json`: `{ "enemyHpPercent": { "1": 100, "2": 200, "3": 300, "4": 400 }, "enemyBlockPercent": { "1": 100, "2": 200, "3": 300, "4": 400 } }`
  - `record PartyScaling(IReadOnlyDictionary<int,int> EnemyHpPercent, IReadOnlyDictionary<int,int> EnemyBlockPercent)`、`DataCatalog.PartyScaling`。
  - `BattleState.EnemyHpScalePercent` / `EnemyBlockScalePercent`（`int`、init、既定 100）。人数は戦闘を始めた時のメンバーの数（CPU も数える）。

- [ ] **Step 1: 失敗するテストを書く**

```csharp
[Theory] [InlineData(1, 100)] [InlineData(2, 200)] [InlineData(3, 300)]
public void Enemy_hp_is_multiplied_by_party_size(int members, int percent) // 敵の MaxHp == def.Hp * percent / 100
[Fact] public void Event_enemy_hp_bonus_stacks_with_party_scaling()   // EnemyHpPercent 150 と 2 人 → def.Hp * 150/100 * 200/100（切り上げは 1 回、最後に）
[Fact] public void Enemies_summoned_mid_battle_are_scaled_too()
[Fact] public void Enemy_block_gain_is_multiplied_and_ally_block_is_not() // 2 人: 敵が 6 ブロックのカード → 12。味方の 6 ブロックは 6 のまま
[Fact] public void Scaling_data_must_cover_one_to_four_players()      // 欠けていたらカタログの検査で落とす
```

- [ ] **Step 2: 落ちるのを確かめる。**
- [ ] **Step 3: 実装** — 行動の予測（`PlannedEffects`）に出るブロックの値も補正後の値にする（予約時と実行時で同じ計算を通る所に掛ける）。
- [ ] **Step 4: 通るのを確かめる** — フィルタと全体。
- [ ] **Step 5: Commit** — `feat(core): scale enemy hp and block by party size`

### Task 5: 戦闘の外をメンバーごとに出し、全員が済むまで進めない

**Files:**
- Create: `src/Core/Run/PartyNodeFlow.cs`
- Modify: `src/Core/Run/NodeEffectResolver.cs`、`src/Core/Run/BossRewardFlow.cs`、`src/Core/Run/RunActions.cs`（`SelectNextNode`）、
  `src/Server/Controllers/BattleController.cs`（884 行目付近）と `src/Server/Controllers/RunsController.cs`（295 行目付近）の戦闘報酬の生成を Core の呼び出しに置き換える
- Test: `tests/Core.Tests/Run/PartyNodeFlowTests.cs`

**Interfaces:**
- Consumes: `RunPartyAccess.ProjectMemberToRoot` / `CommitRootToMember`、`RewardGenerator.Generate`、`MerchantInventoryGenerator.Generate`、`EventPool.Pick`。
- Produces:
  - `PartyNodeFlow.ForEachMember(RunState run, Func<RunState, RunState> perMember) : RunState`（スロット順に、メンバーを直下へ映して処理し、戻す。最後にホストを直下へ戻す）。
  - `PartyNodeFlow.GenerateBattleRewards(RunState run, EnemyPool pool, RewardTable table, DataCatalog data, IRng rng) : RunState`（全員に `ActiveReward`）。
  - `PartyNodeFlow.UnsettledMemberIds(RunState run) : ImmutableArray<string>`（選び残しのある人間のメンバー）。
    「選び残し」= `ActiveReward` が残っている／`ActiveEvent` が残っている／`ActiveRestPending && !ActiveRestCompleted`／`ActiveActStartRelicChoice` が残っている。
    商人（`ActiveMerchant`）は選び残しに数えない（買わずに出られる）。`ControlMode.Cpu` のメンバーは数えない。
  - `RunActions.SelectNextNode` は `UnsettledMemberIds` が空でなければ `InvalidOperationException`。進む時に全員の `ActiveMerchant` を消す。

- [ ] **Step 1: 失敗するテストを書く**

```csharp
[Fact] public void Solo_node_effects_are_unchanged()                 // 1 人: 同じ seed で、今の NodeEffectResolver の結果と一致
[Fact] public void Battle_rewards_are_generated_for_every_member()   // 各メンバーに ActiveReward。カードの候補は各自のキャラのプールから
[Fact] public void Each_member_gets_their_own_shop()                 // 商人マス: 各自に ActiveMerchant。カードは各自のキャラのプール
[Fact] public void Everyone_meets_the_same_event_with_their_own_choice() // イベントマス: 全員の ActiveEvent が同じ定義 ID。1 人が選んでも、ほかの人の ActiveEvent は残る
[Fact] public void Rest_and_treasure_are_per_member()
[Fact] public void Cannot_move_on_while_a_human_member_has_something_left() // SelectNextNode が投げる。全員が済ませると進める
[Fact] public void Cpu_members_do_not_block_moving_on()              // Cpu のメンバーの報酬が残っていても進める。進んだ時にその報酬は消える
```

- [ ] **Step 2: 落ちるのを確かめる。**
- [ ] **Step 3: 実装** — 乱数は、ホスト → スロット順。1 人の時は今と同じ回数だけ引く。イベントは定義を 1 回だけ選び、インスタンスをメンバーごとに作る。
- [ ] **Step 4: 通るのを確かめる** — `dotnet test tests/Core.Tests` と
  `dotnet test tests/Server.Tests --artifacts-path <一時フォルダ>`（開発サーバーが動いている時は必ずこの指定）。
- [ ] **Step 5: Commit** — `feat(core): per-member rewards, shops, events and rests; the party moves on only when everyone is done`

### Task 6: マップに効く物と、能力値の補正の持ち主

**Files:**
- Modify: `src/Core/Relics/PassiveModifiers.cs`（`unknownTileWeightDelta`）、`src/Core/Run/RunPartyMemberState.cs`（`StatBonuses`）、
  `src/Core/Run/RunPartyAccess.cs`、`src/Core/Run/RunStateSerializer.cs`（schema v9）、`src/Core/Battle/Engine/BattleStartBonuses.cs`
- Test: `tests/Core.Tests/Run/PartyMapRulesTests.cs`、`tests/Core.Tests/Run/RunStateSerializerTests.cs`（追記）

**Interfaces:**
- Produces:
  - `RunPartyMemberState.StatBonuses : RunStatBonuses`（init、既定 `RunStatBonuses.None`）。直下の `RunState.StatBonuses` はホストの写し（ほかの各自の値と同じ扱い）。
  - 共有のまま直下に置く物: `UnknownRoomsRevealed`、`UnknownRoomOverride`、`PendingBattleEffects`（誰が起こしても全員に効く）。
  - ？マスの出やすさ: マスの種類ごとに、各メンバーの「自分のレリックの合計」を出し、絶対値が一番大きい 1 人分を使う。

- [ ] **Step 1: 失敗するテストを書く**

```csharp
[Fact] public void Unknown_tile_weight_uses_the_strongest_member_only() // 2 人がコンパス（宝 +20）→ +20（+40 ではない）。1 人が 2 個持つ → +40
[Fact] public void Reveal_map_from_any_member_reveals_for_the_party()   // player:1 のイベントで revealMap → RunState.UnknownRoomsRevealed
[Fact] public void Next_battle_effect_from_any_member_applies_to_the_shared_battle()
[Fact] public void Stat_bonus_from_an_event_stays_with_the_member_who_chose_it() // player:1 が攻撃力 +1 → 次の戦闘で hero_inst_1 だけ +1
[Fact] public void V8_save_moves_the_stat_bonuses_to_the_host()         // v8 の JSON を読む → player:0 の StatBonuses に入り、v9 で保存される
```

- [ ] **Step 2: 落ちるのを確かめる。**
- [ ] **Step 3: 実装。**
- [ ] **Step 4: 通るのを確かめる** — Core 全体と Server 全体。
- [ ] **Step 5: 文書** — 実装した決まりを `docs/current-party-run-foundation-spec.md` へ移し（§1 の「現段階」と §6 の「次の実装段階」を今の状態に直す）、
  `docs/proposed-multiplayer.md` §4 の済んだ項目に印を付ける。`CLAUDE.md` のマルチプレイの項を更新する。
- [ ] **Step 6: Commit** — `feat(core): shared map effects and per-member stat bonuses (save schema v9)`
