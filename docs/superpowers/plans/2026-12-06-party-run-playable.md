# 複数キャラのランを遊べるようにする（API・画面）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 1 つのアカウントで 2〜4 キャラを選んでランを始め、戦闘も戦闘の外も最後まで遊べるようにする（通信なし。マルチプレイ段階 1 の仕上げ）。

**Architecture:** Core のパーティの決まりは実装済み（[current-party-run-foundation-spec.md](../../current-party-run-foundation-spec.md) §7〜§10）。この計画は、
(1) Core に残っている 2 つ（CPU が動かす主人公の行動、戦闘中の手動／CPU の切り替え）を足し、
(2) サーバーの戦闘の外の API に「どのメンバーの操作か」を足し、
(3) 画面に「操作するキャラの切り替え」を足す。1 人のランの API・画面・結果は変えない。

**Tech Stack:** C# .NET 10（Core・Server、xUnit）、React 19 + TypeScript + Vite（vitest、Playwright）。

**Spec:** [docs/proposed-multiplayer.md](../../proposed-multiplayer.md)（§4 段階 1）、[docs/current-party-run-foundation-spec.md](../../current-party-run-foundation-spec.md)（§5 確定済みの仕様、§6 次の実装段階）。

## Global Constraints

- 1 人のランは今までと同じ: API の形（`memberId`・`participantId` を付けない要求）、画面の見た目、乱数を引く順番と回数。既存のテストは書き換えない（保存の番号の固定値を除く）。
- メンバー ID = 参加者 ID = `player:0`〜`player:3`。`player:0` がホスト。
- 戦闘の外の API は、要求に `memberId` を付けると、そのメンバーの操作になる（付けなければホスト）。知らない `memberId` は 400。
- 戦闘の API は今ある `participantId` をそのまま使う。
- 手動／CPU の切り替えは次のターンから効く。確定済みの行動は巻き戻さない。
- 敗北は「持ち主が人間の主人公が 1 人も生きていない」。段階 1 では全員の持ち主が人間（1 人のアカウント）。自分のキャラを CPU に任せても、持ち主は人間のまま。
- 召喚は CPU 固定。CPU の行動順は「召喚（スロット順）→ 主人公（スロット順）」。
- 戦闘が始まる選択肢を持つイベントは投票（`PartyNodeFlow.VoteEventChoice`）。1 人で全員を操作する時も、全員分の票を入れてから確定する。
- 画面の決まり（[current-sharing.md](../../current-sharing.md)）: 舞台の中では `vw`/`vh` と画面幅の `@media` を使わず `--stage-vw`/`--stage-vh`。lint エラー 0。
- フロントのテストは大文字ドライブのパスから実行する。開発サーバーが動いている時の Server.Tests は `--artifacts-path` を付ける。
- 共有用のサーバー（5450/5451）は触らない。`vite build` をしない。

## Review Focus

- 1 人のランの回帰: `memberId` なしの全 API、戦闘画面の見た目と操作、E2E 39 本。
- メンバーの取り違え: `player:1` の報酬を取ったのに `player:0` のデッキに入る、など。全 API で「指定したメンバーだけが変わる」こと。
- 投票イベントで、1 人だけ票を入れた状態で画面を閉じて開き直した時に、票が残り続きから入れられること。
- 全員 CPU に任せた時に、戦闘が止まらず（誰の READY も待たず）進み、敗北にもならないこと。
- 古いセーブ・戦闘中のセーブ（参加者に新しい項目が無い）を読んで続けられること。

---

### Task 1: CPU が主人公を動かす

**Files:**
- Modify: `src/Core/Battle/Engine/BattleCpuPlanningCoordinator.cs`（`EnsureParticipantsCore` 635 行目付近は召喚だけを参加者にする。主人公の参加者は戦闘開始時に作ってあるので、計画の対象に入れる所を直す）
- Test: `tests/Core.Tests/Battle/Engine/BattlePartyCpuHeroTests.cs`

**Interfaces:**
- Consumes: `BattleParticipantState.ControllerKind`、`CpuCardPlayPolicy`（敵・召喚と共通。主人公専用の AI を作らない）。
- Produces: `ControllerKind == Cpu` の主人公の参加者は、召喚と同じ計画の流れ（`PlanUntilReady`）でカードを使い、READY になる。行動順は「召喚（スロット順）→ 主人公（スロット順）」。

