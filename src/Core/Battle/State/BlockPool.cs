using System;

namespace RoguelikeCardGame.Core.Battle.State;

/// <summary>
/// ブロック値の蓄積プール。10.2.B で Display(dex) を追加。
/// Consume の dexterity 対応版は Task 10 で導入予定。
/// 親 spec §3-3 / Phase 10.2.B spec §2-5 参照。
/// </summary>
/// <remarks>
/// 位相（2026-12-10〜）: 静はブロックが 1.5 倍、動は 0.5 倍（切り捨て）。倍率が掛かるのは得たブロック
/// （<see cref="Sum"/> と守勢の分）だけ。攻撃を受けた後の残り・次のターンへ持ち越した分は
/// <see cref="Fixed"/> に入り、もう一度倍率を掛けない（残りが増えたり、毎ターン増え続けたりしない）。
/// </remarks>
public readonly record struct BlockPool(int Sum, int AddCount, int Fixed = 0)
{
    /// <summary>Fixed のうち、先に支払い、持ち越せない分。</summary>
    public int Expiring { get; init; }

    public BlockPool AddTemporary(int amount, int dexterity, ActorPhase phase)
    {
        int gain = Math.Min(int.MaxValue - Fixed, ScaleForPhase(Math.Max(0, amount + dexterity), phase));
        return this with { Fixed = Fixed + gain, Expiring = Expiring + gain };
    }

    public static BlockPool Empty => new(0, 0);

    /// <summary>倍率も守勢も掛からない、確定したブロック（攻撃を受けた後の残り・持ち越し）。</summary>
    public static BlockPool Settled(int amount) => new(0, 0, Math.Max(0, amount));

    public BlockPool Add(int amount) => this with { Sum = Sum + amount, AddCount = AddCount + 1 };

    /// <summary>位相によるブロックの倍率（静 1.5 倍・動 0.5 倍、切り捨て）。</summary>
    public static int ScaleForPhase(int amount, ActorPhase phase) => phase switch
    {
        ActorPhase.Calm => (int)Math.Min(int.MaxValue, (long)amount * 3 / 2),
        ActorPhase.Motion => amount / 2,
        _ => amount,
    };

    /// <summary>
    /// 守勢を遡及反映（×AddCount）した表示・吸収用 Block 量。
    /// Phase 10.6.B フォローアップ: dexterity 負値で計算結果が負になる場合は 0 で clamp。
    /// </summary>
    public int Display(int dexterity) => Display(dexterity, ActorPhase.None);

    /// <summary>位相の倍率も入れた、実際に攻撃を防ぐブロック量。</summary>
    public int Display(int dexterity, ActorPhase phase) =>
        (int)Math.Min(
            int.MaxValue,
            (long)Fixed + ScaleForPhase(Math.Max(0, Sum + AddCount * dexterity), phase));

    /// <summary>
    /// 攻撃の総量を受けて Block を消費。`incomingAttack` は「ブロック適用前の攻撃値」を渡す。
    /// dexterity を反映した Display(dexterity) を計算してから消費量を判定。
    /// 残量は確定したブロック（Fixed）になる（消費後は守勢の遡及も位相の倍率も掛からない）。
    /// 親 spec §3-3 / §4-4 参照。
    /// </summary>
    public BlockPool Consume(int incomingAttack, int dexterity, ActorPhase phase = ActorPhase.None)
    {
        var current = Display(dexterity, phase);
        var remaining = Math.Max(0, current - incomingAttack);
        return Settled(remaining) with { Expiring = Math.Max(0, Expiring - incomingAttack) };
    }

    /// <summary>10.2.A の暫定 API。Task 11 で internal 化。</summary>
    internal int RawTotal => Sum;
}
