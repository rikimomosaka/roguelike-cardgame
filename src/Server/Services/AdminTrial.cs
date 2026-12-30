using System.Collections.Immutable;
using RoguelikeCardGame.Core;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Core.Summons;
using RoguelikeCardGame.Core.Events;
using static RoguelikeCardGame.Server.Controllers.EventController;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;

namespace RoguelikeCardGame.Server.Services;

public sealed record TrialSetup(string Hero = "default", int Seed = 1, int Party = 1, int Gold = 1000, int Hp = 0,
    int Act = 1, string Encounter = "", string[]? Deck = null, string[]? Hand = null, string[]? Relics = null,
    string[]? Potions = null, bool Discovered = false, string Start = "", string[]? StoredCards = null, string[]? DiscoveredPotions = null,
    int PackWidth = 0, int PackHeight = 0, string[]? PackedCards = null);
public sealed record TrialStep(string Action, int HandIndex = 0, int? TargetEnemyIndex = null, int? TargetAllyIndex = null,
    string? Side = null, int SlotIndex = 0, string[]? SelectedInstanceIds = null, int ItemId = 0, string? ParticipantId = null,
    bool IsReady = true, string? CardInstanceId = null, int ChoiceIndex = 0, int[]? DeckIndices = null,
    string? RelicId = null, int Member = 0, string? RewardId = null, string? ControllerKind = null,
    string? PackAction = null, int SecondItemId = 0, PackPosition? Position = null, int[]? Confirmed = null,
    int? RewardCardId = null, bool ConfirmFull = false, string? PotionId = null, string? Kind = null, string? Id = null,
    int DeckIndex = 0);
public sealed record TrialRequest(WorkItem[] Items, TrialSetup Setup, TrialStep[] Steps, string? Card = null,
    string? Event = null, bool Normal = false, bool Upgraded = false, int? Branch = null,
    string? Character = null, string? Enemy = null, string? Encounter = null, string? Unit = null, bool FromMap = false,
    string? InventoryKind = null, string? InventoryId = null, bool Shopping = false, bool StoreCard = false,
    string? Relic = null, string? Potion = null, int? StartAct = null, TrialScene? Scene = null);
/// <summary>
/// 場面へ飛ぶ（開発用の試し戦闘）。編成は TrialRequest.Encounter、または Draw（"Early"・"Late"・"Elite"・"Boss"）と Act で
/// シードの山から引く。Turn はこのターンの始まりまで進める。Hp・MaxHp は主人公全員の HP（0 は変えない）。
/// EnemyGauge は敵全員のゲージ（Turn ターン目の行動予約の前に入れる）。Heroes は主人公の並び（空なら setup.Hero と人数）。
/// </summary>
public sealed record TrialScene(int Turn = 1, int Hp = 0, int MaxHp = 0, int? EnemyGauge = null,
    string[]? Heroes = null, string? Draw = null, int Act = 0);

// 操作ごとに専用シードと手順から再生。通常のリポジトリ、戦闘ストア、ルームを注入しない。
public sealed partial class AdminTrial(AdminWorkspace workspace, IDungeonMapGenerator generator, DataCatalogProvider provider)
{
    private sealed class MemorySave : ISaveRepository
    {
        private RunState? state;
        public Task SaveAsync(string id, RunState value, CancellationToken ct) { state = value; return Task.CompletedTask; }
        public Task<RunState?> TryLoadAsync(string id, CancellationToken ct) => Task.FromResult(state);
        public Task DeleteAsync(string id, CancellationToken ct) { state = null; return Task.CompletedTask; }
    }

