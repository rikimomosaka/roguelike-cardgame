namespace RoguelikeCardGame.Core.Cards;

/// <summary>
/// カードの効果だけが持つ発動タイミング（レリック・アーツの発動タイミングとは別）。
/// どれも「このカード自身に起きた時」で、使った時には発動しない（発動タイミングを持つ効果は、使った時の効果に含まれない）。
/// </summary>
public static class CardEffectTriggers
{
    /// <summary>
    /// このカードが除外された時（2026-12-06〜。カース「断絶」）。使って喪失した時も、代償などで手札・山札・捨札から除外された時も発動する。
    /// </summary>
    public const string OnSelfExiled = "OnSelfExiled";

    /// <summary>このカードを引いた時（2026-12-08〜）。ターン開始のドローでも、効果のドローでも発動する。</summary>
    public const string OnSelfDrawn = "OnSelfDrawn";

    /// <summary>このカードが効果で手札から捨てられた時（2026-12-08〜）。ターン終了で手札を捨てるのは数えない。</summary>
    public const string OnSelfDiscarded = "OnSelfDiscarded";

    /// <summary>ターン終了時にこのカードが手札にある時（2026-12-08〜）。手札を捨てる前に発動する。</summary>
    public const string OnSelfTurnEndInHand = "OnSelfTurnEndInHand";

    /// <summary>カード自身の発動タイミングか。</summary>
    public static bool IsSelfTrigger(string? trigger) =>
        trigger is OnSelfExiled or OnSelfDrawn or OnSelfDiscarded or OnSelfTurnEndInHand;
}
