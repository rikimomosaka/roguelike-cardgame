using RoguelikeCardGame.Core.Battle.State;

namespace RoguelikeCardGame.Core.Battle.Events;

/// <summary>
/// バトル中の 1 イベント。`BattleEngine` の各公開メソッドが
/// `IReadOnlyList&lt;BattleEvent&gt;` として時系列順に返す。
/// Phase 10.3 で `BattleEventDto` に変換され Client に push される。
/// 親 spec §9-7 参照。
/// </summary>
public sealed record BattleEvent(
    BattleEventKind Kind,
    int Order,
    string? CasterInstanceId = null,
    string? TargetInstanceId = null,
    int? Amount = null,
    string? CardId = null,
    string? Note = null,
    int? BlockedAmount = null,
    int? HitIndex = null,
    DamageType? DamageType = null,
    CombatSource? Source = null,
    DamageCauseChain? CauseChain = null,
    int? ActualHpLoss = null,
    int? Overkill = null,
    bool? HitLanded = null,
    PlayedCardEffectSnapshot? ReenactedCard = null,
    /// <summary>
    /// The authoritative combo count immediately after an actual card play
    /// joins (or restarts) the combo. This is captured before a Finisher can
    /// reset the state back to zero and is null on non-card events.
    /// </summary>
    int? ComboCountAfter = null,
    BlockImpact? BlockImpact = null)
{
    /// <summary>
    /// この記録の直後の、CasterInstanceId のキャラの手札・山札・捨札・除外（2026-12-01〜）。
    /// ターン終了後の再生（攻撃の解決・残光・伏策・ターン終了の手札整理）では、応答の最終状態が次のターンの状態になるため、
    /// 途中の手札の動き（ドロー・捨てる・除外など）を画面で正しく見せるためにここで渡す。手札が動いた時だけ付く。
    /// </summary>
    public BattlePileSnapshot? Piles { get; init; }

    // 比較計測用。防御や手薄を適用する前の標的による加算分。
    internal int MarkBonus { get; init; }
    /// <summary>技IDは全員共通なので、発動時の名前と使用者の区分も再生用に残す。</summary>
    public string? SkillCasterKind { get; init; }
    public string? SkillName { get; init; }
}

public enum GuardKind { Guard, JustGuard }

/// <summary>各防御者に届いたダメージ、実効ブロック、実消費量。反射は吸収しても防御判定を付けない。</summary>
public sealed record BlockImpact(int Damage, int Block, int Consumed)
{
    public int Absorbed => System.Math.Min(Damage, Block);
    public int Remaining => Damage - Absorbed;
    public GuardKind? Kind { get; init; } = Damage <= 0 || Block < Damage ? null
        : Block == Damage ? GuardKind.JustGuard : GuardKind.Guard;
}

/// <summary>ある時点の手札・山札・捨札・除外。</summary>
public sealed record BattlePileSnapshot(
    string OwnerInstanceId,
    System.Collections.Immutable.ImmutableArray<BattleCardInstance> Hand,
    System.Collections.Immutable.ImmutableArray<BattleCardInstance> DrawPile,
    System.Collections.Immutable.ImmutableArray<BattleCardInstance> DiscardPile,
    System.Collections.Immutable.ImmutableArray<BattleCardInstance> ExhaustPile)
{
    public static BattlePileSnapshot Of(BattleState state, string ownerInstanceId) =>
        new(ownerInstanceId, state.Hand, state.DrawPile, state.DiscardPile, state.ExhaustPile);

    /// <summary>中身（カードの並び）で比べる（同じ入力なら同じ記録になるように）。</summary>
    public bool Equals(BattlePileSnapshot? other) =>
        other is not null && OwnerInstanceId == other.OwnerInstanceId
        && Same(Hand, other.Hand) && Same(DrawPile, other.DrawPile)
        && Same(DiscardPile, other.DiscardPile) && Same(ExhaustPile, other.ExhaustPile);

    public override int GetHashCode() =>
        System.HashCode.Combine(OwnerInstanceId, Hand.Length, DrawPile.Length, DiscardPile.Length, ExhaustPile.Length);

    /// <summary>手札・山札・捨札・除外のどれかが変わったか（カード個体の並びで比べる）。</summary>
    public static bool Changed(BattleState before, BattleState after) =>
        !Same(before.Hand, after.Hand) || !Same(before.DrawPile, after.DrawPile)
        || !Same(before.DiscardPile, after.DiscardPile) || !Same(before.ExhaustPile, after.ExhaustPile);

    private static bool Same(
        System.Collections.Immutable.ImmutableArray<BattleCardInstance> a,
        System.Collections.Immutable.ImmutableArray<BattleCardInstance> b) =>
        a.Length == b.Length && System.Linq.Enumerable.SequenceEqual(a, b);
}
