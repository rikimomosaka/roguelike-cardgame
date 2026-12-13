using System;
using System.Diagnostics;
using RoguelikeCardGame.Core.Battle.State;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// 1 回の計画呼び出し（味方の CPU 全員ぶん、または敵全員ぶん）の間だけ生きる物: 探索の上限と、時間の歯止め。
/// 時間は呼び出しごとに測り、状態には残さない（状態に残すのは、数で決まるノードの数だけ）。
/// </summary>
internal sealed class CpuPlanningSession
{
    private readonly Stopwatch _clock = Stopwatch.StartNew();
    private readonly Func<bool>? _timeUpOverride;
    private bool _timeUp;

    /// <param name="timeUpOverride">テスト用: 時計の代わりに「時間切れか」を答える関数。</param>
    public CpuPlanningSession(CpuSearchLimits limits, Func<bool>? timeUpOverride = null)
    {
        Limits = limits ?? throw new ArgumentNullException(nameof(limits));
        _timeUpOverride = timeUpOverride;
        TimeUpCheck = () => TimeUp;
    }

    public CpuSearchLimits Limits { get; }

    /// <summary>探索へ渡す「時間切れか」の関数。</summary>
    public Func<bool> TimeUpCheck { get; }

    /// <summary>この呼び出しで探索に使える時間を使い切ったか（一度 true になったら戻らない）。</summary>
    public bool TimeUp
    {
        get
        {
            if (_timeUp) return true;
            if (_timeUpOverride is not null)
                _timeUp = _timeUpOverride();
            else if (Limits.MaxMillisecondsPerCall > 0
                && _clock.ElapsedMilliseconds >= Limits.MaxMillisecondsPerCall)
                _timeUp = true;
            return _timeUp;
        }
    }

    /// <summary>
    /// 1 手使った後に、残りの計画を捨てて今の状態から計画し直すか（逐次再計画）。
    /// - 知らなかった物が見えた（カードを引いた・ランダムな効果が出た）
    /// - 読みと違う結果になった（状態の指紋が合わない。ほかのキャラが動いた・召喚が増えた、もここに入る）
    /// - 読みどおりでも大きく変わった（誰かが倒れた・増えた、本人の位相が変わった）
    /// </summary>
    public static bool NeedsReplan(
        BattleState before,
        BattleState after,
        CpuPlannedStep step,
        string actorInstanceId,
        bool isEnemy)
    {
        if (step.RevealsHiddenInfo)
            return true;
        if (CpuStateFingerprint.Compute(after) != step.PredictedFingerprint)
            return true;
        if (CountAlive(before.Allies) != CountAlive(after.Allies)
            || CountAlive(before.Enemies) != CountAlive(after.Enemies)
            || before.Allies.Length != after.Allies.Length
            || before.Enemies.Length != after.Enemies.Length)
            return true;
        return PhaseOf(isEnemy ? before.Enemies : before.Allies, actorInstanceId)
            != PhaseOf(isEnemy ? after.Enemies : after.Allies, actorInstanceId);
    }

    private static int CountAlive(System.Collections.Immutable.ImmutableArray<CombatActor> actors)
    {
        int count = 0;
        foreach (var actor in actors)
        {
            if (actor.IsAlive) count++;
        }
        return count;
    }

    private static ActorPhase PhaseOf(
        System.Collections.Immutable.ImmutableArray<CombatActor> actors, string actorInstanceId)
    {
        foreach (var actor in actors)
        {
            if (string.Equals(actor.InstanceId, actorInstanceId, StringComparison.Ordinal))
                return actor.Phase;
        }
        return ActorPhase.None;
    }
}
