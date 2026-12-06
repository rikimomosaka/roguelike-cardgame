# ルームで集まる協力プレイ（マルチプレイ段階 2）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 別々のアカウントの 2〜4 人が、ルーム番号で集まり、1 人 1 キャラで 1 つのランを最初から結果画面まで一緒に遊べるようにする。

**Architecture:** ゲームの決まり（Core）とメンバー指定の API・画面は段階 1 で出来ている。この計画は、その上に次の 3 つを足す。
(1) **ルーム**: 誰がどの席（メンバー）かをサーバーが持つ。ルームのランは、ホストのアカウントの別枠（`{ホスト}~room`）に保存し、
要求に `X-Run-Slot: room` が付いていれば、サーバーが「その人の席」を調べて保存先とメンバーを決める（メンバーは要求では選べない）。
(2) **知らせ**: SignalR のハブは「変わった」事だけを全員へ知らせ、各自の画面は今ある GET（ランの状態・戦闘の状態・行動の記録）で取り直す。状態そのものは流さない。
(3) **待ち合わせ**: 行き先の票、イベントの一斉確定、切断・放置した人の CPU への引き継ぎ、ホスト不在の猶予。
1 人のランと「1 人で複数キャラを動かすラン」は、要求に `X-Run-Slot: room` が付かないので、今までの道をそのまま通る。

**Tech Stack:** C# .NET 10（Core・Server、xUnit、ASP.NET Core SignalR）、React 19 + TypeScript + Vite（`@microsoft/signalr`、vitest、Playwright）。

**Spec:** [docs/proposed-multiplayer.md](../../proposed-multiplayer.md)（§2 決まったこと、§4 段階 2、§5）、
[docs/current-party-run-foundation-spec.md](../../current-party-run-foundation-spec.md)（§7〜§13 段階 1 の決まり）、
[docs/current-participant-cpu-replay-spec.md](../../current-participant-cpu-replay-spec.md)（行動の記録と再生）。
ユーザーの決定（2026-12-06）: **ルームで遊ぶ時は 1 人 1 キャラの操作に固定する**（1 人で 1〜4 キャラを切り替えて動かすのは、ルームを使わないランだけ）。

## Global Constraints

- 1 人のラン・1 人で複数キャラのランは変えない: API の形、画面、乱数を引く順番と回数。既存のテストは書き換えない。
- ルームのランでは、1 アカウント = 1 席 = 1 メンバー（`player:0`〜`player:3`。`player:0` がホスト）。ほかの人のキャラの操作は、戦闘でも戦闘の外でも 403。
- 同じキャラクターは 1 人しか選べない。ロビーでは先に選んだ人の物。
- ランの途中から新しい人は入れない。戻れるのは開始時に席にいたアカウントだけ。ホストは引き継がない。
- ルーム番号は数字 6 桁。ランが終わる・ホストが解散すると無効になる。
- ゲームの状態はサーバーが正。画面は知らせを受けたら取り直す（「食い違ったらホストの値にそろえる」は、サーバーの値にそろえる事で満たす）。
- 本人確認は今の仕組み（`X-Account-Id` + `X-Account-Token`）を使う。ハブの接続も同じトークンで確かめる。
- 行き先は、その場にいる人間のメンバー全員が同じマスを選んだ時だけ進む。選び残しのある人は票を入れられない。不在の人は票に数えない。
- イベントは各自が選び、その場にいる人間のメンバー全員が選び終えた時に一斉に確定する（戦闘が始まる選択肢を持つイベントは、今までどおり多数決）。
- ゲストの切断・放置: そのキャラは CPU が代わる。戦闘中は次のターンから（今のターンは READY 扱いにして止めない）。戻れば、戦闘の外はすぐ、戦闘中は次のターンから本人に戻る。
- ホストの切断: 猶予（設定、既定 180 秒）の間に戻らなければ、ランをあきらめた扱いで終了する。
- **ほかの人のカード・ポーションが自分のキャラに効いた時は、その場で分かるようにする**（2026-12-07 ユーザーの指示）。
  誰の・何というカード／ポーションを受けたかを、届いた時にすぐ自分の画面に出す（ターンの終わりまで待たせない）。
- 図鑑の解放と履歴は、席にいた全員のアカウントに付ける。
- 設定: `Rooms:Enabled`（既定 false。開発サーバーと E2E は true）、`Rooms:MaxMembers`（既定 4）、`Rooms:IdleSeconds`（既定 90）、
  `Rooms:DisconnectGraceSeconds`（既定 10。瞬断を切断と見なさない間）、`Rooms:HostGraceSeconds`（既定 180）。`Party:MaxMembers` はルームには効かない。
- 共有用のサーバー（5450/5451）は触らない。`vite build` をしない。`src/Server/appsettings.json` に `Rooms:Enabled` を書かない（共有用で開けるかは試遊の後でユーザーが決める）。
- Core に ASP.NET Core・通信の using を入れない。ルーム・アカウント・接続はサーバーの物で、Core は「メンバー ID の集まり」だけを受け取る。
- 画面の決まり（[current-sharing.md](../../current-sharing.md)）: 舞台の中では `vw`/`vh` と画面幅の `@media` を使わず `--stage-vw`/`--stage-vh`。lint エラー 0。
- フロントのテストは大文字ドライブのパスから実行する。開発サーバーが動いている時の Server.Tests は `--artifacts-path` を付ける。
- テストはこの計画の全タスクで先に書き、落ちるのを見てから実装する。

## Review Focus

- **席の取り違え・なりすまし**: ゲストが `?memberId=player:0` や `participantId: "player:0"` を付けてホストの物を操作できない事。
  ルームに居ないアカウントが `X-Run-Slot: room` を付けても、他人のランを読めない・書けない事（404）。
- **同時押し**: 2 人が同時に操作した時に、片方の結果が消えない事（保存先のキーで直列にする。アカウントのキーのままだと 2 人が同じセーブを同時に書く）。
- **瞬断**: 数秒の切断で CPU に替わらない事。切断中に全員の票がそろったと見なして勝手に進まない事（ホストが切れている間は進めない）。
- **サーバーの再起動**: ルームと席はファイルから戻り、同じ番号・同じアカウントで続きから遊べる事（戦闘は今までどおり最初からやり直し）。
- **1 人のランの回帰**: `X-Run-Slot` なしの全 API、E2E 40 本、`Rooms:Enabled=false` の時にメニューにルームの入口が出ない事。

---

### Task 1: Core — 行き先の票と、イベントの一斉確定

**Files:**
- Create: `src/Core/Run/PartyDestinationVote.cs`
- Modify: `src/Core/Run/PartyNodeFlow.cs`
- Test: `tests/Core.Tests/Run/PartyDestinationVoteTests.cs`、`tests/Core.Tests/Run/PartyEventPickTests.cs`