    public async Task<object> Replay(TrialRequest request, CancellationToken ct)
    {
        var setup = request.Setup;
        if (request.Steps.Length > 128 || setup.Party is < 1 or > 4 || setup.Act is < 1 or > 3 ||
            setup.Gold < 0 || setup.Hp < 0 || setup.Hand?.Length > 20 || setup.Deck?.Length > 150)
            throw new InvalidDataException("試遊条件の数値または手数を確認してください。");
        var candidate = workspace.Preview(request.Items, request.Normal);
        var data = candidate.Catalog;
        var card = request.Event == null && !request.Normal && request.Card != null ? data.Cards[request.Card] : null;
        var subject = request.Normal ? null : request.InventoryKind;
        var itemId = request.InventoryId ?? "";
        var lab = subject is "medicines" or "recipes";
        var scene = request.Scene;
        if (scene != null) CheckScene(request, scene, data);
        var heroId = lab ? data.Alchemist : request.Character ?? (scene?.Heroes is { Length: > 0 } picked ? picked[0] : setup.Hero);
        if (!data.Characters.TryGetValue(heroId, out var hero) || request.Normal && !workspace.Playable(hero))
            throw new InvalidDataException($"characters/{heroId} を選択できません。");
        var encounter = request.Encounter ?? setup.Encounter;
        var startAct = request.StartAct;
        if (request.Relic != null)
        {
            if (!data.Relics.ContainsKey(request.Relic)) throw new InvalidDataException($"relics/{request.Relic} が反映候補にありません。");
            if (request.Normal)
                startAct = data.ActStartRelicPools?.Where(p => p.Value.Contains(request.Relic)).Select(p => (int?)p.Key).FirstOrDefault();
        }
        if (request.Potion != null && !data.Potions.ContainsKey(request.Potion))
            throw new InvalidDataException($"potions/{request.Potion} が反映候補にありません。");
        var inventory = request.Potion != null || request.Relic != null || startAct != null;
        var pool = new EncounterPool(startAct ?? setup.Act, EncounterGroup.Early);
        if (request.Enemy is { } enemyIdToTest)
        {
            if (!data.Enemies.TryGetValue(enemyIdToTest, out var enemyToTest))
                throw new InvalidDataException($"enemies/{enemyIdToTest} が反映候補にありません。");
            pool = new EncounterPool(enemyToTest.Pool.Act, enemyToTest.Pool.Tier switch
            {
                EnemyTier.Elite => EncounterGroup.Elite,
                EnemyTier.Boss => EncounterGroup.Boss,
                _ => EncounterGroup.Early
            });
            encounter = "";
            if (!request.Normal)
            {
                encounter = "trial:enemy";
                var encounters = data.Encounters.ToDictionary();
                encounters[encounter] = new(encounter, pool, [enemyIdToTest]) { EventOnly = true };
                data = data with { Encounters = encounters };
            }
        }
        else if (scene?.Draw is { } drawn)
        {
            // 編成をシードの山から引く（通常の 3 戦目 = 後半グループの山の先頭、など）。引くのは地図を作った後。
            pool = new EncounterPool(scene.Act, Enum.Parse<EncounterGroup>(drawn));
            encounter = "";
        }
        else if (!string.IsNullOrEmpty(encounter))
            pool = data.Encounters.TryGetValue(encounter, out var selectedEncounter) ? selectedEncounter.Pool
                : throw new InvalidDataException($"encounters/{encounter} が反映候補にありません。");
        if (string.IsNullOrEmpty(encounter) && scene?.Draw == null)
            encounter = data.Encounters.Values.OrderBy(e => e.Id).FirstOrDefault(e => e.Pool == pool && e.InRotation(FirstActPattern.Default))?.Id
                ?? throw new InvalidDataException($"第{pool.Act}層 {pool.Tier} の編成を選んでください。");
        if (request.Unit != null && !data.TryGetUnit(request.Unit, out _))
            throw new InvalidDataException($"召喚元 {request.Unit} が候補にありません。");
        if (request.Unit != null && !request.Normal)
        {
            // 仮の札は個別の定義に加えず、通常の生成・使用経路をそのまま通す。
            var id = SummonCardId.Encode(new(request.Unit, CardRarity.Common, 0, null, []));
            card = data.Cards[id];
        }
        var options = new BattleStartOptions();
        if (card?.IsEnemyCard == true)
        {
            var enemyId = data.Encounters[encounter].EnemyIds[0];
            var enemies = data.Enemies.ToDictionary();
            var enemy = enemies[enemyId];
            enemies[enemyId] = enemy with { Deck = [new(card.Id, 1, request.Upgraded), ..enemy.EffectiveDeck] };
            data = data with { Enemies = enemies };
            options = new(EnemyDrawOrder:new Dictionary<string,IReadOnlyList<string>> { [enemyId] = [card.Id] });
        }
        var heroes = scene?.Heroes is { Length: > 0 } chosen && request.Character == null && !lab ? chosen
            : new[] { heroId }.Concat(data.Characters.Values.Where(h => !h.Hidden && h.Id != heroId
            && (!request.Normal || workspace.Playable(h)))
            .OrderBy(h => h.Id).Select(h => h.Id).Take(setup.Party - 1)).ToArray();
        var start = new RunStartService(generator, provider.CurrentMapConfig, new MemorySave(),
            () => DateTimeOffset.UnixEpoch, () => setup.Seed, () => data)
        { Pattern = encounter.Length == 0 ? FirstActPattern.Default : FirstActPattern.Find(data.Encounters[encounter].FirstActPool)! };
        var (run, map) = await start.StartAsync("trial", heroes, request.Character == null && !request.Normal && setup.Deck is {Length:>0} ? setup.Deck : null, ct);
        var act = startAct ?? (request.Event == null ? pool.Act : setup.Act);
        if (act != pool.Act && startAct != null) throw new InvalidDataException("同じ層の編成を選んでください。");
        if (act != 1)
        {
            map = start.RehydrateMap(run.RngSeed, act);
            var queues = new SystemRng(RunRngSeed.Derive(run.RngSeed, act, map.StartNodeId, RunRngPurpose.NodeContent));
            run = run with
            {
                CurrentNodeId = map.StartNodeId,
                EncounterQueueEarly = EncounterQueue.Initialize(new(act, EncounterGroup.Early), data, queues),
                EncounterQueueLate = EncounterQueue.Initialize(new(act, EncounterGroup.Late), data, queues),
                EncounterQueueElite = EncounterQueue.Initialize(new(act, EncounterGroup.Elite), data, queues),
                EncounterQueueBoss = EncounterQueue.Initialize(new(act, EncounterGroup.Boss), data, queues)
            };
        }
        run = run with
        {
            CurrentAct = act, Gold = request.Character != null ? hero.StartingGold : setup.Gold,
            CurrentHp = setup.Hp == 0 ? run.MaxHp : Math.Min(run.MaxHp, setup.Hp)
        };
        if (scene?.Draw != null)
        {
            // 実際のランと同じ山の先頭を使う（山は進めない）。後半グループは 3 戦目以降なので、通常戦闘の数もそろえる。
            var queue = pool.Tier switch
            {
                EncounterGroup.Early => run.EncounterQueueEarly,
                EncounterGroup.Late => run.EncounterQueueLate,
                EncounterGroup.Elite => run.EncounterQueueElite,
                _ => run.EncounterQueueBoss
            };
            encounter = queue.IsDefaultOrEmpty ? throw new InvalidDataException($"第{act}層の {pool.Tier} の山が空です。")
                : queue[0];
            if (pool.Tier == EncounterGroup.Late) run = run with { NormalBattleCount = RunConstants.EarlyNormalBattles };
        }
        var shopping = request.Shopping && subject is "potions" or "relics";
        // 持ち物（盤面の大きさ・レリック・収納カード・消耗品・試す品）をそろえる。商人で買って試す時は、試す品を先に持たせない。
        run = PrepareInventory(run, request, data, shopping ? null : subject, itemId);
        int? price = null;
        if (shopping)
        {
            var prices = data.MerchantPrices!;
            var cost = subject == "potions" ? prices.Potions.GetValueOrDefault(data.Potions[itemId].Rarity)
                : prices.Relics.GetValueOrDefault(data.Relics[itemId].Rarity);
            if (cost == 0) throw new InvalidDataException("このレア度には商人価格がありません。");
            price = MerchantInventoryGenerator.RollOfferPrice(cost, run, data, new SystemRng(setup.Seed));
        }
        if (request.StoreCard)
        {
            if (card is not { IsEnemyCard:false })
                throw new InvalidDataException("味方の報酬カードを選んでください。");
            run = run with { ActiveReward = new(0,true,null,true,[card.Id],CardRewardStatus.Pending) };
            card = null;
        }
        run = RunPartyAccess.CaptureRootIntoHost(run);
        if (scene is { Hp: > 0 } or { MaxHp: > 0 })
            run = RunPartyAccess.CaptureRootIntoHost(PartyNodeFlow.ForEachMember(run, m =>
            {
                // 最大 HP を省いた時は、今の最大 HP か指定の HP の大きい方。HP を省いた時は満タン。
                var max = scene.MaxHp > 0 ? scene.MaxHp : Math.Max(m.MaxHp, scene.Hp);
                return m with { MaxHp = max, CurrentHp = scene.Hp > 0 ? Math.Min(scene.Hp, max) : max };
            }));
        var initialDeck = run.Deck;
        BattleState? battle = null;
        BattleState? initial = null;
        string? actualEncounter = null;
        var journal = BattleActionJournal.Empty;
        var timeline = new List<object>();
        var openings = new List<object>();
        var activations = new List<object>();
        var inventoryLog = new List<object>();
        var departed = new List<object>();
        var definitions = new Dictionary<string,string>();
        var firstHands = new Dictionary<string, string[]>();
        void NoteHand(BattleParticipantState p) =>
            firstHands.TryAdd(p.ActorInstanceId, p.Hand.Select(c => c.CardDefinitionId).ToArray());
        void Record(BattleState before, BattleCpuPlanningResult planning, string prefix, bool newTurn)
        {
            foreach (var action in before.EnemyPlanningActions.Concat(planning.Actions))
            {
                var state = action.StateBefore;
                if (state == null) continue;
                var actor = state.Participants.Concat(state.EnemyParticipants)
                    .FirstOrDefault(p => p.ActorInstanceId == action.ActorInstanceId);
                if (actor != null) NoteHand(actor);
            }
            foreach (var p in (planning.StateBeforePlanning ?? before).Participants) NoteHand(p);
            foreach (var p in planning.State.Participants.Concat(planning.State.EnemyParticipants)) NoteHand(p);
            if (newTurn)
            {
                journal = BattleActionJournal.Empty.AppendSuccessfulCommands(
                    BattleActionJournalComposer.EnemyPlanning(before, data, prefix));
            }
            journal = journal.AppendSuccessfulCommands(
                BattleActionJournalComposer.CpuPlanning(planning.StateBeforePlanning ?? before, planning, data, prefix));
        }
        IReadOnlyList<BattleEvent> events = [];
        var rng = new SystemRng(RunRngSeed.Derive(run.RngSeed, run.CurrentAct, run.CurrentNodeId, RunRngPurpose.Battle));
        void Begin()
        {
            if (battle != null || run.CurrentHp <= 0) throw new InvalidOperationException("戦闘を開始できません。");
            var priority = new List<CardInstance>();
            if (!request.Normal)
            {
                if (request.Event != null)
                {
                    // 新しく手にしたインスタンスを先頭へ移す。刻印や強化を保持し、枚数を増やさない。
                    var old = initialDeck.ToList();
                    var rest = new List<CardInstance>();
                    foreach (var instance in run.Deck)
                        if (old.Remove(instance)) rest.Add(instance); else priority.Add(instance);
                    run = run with { Deck = [..rest] };
                }
                if (card is { IsEnemyCard:false }) priority.Add(new(card.Id, request.Upgraded));
                foreach (var id in setup.Hand ?? [])
                {
                    if (!data.Cards.ContainsKey(id)) throw new InvalidDataException("指定手札が見つかりません。");
                    priority.Add(new(id, false));
                }
                if (priority.Count > 0) run = run with { Deck = [..priority, ..run.Deck] };
            }
            run = PartyNodeFlow.ForEachMember(RunPartyAccess.CaptureRootIntoHost(run),
                member => member with { ActiveEvent = null });
            run = RunPartyAccess.CaptureRootIntoHost(run);
            if (run.ActiveBattle == null && request.Normal)
            {
                var tile = pool.Tier switch { EncounterGroup.Boss => TileKind.Boss, EncounterGroup.Elite => TileKind.Elite, _ => TileKind.Enemy };
                run = run with { NormalBattleCount = pool.Tier == EncounterGroup.Late ? RunConstants.EarlyNormalBattles : 0 };
                run = NodeEffectResolver.Resolve(run, tile, 0, data,
                    new SystemRng(RunRngSeed.Derive(run.RngSeed, act, run.CurrentNodeId, RunRngPurpose.NodeContent)));
            }
            if (run.ActiveBattle == null) run = BattlePlaceholder.StartEncounter(run, encounter, data);
            actualEncounter = run.ActiveBattle!.EncounterId;
            (battle, events) = BattleEngine.Start(run, actualEncounter, rng, data, out initial,
                options with { KeepDeckOrder = priority.Count > 0 });
            foreach (var member in battle.Participants.Where(m => m.CharacterId == data.Alchemist))
                battle = BattleParticipantAccess.Replace(battle, member with
                {
                    AlchemyPool = Alchemy.DrawPool(data, setup.DiscoveredPotions is { Length: > 0 } found ? found : setup.Discovered ? data.Potions.Keys : [])
                });
            var planned = BattleCpuPlanningCoordinator.PlanUntilReady(battle, rng, data);
            Record(battle, planned, "start", true);
            battle = planned.State;
            events = [..events, ..planned.Actions.SelectMany(a => a.Events)];
            NoteEvents(events, battle);
        }
        void NoteEvents(IReadOnlyList<BattleEvent> log, BattleState state)
        {
            foreach (var actor in state.Allies.Concat(state.Enemies))
                definitions[actor.InstanceId] = actor.DefinitionId;
            foreach (var e in log)
            {
                var actor = e.CasterInstanceId;
                var owner = state.Participants.FirstOrDefault(p => p.ActorInstanceId == actor);
                var who = owner == null ? null : data.Characters.GetValueOrDefault(owner.CharacterId);
                string? label = e.Kind switch
                {
                    BattleEventKind.CharacterTraitTriggered => who?.Trait?.Id == e.Note ? who?.Trait?.Name :
                        who == null ? e.Note : ClassTraitDefinition.For(who.CharacterClass).Name,
                    BattleEventKind.OpeningAction or BattleEventKind.PlayCard or BattleEventKind.EnemyCardAction
                        => data.Cards.GetValueOrDefault(e.CardId ?? "")?.Name ?? e.CardId,
                    BattleEventKind.UseCharacterSkill => e.SkillName ?? who?.EffectiveSkills.FirstOrDefault(s => s.Id == (e.Source?.DefinitionId ?? e.Note))?.Name ?? e.Note,
                    BattleEventKind.UsePotion => data.TryGetPotion(e.Source?.DefinitionId ?? e.Note ?? "", out var used) ? used.Name : e.Note,
                    BattleEventKind.ActorDeath => "退場",
                    _ when e.BlockImpact?.Kind == GuardKind.JustGuard => "ジャストガード",
                    _ when e.Source?.Kind == CombatSourceKind.RelicEffect => data.Relics.GetValueOrDefault(e.Source.DefinitionId ?? "")?.Name,
                    _ => null
                };
                if (label != null)
                    timeline.Add(new { kind=e.Kind.ToString(), actor=e.Kind == BattleEventKind.ActorDeath || e.BlockImpact != null
                        ? e.TargetInstanceId : actor, label, e.Amount, e.Source?.Scope });
                if (e.Source is { Kind: CombatSourceKind.RelicEffect or CombatSourceKind.PotionEffect } source)
                    inventoryLog.Add(new { source.DefinitionId, source.EffectIndex, source.ActorInstanceId,
                        e.TargetInstanceId, e.Amount, kind = e.Kind.ToString(), turn = state.Turn,
                        relic = source.Kind == CombatSourceKind.RelicEffect });
                switch (e.Kind)
                {
                    case BattleEventKind.OpeningAction:
                        openings.Add(new { e.CasterInstanceId, e.CardId });
                        break;
                    case BattleEventKind.CharacterTraitTriggered:
                        activations.Add(new { e.CasterInstanceId, e.Note, e.Amount, e.Source?.Scope });
                        break;
                    case BattleEventKind.ActorDeath when e.TargetInstanceId is { } target:
                        departed.Add(new { actor = target, definition = definitions.GetValueOrDefault(target) });
                        break;
                }
            }
        }
        // 戦闘中の 1 手。画面からの操作と、場面へ飛ぶ時の READY は、同じ流れを通す。
        void Act(TrialStep command, string prefix)
        {
            initial = null;
            var before = battle!;
            (battle, events) = Fight(before, command, data, rng);
            if (battle.PendingTurnResolution == null && battle.Phase == BattlePhase.PlayerInput)
            {
                var planned = BattleCpuPlanningCoordinator.PlanAfterCommittedAction(before, battle,
                    command.ParticipantId ?? before.Participants[0].ParticipantId, rng, data);
                Record(battle, planned, prefix, before.Turn != battle.Turn);
                battle = planned.State;
                events = [..events, ..planned.Actions.SelectMany(a => a.Events)];
            }
            NoteEvents(events, battle);
        }
        // 場面へ飛ぶ。ターン数を書き換えず、主人公が何もせずに READY を押すのを (Turn - 1) 回くり返す。
        // 敵の山札・手札・周期の技（戦闘の絶対ターンで数える）・登場時行動・状態の残りターンは、実際に進めた結果のまま。
        // 進める間は、READY の前に主人公の HP を最大まで戻して倒れないようにし、着いたら指定の HP にそろえる。
        void JumpToTurn(TrialScene target)
        {
            var clock = System.Diagnostics.Stopwatch.StartNew();
            if (target.Turn == 1 && target.EnemyGauge is int now) battle = WithEnemyGauge(battle!, now);
            for (int guard = 0; battle!.Turn < target.Turn; guard++)
            {
                ct.ThrowIfCancellationRequested();
                var turn = battle.Turn;
                if (battle.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending)
                    throw new InvalidDataException(battle.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory
                        ? $"{turn} ターン目で敵が全滅したため、{target.Turn} ターン目まで進めませんでした。"
                        : $"{turn} ターン目で主人公が倒れたため、{target.Turn} ターン目まで進めませんでした。最大 HP を上げてください。");
                if (battle.Phase != BattlePhase.PlayerInput || battle.PendingTurnResolution != null)
                    throw new InvalidDataException($"{turn} ターン目で選択が必要になったため、{target.Turn} ターン目まで進めませんでした。");
                if (clock.Elapsed > SceneTimeLimit || guard > target.Turn * 8)
                    throw new InvalidDataException($"{target.Turn} ターン目まで進める途中（{turn} ターン目）で時間切れになりました。ターンを減らしてください。");
                battle = WithHeroHp(battle, null);
                // ゲージは、目的のターンの行動予約（ターンの始まり）より前に入れる。
                if (turn + 1 == target.Turn && target.EnemyGauge is int gauge) battle = WithEnemyGauge(battle, gauge);
                var waiting = BattleParticipantAccess.EffectiveParticipants(battle).FirstOrDefault(p => !p.IsReady &&
                    battle.Allies.Any(a => a.IsAlive && a.InstanceId == p.ActorInstanceId))
                    ?? throw new InvalidDataException($"{turn} ターン目で READY にできる主人公がいません。");
                Act(new TrialStep("set-ready", ParticipantId: waiting.ParticipantId), $"jump-{turn}");
            }
            if (battle.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending)
                throw new InvalidDataException($"{target.Turn} ターン目に入る時に戦闘が終わりました。");
            if (target.Turn > 1)
            {
                // 着いた時の HP は、指定の HP（省いた時は最大 HP）。進める途中の演出は流さない。
                battle = WithHeroHp(battle, target.Hp > 0 ? target.Hp : null);
                events = [];
                initial = null;
            }
        }
        int? mapTarget = null;
        if (startAct != null)
        {
            var choices = new SystemRng(RunRngSeed.Derive(run.RngSeed, act, run.CurrentNodeId, RunRngPurpose.ActStartRelic));
            run = PartyNodeFlow.ForEachMember(run, m => m with
            {
                ActiveActStartRelicChoice = ActStartActions.GenerateChoices(m, act, data, choices)
            });
        }
        else if (inventory && request.Normal)
            run = OpenShop(run, request, data);
        else if (request.FromMap && request.Encounter != null)
        {
            var entry = data.Encounters[request.Encounter];
            if (entry.EventOnly)
                throw new InvalidDataException("イベント限定の編成は、開始するイベントから試してください。");
            var destination = map.Nodes.FirstOrDefault(n => pool.Tier switch
            {
                EncounterGroup.Early or EncounterGroup.Late => n.Kind == TileKind.Enemy,
                EncounterGroup.Elite => n.Kind == TileKind.Elite,
                EncounterGroup.Boss => n.Kind == TileKind.Boss,
                _ => false
            }) ?? throw new InvalidDataException("この地図に対象のマスがありません。シードを変えてください。");
            mapTarget = destination.Id;
            int previous = map.Nodes.First(n => n.OutgoingNodeIds.Contains(destination.Id)).Id;
            run = run with
            {
                CurrentNodeId = previous, VisitedNodeIds = [previous],
                NormalBattleCount = pool.Tier == EncounterGroup.Late ? RunConstants.EarlyNormalBattles : 0
            };
            if (!request.Normal)
            {
                run = pool.Tier switch
                {
                    EncounterGroup.Early => run with { EncounterQueueEarly = [encounter] },
                    EncounterGroup.Late => run with { EncounterQueueLate = [encounter] },
                    EncounterGroup.Elite => run with { EncounterQueueElite = [encounter] },
                    _ => run with { EncounterQueueBoss = [encounter] }
                };
            }
        }
        // 所持品（商人で買う・専用薬以外の分類指定・実画面で試す入口）と収納の確認は、戦闘の外から始める。
        else if (request.Event == null && !inventory && subject is not ("potions" or "relics" or "backpacks") && !request.StoreCard)
        {
            Begin();
            if (scene != null) JumpToTurn(scene);
        }
        else if (request.Event != null)
        {
            // RunMover と同じくマス生成専用の乱数で価格を一度だけ決め、全員に同じ提示を渡す。
            var nodeRng = new SystemRng(RunRngSeed.Derive(run.RngSeed, run.CurrentAct, run.CurrentNodeId, RunRngPurpose.NodeContent));
            if (request.Normal)
                run = NodeEffectResolver.Resolve(run, TileKind.Event, 1, data, nodeRng);
            else
            {
                var instance = EventInstance.Create(data.Events[request.Event], nodeRng);
                if (request.Branch is int branch)
                    instance = instance with { Choices = ForceBranch(instance.Choices, branch) };
                run = PartyNodeFlow.ForEachMember(run, s => s with { ActiveEvent = instance });
            }
        }
        run = RunPartyAccess.CaptureRootIntoHost(run);
        int step = 0;
        foreach (var command in request.Steps)
        {
            ct.ThrowIfCancellationRequested();
            step++;
            try
            {
                if (battle != null) Act(command, $"step-{step}");
                else if (request.StoreCard && command.Action == "store" && request.Card is { } reward)
                    run = RunPartyAccess.CaptureRootIntoHost(BackpackActions.ChooseCard(run, reward, data));
                // 分類を指定して試す入口と、報酬カードの収納は、先頭の主人公の盤面を動かす。
                // 実画面で試す入口（Relic・Potion・StartAct）の盤面操作は、下の Respond がメンバーごとに受ける。
                else if (command.Action == "backpack" && (subject != null || request.StoreCard))
                {
                    run = command.PackAction switch
                    {
                        "move" => BackpackActions.Move(run, command.ItemId, command.Position),
                        "use" => RunPotionActions.UseOutsideBattle(run, command.ItemId, data),
                        "close" => BackpackActions.Close(run, command.Confirmed ?? [], command.RewardCardId),
                        "reselect" => BackpackActions.Reselect(run, command.ItemId),
                        _ => throw new InvalidDataException("盤面操作を選んでください。")
                    };
                    run = RunPartyAccess.CaptureRootIntoHost(run);
                }
                else if (command.Action == "cancel" && price != null) price = null;
                else if (command.Action == "buy" && price is int amount)
                {
                    var offer = new MerchantOffer(subject == "relics" ? "relic" : "potion", itemId, amount, false);
                    run = run with { ActiveMerchant = new([], subject == "relics" ? [offer] : [], subject == "potions" ? [offer] : [], false, 0) };
                    run = subject == "potions" ? MerchantActions.BuyPotion(run, itemId, data, command.ConfirmFull) : MerchantActions.BuyRelic(run, itemId, data);
                    run = RunPartyAccess.CaptureRootIntoHost(run with { ActiveMerchant = null });
                    price = null;
                }
                else if (command.Action == "upgrade" && subject == "potions")
                {
                    var shop = new EventInstance("trial", [new("強化", null, [new EventEffect.UpgradePotion(EventPickMode.All)])]);
                    run = EventResolver.ApplyChoice(run with { ActiveEvent=shop }, 0, data, rng);
                    run = RunPartyAccess.CaptureRootIntoHost(run with { ActiveEvent=null });
                }
                else if (mapTarget.HasValue)
                {
                    if (command.Action != "battle") throw new InvalidDataException("地図の戦闘マスを選んでください。");
                    (run, map) = RunMover.Advance(run, mapTarget.Value, 0, start, data);
                    rng = new SystemRng(RunRngSeed.Derive(run.RngSeed, act, run.CurrentNodeId, RunRngPurpose.Battle));
                    mapTarget = null;
                    Begin();
                }
                else if (command.Action is "battle" or "shop" or "workshop" or "rest")
                {
                    BackpackActions.RequireSettled(run);
                    if (request.StoreCard && run.ActiveReward is { CardStatus: CardRewardStatus.Claimed })
                        run = RunPartyAccess.CaptureRootIntoHost(RewardApplier.Proceed(run));
                    if (RunPartyAccess.EffectiveMembers(run).Any(m => m.ActiveEvent is { ChosenIndex:null } or
                        { HasPendingSelection:true } || m.ActiveReward != null || m.ActiveActStartRelicChoice != null ||
                        m.ActiveMerchant != null || m.ActiveRestPending || m.Backpack.NeedsSorting))
                        throw new InvalidOperationException("全員の選択・整理・退店を完了してください。");
                    if (command.Action == "battle") Begin();
                    else run = RunPartyAccess.CaptureRootIntoHost(Visit(run, command.Action, request, data));
                }
                else
                {
                    run = Respond(run, command, data);
                    if (PartyNodeFlow.IsParty(run))
                        run = PartyNodeFlow.ForEachMember(run, m => m.CurrentHp <= 0 ? m with { CurrentHp = 1 } : m);
                    if (run.ActiveBattle != null) Begin();
                }
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                throw new InvalidDataException($"{step} 手目（{command.Action}）で停止。{e.Message}", e);
            }
        }
        if (battle?.Phase == BattlePhase.Resolved)
        {
            var enc = data.Encounters[actualEncounter!];
            (run, var summary) = BattleEngine.Finalize(battle, run);
            if (summary.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory)
            {
                var rewardRng = new SystemRng(RunRngSeed.Derive(run.RngSeed, run.CurrentAct, run.CurrentNodeId, RunRngPurpose.BattleReward));
                run = enc.Pool.Tier switch
                {
                    EncounterGroup.Boss when run.CurrentAct == RunConstants.MaxAct => ActTransition.FinishRun(run, RunProgress.Cleared),
                    EncounterGroup.Boss => BossRewardFlow.Resolve(run, data, rewardRng, enc.EnemyIds),
                    _ => PartyNodeFlow.GenerateBattleRewards(run, enc.Pool, data.RewardTables[$"act{run.CurrentAct}"], data, rewardRng, enc.EnemyIds)
                };
            }
        }
        return new
        {
            snapshot = RunSnapshotDtoMapper.From(run, map, data),
            battle = battle == null ? null : BattleStateDtoMapper.ToActionResponse(battle, events, data) with
            {
                InitialState = initial == null ? null : BattleStateDtoMapper.ToDto(initial, data)
            },
            replay = BattleReplayDtoMapper.ToDto(journal), timeline, price, openings, activations, inventoryLog, departed, actualEncounter, mapTarget,
            shopPrices = RunPartyAccess.EffectiveMembers(run).Select(m =>
                PassiveModifiers.ApplyShopPriceMultiplier(1000, RunPartyAccess.ProjectMemberToRoot(run, m.MemberId), data)),
            tileKind = (actualEncounter == null ? pool : data.Encounters[actualEncounter].Pool).Tier switch
                { EncounterGroup.Boss => "Boss", EncounterGroup.Elite => "Elite", _ => "Enemy" },
            firstHands = firstHands.Select(p => new { actor = p.Key, cards = p.Value }),
            display = request.Normal ? Controllers.AdminController.Display(candidate, provider.Current, workspace) : null,
            run.StatBonuses, run.PendingBattleEffects, candidate.Art
        };
    }

