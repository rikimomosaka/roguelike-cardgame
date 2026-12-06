namespace RoguelikeCardGame.Core.Cards;

/// <summary>カードの効果だけが持つ発動タイミング（レリック・パワーの発動タイミングとは別）。</summary>
public static class CardEffectTriggers
{
    /// <summary>
    /// このカードが除外された時（2026-12-06〜。カース「断絶」）。使って喪失した時も、代償などで手札・山札・捨札から除外された時も発動する。
    /// 使った時には発動しない（発動タイミングを持つ効果は、使った時の効果に含まれない）。
    /// </summary>
    public const string OnSelfExiled = "OnSelfExiled";
}