- [ ] **Step 1: 失敗するテストを書く**

```csharp
[Fact] public void A_cpu_hero_plays_cards_and_becomes_ready()        // 人間 1 + CPU 1。人間が READY → CPU の主人公の手札が減り、ターンが解決する
[Fact] public void Cpu_heroes_plan_after_summons_in_slot_order()     // 行動記録の順番: 召喚 → player:1 → player:2
[Fact] public void A_cpu_hero_does_not_use_potions_or_skills()       // カードだけ使う（ポーション・戦技・奥義は人間の判断に残す）
[Fact] public void A_downed_cpu_hero_plans_nothing()
[Fact] public void Solo_planning_is_unchanged()                      // 1 人 + 召喚の行動記録が今までと同じ
```

- [ ] **Step 2: 落ちるのを確かめる** — `dotnet test tests/Core.Tests --filter BattlePartyCpuHeroTests`
- [ ] **Step 3: 実装**
- [ ] **Step 4: 通るのを確かめる** — フィルタと `dotnet test tests/Core.Tests`
- [ ] **Step 5: Commit** — `feat(core): cpu-controlled heroes plan and play their cards`

### Task 2: 戦闘中の手動／CPU の切り替えと、持ち主で見る敗北

**Files:**
- Modify: `src/Core/Battle/State/BattleParticipantState.cs`、`src/Core/Battle/Engine/BattlePartySetup.cs`、`src/Core/Battle/Engine/BattleOutcomeResolver.cs`、
  `src/Core/Battle/Engine/BattleParticipantTurnLifecycle.cs`（ターン開始で切り替えを反映）
- Create: `src/Core/Battle/Engine/BattleEngine.Controller.cs`
- Test: `tests/Core.Tests/Battle/Engine/BattlePartyControllerSwitchTests.cs`

**Interfaces:**
- Produces:
  - `BattleParticipantState.HumanOwned : bool`（init。主人公はメンバーの `ControlMode == Human`、召喚・古い保存は「先頭の参加者だけ true」）。
  - `BattleParticipantState.PendingControllerKind : BattleParticipantControllerKind?`（init、既定 null）。
  - `BattleEngine.RequestController(BattleState state, string participantId, BattleParticipantControllerKind kind) : BattleState`
    （主人公の参加者だけ。召喚は `InvalidOperationException`。今と同じ種類を頼んだら予約を消す）。
  - ターン開始時に `PendingControllerKind` を `ControllerKind` へ移す。
  - 敗北: `HumanOwned` の参加者の主人公が 1 人も生きていない時（`ControllerKind` では見ない）。

- [ ] **Step 1: 失敗するテストを書く**

```csharp
[Fact] public void A_requested_switch_takes_effect_next_turn()            // 頼んだターンは Human のまま操作できる。次のターンから Cpu
[Fact] public void Switching_back_to_manual_also_waits_for_next_turn()
[Fact] public void All_heroes_on_cpu_is_not_a_defeat()                    // 持ち主は人間のまま。Outcome は Pending
[Fact] public void A_battle_with_every_hero_on_cpu_resolves_turns_by_itself() // 誰の READY も要らず、ターンが進む入口がある（Step 3 のメモ参照）
[Fact] public void Summons_cannot_be_switched()
[Fact] public void Old_battle_state_without_the_new_fields_still_loads()  // HumanOwned 無しの JSON → 先頭の参加者が true
```

- [ ] **Step 2: 落ちるのを確かめる。**
- [ ] **Step 3: 実装** — 全員が CPU の時にターンを進める入口は `BattleEngine.AdvanceCpuOnlyTurn(state, rng, catalog) : BattleReadyTransitionResult`
  （人間の参加者が 1 人でも生きていれば `InvalidOperationException`）。
- [ ] **Step 4: 通るのを確かめる** — フィルタと全体。
- [ ] **Step 5: Commit** — `feat(core): switch a hero between manual and cpu from the next turn; defeat follows ownership`

### Task 3: 戦闘の外の API をメンバー指定にする

**Files:**
- Create: `src/Server/Services/RunMemberScope.cs`
- Modify: `src/Server/Controllers/RunsController.cs`（報酬 6 本・ポーション 2 本・move）、`MerchantController.cs`、`EventController.cs`、`RestController.cs`、`ActStartController.cs`
- Test: `tests/Server.Tests/Controllers/PartyMemberApiTests.cs`