**Interfaces:**
- Consumes: `PartyNodeFlow.UnsettledMemberIds(run)`、`PartyNodeFlow.IsSharedDecision(instance)`、`PartyNodeFlow.VoteEventChoice(run, memberId, choiceIndex, data, rng)`、
  `EventInstance.VoteIndex`、`RunPartyAccess.ProjectMemberToRoot` / `CommitRootToMember`、`EventResolver.ApplyChoice(run, choiceIndex, data, rng)`。
- Produces:
  - `public static class PartyDestinationVote { public static int? Decide(RunState run, IReadOnlyDictionary<string, int> votesByMemberId); }`
    — 人間が操作するメンバー（`ControlMode == Human`）全員の票があり、全部同じマスならそのマスの ID。そうでなければ null。
    `ControlMode == Cpu` のメンバーの票は無視する。人間のメンバーが 0 人なら null。
  - `public static RunState PartyNodeFlow.PickEventChoice(RunState run, string memberId, int choiceIndex, DataCatalog data, IRng rng)`
    — 全員でそろえるイベント（`IsSharedDecision`）は `VoteEventChoice` へ渡す。それ以外は、その人の `ActiveEvent.VoteIndex` に仮の選択を入れ、
    まだ選んでいないイベントを持つ人間のメンバー全員に仮の選択が入った時に、スロット順に 1 人ずつ本人の選択を適用し、`VoteIndex` を消す。
    1 人のランはそのまま `EventResolver.ApplyChoice`。確定前は何度でも入れ直せる。条件を満たさない選択肢は `InvalidOperationException`。

- [ ] **Step 1: 失敗するテストを書く**

```csharp
// PartyDestinationVoteTests
[Fact] public void All_humans_on_the_same_node_decide_it()            // {p0:3, p1:3} → 3
[Fact] public void A_split_vote_decides_nothing()                      // {p0:3, p1:4} → null
[Fact] public void A_missing_human_vote_decides_nothing()              // {p0:3}（p1 は人間）→ null
[Fact] public void A_cpu_member_is_not_waited_for_and_not_counted()    // p1 が Cpu: {p0:3} → 3、{p0:3, p1:4} → 3
[Fact] public void No_humans_decide_nothing()

// PartyEventPickTests
[Fact] public void A_pick_is_held_until_every_human_has_picked()       // p0 が選んだだけでは、p0 のゴールド等は変わらず VoteIndex だけ入る
[Fact] public void When_the_last_human_picks_everyone_gets_their_own_choice() // p0 は選択肢 0、p1 は選択肢 1 の結果になり、VoteIndex は消える
[Fact] public void A_pick_can_be_changed_before_it_is_settled()
[Fact] public void An_absent_member_is_not_waited_for()                // p1 が Cpu なら p0 の選択で確定する（p1 は SettleAbsentMembers に任せ、ここでは触らない）
[Fact] public void A_shared_decision_event_still_goes_to_the_vote()    // 戦闘開始を含むイベントは多数決のまま
[Fact] public void A_solo_run_applies_the_choice_at_once()
[Fact] public void A_pick_whose_condition_is_not_met_is_rejected()
```

- [ ] **Step 2: 落ちるのを確かめる** — `dotnet test tests/Core.Tests --filter "PartyDestinationVoteTests|PartyEventPickTests"`。Expected: コンパイルエラー（型・メソッドが無い）。
- [ ] **Step 3: 実装する。** 乱数は確定する時にだけ、スロット順に引く（仮の選択では引かない）。
- [ ] **Step 4: 通るのを確かめる** — 上のコマンドが PASS。続けて `dotnet test tests/Core.Tests` が全部 PASS。
- [ ] **Step 5: Commit** — `feat(core): destination votes and simultaneous event picks for party runs`

---

### Task 2: Core — 戦闘中に席を外した人を CPU へ渡す

**Files:**
- Modify: `src/Core/Battle/Engine/BattleEngine.Controller.cs`
- Test: `tests/Core.Tests/Battle/Engine/BattlePartyHandOverTests.cs`

**Interfaces:**
- Consumes: `BattleEngine.RequestController(state, participantId, kind)`、`BattleEngine.SetParticipantReadyDetailed(...)`（`BattleEngine.Ready.cs`）、`BattleParticipantState.HumanOwned` / `PendingControllerKind` / `IsReady`。
- Produces: `public static BattleReadyTransitionResult BattleEngine.HandOverToCpu(BattleState state, string participantId, IRng rng, DataCatalog catalog)`
  — 人間が操作している主人公を「次のターンから CPU」にし（予約が既に CPU ならそのまま）、今のターンは READY にする。
  これで全員の READY がそろえば、今までどおりターンが解決する。持ち主（`HumanOwned`）は変えない。
  既に CPU の主人公・ダウン中・召喚・`PlayerInput` 以外のフェーズでは、状態を変えずに返す（例外にしない。見張りが何度呼んでも安全にする）。
  カードの選択待ち（`PendingCardPlay`）がある時は、その選択をランダムに済ませてから READY にする。
  戻す時は今ある `RequestController(state, id, Human)` を使う（次のターンから本人）。

- [ ] **Step 1: 失敗するテストを書く**

```csharp
[Fact] public void Handing_over_readies_the_hero_now_and_switches_next_turn()   // IsReady = true、PendingControllerKind = Cpu、ControllerKind はまだ Human
[Fact] public void The_turn_resolves_when_the_other_humans_are_already_ready()  // p0 READY 済み → p1 を渡すとターンが進み、次のターン p1 は Cpu
[Fact] public void The_hero_keeps_its_human_owner()                             // HumanOwned = true のまま（敗北の判定は変わらない）
[Fact] public void A_pending_card_choice_is_settled_before_readying()
[Fact] public void Handing_over_twice_changes_nothing()
[Fact] public void A_cpu_hero_a_downed_hero_and_a_summon_are_left_alone()
[Fact] public void Returning_takes_effect_from_the_next_turn()                  // RequestController(Human) → 次のターン開始で Human、READY は外れる
```

- [ ] **Step 2: 落ちるのを確かめる** — `dotnet test tests/Core.Tests --filter BattlePartyHandOverTests`。Expected: コンパイルエラー。
- [ ] **Step 3: 実装する。**
- [ ] **Step 4: 通るのを確かめる** — 上のコマンドと `dotnet test tests/Core.Tests` が PASS。
- [ ] **Step 5: Commit** — `feat(core): hand a hero over to the CPU mid-turn`

---

### Task 3: Server — ルームとロビーの API

**Files:**
- Create: `src/Server/Services/Rooms/Room.cs`、`RoomOptions.cs`、`RoomService.cs`、`FileRoomRepository.cs`、`src/Server/Controllers/RoomsController.cs`、`src/Server/Dtos/RoomDto.cs`
- Modify: `src/Server/Program.cs`（登録）、`src/Server/appsettings.Development.json`（`"Rooms": { "Enabled": true }`）、`src/Server/Controllers/CatalogController.cs`（`GET catalog/party` に `roomsEnabled`・`roomMaxMembers` を足す）
- Test: `tests/Server.Tests/Services/RoomServiceTests.cs`、`tests/Server.Tests/Controllers/RoomsControllerTests.cs`

