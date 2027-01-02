using System;
using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// A deterministic, side-effect-free card selector for CPU participants.
/// It deliberately chooses one command at a time; the coordinator must apply
/// that command to the authoritative state before asking for another one.
/// </summary>
public static class CpuCardPlayPolicy
{
    public static CpuCardPlayDecision? ChooseNext(
        BattleState state,
        string participantId,
        DataCatalog catalog,
        bool includeReadyParticipant = false)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentException.ThrowIfNullOrWhiteSpace(participantId);
        ArgumentNullException.ThrowIfNull(catalog);

        if (state.Phase != BattlePhase.PlayerInput
            || state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || !BattleParticipantAccess.TryGet(state, participantId, out var participant)
            || participant.ControllerKind != BattleParticipantControllerKind.Cpu
            || (participant.IsReady && !includeReadyParticipant)
            || participant.PendingCardPlay is not null)
            return null;

        var actor = state.Allies.FirstOrDefault(candidate =>
            string.Equals(candidate.InstanceId, participant.ActorInstanceId, StringComparison.Ordinal));
        if (actor is null || !actor.IsAlive)
            return null;

        // CPU が動かす主人公（不在のメンバー・CPU に任せたキャラ）: 召喚と同じ選び方で、カードごとの優先度は無し。
        // ポーションは使わない（人間の判断に残す）。戦技・奥義は ChooseSkill で選ぶ。
        IReadOnlyDictionary<string, int> priorities;
        if (BattleCpuPlanningCoordinator.IsHeroActor(actor))
        {
            priorities = new Dictionary<string, int>(StringComparer.Ordinal);
        }
        else if (catalog.TryGetUnit(participant.CharacterId, out var unit)
            && unit.IsCardControlled
            && string.Equals(
                unit.AiProfileId, UnitAiProfileIds.LowCostCombo, StringComparison.Ordinal))
        {
            priorities = BuildPriorities(unit.EffectiveDeck);
        }
        else
        {
            return null;
        }