    /// <summary>場面へ飛ぶで進められるターンの上限と、進める処理にかけてよい時間。</summary>
    public const int MaxSceneTurn = 30;
    public const int MaxSceneHp = 99999;
    private static readonly TimeSpan SceneTimeLimit = TimeSpan.FromSeconds(20);

    private static void CheckScene(TrialRequest request, TrialScene scene, DataCatalog data)
    {
        if (request.Normal || request.Event != null || request.FromMap || request.StoreCard || request.Shopping
            || request.InventoryKind != null || request.Relic != null || request.Potion != null || request.StartAct != null)
            throw new InvalidDataException("場面へ飛ぶは、戦闘から始める試遊だけで使えます。");
        if (scene.Turn is < 1 or > MaxSceneTurn)
            throw new InvalidDataException($"ターンは 1〜{MaxSceneTurn} で指定してください。");
        if (scene.Hp is < 0 or > MaxSceneHp || scene.MaxHp is < 0 or > MaxSceneHp)
            throw new InvalidDataException($"HP は 0〜{MaxSceneHp} で指定してください（0 は変えない）。");
        if (scene.EnemyGauge is < 0 or > BattleEngine.MaxComboGauge)
            throw new InvalidDataException($"敵のゲージは 0〜{BattleEngine.MaxComboGauge} で指定してください。");
        if (scene.Heroes is { } heroes && (heroes.Length > 4 || heroes.Distinct().Count() != heroes.Length
            || heroes.Any(id => !data.Characters.ContainsKey(id))))
            throw new InvalidDataException("主人公は、別々のキャラを 4 人までで選んでください。");
        if (scene.Draw is { } draw)
        {
            if (draw is not ("Early" or "Late" or "Elite" or "Boss") || scene.Act is < 1 or > RunConstants.MaxAct)
                throw new InvalidDataException("抽選する層と区分を確認してください。");
            if (!string.IsNullOrEmpty(request.Encounter) || request.Enemy != null || !string.IsNullOrEmpty(request.Setup.Encounter)
                || request.Card is { } id && data.Cards.TryGetValue(id, out var card) && card.IsEnemyCard)
                throw new InvalidDataException("編成を抽選する時は、編成を指定しないでください。");
        }
    }

