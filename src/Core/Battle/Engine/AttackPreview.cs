using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// 攻撃解決の試算にだけ渡す。ランダム攻撃は抽選の手前で分離し、確率判定は不発側に倒す。
/// 次の乱数や山札の中身に予測を依存させない。記録は試算1回限りで BattleState に残さない。
/// </summary>
internal sealed class AttackPreview : IRng
{
    internal bool HasUncertain { get; set; }
    internal Dictionary<string, List<int>> Hits { get; } = new();
    internal Dictionary<string, int> RandomTotals { get; } = new();

    internal void Hit(string id, int amount)
    {
        if (amount <= 0) return;
        if (!Hits.TryGetValue(id, out var hits)) Hits[id] = hits = [];
        hits.Add(amount);
    }

    /// <summary>
    /// ジャストガードまでに足りないブロック。先の一撃で減った後の実効ブロックと、その人に届いた値を比べ、
    /// 最初に「ちょうど」か「足りない」になる一撃の差を残す（そこまでは防ぎきっているので、足した分だけ残りが増え、差がそのまま必要な量になる）。
    /// </summary>
    internal Dictionary<string, int> JustGuardShortfalls { get; } = new();

    internal void Meet(CombatActor actor, int incoming)
    {
        int gap = incoming - actor.EffectiveBlock();
        if (gap >= 0) JustGuardShortfalls.TryAdd(actor.InstanceId, gap);
    }

    internal void RandomAttack(BattleState state, CombatActor attacker, int amount)
    {
        HasUncertain = true;
        int power = DealDamageHelper.CalculateTotalAttack(attacker, amount);
        foreach (var actor in state.Allies.Where(a => a.IsAlive))
            RandomTotals[actor.InstanceId] = RandomTotals.GetValueOrDefault(actor.InstanceId) + DealDamageHelper.MarkedPower(actor, power);
    }

    internal bool SkipEffect(BattleState state, CombatActor caster, CardEffect effect)
    {
        bool skip = effect.Action is "draw" or "drawCards" or "drawWithWild" or "searchContingency" or "stealBuff"
            or Summons.SummonConfig.OwnSummonPrefix + "draw"
            || effect.Select is "choose" or "random";
        if (!skip && effect.Action != "attack" && effect.Scope == EffectScope.Random)
        {
            bool allies = (caster.Side == ActorSide.Ally) == (effect.Side == EffectSide.Ally);
            skip = (allies ? state.Allies : state.Enemies).Count(a => a.IsAlive) > 1;
        }
        HasUncertain |= skip;
        return skip;
    }

    public int NextInt(int minInclusive, int maxExclusive)
    {
        if (maxExclusive - minInclusive <= 1) return minInclusive;
        HasUncertain = true;
        return maxExclusive - 1;
    }

    public double NextDouble()
    {
        HasUncertain = true;
        return Math.BitDecrement(1d);
    }
}