**Interfaces:**
- Produces:
  - 要求のクエリ `?memberId=player:1`（全エンドポイント共通。無ければホスト）。
  - `RunMemberScope.Enter(RunState run, string? memberId) : (RunState Scoped, string MemberId)`（知らない ID は `ArgumentException` → 400）、
    `RunMemberScope.Leave(RunState scoped, string memberId) : RunState`（メンバーへ戻し、直下をホストの写しに戻す）。
    各エンドポイントは「読む → Enter → 今までの処理 → Leave → 保存 → DTO」。DTO は必ず Leave の後の状態から作る。
  - イベントの `choose`: パーティで `PartyNodeFlow.IsSharedDecision` の時は `PartyNodeFlow.VoteEventChoice` を呼ぶ。
    `EventInstanceDto` に `sharedDecision: bool` と `voteIndex: int?` を足す。
  - `current/move`: `RunActions.SelectNextNode(state, map, nodeId, _data, rng)`（不在メンバーの自動選択つき）。
    パーティで選び残しがある時は 409 で、`title` に残っているメンバー ID を入れる。
  - 「？」マスの種類（`UnknownTileRolls`）が、パーティの決まり（一番強い 1 人分）を使っていることをテストで確かめる。

- [ ] **Step 1: 失敗するテストを書く**（テスト用に、セーブへ 3 人のランを直接置く）

```csharp
[Fact] public async Task Reward_card_goes_to_the_member_in_the_query()       // ?memberId=player:1 → player:1 のデッキだけ増える
[Fact] public async Task Without_member_id_the_host_acts()                   // 今までの要求はそのまま通り、ホストが変わる
[Fact] public async Task Unknown_member_id_is_a_bad_request()
[Fact] public async Task Each_member_buys_from_their_own_shop()
[Fact] public async Task Rest_and_act_start_relic_are_per_member()
[Fact] public async Task Move_is_refused_until_every_member_is_done()        // 409 と、残っているメンバー ID
[Fact] public async Task Battle_event_choice_is_a_vote_until_everyone_voted() // 2 人目まで: 確定しない。3 人目: 全員に適用
[Fact] public async Task Snapshot_lists_every_members_own_state()            // partyMembers[i] に各自の報酬・商人・イベント
```

- [ ] **Step 2: 落ちるのを確かめる** — `dotnet test tests/Server.Tests --filter PartyMemberApiTests --artifacts-path <一時フォルダ>`
- [ ] **Step 3: 実装**
- [ ] **Step 4: 通るのを確かめる** — Server 全体。
- [ ] **Step 5: Commit** — `feat(server): run endpoints take a member id`

### Task 4: 戦闘の API と、2〜4 人のラン開始

**Files:**
- Modify: `src/Server/Controllers/RunsController.cs`（`PostNew` の拒否を外す）、`src/Server/Services/RunStartService.cs`（`StartAsync(accountId, IReadOnlyList<string> characterIds, ct)`。全員 `ControlMode.Human`）、
  `src/Server/Controllers/BattleController.cs`（`set-controller` を足す。全員 CPU の時の進行）、`src/Server/Services/BattleStateDtoMapper.cs`
- Test: `tests/Server.Tests/Controllers/PartyBattleApiTests.cs`、既存の「2〜4 人は 409」のテストを新しい決まりに直す

**Interfaces:**
- Produces:
  - `POST /api/v1/runs/new` に `characterIds` 2〜4 件 → 200。全員 `Human`。
  - `POST /api/v1/battle/set-controller`（`participantId`, `controllerKind: "Human" | "Cpu"`）→ 戦闘の状態。
  - `BattleParticipantDto` に `humanOwned`・`pendingControllerKind`、`CombatActorDto` に `characterId`（主人公だけ）を足す。
  - 全員が CPU の時: `set-ready` を待たず、`POST /api/v1/battle/advance`（体なし）でターンを進める。
  - 戦闘の終了（`finalize`）の応答に、メンバーごとの結果（HP・倒れたか）を足す。

- [ ] **Step 1: 失敗するテストを書く**