**Interfaces:**
- Consumes: `CharacterAvailability`（遊べるキャラか）、`RunStartService.StartAsync`（`characterIds` を受ける形）、`ISaveRepository`、`DataStorageOptions.RootDirectory`、`RunSlots`。
- Produces:
  - `public enum RoomPhase { Lobby, InRun, Closed }`
  - `public sealed record RoomSeat(string MemberId, string AccountId, string? CharacterId, bool Ready);`
  - `public sealed record Room(string Code, string HostAccountId, RoomPhase Phase, ImmutableArray<RoomSeat> Seats)`。席の順 = スロット順。ホストは必ず `player:0`。
  - `RunSlots.Room = "room"`、`RunSlots.RoomKey(hostAccountId) => hostAccountId + "~room"`。
  - `RoomService`（Singleton。ルームごとに直列。`{データ}/rooms/{code}.json` に保存し、起動時に読み戻す）:
    `Create(accountId)`、`Join(accountId, code)`、`SetCharacter(accountId, characterId?)`、`SetReady(accountId, ready)`、`Leave(accountId)`、
    `StartAsync(accountId, ct)`、`Close(code)`、`Room? FindByAccount(accountId)`、`Room? FindByCode(code)`、
    `(Room Room, RoomSeat Seat)? SeatOf(accountId)`。失敗は `RoomException(int statusCode, string message)`。
  - REST（全部 `X-Account-Id` 必須。`Rooms:Enabled` が false なら 404）:

    | メソッド | 中身 | 断る時 |
    |---|---|---|
    | `POST /api/v1/rooms` | ルームを作る（自分がホスト） | 既にルームに居る 409 |
    | `POST /api/v1/rooms/join` `{ code }` | 入る（空いている一番小さいスロット） | 番号が無い 404／開始済み・満員 409／既に別のルームに居る 409 |
    | `GET /api/v1/rooms/current` | 自分が居るルーム（無ければ 204） | |
    | `POST /api/v1/rooms/current/character` `{ characterId }` | キャラを選ぶ（null で外す。選ぶと準備は外れる） | 他の人が選んでいる 409／遊べないキャラ 400 |
    | `POST /api/v1/rooms/current/ready` `{ ready }` | 準備できた | キャラ未選択 409 |
    | `POST /api/v1/rooms/current/start` | 開始（ホストだけ） | ホスト以外 403／2 人未満・準備できていない人がいる 409 |
    | `POST /api/v1/rooms/current/leave` | 出る。ロビーでホストが出ると解散。ゲストが出ると席が空き、後ろの人は前へ詰める。開始後は 409（開始後に抜けるのは切断と同じ扱いで、席は残る） | |

  - `RoomDto { code, phase, hostAccountId, myMemberId, seats: [{ memberId, accountId, characterId, ready, connected }] }`（`connected` は Task 5 まで常に true）。
  - 開始: 席順の `characterIds` で `RunStartService.StartAsync` を呼び、`RunSlots.RoomKey(host)` に保存。全員 `ControlMode = Human`。フェーズを `InRun` にする。ホストとゲストの 1 人用のセーブ（`{アカウント}`）は触らない。

- [ ] **Step 1: 失敗するテストを書く**

```csharp
// RoomServiceTests
[Fact] public void A_new_room_has_a_six_digit_code_and_the_creator_as_host()
[Fact] public void Joining_takes_the_lowest_free_slot()
[Fact] public void A_character_can_only_be_taken_by_one_seat()
[Fact] public void Changing_character_clears_ready()
[Fact] public void A_guest_leaving_the_lobby_closes_the_gap()                 // 3 人から player:1 が抜けると、player:2 だった人が player:1 になる
[Fact] public void The_host_leaving_the_lobby_closes_the_room()
[Fact] public void An_account_sits_in_at_most_one_room()
[Fact] public async Task Starting_saves_the_run_under_the_hosts_room_slot_in_seat_order()  // セーブのキーは "{host}~room"、PartyMembers の CharacterId が席順
[Fact] public async Task Starting_leaves_everyones_solo_save_untouched()
[Fact] public void Rooms_survive_a_restart()                                  // 同じフォルダで RoomService を作り直しても FindByAccount が返る
[Fact] public void A_closed_room_code_cannot_be_joined()

// RoomsControllerTests（WebApplicationFactory。既存の Controllers のテストと同じ作り）
[Fact] public async Task Two_accounts_create_join_pick_ready_and_start()
[Fact] public async Task Only_the_host_can_start_and_everyone_must_be_ready()
[Fact] public async Task Room_endpoints_are_hidden_when_rooms_are_disabled()   // 404
[Fact] public async Task Joining_a_started_room_is_refused_but_a_seated_account_still_sees_it() // 途中参加は 409、席にいる人の GET current は 200
[Fact] public async Task The_party_catalog_reports_whether_rooms_are_enabled()
```

- [ ] **Step 2: 落ちるのを確かめる** — `dotnet test tests/Server.Tests --filter "RoomServiceTests|RoomsControllerTests"`（開発サーバーが動いていれば `--artifacts-path` を付ける）。Expected: コンパイルエラー。
- [ ] **Step 3: 実装する。** ルーム番号は `RandomNumberGenerator` で作り、使用中の番号と重なったら作り直す。ファイルは一時ファイルに書いてから置き換える（`FileSaveRepository` と同じやり方）。
- [ ] **Step 4: 通るのを確かめる** — 上のコマンドと `dotnet test tests/Server.Tests` が PASS。
- [ ] **Step 5: Commit** — `feat(server): rooms and lobby API`

---

### Task 4: Server — ルームのランを、席で決まる保存先とメンバーで動かす

**Files:**
- Create: `src/Server/Services/Rooms/RunAccess.cs`、`src/Server/Services/RunFinisher.cs`
- Modify: `src/Server/Program.cs`（直列にするキー）、`src/Server/Services/RunMemberScope.cs`、
  `src/Server/Controllers/RunsController.cs`・`BattleController.cs`・`EventController.cs`・`MerchantController.cs`・`RestController.cs`・`ActStartController.cs`・`DebugController.cs`
- Test: `tests/Server.Tests/Controllers/RoomRunAccessTests.cs`

