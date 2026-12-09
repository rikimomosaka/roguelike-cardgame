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
    bool SummonCardClaimed = true);

/// <summary>サモンカードで呼べる相手（敵または召喚キャラ）。DescriptionTemplate の {hp} に今の HP を入れるとカードの文になる。</summary>
public sealed record SummonSourceDto(
    string Id, string Name, string ImageId, int Hp, bool IsEnemy, string DescriptionTemplate);

/// <summary>サモンカードを画面で組み立てる材料。Bonuses は追加効果の ID → 文。</summary>
public sealed record SummonCardCatalogDto(
    IReadOnlyDictionary<string, SummonSourceDto> Sources,
    IReadOnlyDictionary<string, string> Bonuses);