```csharp
[Fact] public async Task A_run_can_start_with_three_characters()
[Fact] public async Task Each_participant_plays_its_own_cards()               // participantId 指定の play-card と set-ready。全員 READY でターンが進む
[Fact] public async Task A_hero_left_to_the_cpu_acts_from_the_next_turn()
[Fact] public async Task Winning_gives_every_member_a_reward()                // partyMembers 全員に activeReward
[Fact] public async Task A_party_battle_can_be_resumed_after_reloading()      // 戦闘中に GET し直して、参加者 3 人の状態が戻る
```

- [ ] **Step 2: 落ちるのを確かめる。**
- [ ] **Step 3: 実装**
- [ ] **Step 4: 通るのを確かめる** — Server 全体と Core 全体。
- [ ] **Step 5: Commit** — `feat(server): start party runs; battle controller switch and per-member results`

### Task 5: キャラ選択で 1〜4 人を選ぶ

**Files:**
- Modify: `src/Client/src/screens/CharacterPickScreen.tsx`・`.css`・`.test.tsx`、`src/Client/src/api/`（ラン開始の呼び出し）
- 設定: `src/Server/appsettings.json` に `Party:MaxMembers`（既定 1。開発用は 4）を足し、キャラ選択の API で返す。**共有用のサーバーでは 1 のまま**（友達が遊んでいる所に、できたての複数キャラを出さない）。

**Interfaces:**
- Produces: キャラを押すと選択に加わる／外れる（選んだ順がスロット順。札に 1〜4 の番号）。開始ボタンは 1 人以上で押せる。上限が 1 の時は今の画面のまま。

画面（選択中 2 人の例）:

```
 [ セラ ①]  [ シオン ②]  [ カイン  ]        ← 押すと番号が付く。もう一度押すと外れる
 ─────────────────────────────────────
  選んだキャラ: ① セラ  ② シオン          [ この 2 人で始める ]
```

- [ ] **Step 1: 失敗するテストを書く**（vitest: 選ぶ・外す・順番・上限・上限 1 の時は今と同じ表示、開始時に `characterIds` を順番どおり送る）
- [ ] **Step 2: 落ちるのを確かめる** — `npx vitest run src/screens/CharacterPickScreen.test.tsx`
- [ ] **Step 3: 実装**
- [ ] **Step 4: 通るのを確かめる** — vitest 全体、`npm run lint`、型チェック。
- [ ] **Step 5: Commit** — `feat(client): pick up to four characters for a run`

### Task 6: 戦闘の外の画面で、メンバーを切り替える

**Files:**
- Create: `src/Client/src/party/PartyBar.tsx`・`.css`・`.test.tsx`、`src/Client/src/party/usePartyMember.ts`（今見ているメンバー ID を持つ）
- Modify: `src/Client/src/api/`（報酬・商人・イベント・休憩・層の最初のレリックの呼び出しに `memberId`）、
  `MapScreen.tsx`、`RewardPopup.tsx`、`MerchantScreen.tsx`、`EventScreen.tsx`、`RestScreen.tsx`、`ActStartRelicScreen.tsx`、`InGameMenuScreen.tsx`（デッキ・レリックを見ているメンバーの物に）

**Interfaces:**
- Consumes: `RunSnapshotDto.partyMembers`（各自の状態）。
- Produces:
  - `PartyBar`: 画面の上に、メンバーの顔・HP・「まだ選んでいない」印を並べる。押すとそのメンバーに切り替わる。1 人のランでは出さない。
  - 各画面は「今見ているメンバー」の報酬・商人・イベント・休憩を出し、操作はそのメンバーの `memberId` で送る。
  - 1 人が選び終わると、まだ選んでいない次のメンバーへ自動で切り替わる。全員が済むとマップで次のマスを押せる。
  - 投票のイベント: 選択肢に「誰が入れたか」の印を出し、全員の票がそろうと結果を出す。

画面（3 人、シオンがまだ報酬を選んでいない例）:

```
 ┌ セラ 62/80 ✓ ┐ ┌ シオン 40/75 ● ┐ ┌ カイン 71/78 ✓ ┐     ← ● = まだ選んでいない。押すと切り替え
 └──────────────┘ └────────────────┘ └────────────────┘
        （下は今までの報酬・商人・イベント・休憩の画面。中身はシオンの物）
```

