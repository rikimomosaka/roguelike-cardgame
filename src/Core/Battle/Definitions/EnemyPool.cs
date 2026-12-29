namespace RoguelikeCardGame.Core.Battle.Definitions;

/// <summary>敵個体の生息地と分類の組み合わせ。</summary>
public sealed record EnemyPool(int Act, EnemyTier Tier);