    /// <summary>生きている主人公の HP をそろえる。hp が null なら最大 HP まで戻す。</summary>
    private static BattleState WithHeroHp(BattleState state, int? hp) => state with
    {
        Allies = [..state.Allies.Select(a => a.DefinitionId == "hero" && a.IsAlive
            ? a with { CurrentHp = Math.Min(hp ?? a.MaxHp, a.MaxHp) } : a)]
    };

    private static BattleState WithEnemyGauge(BattleState state, int gauge) => state with
    {
        EnemyParticipants = [..state.EnemyParticipants.Select(p => p with { ComboGauge = gauge })]
    };

    // 指定試遊のスナップショットだけに適用。抽選以外の乱数や元のカタログは変更しない。
    private static ImmutableArray<EventChoice> ForceBranch(ImmutableArray<EventChoice> choices, int branch)
    {
        ImmutableArray<EventEffect> Visit(ImmutableArray<EventEffect> effects) =>
            [.. effects.Select(effect => effect switch
            {
                EventEffect.Chance c when (uint)branch < c.Outcomes.Length => c with
                {
                    Outcomes = [c.Outcomes[branch] with { Weight = 1, Effects = Visit(c.Outcomes[branch].Effects) }]
                },
                EventEffect.Chance => throw new InvalidDataException("確率分岐の番号が範囲外です。"),
                EventEffect.Continue next => next with { Choices = ForceBranch(next.Choices, branch) },
                _ => effect
            })];
        return [.. choices.Select(c => c with { Effects = Visit(c.Effects) })];
    }