**Interfaces:**
- Consumes: Task 3 の `RoomService.SeatOf`、`RunSlots.RoomKey`、今の `RunMemberScope.Enter/Leave`、各 Controller の `TryGetAccountId`。
- Produces:
  - `public sealed record RunAccessResult(string AccountId, string RunKey, string? SeatMemberId, Room? Room)`（`SeatMemberId` が null = ルームではない）。
  - `public sealed class RunAccess { public bool TryResolve(HttpRequest request, string accountId, out RunAccessResult access, out int statusCode, out string? error); }`
    — `X-Run-Slot` が無ければ `RunKey = accountId`。`tutorial` は今までどおり。`room` は、そのアカウントの席があり `Phase == InRun` なら `RunKey = RunSlots.RoomKey(host)`・`SeatMemberId = 席`。
    席が無い・ロビー中・`Rooms:Enabled` が false は 404。
  - ランと戦闘の Controller は、セーブ・戦闘セッションのキーに `access.RunKey` を使う（今 `accountId` を渡している所。`BattleController.ResolveAccountAsync` もこれに寄せる）。
  - `RunMemberScope.Enter(run, request, access, out memberId, out error)`: ルームでは `memberId` = 席。クエリの `memberId` が席と違えば 403 にする値を返す。ルームでなければ今までどおり。
  - 戦闘のコマンド: ルームでは、`participantId` が無ければ席を補い、席と違えば 403。`set-controller` は自分の席だけ。`advance` はホストだけ。
  - ホストだけの操作（ゲストは 403）: `runs/current/abandon`、`runs/current/heartbeat`（経過時間はホストの画面だけが足す）、`DebugController` の全部、`runs/new`・`runs/playtest` は `X-Run-Slot: room` では 400。
  - `Program.cs` の直列化: `X-Run-Slot: room` で席がある時は、`RunKey` で `AcquireCommandLockAsync` する（同じルームの全員が 1 本に並ぶ）。それ以外は今までどおりアカウント。
  - `RunFinisher.FinishAsync(RunAccessResult access, RunHistoryRecord record, CancellationToken ct)`: ルームなら席にいる全員のアカウントに履歴と図鑑を付け、セーブと戦闘セッションを消し、ルームを閉じる。
    ルームでなければ今までどおり 1 人分。今 `_history.AppendAsync` → `_bestiary.MergeAsync` → `_saves.DeleteAsync` と並んでいる 6 か所（`RunsController` 2、`BattleController` 2、`EventController` 1、`DebugController` 1）をこれに置き換える。

- [ ] **Step 1: 失敗するテストを書く**（2 つのアカウントでルームを作って開始した状態を作るヘルパーを置く）

```csharp
[Fact] public async Task Both_seats_read_the_same_run_through_the_room_slot()            // GET runs/current が host・guest とも同じランを返す
[Fact] public async Task A_guest_acts_as_their_own_member_without_naming_it()            // guest の reward/gold で player:1 のゴールドだけ増える
[Fact] public async Task A_guest_cannot_act_as_another_member()                          // ?memberId=player:0 → 403、participantId: "player:0" → 403
[Fact] public async Task An_account_outside_the_room_cannot_reach_the_run()              // X-Run-Slot: room → 404
[Fact] public async Task The_room_slot_does_not_touch_solo_saves()                       // host の GET runs/current（ヘッダなし）は 1 人用のランのまま
[Fact] public async Task Only_the_host_can_abandon_and_tick_the_clock()
[Fact] public async Task Two_seats_posting_at_once_both_land()                           // host と guest が同時に報酬を取っても両方残る
[Fact] public async Task Finishing_a_room_run_records_history_and_bestiary_for_every_seat_and_closes_the_room()
[Fact] public async Task A_solo_run_finishes_exactly_as_before()
```

- [ ] **Step 2: 落ちるのを確かめる** — `dotnet test tests/Server.Tests --filter RoomRunAccessTests`。Expected: FAIL（`X-Run-Slot: room` が 400 か、ホストの 1 人用のランが返る）。
- [ ] **Step 3: 実装する。** Controller ごとに 1 つずつ置き換え、置き換えるたびに `dotnet test tests/Server.Tests` を流す（既存のテストが落ちないこと）。
- [ ] **Step 4: 通るのを確かめる** — `dotnet test tests/Server.Tests` が全部 PASS。
- [ ] **Step 5: Commit** — `feat(server): room runs resolve their save and member from the caller's seat`

---

### Task 5: Server — ハブ（知らせ・在席）と、行き先の票・イベントの一斉確定

**Files:**
- Create: `src/Server/Hubs/RoomHub.cs`、`src/Server/Services/Rooms/RoomNotifier.cs`、`RoomPresence.cs`
- Modify: `src/Server/Program.cs`（`AddSignalR`、`MapHub<RoomHub>("/hubs/room")`、変更の後に知らせる仕組み）、`src/Server/Controllers/RunsController.cs`（`current/move`）、`EventController.cs`、
  `src/Server/Dtos/RunSnapshotDto.cs`、`src/Server/Dtos/RoomDto.cs`
- Test: `tests/Server.Tests/Hubs/RoomHubTests.cs`、`tests/Server.Tests/Controllers/RoomRunFlowTests.cs`

**Interfaces:**
- Consumes: Task 1 の `PartyDestinationVote.Decide`・`PartyNodeFlow.PickEventChoice`、Task 4 の `RunAccess`、`AccountTokenService.IsValid`、`RunActions.SelectNextNode(state, map, nodeId, catalog, rng)`。
- Produces:
  - ハブ `/hubs/room`。接続のクエリ `accountId`・`access_token`（アカウントのトークン。パスワード未設定のアカウントは空でよい＝今の API と同じ扱い）。
    席が無いアカウント・トークンが違う接続は切る。接続をグループ `room:{code}` に入れる。
  - サーバー → 画面（中身は「取り直す合図」だけ）:
    `RoomChanged()`（席・準備・在席・票が変わった）、`RunChanged()`（ランのセーブが変わった）、`BattleChanged(long lastSequence)`（戦闘が変わった。行動の記録の最後の番号）、
    `Pinned(string memberId, string screen, double x, double y)`、`RoomClosed(string reason)`（`"finished"`・`"hostLeft"`・`"disbanded"`）。
  - 画面 → サーバー: `Pin(string screen, double x, double y)`（0〜1 の割合。保存しない。同じルームのほかの人へ `Pinned` で流す）。
  - `RoomNotifier`: ルームのキーで動いた POST/PUT/DELETE が成功（2xx）で終わった後に、`runs/current/battle/*` なら `BattleChanged`、ほかは `RunChanged` を流す（`Program.cs` の直列化の所で、`next()` の後に呼ぶ）。
    ロビーの操作は `RoomService` が `RoomChanged` を流す。
  - `RoomPresence`（メモリだけ）: アカウントごとの接続数と最後に操作した時刻。`bool IsConnected(accountId)`、`DateTimeOffset LastActionAt(accountId)`、`Touch(accountId)`（ルームの API を叩くたび）。
    `RoomDto.seats[].connected` に出す。
  - 行き先の票（ルームのランの `POST runs/current/move`）: 票は `RoomService` がメモリで持つ（`SetDestinationVote(code, memberId, nodeId?)`。同じマスをもう一度押すと取り消し）。
    押した人に選び残しがあれば 409。押せないマス（今のマスの先でない）は 400。票が変わったら `RoomChanged`。
    `PartyDestinationVote.Decide` が決まり、かつホストが接続中なら、今までの移動の処理を行って票を全部消す。
  - ルームのランのイベントの選択（`EventController` の選ぶ所）: `PartyNodeFlow.PickEventChoice` を使う。ルームでないランは今までどおり。
  - `RunSnapshotDto` に `room`（ルームのランだけ。ほかは null）: `{ code, myMemberId, hostAccountId, seats: [{ memberId, accountId, connected, controlMode }], destinationVotes: { [memberId]: nodeId }, hostGraceEndsAtUtc }`。
    イベントの応答には、今ある `voteIndex` をそのまま使い、ほかの人の仮の選択も今までどおり各メンバーの `activeEvent.voteIndex` に出る。

