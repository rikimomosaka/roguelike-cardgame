using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// バトルエンジンの公開ファサード。`Start` / `PlayCard` / `EndTurn` / `Finalize` を提供。
/// 親 spec §3-§10 参照。
/// </summary>
public static partial class BattleEngine
{
    public const int InitialEnergy = 3;

    public static (BattleState, IReadOnlyList<BattleEvent>) Start(
        RunState run, string encounterId, IRng rng, DataCatalog catalog) =>
        Start(run, encounterId, rng, catalog, out _);

    /// <summary>
    /// 戦闘開始。preOpeningState には、登場時行動を使う直前（手札が配られ、プレイヤーの操作の直前）の状態が入る。
    /// 登場時行動を誰も使わなかった時は null。画面はこの状態を先に出し、登場時行動の演出の後で最終状態に切り替える。
    /// </summary>
    public static (BattleState, IReadOnlyList<BattleEvent>) Start(
        RunState run, string encounterId, IRng rng, DataCatalog catalog, out BattleState? preOpeningState,
        BattleStartOptions? options = null)
    {
        preOpeningState = null;
        if (!catalog.TryGetEncounter(encounterId, out var encounter))
            throw new System.InvalidOperationException($"encounter '{encounterId}' not found in catalog");

        // イベント等の補正（永続の能力値補正 + 次の戦闘への持ち越し）。
        var startBonuses = BattleStartBonuses.From(run);

        // 1. 主人公 CombatActor 生成（パーティの全員。直下のランはホストの写しなので、ホストは run をそのまま使う）
        var members = RunPartyAccess.EffectiveMembers(run);
        string hostMemberId = RunPartyAccess.EffectiveHostMemberId(run);
        var hostMember = members.First(member => member.MemberId == hostMemberId);
        var guestMembers = members
            .Where(member => member.MemberId != hostMemberId)
            .OrderBy(member => member.SlotIndex)
            .ToArray();
        var guestRuns = guestMembers
            .Select(member => RunPartyAccess.ProjectMemberToRoot(run, member.MemberId))
            .ToArray();
        // 能力値の補正は各自の物、次の戦闘への持ち越しは全員で共有（直下に 1 つ）。
        var guestBonuses = guestRuns.Select(BattleStartBonuses.From).ToArray();
        var hero = BattlePartySetup.CreateHero(run, hostMember.SlotIndex, catalog, startBonuses);
        var alliesBuilder = ImmutableArray.CreateBuilder<CombatActor>();
        alliesBuilder.Add(hero);
        for (int i = 0; i < guestMembers.Length; i++)
            alliesBuilder.Add(BattlePartySetup.CreateHero(
                guestRuns[i], guestMembers[i].SlotIndex, catalog, guestBonuses[i]));

        // 2. 敵 CombatActor 生成
        int enemyHpScalePercent = catalog.PartyScaling.EnemyHpPercentFor(members.Length);
        int enemyBlockScalePercent = catalog.PartyScaling.EnemyBlockPercentFor(members.Length);
        // 次の戦闘への持ち越しのうち、敵に掛かる分（敵の HP・敵に付ける状態）は、敵が全員で 1 つなので全員の分を合わせる。
        var enemyBonuses = BattleStartBonuses.CombineEnemySide(startBonuses, guestBonuses);
        var enemiesBuilder = ImmutableArray.CreateBuilder<CombatActor>();
        for (int i = 0; i < encounter.EnemyIds.Count; i++)
        {
            var eid = encounter.EnemyIds[i];
            if (!catalog.TryGetEnemy(eid, out var def))
                throw new System.InvalidOperationException($"enemy '{eid}' not found in catalog");
            // 1 人の時は今までどおり（イベントの補正だけ・切り捨て）。2 人以上は人数の補正も掛け、最後に 1 回だけ切り上げる。
            int enemyHp = enemyHpScalePercent == 100
                ? Math.Max(1, def.Hp * enemyBonuses.EnemyHpPercent / 100)
                : (int)Math.Max(1, Math.Min(int.MaxValue,
                    ((long)def.Hp * enemyBonuses.EnemyHpPercent * enemyHpScalePercent + 9999) / 10000));
            enemiesBuilder.Add(new CombatActor(
                InstanceId: $"enemy_inst_{i}", DefinitionId: eid,
                Side: ActorSide.Enemy, SlotIndex: i,
                CurrentHp: enemyHp, MaxHp: enemyHp,
                Block: BlockPool.Empty,
                AttackSingle: AttackPool.Empty,
                AttackRandom: AttackPool.Empty,
                AttackAll: AttackPool.Empty,
                Statuses: PositiveStatuses(enemyBonuses.EnemyStatuses),
                CurrentMoveId: def.IsCardControlled ? null : def.InitialMoveId,
                RemainingLifetimeTurns: null,                  // 10.2.D
                AssociatedSummonHeldInstanceId: null)          // 10.2.D
            {
                // 戦闘中の敵だけに適用。予告・探索・実行が同じAを見る。味方召喚の元定義は変えない。
                AttackPower = PartyScaling.Apply(def.Attack, catalog.PartyScaling.EnemyAttackPercentFor(members.Length)),
                DefensePower = def.Defense,
                StrengthOnOtherDeath = def.StrengthOnOtherDeath,
                HealHeroesOnDeath = def.HealHeroesOnDeath,
            });
        }

        // 3. Deck コピー & シャッフル → 山札
        // チュートリアルなど、引く順番を決めた戦闘ではデッキの並び順のまま引く。
        bool keepDeckOrder = options?.KeepDeckOrder == true;
        var drawPile = BattlePartySetup.CreateDrawPile(run, hostMember.SlotIndex, rng, keepDeckOrder, catalog);

        // 4. 初期 BattleState（Turn=0、TurnStartProcessor で +1 して Turn=1 へ）
        // 所持 relic からターン開始時エナジー追加量 / DrawPerTurn を snapshot。
        // BattleState の EnergyMax は互換名であり、現在は保有上限を意味しない。
        var (energyPerTurnFinal, drawPerTurnFinal) =
            BattlePartySetup.TurnResources(run, catalog, startBonuses);
        var initial = new BattleState(
            Turn: 0,
            Phase: BattlePhase.PlayerInput,
            Outcome: RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending,
            Allies: alliesBuilder.ToImmutable(),
            Enemies: enemiesBuilder.ToImmutable(),
            TargetAllyIndex: 0,
            TargetEnemyIndex: enemiesBuilder.Count > 0 ? 0 : (int?)null,
            Energy: 0, EnergyMax: energyPerTurnFinal,
            DrawPile: drawPile,
            Hand: ImmutableArray<BattleCardInstance>.Empty,
            DiscardPile: ImmutableArray<BattleCardInstance>.Empty,
            ExhaustPile: ImmutableArray<BattleCardInstance>.Empty,
            SummonHeld: ImmutableArray<BattleCardInstance>.Empty,    // 10.2.D
            PowerCards: ImmutableArray<BattleCardInstance>.Empty,    // 10.2.D
            ComboCount: 0,                        // 10.2.C
            LastPlayedOrigCost: null,             // 10.2.C
            NextCardComboFreePass: false,         // 10.2.C
            OwnedRelicIds: run.Relics.ToImmutableArray(),   // 10.2.E
            Backpack: run.Backpack,
            EncounterId: encounterId,
            WildUsedInCurrentCombo: false,
            DrawPerTurn: drawPerTurnFinal)
        {
            MaxComboThisTurn = 0,
            ComboGauge = 0,
            UsedCharacterSkillIdsThisTurn = ImmutableHashSet<string>.Empty,
            CharacterSkillUsesThisTurn = ImmutableDictionary<string, int>.Empty,
            CharacterTraitUsesThisTurn = ImmutableDictionary<string, int>.Empty,
            CardUsesThisTurn = ImmutableDictionary<string, int>.Empty,
            PotionUsesThisTurn = ImmutableDictionary<string, int>.Empty,
            FieldId = encounter.FieldId,
            BackgroundId = encounter.BackgroundId,
            CharacterId = run.CharacterId,
            EnemyHpScalePercent = enemyHpScalePercent,
            EnemyBlockScalePercent = enemyBlockScalePercent,
        };

        // パーティ（2 人以上）: ターン 1 の開始処理の前に全員の参加者を作る。
        // 開始処理は参加者ごとに手札とエナジーを配るので、ホストもほかの人も同じ道を通る。
        // 1 人の時は今までどおり、開始処理の後で参加者を作る（乱数の引く順番を変えない）。
        if (guestMembers.Length > 0)
        {
            initial = BattleParticipantAccess.InitializePrimary(
                initial, hostMemberId, BattlePartySetup.ControllerOf(hostMember));
            for (int i = 0; i < guestMembers.Length; i++)
            {
                initial = BattleParticipantAccess.Add(initial, BattlePartySetup.CreateGuestParticipant(
                    guestMembers[i], guestRuns[i], initial.Allies[i + 1], allyIndex: i + 1,
                    initial.TargetEnemyIndex, catalog, guestBonuses[i], rng, keepDeckOrder));
            }
        }

        var events = new List<BattleEvent>();
        int order = 0;

        // BattleStart event 発火
        events.Add(new BattleEvent(
            BattleEventKind.BattleStart, Order: order++,
            Note: encounterId));

        // 5. ターン 1 開始処理（5 ドロー、Energy=0+3、TurnStart イベント発火）
        var (afterTurnStart, evsTurnStart) = TurnStartProcessor.Process(initial, rng, catalog);
        foreach (var ev in evsTurnStart) { events.Add(ev with { Order = order++ }); }

        // 10.2.E 追加: OnBattleStart レリック発動 (TurnStart 後)
        // Phase 10.5.L1.5: relic-level Trigger 廃止、文字列指定に変更。
        var afterBattleStart = afterTurnStart;
        if (afterTurnStart.Outcome ==
            RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending)
        {
            if (guestMembers.Length == 0)
            {
                var (afterRelic, evsBattleStart) = RelicTriggerProcessor.Fire(
                    afterTurnStart, "OnBattleStart",
                    catalog, rng, orderStart: order);
                afterBattleStart = afterRelic;
                foreach (var ev in evsBattleStart)
                    events.Add(ev with { Order = order++ });
            }
            else
            {
                // パーティ: 各自のレリックを、スロット順に各自の主人公から発動する。
                foreach (var participant in BattleParticipantAccess.InActorSlotOrder(afterBattleStart))
                {
                    var (afterRelic, evsBattleStart) = RelicTriggerProcessor.FireForActor(
                        afterBattleStart, participant.ActorInstanceId, "OnBattleStart",
                        catalog, rng, orderStart: order);
                    afterBattleStart = afterRelic;
                    foreach (var ev in evsBattleStart)
                        events.Add(ev with { Order = order++ });
                }
            }

            // 特性の「戦闘開始時」（レリックの後）。
            afterBattleStart = TurnStartProcessor.ApplyTraitsForAllParticipants(
                afterBattleStart, RoguelikeCardGame.Core.Data.CharacterTraitTrigger.OnBattleStart,
                events, ref order, rng, catalog);

            var (afterStartOutcome, battleEndEvents) =
                BattleOutcomeResolver.ApplyIfTerminal(afterBattleStart, order);
            afterBattleStart = afterStartOutcome;
            foreach (var battleEvent in battleEndEvents)
                events.Add(battleEvent with { Order = order++ });
        }

        // Promote the completed solo start snapshot only after TurnStart and
        // OnBattleStart effects. Until all processors are participant-aware,
        // this guarantees that the explicit primary and its legacy root mirror
        // begin with the same shuffled zones, energy, combo, and statuses.
        var withPrimaryParticipant = afterBattleStart.Participants.IsDefaultOrEmpty
            ? BattleParticipantAccess.InitializePrimary(
                afterBattleStart,
                BattleParticipantAccess.DefaultPrimaryParticipantId,
                BattleParticipantControllerKind.Human)
            : afterBattleStart;
        withPrimaryParticipant = RecordHeroOwnership(withPrimaryParticipant);
        if (withPrimaryParticipant.Outcome ==
            RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending)
        {
            // 登場時行動: ターン開始の処理と戦闘開始時のレリックがすべて終わった後、プレイヤーの操作の直前に、
            // 敵 → 味方の順で使う（2026-11-28）。使ったカードはどの山にも入らない。
            if (withPrimaryParticipant.Enemies.Any(a => catalog.TryGetEnemy(a.DefinitionId, out var def)
                && def.EffectiveOpeningActions.Any(id => catalog.TryGetCard(id, out var card)
                    && card.Effects.Any(e => e.Action == "inscribeCharge"))))
                withPrimaryParticipant = EnemyCardPlanner.EnsureEnemyParticipants(
                    withPrimaryParticipant, rng, catalog, options?.EnemyDrawOrder);
            var beforeOpening = withPrimaryParticipant;
            int eventsBeforeOpening = events.Count;
            withPrimaryParticipant = EnemyOpeningActions.Apply(
                withPrimaryParticipant, events, ref order, rng, catalog);
            if (events.Count > eventsBeforeOpening)
                preOpeningState = beforeOpening;
            if (!withPrimaryParticipant.Participants.IsDefaultOrEmpty)
            {
                withPrimaryParticipant = BattleParticipantAccess.CommitRootToParticipant(
                    withPrimaryParticipant, withPrimaryParticipant.Participants[0].ParticipantId);
            }
        }
        if (withPrimaryParticipant.Outcome !=
            RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending)
        {
            withPrimaryParticipant = BattleParticipantTurnLifecycle
                .ApplyTerminalReset(withPrimaryParticipant);
        }
        else
        {
            // カード制御の敵は第 1 ターン開始処理の後、プレイヤー行動前に行動を予約する。
            // 敵の計画は予測のみなので、ライブのイベント列には流さない（演出は行動再生で確認する）。
            // 敵の山札の並びを決めた戦闘では、計画（最初のドロー）の前に参加者を作って並べ替えておく。
            if (options?.EnemyDrawOrder is { Count: > 0 } enemyDrawOrder)
                withPrimaryParticipant = EnemyCardPlanner.EnsureEnemyParticipants(
                    withPrimaryParticipant, rng, catalog, enemyDrawOrder);
            var (afterEnemyPlan, _) = EnemyCardPlanner.StartTurnAndPlan(
                withPrimaryParticipant, rng, catalog);
            withPrimaryParticipant = afterEnemyPlan;
        }

        return (withPrimaryParticipant, events);
    }

    /// <summary>戦闘開始時に付与する状態異常（0 以下は付けない）。</summary>
    private static ImmutableDictionary<string, int> PositiveStatuses(ImmutableDictionary<string, int> statuses) =>
        statuses.Where(pair => pair.Value > 0).ToImmutableDictionary(pair => pair.Key, pair => pair.Value);
}