    private static RunState Respond(RunState run, TrialStep command, DataCatalog data)
    {
        var member = RunPartyAccess.EffectiveMembers(run)[command.Member].MemberId;
        var s = RunPartyAccess.ProjectMemberToRoot(run, member);
        if (InventoryAction(s, command, data) is { } changed)
            return RunPartyAccess.CommitRootToMember(changed, member);
        if (command.Action == "reward" && s.ActiveReward != null)
        {
            var received = command.RewardId is { } id ? RewardApplier.PickCard(s, id, data) : RewardApplier.SkipCard(s);
            return RunPartyAccess.CommitRootToMember(RewardApplier.Proceed(received), member);
        }
        var active = s.ActiveEvent ?? throw new InvalidOperationException("イベントがありません。");
        SystemRng RandomFor(int value, bool selection = false) => RunMemberScope.MemberRng(
            s, member, selection ? RunRngPurpose.EventSelection : RunRngPurpose.EventChoice, value);
        var choice = command.ChoiceIndex;
        if (command.Action == "choose" && PartyNodeFlow.IsParty(run) && PartyNodeFlow.IsSharedDecision(active))
            return PartyNodeFlow.VoteEventChoice(run, member, choice, data, new SystemRng(RunRngSeed.Derive(
                s.RngSeed, s.CurrentAct, s.CurrentNodeId, RunRngPurpose.EventChoice, choice)));
        var updated = command.Action switch
        {
            "choose" => EventResolver.ApplyChoice(s, choice, data, RandomFor(choice ^ (active.Message == null ? 0 : StableHash(active.Message)))),
            "select-cards" when command.DeckIndices is { } indices =>
                EventResolver.SelectCards(s, indices, data, RandomFor(s.Deck.Length * 31 + indices.Sum(), true)),
            "choose-relic" when command.RelicId is { } relic =>
                EventResolver.ChooseRelic(s, relic, data, RandomFor(s.Relics.Count * 131 + StableHash(relic), true)),
            _ => throw new InvalidOperationException("イベントの選択を確認してください。")
        };
        return RunPartyAccess.CommitRootToMember(updated, member);
    }

