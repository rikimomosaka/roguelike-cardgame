using System.Collections.Immutable;
using System.Linq;

namespace RoguelikeCardGame.Core.Run;

/// <summary>
/// イベント等で得た、ラン中ずっと続く能力値の補正。戦闘開始時にキャラクターの初期値へ足す。
/// エナジー・ドローは 1 ターンあたりの量（ターン開始時の規定値）への補正。
/// </summary>
public sealed record RunStatBonuses(int Attack = 0, int Defense = 0, int Energy = 0, int Draw = 0)
{
    public static RunStatBonuses None { get; } = new();

    public bool IsEmpty => Attack == 0 && Defense == 0 && Energy == 0 && Draw == 0;
}

/// <summary>
/// 次の戦闘（Battles 回分）だけに持ち越す効果。戦闘開始時に適用し、戦闘が終わるたびに残り回数を減らす。
/// SelfStatuses / EnemyStatuses は状態異常 ID → 量（戦闘開始時に付与）。
/// </summary>
public sealed record PendingBattleEffect(
    int Battles = 1,
    int Attack = 0,
    int Defense = 0,
    int Energy = 0,
    int Draw = 0,
    ImmutableDictionary<string, int>? SelfStatuses = null,
    ImmutableDictionary<string, int>? EnemyStatuses = null,
    int EnemyHpPercent = 100);

public static class PendingBattleEffectRules
{
    /// <summary>戦闘が 1 回終わった後の残り（残り 0 回になったものは消す）。</summary>
    public static ImmutableArray<PendingBattleEffect> AfterBattle(ImmutableArray<PendingBattleEffect> effects)
    {
        if (effects.IsDefaultOrEmpty) return ImmutableArray<PendingBattleEffect>.Empty;
        return effects
            .Select(effect => effect with { Battles = effect.Battles - 1 })
            .Where(effect => effect.Battles > 0)
            .ToImmutableArray();
    }
}

/// <summary>戦闘開始時に足す補正の合計（永続の能力値補正 + 次の戦闘への持ち越し）。</summary>
public sealed record BattleStartBonuses(
    int Attack,
    int Defense,
    int Energy,
    int Draw,
    ImmutableDictionary<string, int> SelfStatuses,
    ImmutableDictionary<string, int> EnemyStatuses,
    int EnemyHpPercent)
{
    public static BattleStartBonuses From(RunState run)
    {
        var stats = run.StatBonuses ?? RunStatBonuses.None;
        int attack = stats.Attack, defense = stats.Defense, energy = stats.Energy, draw = stats.Draw;
        var self = ImmutableDictionary<string, int>.Empty;
        var enemy = ImmutableDictionary<string, int>.Empty;
        int hpPercent = 100;
        if (!run.PendingBattleEffects.IsDefaultOrEmpty)
        {
            foreach (var effect in run.PendingBattleEffects)
            {
                attack += effect.Attack;
                defense += effect.Defense;
                energy += effect.Energy;
                draw += effect.Draw;
                self = Merge(self, effect.SelfStatuses);
                enemy = Merge(enemy, effect.EnemyStatuses);
                hpPercent = hpPercent * System.Math.Max(1, effect.EnemyHpPercent) / 100;
            }
        }
        return new BattleStartBonuses(attack, defense, energy, draw, self, enemy, System.Math.Max(1, hpPercent));
    }

    /// <summary>
    /// 敵に掛かる分（敵の HP の倍率・敵に付ける状態）を、ホストとほかのメンバーの分から決める。
    /// 敵は全員で 1 つなので、複数人が同じ効果を持っていても 1 つだけ効かせる:
    /// HP の倍率は 100% から一番離れている 1 人分、状態は種類ごとに一番多い 1 人分（足さない・掛け合わせない）。
    /// ほかのメンバーがいなければ、ホストの分そのまま。
    /// </summary>
    public static (int EnemyHpPercent, ImmutableDictionary<string, int> EnemyStatuses) CombineEnemySide(
        BattleStartBonuses host, System.Collections.Generic.IEnumerable<BattleStartBonuses> others)
    {
        int hpPercent = host.EnemyHpPercent;
        var statuses = host.EnemyStatuses;
        foreach (var other in others)
        {
            if (System.Math.Abs(other.EnemyHpPercent - 100) > System.Math.Abs(hpPercent - 100))
                hpPercent = other.EnemyHpPercent;
            foreach (var (id, amount) in other.EnemyStatuses)
            {
                if (amount > statuses.GetValueOrDefault(id))
                    statuses = statuses.SetItem(id, amount);
            }
        }
        return (System.Math.Max(1, hpPercent), statuses);
    }

    private static ImmutableDictionary<string, int> Merge(
        ImmutableDictionary<string, int> into, ImmutableDictionary<string, int>? add)
    {
        if (add is null) return into;
        foreach (var (id, amount) in add)
            into = into.SetItem(id, into.GetValueOrDefault(id) + amount);
        return into;
    }
}
