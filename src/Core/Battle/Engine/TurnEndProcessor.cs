using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// ターン終了処理。Phase 10.2.C でコンボ状態のリセットを追加。
/// Phase 10.2.D で retainSelf-aware 手札整理 + DataCatalog 引数追加。
/// Phase 10.2.E で OnTurnEnd レリック発火 + IRng 引数追加 (step 3)。
/// 親 spec §4-6 参照。
/// </summary>
internal static class TurnEndProcessor
{
    public static (BattleState, IReadOnlyList<BattleEvent>) Process(
        BattleState state, IRng rng, DataCatalog catalog)
    {
        // Step 1-2: Block / AttackPool リセット (味方のみ)
        // Why: 敵の block は EnemyAttacking で積んだものを「次のプレイヤーターン
        // (PlayerAttacking) で player の攻撃を軽減する」目的なので、ここで一律
        // クリアすると即時無効化されてしまう。敵 block は EnemyAttackingResolver
        // 内で「自分の move 実行直前」にリセットする (= 次の自分のターンが来る
        // まで保持される)。
        var events = new List<BattleEvent>();
        var s = BattleParticipantTurnLifecycle.CommitPrimaryRoot(state);
        int order = 0;
        foreach (var actor in state.Allies.Where(a => a.IsAlive))
            s = CharacterTraitRuntime.FireForActor(s, actor.InstanceId, CharacterTraitTrigger.BeforeBlockReset,
                catalog, rng, events, ref order);
        s = s with { Allies = s.Allies.Select(ResetActor).ToImmutableArray() };

        // Step 3: OnTurnEnd レリック発動 (10.2.E / 10.5.L1.5: 文字列 trigger に変更)
        var (afterRelic, evsRelic) =
            RelicTriggerProcessor.FireForAllLivingParticipants(
            s, "OnTurnEnd", catalog, rng, orderStart: order);
        s = afterRelic;
        foreach (var ev in evsRelic) { events.Add(ev with { Order = order++ }); }

        var (afterPower, evsPower) =
            PowerTriggerProcessor.FireForAllLivingParticipants(
                s, "OnTurnEnd", catalog, rng, orderStart: order);
        s = afterPower;
        foreach (var ev in evsPower) { events.Add(ev with { Order = order++ }); }

        // Step 4: コンボリセット
        var primaryActor = !s.Participants.IsDefaultOrEmpty
            ? s.Allies.FirstOrDefault(actor =>
                actor.InstanceId == s.Participants[0].ActorInstanceId)
            : ProvisionalSoloHeroOwnerResolver.Resolve(s)?.Hero;
        s = ComboTurnBoundaryRules.ResetAtTurnEnd(s, primaryActor);
        s = BattleCardCostModifierLifecycle.Remove(
            s, CardCostModifierDuration.UntilTurnEnd);

        // Step 4.5: 静でターンを終えた時の特性（シオンの手札の全アタックに双究など。手札を捨てる前）。
        var phaseOwner = primaryActor is null
            ? null
            : s.Allies.FirstOrDefault(actor => actor.InstanceId == primaryActor.InstanceId) ?? primaryActor;
        s = PhaseRules.ApplyCalmTurnEnd(s, phaseOwner, catalog, rng, ref order, events);

        // Step 5: 手札整理 (retainSelf-aware, 10.2.D 既存)
        // ダウン中（パーティで、戦闘は続いているが自分の主人公が倒れている）は手札を入れ替えない。
        bool primaryDowned = !s.Participants.IsDefaultOrEmpty && phaseOwner is { IsAlive: false };
        int handBefore = s.Hand.Length;
        if (!primaryDowned)
        {
            // 手札のカードの「ターン終了時に手札にある時」→ 霧散は除外 → 残りは捨札へ。
            var handEvents = new List<BattleEvent>();
            s = BattleParticipantTurnLifecycle.SettleHandAtTurnEnd(s, phaseOwner, catalog, rng, handEvents);
            foreach (var handEvent in handEvents) events.Add(handEvent with { Order = order++ });
        }

        bool handChanged = s.Hand.Length != handBefore;
        // 画面で手札を捨てる動きを見せるための記録（整理後の手札などを添える）。
        if (handChanged && phaseOwner is not null)
        {
            events.Add(new BattleEvent(
                BattleEventKind.HandDiscarded, order++,
                CasterInstanceId: phaseOwner.InstanceId)
            {
                Piles = BattlePileSnapshot.Of(s, phaseOwner.InstanceId),
            });
        }
        s = BattleParticipantTurnLifecycle
            .ResetCpuPlayCountsForAllParticipants(s);

        return (s, events);
    }

    private static CombatActor ApplyRecoil(CombatActor actor, string recoil, string stat) =>
        actor.GetStatus(recoil) is > 0 and var amount
            ? BattleStatusRules.AddSaturating(BattleStatusRules.Clear(actor, recoil), stat, -amount)
            : actor;

    private static CombatActor ResetActor(CombatActor a)
    {
        var carried = GuardianTurnEndRules.ApplyBlockCarry(a);
        carried = ApplyRecoil(carried, "sparkRecoil", "strength");
        carried = ApplyRecoil(carried, "frostRecoil", "dexterity");
        return carried with
        {
            AttackSingle = AttackPool.Empty,
            AttackRandom = AttackPool.Empty,
            AttackAll = AttackPool.Empty,
        };
    }

}