- [ ] **Step 1: 失敗するテストを書く**（ハブは `WebApplicationFactory` のテストサーバーに `HubConnectionBuilder` + `HttpMessageHandlerFactory` でつなぐ。テスト用に `Microsoft.AspNetCore.SignalR.Client` を Server.Tests に足す）

```csharp
// RoomHubTests
[Fact] public async Task A_seated_account_connects_and_is_marked_connected()
[Fact] public async Task A_wrong_token_or_an_unseated_account_is_dropped()
[Fact] public async Task A_guests_action_tells_the_host_the_run_changed()               // guest の reward/gold → host が RunChanged を受ける
[Fact] public async Task A_battle_command_tells_everyone_the_battle_changed_with_the_last_sequence()
[Fact] public async Task A_failed_request_tells_no_one()                                // 409 の後は何も届かない
[Fact] public async Task A_pin_reaches_the_other_seats_but_not_the_sender()
[Fact] public async Task Solo_requests_notify_no_one()

// RoomRunFlowTests
[Fact] public async Task The_party_moves_only_when_every_present_human_picks_the_same_node()   // host だけ押す → 動かない・destinationVotes に載る。guest も同じマス → 動く・票は空
[Fact] public async Task Pressing_the_same_node_again_withdraws_the_vote()
[Fact] public async Task A_member_with_something_left_to_choose_cannot_vote()            // 409
[Fact] public async Task Event_picks_settle_together_and_each_gets_their_own_result()    // host だけ選ぶ → 何も起きず voteIndex が見える。guest も選ぶ → 両方に結果
[Fact] public async Task A_battle_starting_event_is_still_decided_by_vote()
```

- [ ] **Step 2: 落ちるのを確かめる** — `dotnet test tests/Server.Tests --filter "RoomHubTests|RoomRunFlowTests"`。Expected: FAIL（`/hubs/room` が 404、移動は 1 人が押しただけで進む）。
- [ ] **Step 3: 実装する。**
- [ ] **Step 4: 通るのを確かめる** — 上のコマンドと `dotnet test tests/Server.Tests` が PASS。
- [ ] **Step 5: Commit** — `feat(server): room hub, destination votes and simultaneous event picks`

---

### Task 6: Server — 切断・放置・ホスト不在

**Files:**
- Create: `src/Server/Services/Rooms/RoomWatchdog.cs`（`BackgroundService`）、`RoomAbsence.cs`（判断だけの純粋な部分）
- Modify: `src/Server/Program.cs`、`src/Server/Services/Rooms/RoomService.cs`・`RoomPresence.cs`、`src/Server/Hubs/RoomHub.cs`
- Test: `tests/Server.Tests/Services/RoomAbsenceTests.cs`、`tests/Server.Tests/Services/RoomWatchdogTests.cs`

**Interfaces:**
- Consumes: Task 2 の `BattleEngine.HandOverToCpu`、`BattleEngine.RequestController`、`RunPartyMemberState.ControlMode`、`PartyNodeFlow.UnsettledMemberIds`、Task 4 の `RunFinisher`、Task 5 の `RoomPresence`・`RoomNotifier`、`BattleSessionStore.AcquireCommandLockAsync`、`TimeProvider`。
- Produces:
  - `RoomAbsence.Decide(...)`（純粋。席ごとの「接続しているか・切れてから何秒・最後の操作から何秒・今その人を待っているか」と設定から、`Keep`・`HandOver`・`Return`・`EndRun` を返す）。
    - ゲスト: 切れてから `DisconnectGraceSeconds` を超えた、または「その人を待っている」のに `IdleSeconds` 何も操作していない → `HandOver`。
      「その人を待っている」= 戦闘中で生きていて READY でない／戦闘の外で選び残しがある／ほかの人間の全員が同じ行き先に票を入れていて、その人だけ入れていない。
    - CPU に渡した人が、接続していて何か操作した → `Return`。
    - ホスト: 放置では渡さない（ホストは進行役なので、席にいる限り待つ）。切れてから `HostGraceSeconds` を超えた → `EndRun`。
  - `RoomWatchdog`: 1 秒ごとに `InRun` のルームを見て、ルームのキーで直列にしてから実行する。
    - `HandOver`: セーブのそのメンバーを `ControlMode = Cpu` にする。戦闘中なら `HandOverToCpu`。`RunChanged`・`BattleChanged`・`RoomChanged` を流す。
    - `Return`: `ControlMode = Human`。戦闘中なら `RequestController(Human)`（次のターンから）。
    - `EndRun`: ランをあきらめた扱いで `RunFinisher.FinishAsync`、`RoomClosed("hostLeft")`。
    - ホストが切れている間は `RoomDto`・`RunSnapshotDto.room` の `hostGraceEndsAtUtc` に期限を出す（戻れば null）。
  - 戻った人: ハブにつながり直し、何か操作すれば `Return`。画面は GET で今の状態をまとめて取り直す（専用の「まとめて渡す」API は作らない）。

- [ ] **Step 1: 失敗するテストを書く**

```csharp
// RoomAbsenceTests（時刻は引数で渡す）
[Fact] public void A_short_disconnect_keeps_the_seat()
[Fact] public void A_guest_gone_past_the_grace_is_handed_over()
[Fact] public void An_idle_guest_is_handed_over_only_while_the_party_waits_on_them()
[Fact] public void A_returning_guest_gets_the_seat_back_once_they_act()
[Fact] public void An_idle_host_is_never_handed_over()
[Fact] public void A_host_gone_past_the_host_grace_ends_the_run()
[Fact] public void A_host_back_within_the_grace_keeps_the_run()

// RoomWatchdogTests（FakeTimeProvider で時間を進め、見張りの 1 回分を直接呼ぶ）
[Fact] public async Task A_disconnected_guest_out_of_battle_becomes_cpu_and_the_host_can_move_on_alone()
[Fact] public async Task A_disconnected_guest_in_battle_is_readied_now_and_cpu_from_the_next_turn()
[Fact] public async Task A_guest_who_comes_back_in_battle_plays_again_from_the_next_turn()
[Fact] public async Task The_run_ends_for_everyone_when_the_host_stays_away()             // 全員に履歴、ルームは Closed、番号は使えない
[Fact] public async Task The_party_does_not_move_while_the_host_is_disconnected()
```