        var projected = BattleParticipantAccess.ProjectToRoot(state, participantId);
        int? allyTarget = IndexOfActor(projected.Allies, actor.InstanceId);
        return ChooseFromProjected(
            projected,
            participant.ParticipantId,
            actor,
            priorities,
            catalog,
            selectTargets: true,
            allyTarget);
    }

    // 味方化した敵の自動使用。前倒しの試行と本番で奥義の取り分・使用条件を揃える。
    internal static string? SummonedEnemySkill(BattleState state, BattleParticipantState participant, DataCatalog catalog)
    {
        if (!catalog.TryGetEnemy(participant.CharacterId, out _)
            || !catalog.TryGetUnit(participant.CharacterId, out var unit)) return null;
        var actor = state.Allies.First(a => a.InstanceId == participant.ActorInstanceId);
        if (SleepRules.CharacterSkillsRestricted(actor)) return null;
        var view = BattleParticipantAccess.ProjectToRoot(state, participant.ParticipantId);
        var usable = unit.EffectiveSkills.Where(s =>
            !view.UsedCharacterSkillIdsThisTurn.Contains(s.Id)
            && view.ComboGauge >= s.Cost.ComboGauge
            && BattleEngine.SkillEffectRestriction(view, actor, s, catalog) == null).ToArray();
        var ultimate = usable.FirstOrDefault(s => s.Id == BattleEngine.UltimateSkillId);
        return usable.FirstOrDefault(s => s.Id == BattleEngine.TacticalSkillId
            && view.ComboGauge >= s.Cost.ComboGauge + (ultimate?.Cost.ComboGauge ?? 0))?.Id ?? ultimate?.Id;
    }

    // ジャストガードで特性が発動し、防御の調整だけを行う技は、札を使った後の先読みで回数を決める。
    internal static bool FinishesWithGuard(string characterId, DataCatalog catalog) =>
        catalog.TryGetCharacter(characterId, out var hero)
        && hero.Trait?.HasTrigger(CharacterTraitTrigger.OnJustGuard) == true
        && hero.EffectiveSkills.All(skill => skill.Effects.All(e => e.Action == "block"
            || e is { Action: "buff", Name: "mikiri" }));

    /// <summary>
    /// CPU が次に使う戦技・奥義（2026-12-08〜）。使える条件（ゲージ・エナジー・回数・位相・封印）を満たす技があれば、その ID。
    /// 両方使える時は戦技（"tactical"）が先、次に奥義（"ultimate"）、ほかの技は定義の順。無ければ null。
    /// 先読みできない時は、ジャストガード調整用の技は温存する。
    /// </summary>
    public static string? ChooseSkill(
        BattleState state,
        string participantId,
        DataCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentException.ThrowIfNullOrWhiteSpace(participantId);
        ArgumentNullException.ThrowIfNull(catalog);

        if (state.Phase != BattlePhase.PlayerInput
            || state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || !BattleParticipantAccess.TryGet(state, participantId, out var participant)
            || participant.ControllerKind != BattleParticipantControllerKind.Cpu
            || participant.IsReady
            || participant.PendingCardPlay is not null)
            return null;

        var actor = state.Allies.FirstOrDefault(candidate =>
            string.Equals(candidate.InstanceId, participant.ActorInstanceId, StringComparison.Ordinal));
        if (actor is null || !actor.IsAlive)
            return null;

        if (FinishesWithGuard(participant.CharacterId, catalog)) return null;
        var projected = BattleParticipantAccess.ProjectToRoot(state, participantId);
        return UsableSkills(projected, participant.CharacterId, actor, catalog)
            .Select((skill, index) => (skill, index))
            .OrderBy(entry => SkillOrder(entry.skill.Id))
            .ThenBy(entry => entry.index)
            .Select(entry => entry.skill.Id)
            .FirstOrDefault();

        static int SkillOrder(string id) => id switch
        {
            "tactical" => 0,
            "ultimate" => 1,
            _ => 2,
        };
    }

    /// <summary>
    /// 今使える戦技・奥義（定義の順）。エンジンが使用を受け付ける条件と同じ: 封印・休眠でない、エナジーとゲージが足りる、
    /// ターンの回数が残っている、手札・位相・ブロックが要る技はその条件を満たす。
    /// </summary>
    /// <param name="projected">その参加者を root へ投影した state。</param>
    internal static IEnumerable<CharacterSkillDefinition> UsableSkills(
        BattleState projected,
        string characterId,
        CombatActor actor,
        DataCatalog catalog)
    {
        if (SleepRules.CharacterSkillsRestricted(actor) || catalog.TryGetEnemy(characterId, out _))
            return Array.Empty<CharacterSkillDefinition>();
        IReadOnlyList<CharacterSkillDefinition> skills =
            catalog.TryGetCharacter(characterId, out var character)
                ? character.EffectiveSkills
                : catalog.TryGetUnit(characterId, out var unit)
                    ? unit.EffectiveSkills
                    : Array.Empty<CharacterSkillDefinition>();
        return skills.Where(skill =>
            skill.Cost.IsValid
            && (!skill.Effects.Any(e => e.Action is "brewReagent" or "fillReagents")
                || Potions.Alchemy.CanBrew(projected.Backpack))
            && projected.Energy >= skill.Cost.Energy
            && projected.ComboGauge >= skill.Cost.ComboGauge
            && (!skill.RequiresCardsInHand || !projected.Hand.IsEmpty)
            && BattleEngine.SkillEffectRestriction(projected, actor, skill, catalog) is null
            && (!skill.RequiresBlock || actor.EffectiveBlock() > 0)
            && (!skill.RequiresPhase || actor.Phase != ActorPhase.None)
            && (skill.EffectiveUsesPerTurn <= 0
                || projected.CharacterSkillUsesThisTurn.GetValueOrDefault(skill.Id)
                    < skill.EffectiveUsesPerTurn));
    }

    /// <summary>
    /// カード制御の敵用。敵参加者を root へ投影した state を受け取り、味方CPUと
    /// 同じ候補比較で次の 1 枚を選ぶ。敵の単体攻撃対象は実行時に現行ルールで決めるため、
    /// 対象 index は返さない。
    /// </summary>
    internal static CpuCardPlayDecision? ChooseNextForEnemy(
        BattleState projected,
        BattleParticipantState participant,
        CombatActor actor,
        EnemyDefinition enemy,
        DataCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(projected);
        ArgumentNullException.ThrowIfNull(participant);
        ArgumentNullException.ThrowIfNull(actor);
        ArgumentNullException.ThrowIfNull(enemy);
        ArgumentNullException.ThrowIfNull(catalog);

        if (projected.Phase != BattlePhase.PlayerInput
            || projected.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || !actor.IsAlive
            || !enemy.IsCardControlled
            || !string.Equals(
                enemy.AiProfileId, UnitAiProfileIds.LowCostCombo, StringComparison.Ordinal))
            return null;

        return ChooseFromProjected(
            projected,
            participant.ParticipantId,
            actor,
            BuildPriorities(enemy.EffectiveDeck),
            catalog,
            selectTargets: false,
            allyTarget: null);
    }

    internal static Dictionary<string, int> BuildPriorities(
        IReadOnlyList<UnitDeckEntry> deck) =>
        deck
            .GroupBy(entry => entry.CardId, StringComparer.Ordinal)
            .ToDictionary(
                group => group.Key,
                group => group.Max(entry => entry.Priority),
                StringComparer.Ordinal);

    private static CpuCardPlayDecision? ChooseFromProjected(
        BattleState projected,
        string participantId,
        CombatActor actor,
        IReadOnlyDictionary<string, int> priorities,
        DataCatalog catalog,
        bool selectTargets,
        int? allyTarget)
    {
        CpuCardPlayDecision? best = null;
        for (int handIndex = 0; handIndex < projected.Hand.Length; handIndex++)
        {
            var card = projected.Hand[handIndex];
            if (!catalog.TryGetCard(card.CardDefinitionId, out var definition))
                continue;

            int usesPerTurn = definition.EffectiveUsesPerTurn(card.IsUpgraded);
            if (CardUsageTracker.HasReachedLimit(projected, definition.Id, usesPerTurn))
                continue;
            if (BattleCardCostCalculator.GetPlayRestrictionReason(
                    projected, actor, definition, card.InstanceId) is not null)
                continue;
            if (definition.ComboGaugeCost < 0
                || projected.ComboGauge < definition.ComboGaugeCost)
                continue;

            var cost = BattleCardCostCalculator.EvaluateForHand(
                projected, card, definition, actor);
            if (cost.PayableCost is not { } payableCost
                || projected.Energy < payableCost)
                continue;

            int priority = priorities.GetValueOrDefault(definition.Id, 0);
            int? enemyTarget = selectTargets
                ? SelectEnemyTargetIndex(
                    projected, actor, definition, card.IsUpgraded)
                : null;
            int continuationTier = cost.ComboContinues
                ? cost.ComboReductionEligible ? 0 : 1
                : 2;
            var candidate = new CpuCardPlayDecision(
                participantId,
                actor.InstanceId,
                card.InstanceId,
                definition.Id,
                handIndex,
                enemyTarget,
                allyTarget,
                payableCost,
                cost.ComboContinues,
                cost.ComboReductionEligible,
                priority,
                continuationTier,
                BuildReason(continuationTier, payableCost, priority, handIndex));

            if (best is null || Compare(candidate, best) < 0)
                best = candidate;
        }

        return best;
    }

    private static int Compare(CpuCardPlayDecision left, CpuCardPlayDecision right)
    {
        int result = left.ContinuationTier.CompareTo(right.ContinuationTier);
        if (result != 0) return result;
        result = left.PayableCost.CompareTo(right.PayableCost);
        if (result != 0) return result;
        result = right.UnitPriority.CompareTo(left.UnitPriority);
        if (result != 0) return result;
        return left.HandIndex.CompareTo(right.HandIndex);
    }

    private static string BuildReason(
        int tier, int payableCost, int priority, int handIndex)
    {
        string category = tier switch
        {
            0 => "combo-discounted continuation",
            1 => "combo continuation",
            _ => "combo breaker",
        };
        return $"{category}; payable={payableCost}; priority={priority}; hand={handIndex}";
    }

    private static int? FirstLivingIndex(
        System.Collections.Immutable.ImmutableArray<CombatActor> actors)
    {
        for (int i = 0; i < actors.Length; i++)
        {
            if (actors[i].IsAlive)
                return i;
        }
        return null;
    }

    private static int? SelectEnemyTargetIndex(
        BattleState state,
        CombatActor actor,
        CardDefinition definition,
        bool upgraded)
    {
        var effects = upgraded && definition.UpgradedEffects is not null
            ? definition.UpgradedEffects
            : definition.Effects;
        var singleAttacks = effects
            .Where(effect => effect.Action == "attack"
                && effect.Scope == EffectScope.Single)
            .ToArray();

        // 対象を選び直すと、予約済みの単体アタックも付いていく（手動と同じ）。敵を選ばないカード・もう単体アタックを
        // 予約してあるターンは、今の対象のまま動かさない。
        if (singleAttacks.Length == 0 || !actor.AttackSingle.Hits.IsEmpty)
        {
            if (CurrentLivingTarget(state) is { } current)
                return current;
            if (singleAttacks.Length == 0)
                return FirstLivingIndex(state.Enemies);
        }

        return state.Enemies
            .Select((enemy, index) => new
            {
                Enemy = enemy,
                Index = index,
                Defeated = WouldDefeat(actor, enemy, singleAttacks),
            })
            .Where(candidate => candidate.Enemy.IsAlive)
            .OrderByDescending(candidate => candidate.Defeated)
            .ThenBy(candidate => candidate.Enemy.CurrentHp)
            .ThenBy(candidate => candidate.Enemy.SlotIndex)
            .ThenBy(candidate => candidate.Index)
            .Select(candidate => (int?)candidate.Index)
            .FirstOrDefault();
    }

    /// <summary>その参加者が今選んでいる敵の番号（生きている時だけ）。</summary>
    /// <param name="projected">その参加者を root へ投影した state。</param>
    internal static int? CurrentLivingTarget(BattleState projected) =>
        projected.TargetEnemyIndex is { } index
        && index >= 0
        && index < projected.Enemies.Length
        && projected.Enemies[index].IsAlive
            ? index
            : null;

    internal static bool WouldDefeat(
        CombatActor actor,
        CombatActor target,
        IReadOnlyList<CardEffect> singleAttacks)
        => !AfterSingleAttacks(actor, target, singleAttacks).IsAlive;

    /// <summary>単体アタックの効果を順に当てた後の対象（ブロック・状態異常を入れた見積もり。倒れたら、そこで止める）。</summary>
    internal static CombatActor AfterSingleAttacks(
        CombatActor actor,
        CombatActor target,
        IReadOnlyList<CardEffect> singleAttacks)
    {
        var simulated = target;
        foreach (var effect in singleAttacks)
        {
            int amount = string.IsNullOrEmpty(effect.AmountSource)
                ? effect.Amount
                : AmountSourceEvaluator.Scale(
                    AmountSourceEvaluator.IsActorStatSource(effect.AmountSource)
                        ? (effect.AmountSource == "selfAttack" ? actor.AttackPower : actor.DefensePower)
                        : effect.Amount,
                    effect.AmountScalePercent);
            (simulated, _, _) = DealDamageHelper.Apply(
                actor, simulated, amount, "cpu-target-preview", 0);
            if (!simulated.IsAlive)
                break;
        }

        return simulated;
    }

    private static int? IndexOfActor(
        System.Collections.Immutable.ImmutableArray<CombatActor> actors,
        string actorInstanceId)
    {
        for (int i = 0; i < actors.Length; i++)
        {
            if (string.Equals(
                    actors[i].InstanceId, actorInstanceId, StringComparison.Ordinal))
                return i;
        }
        return null;
    }
}

public sealed record CpuCardPlayDecision(
    string ParticipantId,
    string ActorInstanceId,
    string CardInstanceId,
    string CardDefinitionId,
    int HandIndex,
    int? TargetEnemyIndex,
    int? TargetAllyIndex,
    int PayableCost,
    bool ComboContinues,
    bool ComboReductionEligible,
    int UnitPriority,
    int ContinuationTier,
    string DebugReason);
