using System.Collections.Generic;

namespace RoguelikeCardGame.Server.Dtos;

public sealed record RewardStateDto(
    int Gold, bool GoldClaimed,
    string? PotionId, bool PotionClaimed,
    IReadOnlyList<string> CardChoices,
    string CardStatus,
    string? RelicId,
    bool RelicClaimed,
    bool IsBossReward,
    bool RerollUsed,           // Phase 10.6.B T7
    bool RerollAvailable,      // Phase 10.6.B T7: derived from PassiveCapability check
    // サモンカード（倒した敵が落とした物。別枠）。null は落ちなかった。
    string? SummonCardId = null,
    bool SummonCardClaimed = true,
    // カードの候補を引いたプール（Class / Universal / Mixed）と、報酬の出所（Battle / Elite / Boss / Event / Treasure）。
    // 画面が、カードパックの表紙を選ぶのに使う。
    string CardPoolKind = "Class",
    string Source = "Battle");

/// <summary>
/// サモンカードで呼べる相手（敵または召喚キャラ）。DescriptionTemplate の {hp} に今の HP を入れるとカードの文になる。
/// Tier（敵の強さの段階。召喚キャラは null）と BaseCost（その段階の基本コスト）は、ドロップの演出が「どこが運がよかったか」を出すのに使う。
/// </summary>
public sealed record SummonSourceDto(
    string Id, string Name, string ImageId, int Hp, bool IsEnemy, string DescriptionTemplate,
    string? Tier = null, double BaseCost = 1, int MinRarity = 1, string? Role = null,
    string? AllyDifference = null);

/// <summary>サモンカードを画面で組み立てる材料。Bonuses は追加効果の ID → 文。</summary>
public sealed record SummonCardCatalogDto(
    IReadOnlyDictionary<string, SummonSourceDto> Sources,
    IReadOnlyDictionary<string, string> Bonuses,
    // 抽選で出せる範囲（ドロップの演出が、いったん低い結果を見せる時に「あり得る結果」だけを出すのに使う）。
    IReadOnlyDictionary<string, int>? BonusMinRarity = null,
    IReadOnlyDictionary<int, int>? MaxBonusCountByRarity = null);