- [ ] **Step 1: 失敗するテストを書く**（vitest: PartyBar の表示・切り替え・印、各画面が見ているメンバーの中身を出し `memberId` を付けて送る、1 人のランでは PartyBar が出ない）
- [ ] **Step 2: 落ちるのを確かめる。**
- [ ] **Step 3: 実装**
- [ ] **Step 4: 通るのを確かめる** — vitest 全体、lint、型チェック。
- [ ] **Step 5: Commit** — `feat(client): party bar and per-member reward, shop, event and rest screens`

### Task 7: 戦闘の画面で、操作するキャラを切り替える

**Files:**
- Modify: `src/Client/src/screens/BattleScreen.tsx`・`.css`（今は `primaryParticipant` = 先頭の参加者を操作する作り。これを「操作中の参加者」に替える。5718 行目付近の味方の並びは 4 枠）、
  `src/Client/src/screens/battleScreen/`（並びの計算を切り出す）、`src/Client/src/api/battle.ts`（`setController`・`advance`）
- Test: `src/Client/src/screens/battleScreen/partyLayout.test.ts`、`BattleScreen.party.test.tsx`

**Interfaces:**
- Produces:
  - 味方の並び: 主人公 4 枠（スロット 0〜3）と、その前に召喚 4 枠（スロット 4〜7。持ち主の主人公の前）。1 人の戦闘は今の並びのまま。
  - 操作中のキャラ: 主人公を押す（または PartyBar）と切り替わる。手札・エナジー・コンボ・戦技・奥義・ポーション・対象・READY は操作中のキャラの物。
  - READY は 1 人ずつ。全員（CPU に任せた人とダウン中の人を除く）が READY になるとターンが解決する。「全員 READY」のボタンも置く。
  - キャラごとに「CPU に任せる」の切り替え（次のターンから、と表示）。全員 CPU の時は「進める」ボタンでターンを進める。
  - ダウン中のキャラは暗くして、切り替え先に選べない。

画面（3 人。操作中はシオン）:

```
   敵  敵  敵
                                召喚  召喚  ―
   [セラ READY] [▶シオン] [カイン CPU]          ← 押すと操作するキャラが替わる
   ────────────────────────────────────
   シオンの手札 ...            エナジー 3    [ READY ]  [ 全員 READY ]
```

- [ ] **Step 1: 失敗するテストを書く**（並びの計算、操作中のキャラの切り替えで手札・エナジーが替わる、送る命令に操作中の `participantId` が付く、1 人の戦闘では切り替えの UI が出ない）
- [ ] **Step 2: 落ちるのを確かめる。**
- [ ] **Step 3: 実装**
- [ ] **Step 4: 通るのを確かめる** — vitest 全体、lint、型チェック、`npx playwright test`（39 本。1 人の戦闘の回帰）。
- [ ] **Step 5: Commit** — `feat(client): control each party member in battle`

### Task 8: 通しの確認と文書

**Files:**
- Create: `src/Client/e2e/party-run.e2e.ts`（2 キャラで、最初のレリック → 戦闘 → 報酬 → 次のマスまで）
- Modify: `src/Client/e2e/run-walk.e2e.ts`（`RCG_WALK=party` で 3 キャラの通しを歩けるように）、
  `docs/current-party-run-foundation-spec.md`（§1・§6 を今の状態に。API と画面の決まりを足す）、`docs/proposed-multiplayer.md` §4（段階 1 を済みに）、`CLAUDE.md`
- 投票イベントの確認: 今のイベントのデータで、戦闘が始まる選択肢の中に「確率の前に、人によって乱数の回数が変わる効果」が無いことを調べるテストを `tests/Core.Tests/Run/PartyEventVoteTests.cs` に足す（あれば、その選択肢の効果の順を直すか、適用の仕方を直す）。

- [ ] **Step 1: テストを書く**（E2E と、イベントのデータの検査）
- [ ] **Step 2: 落ちるのを確かめる。**
- [ ] **Step 3: 直す・足す。**
- [ ] **Step 4: 通るのを確かめる** — Core・Server・vitest・lint・型チェック・`npx playwright test`・`RCG_WALK=party npx playwright test run-walk`。
- [ ] **Step 5: 開発サーバーを最新で起動し直す**（5114 / 5173）。開発用の設定で `Party:MaxMembers` を 4 にして、`test` アカウントで試せるようにする。
- [ ] **Step 6: Commit** — `test(e2e): party run walk; docs for the playable party run`