- [ ] **Step 2: 落ちるのを確かめる** — `dotnet test tests/Server.Tests --filter "RoomAbsenceTests|RoomWatchdogTests"`。Expected: コンパイルエラー。
- [ ] **Step 3: 実装する。**
- [ ] **Step 4: 通るのを確かめる** — 上のコマンドと `dotnet test tests/Server.Tests` が PASS。
- [ ] **Step 5: Commit** — `feat(server): CPU takes over absent guests; the run ends when the host stays away`

---

### Task 7: Client — ルームの入口とロビー

**Files:**
- Create: `src/Client/src/api/rooms.ts`、`src/Client/src/room/roomConnection.ts`、`src/Client/src/room/RoomContext.tsx`、`src/Client/src/screens/RoomLobbyScreen.tsx`（+ `.css`）
- Modify: `src/Client/package.json`（`@microsoft/signalr`）、`src/Client/vite.config.ts`（`/hubs` を `ws: true` で中継。`server.proxy` と `preview.proxy` の両方）、
  `src/Client/src/App.tsx`、メインメニューの画面、`src/Client/src/api/client.ts`（`setBattleRunSlot` を、戦闘以外の API にも効く `setRunSlot` にする。今の名前は別名として残す）、`src/Client/src/api/types.ts`
- Test: `src/Client/src/screens/RoomLobbyScreen.test.tsx`、`src/Client/src/room/roomConnection.test.ts`

**Interfaces:**
- Consumes: Task 3 の REST、Task 5 のハブ、`GET /api/v1/catalog/party`（`roomsEnabled`）、`CharacterPickScreen` のキャラの一覧と説明の部品。
- Produces:
  - `api/rooms.ts`: `createRoom`、`joinRoom(code)`、`getCurrentRoom`、`setRoomCharacter(characterId | null)`、`setRoomReady(ready)`、`startRoom`、`leaveRoom`（全部 `accountId` を第 1 引数に取り `RoomDto` を返す。`getCurrentRoom` は `RoomDto | null`）。
  - `roomConnection.ts`: `connectRoom(accountId, handlers: { onRoomChanged, onRunChanged, onBattleChanged(lastSequence), onPinned(memberId, screen, x, y), onRoomClosed(reason), onConnectionState(state) }): { pin(screen, x, y): void; stop(): Promise<void> }`。
    切れたら自動でつなぎ直し、つながり直した時は `onRoomChanged`・`onRunChanged` を 1 回ずつ呼ぶ（取りこぼした知らせの分を取り直させる）。
  - `RoomContext`: `useRoom(): { room: RoomDto | null; connection状態; pins }`。ルームのランの間は `setRunSlot('room')`、出たら `null`。
  - メインメニュー: `roomsEnabled` の時だけ「みんなで遊ぶ」を出す。押すと「ルームを作る／番号で入る（数字 6 桁）」。
    自分が席にいるルームがある時（`getCurrentRoom` が返る）は、代わりに「ルームに戻る」を出す（`Lobby` ならロビーへ、`InRun` ならランの画面へ）。
  - ロビー: ルーム番号（大きく。押すとコピー）、席の一覧（名前 = アカウント ID、選んだキャラ、準備、ホストの印、切断中の印）、キャラの選択（ほかの人が選んだキャラは押せず、誰の物か出す）、
    「準備できた」、ホストに「開始」（2 人以上で全員が準備できた時だけ押せる）、「出る」。`RoomChanged` で取り直し、`Phase` が `InRun` になったらランの画面へ移る。`RoomClosed` でメニューへ戻して理由を出す。

- [ ] **Step 1: 失敗するテストを書く**

```tsx
// RoomLobbyScreen.test.tsx（api/rooms と roomConnection はモック）
it('ルーム番号と席の一覧を出す。ホストには印が付く')
it('ほかの人が選んだキャラは選べず、誰が選んだかを出す')
it('キャラを選ぶまで「準備できた」は押せない')
it('「開始」はホストだけに出て、2 人以上で全員が準備できた時だけ押せる')
it('RoomChanged が来たら取り直して、席の変化を出す')
it('開始されたら onStarted を呼ぶ')
it('ルームが閉じたら onClosed に理由を渡す')

// roomConnection.test.ts（@microsoft/signalr はモック）
it('つながり直した時に onRoomChanged と onRunChanged を 1 回ずつ呼ぶ')
it('トークンを access_token として渡す')
```

- [ ] **Step 2: 落ちるのを確かめる** — `npx vitest run src/screens/RoomLobbyScreen.test.tsx src/room/roomConnection.test.ts`。Expected: FAIL（ファイルが無い）。
- [ ] **Step 3: 実装する。** `@microsoft/signalr` の使い方（`HubConnectionBuilder`・`withAutomaticReconnect`・`accessTokenFactory`）は、書く前に今の版の文書で確かめる。
- [ ] **Step 4: 通るのを確かめる** — `npx vitest run`、`npx tsc -b`、`npx eslint src` が全部通る。
- [ ] **Step 5: Commit** — `feat(client): room entry and lobby`

---

### Task 8: Client — ルームのランの、戦闘の外の画面

**Files:**
- Modify: `src/Client/src/screens/MapScreen.tsx`、`src/Client/src/party/partyView.ts`・`PartyBar`（`src/Client/src/party/` の帯の部品）、イベントの画面、`src/Client/src/api/types.ts`（`RunSnapshotDto.room`）
- Create: `src/Client/src/room/roomView.ts`、`src/Client/src/room/TapPins.tsx`（+ `.css`）
- Test: `src/Client/src/room/roomView.test.ts`、`src/Client/src/screens/MapScreen.room.test.tsx`

**Interfaces:**
- Consumes: Task 5 の `RunSnapshotDto.room`・`RunChanged`・`Pinned`、Task 7 の `useRoom`、今の `projectSnapshotToMember(snapshot, memberId)`・`membersNeedingAction`・`setActiveRunMember`。
- Produces:
  - `roomView.ts`（純粋）: `isRoomRun(run)`、`myMemberId(run)`、`destinationVotesByNode(run): Map<nodeId, memberId[]>`、`waitingOn(run): memberId[]`（選び残しがある・票を入れていない人）、
    `hostGraceSecondsLeft(run, now)`。
  - ルームのランでは、見るメンバー = 自分の席に固定する（`projectSnapshotToMember(rawSnap, myMemberId)`）。`setActiveRunMember` は呼ばない（サーバーが席で決める）。
    帯（`PartyBar`）は押しても替わらない表示だけにし、各自の HP・「選んでいる途中」の印・切断中／CPU の印を出す。
  - `RunChanged` を受けたら `GET runs/current` で取り直す（自分の操作の応答で既に新しい時は、取り直しても同じ物になる）。取り直しは最後の 1 回にまとめる。
  - マップ: マスを押すと票（同じマスをもう一度押すと取り消し）。マスに、票を入れた人の印を出す。全員がそろうと、サーバーが進めた結果が `RunChanged` で届く。
    自分に選び残しがある間は押せず、理由を出す。画面の端に「○○ を待っています」を出す。
  - イベント: 自分が選んだ選択肢は「選んだ（みんなを待っています）」になり、入れ直せる。各選択肢に、ほかの人が今選んでいる印を出す（今の投票の印の出し方を使う）。
  - タップ位置のピン: マップとイベントの画面で、舞台を押した位置（舞台の左上からの割合）を `pin` で送る。ほかの人の最後の位置を、その人の色と名前の小さなピンで出す。
    同じ人が次に押すまで残す。画面（`screen`）が違うピンは出さない。ピンは操作を邪魔しない（`pointer-events: none`）。
  - ホストが切れている間は「ホストの接続を待っています（残り mm:ss）」を出す。`RoomClosed` で結果画面（ランの結果が取れる時）かメニューへ移る。
  - 放棄（あきらめる）はホストだけに出す。ゲストのメニューには「ルームから抜ける（CPU が代わります）」= ハブを切ってメニューへ戻る。

