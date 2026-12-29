namespace RoguelikeCardGame.Core.Battle.Definitions;

/// <summary>編成抽選と戦闘報酬に使う区分。個々の敵の分類とは独立。</summary>
public enum EncounterGroup { Early, Late, Elite, Boss }

public sealed record EncounterPool(int Act, EncounterGroup Tier);