    private static (BattleState, IReadOnlyList<BattleEvent>) Fight(BattleState state, TrialStep cmd,
        DataCatalog data, IRng rng)
    {
        var id = cmd.ParticipantId ?? state.Participants[0].ParticipantId;
        switch (cmd.Action)
        {
            case "backpack":
                return (cmd.PackAction switch
                {
                    "mix" => BattleEngine.MixPotions(state, id, cmd.ItemId, cmd.SecondItemId, rng, data),
                    "addToHand" => BattleEngine.AddBackpackCardToHand(state, id, cmd.ItemId, rng, data),
                    "move" => BattleEngine.EditBackpack(state, id, cmd.ItemId, cmd.Position, null),
                    "close" => BattleEngine.EditBackpack(state, id, null, null, cmd.Confirmed),
                    _ => throw new InvalidDataException("戦闘中の盤面操作を選んでください。")
                }, []);
            case "play-card":
                var hand = state.Participants.Single(p => p.ParticipantId == id).Hand;
                if (cmd.CardInstanceId != null && hand[cmd.HandIndex].InstanceId != cmd.CardInstanceId)
                    throw new InvalidOperationException("手札が変化しています。");
                return BattleEngine.PlayCard(state, id, cmd.HandIndex, cmd.TargetEnemyIndex, cmd.TargetAllyIndex, rng, data);
            case "resolve-card-choice": return BattleEngine.ResolveCardChoice(state, id, [..cmd.SelectedInstanceIds ?? []], rng, data);
            case "set-target": return (BattleEngine.SetTarget(state, id, Enum.Parse<ActorSide>(cmd.Side!), cmd.SlotIndex), []);
            case "end-turn": case "set-ready": return BattleEngine.SetParticipantReady(state, id, cmd.IsReady, rng, data);
            case "set-controller":
                var switched = BattleEngine.SwitchControllerNow(state, id,
                    Enum.Parse<BattleParticipantControllerKind>(cmd.ControllerKind!), rng, data);
                return (switched.State, switched.Events);
            case "advance":
                var advance = BattleEngine.AdvanceCpuOnlyTurn(state, rng, data);
                return (advance.State, advance.Events);
            case "auto-play":
                var auto = BattleEngine.AutoPlayTurn(state, id, rng, data);
                return (auto.State, auto.Events);
            case "use-tactical-skill": return BattleEngine.UseCharacterSkill(state, id, "tactical", data, rng);
            case "use-ultimate-skill": return BattleEngine.UseCharacterSkill(state, id, "ultimate", data, rng);
            case "use-potion":
                var item = state.Participants.Single(p => p.ParticipantId == id).Backpack.Get(cmd.ItemId);
                if (cmd.PotionId != null && cmd.PotionId != item.DefinitionId)
                    throw new InvalidOperationException("消耗品が変わりました。");
                return BattleEngine.UsePotion(state, id, cmd.ItemId, cmd.TargetEnemyIndex, cmd.TargetAllyIndex, rng, data);
            default: throw new InvalidOperationException("未対応の試遊操作です。");
        }
    }
}