- [ ] **Step 1: 失敗するテストを書く**

```tsx
// roomView.test.ts
it('destinationVotesByNode は、マスごとに票を入れた人を返す')
it('waitingOn は、選び残しのある人と、票を入れていない人を返す（CPU の人は入れない）')
it('hostGraceSecondsLeft は、期限が無ければ null')

// MapScreen.room.test.tsx（MapScreen.party.test.tsx と同じ作り。snapshot に room を付ける）
it('ルームのランでは自分の席の中身を出し、帯を押しても替わらない')
it('API に memberId を付けない')
it('マスを押すと票になり、ほかの人の票の印がマスに出る')
it('自分に選び残しがある間は、マスを押せない')
it('RunChanged が来たら取り直して、ほかの人の変化を出す')
it('イベントで選ぶと「みんなを待っています」になり、ほかの人の選択の印が出る')
it('ほかの人のピンを出し、同じ人の次のピンで置き換える')
it('ホストが切れている間は、残り時間を出す')
it('ゲストには「あきらめる」を出さない')
it('ルームでないパーティのランは、今までどおり帯で切り替えられる')
```

- [ ] **Step 2: 落ちるのを確かめる** — `npx vitest run src/room/roomView.test.ts src/screens/MapScreen.room.test.tsx`。Expected: FAIL。
- [ ] **Step 3: 実装する。**
- [ ] **Step 4: 通るのを確かめる** — `npx vitest run`、`npx tsc -b`、`npx eslint src`。
- [ ] **Step 5: Commit** — `feat(client): room runs outside battle (fixed seat, destination votes, pins)`

---

### Task 9: Client — ルームのランの戦闘

**Files:**
- Modify: `src/Client/src/screens/BattleScreen.tsx`、`src/Client/src/screens/battleScreen/partyControl.ts`
- Create: `src/Client/src/screens/battleScreen/roomBattle.ts`
- Test: `src/Client/src/screens/battleScreen/roomBattle.test.ts`、`src/Client/src/screens/BattleScreen.room.test.tsx`

**Interfaces:**
- Consumes: Task 5 の `BattleChanged(lastSequence)`、`GET runs/current/battle`・`GET runs/current/battle/replay?afterSequence=`、今の `projectStateForParticipant`・`BattleScreenInner` の行動の記録の再生（召喚・敵の行動を流している仕組み）、`snapshot.run.room.myMemberId`。
- Produces:
  - 操作するキャラ = 自分の席に固定（`BattleScreen` の `control.id` を `myMemberId` で始め、替えない）。帯のキャラは押せない表示だけ（HP・READY・CPU・切断中）。
    「全員 READY」は出さない。「CPU に任せる／手動に戻す」は自分のキャラにだけ出す。「進める」は、全員 CPU の時にホストにだけ出す。
  - 自分のキャラがダウン・CPU 中の時は、ほかのキャラへ替えず、自分の手札を操作できない表示のまま見せる（「ダウン中」「CPU が操作中」）。
  - `roomBattle.ts`（純粋）: `pendingRemoteSequences(lastSeen, lastSequence)`、`isOwnEntry(entry, myMemberId)`（自分の操作の記録は、応答で既に演出しているので流さない）、
    `mergeRemoteState(current, fetched)`（自分の演出の途中に届いた状態を、演出が終わるまで持っておくための判定）。
  - `BattleChanged` を受けたら、見た最後の番号より後の行動の記録を取り、ほかの人・CPU・敵の分を今の再生の仕組みで順に流してから、`GET battle` の状態に合わせる。
    自分のカードの演出の途中に届いた分は、演出が終わってから流す。届いた番号が見た番号以下なら何もしない。
  - **自分が受けた物の知らせ**: ほかの人のカード・ポーション・戦技・奥義の記録のうち、自分の主人公（か自分の召喚）に効いた物は、
    その記録を流す時に「{使った人の名前} の「{カード／ポーションの名前}」を受けた」を自分の主人公の所に出し、使われたカード／ポーションの絵も一緒に見せる。
    `roomBattle.ts` に `receivedFrom(entry, before, after, myActorIds): { sourceMemberId, kind: 'card' | 'potion' | 'skill', id, name } | null`
    — 記録の対象に自分のキャラが入っている、または記録の前後で自分のキャラの HP・ブロック・状態・手札の枚数・エナジーが変わった時に返す。
    自分の演出の途中に届いた時も、この知らせだけは待たせずにすぐ出す（数値の変化は演出の後に合わせる）。知らせは数秒で消え、続けて届いたら重ねて並べる。
  - ターンの解決（全員 READY の後の敵の行動など）は、最後に READY を押した人の応答にだけ入っているので、ほかの人はこの道で同じ演出を見る。
  - 戦闘が終わった時（勝ち・負け）は、どの画面も `RunChanged`／`BattleChanged` から同じ結果へ進む（報酬は各自の物、負けは全員が結果画面）。

- [ ] **Step 1: 失敗するテストを書く**

```tsx
// roomBattle.test.ts
it('見た番号より新しい番号が届いた時だけ、取りに行く範囲を返す')
it('自分の操作の記録は流さない。ほかの人・CPU・敵の記録は流す')
it('receivedFrom は、対象に自分のキャラが入っている記録で、使った人と物を返す')
it('receivedFrom は、対象に無くても自分のキャラの値が変わっていれば返す（全体に効くカード）')
it('receivedFrom は、自分に何も起きていなければ null')

// BattleScreen.room.test.tsx（BattleScreen.party.test.tsx と同じ作り。snapshot に room を付ける）
it('自分の席のキャラの手札で始まり、帯のキャラは押せない')
it('命令は participantId を自分の席で送る')
it('「全員 READY」を出さない。「CPU に任せる」は自分のキャラにだけ出る')
it('BattleChanged が来たら、ほかの人の行動の記録を取って流し、状態を合わせる')
it('自分の操作で届いた BattleChanged では、同じ演出を二度流さない')
it('ほかの人のカードが自分のキャラに効いたら、誰の何を受けたかをすぐ出す')
it('ほかの人のポーションを受けた時も出す')
it('自分に効いていない、ほかの人の行動では知らせを出さない')
it('自分の演出の途中に届いても、受けた知らせは待たせない')
it('自分のキャラがダウンしても、ほかのキャラの操作に替わらない')
it('全員 CPU の時の「進める」は、ホストにだけ出る')
it('ルームでないパーティの戦闘は、今までどおり帯で切り替えられる')
```

- [ ] **Step 2: 落ちるのを確かめる** — `npx vitest run src/screens/battleScreen/roomBattle.test.ts src/screens/BattleScreen.room.test.tsx`。Expected: FAIL。
- [ ] **Step 3: 実装する。** 再生は新しく作らず、今ある「行動の記録を順に流す」道に、ほかの人の主人公の記録を通す。
- [ ] **Step 4: 通るのを確かめる** — `npx vitest run`、`npx tsc -b`、`npx eslint src`。
- [ ] **Step 5: Commit** — `feat(client): room battles (fixed hero, other players' actions replayed)`

---

### Task 10: 通しの確認と文書

**Files:**
- Create: `src/Client/e2e/room-run.e2e.ts`、`docs/current-multiplayer-room-spec.md`
- Modify: `src/Client/playwright.config.ts`（`Rooms__Enabled: 'true'`。切断の確認が速く終わるよう `Rooms__DisconnectGraceSeconds: '2'`・`Rooms__HostGraceSeconds: '6'`）、
  `src/Client/e2e/run-walk.e2e.ts`（`RCG_WALK=room`）、`docs/proposed-multiplayer.md`（§4 段階 2 の進み具合）、`docs/current-party-run-foundation-spec.md`（§1・§6）、
  `docs/current-sharing.md`（ルームで遊ぶ手順、`/hubs` の中継）、`CLAUDE.md`（マルチプレイの項、E2E の本数）

**Interfaces:**
- Consumes: Task 1〜9 の全部。E2E は `browser.newContext()` を 2 つ使い、別々のアカウントで入る（今の E2E のアカウント作成のヘルパーを使う）。
- Produces: 下の E2E と、現行仕様書。

- [ ] **Step 1: E2E を書く**

```ts
test('two accounts: lobby, relics, a destination vote, a battle with one hero each, and rewards')
// ホストがルームを作る → ゲストが番号で入る → 別々のキャラを選ぶ（同じキャラは押せない）→ 準備 → 開始
// → 各自が最初のレリックを選ぶ → ホストだけマスを押しても進まない → ゲストも同じマスで進む
// → 戦闘: ゲストが味方に効くカード（かポーション）を使うと、ホストの画面に「ゲストの○○を受けた」がすぐ出る
// → 戦闘: ゲストがカードを使うと、ホストの画面でゲストの主人公の演出が出て敵の HP が同じ値になる → 2 人が READY でターンが進む
// → 勝った後、各自の報酬が各自に出る。両方の画面にエラーが無く、5xx が無い

test('a guest who drops is played by the CPU and can come back')
// ゲストの画面を閉じる → 猶予の後、ホストの帯でゲストが CPU になり、ホストだけで進める
// → ゲストが同じアカウントで開き直す →「ルームに戻る」→ 自分の席で続きから操作できる

test('the run ends for everyone when the host stays away')
// ホストの画面を閉じる → ゲストに残り時間が出る → 猶予の後、ゲストは結果画面（かメニュー）へ移り、番号は使えなくなる
```

- [ ] **Step 2: 流す** — `npx playwright test room-run`（大文字ドライブのパスから）。Expected: 3 本 PASS。落ちたら原因を直し、直した所に単体のテストを足す。
- [ ] **Step 3: 通しで歩く** — `RCG_WALK=room npx playwright test run-walk`（2 人で結果画面まで。画面のエラー・5xx・進めなくなる所が無い事）。
- [ ] **Step 4: 全部流す** — `dotnet test`、`npx vitest run`、`npx tsc -b`、`npx eslint src`、`npx playwright test`、`RCG_WALK=party npx playwright test run-walk`（段階 1 の回帰）。Expected: 全部 PASS。
- [ ] **Step 5: 文書** — `current-multiplayer-room-spec.md` に、実装した決まり（ルームと席、保存先、権限、知らせ、行き先の票、イベントの一斉確定、切断・放置・ホスト不在、設定、画面）を書く。
  `proposed-multiplayer.md` §4 の段階 2 を「実装済み」にし、残った物があれば名前を挙げて残す。
- [ ] **Step 6: Commit** — `test(e2e): room run; docs for rooms and co-op play`

---

## この計画で私が決めた所（違っていれば直す）

設計書（proposed-multiplayer.md）に書いていない細かい所を、次のように決めて計画に入れた。

1. **ホストの 1 人用のランも残す。** ルームのランは `{ホスト}~room` という別枠に保存する（設計書の「ホストのセーブに保存する。ゲストのソロのランは消さない」を、ホストのソロも消さない形にした）。
2. **イベントの一斉確定は、ルームのランだけ。** 1 人で複数キャラを動かすランは、今までどおり選んだ時にすぐ適用する（1 人で全員ぶん押すのに、待ちを入れても意味が無いため）。
3. **ゲストの放置は「その人を待っている時」だけ数える。** 自分の番でない時に手を止めていても CPU に替えない。**ホストは放置では替えない**（進行役なので）。秒数は既定 90 秒。
4. **瞬断の猶予は 10 秒。** それより短い切断は、切断と見なさない。
5. **切断・放置した人の今のターンは、そのまま READY にする**（残りの手札は使わない）。CPU が動かすのは次のターンから。
6. **知らせは「変わった」の合図だけで、画面が取り直す。** 状態を流す方式より通信は増えるが、取りこぼし・順番の入れ替わり・再接続で壊れない。遅さが気になったら、後で状態を載せる。
7. **ルームでは、ほかの人のデッキや手札は見るだけもしない**（帯に HP・準備・接続の状態だけ出す）。要るなら後で「見るだけ」を足す。
8. **ルームで遊べるかは別の設定 `Rooms:Enabled`。** 共有用のサーバーで開けるのは、手元で 2 つのブラウザの試遊が済んでから、ユーザーが決める。
9. **開始は 2 人以上。** 1 人だけのルームは開始できない（1 人ならふつうのランで足りる）。
10. **ピンはマップとイベントの画面だけ。** 戦闘・報酬・商人には出さない（各自の画面の中身が違うため、位置が意味を持たない）。

## この計画に入れていない物

- 常設のサーバー、知らない人とのマッチング、観戦、途中参加、ルームの一覧（設計書の「やらないこと」）。
- 「ホストが決定」ボタン（行き先が割れた時の逃げ道）。試遊で要ると分かったら足す。
- チャット・スタンプ。意思を伝える手段はピンだけ。
- 結果画面の全員ぶんの表示（今はホストのキャラだけ）。段階 1 から残っている件で、別の作業にする。
