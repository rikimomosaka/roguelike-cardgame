using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.History;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Rest;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Dtos;

public sealed record RunSnapshotDto(RunStateDto Run, MapDto Map);

/// <summary>
/// デッキのカード。刻印されたカードだけ、刻印込みの説明文（Description / UpgradedDescription）を付ける。
/// null の場合、画面はカード図鑑の説明文を使う。
/// </summary>
public sealed record CardInstanceDto(
    string Id,
    bool Upgraded,
    string? Description = null,
    string? UpgradedDescription = null)
{
    public static CardInstanceDto From(RoguelikeCardGame.Core.Cards.CardInstance card, DataCatalog data)
    {
        if (card.Augments is not { Count: > 0 } || !data.TryGetCard(card.Id, out var def))
            return new CardInstanceDto(card.Id, card.Upgraded);
        var (keywords, effects) = RoguelikeCardGame.Core.Battle.Engine.DeckCardAugments.ForText(card);
        var context = RoguelikeCardGame.Core.Cards.CardActorContext.Empty with { Catalog = data };
        return new CardInstanceDto(
            card.Id,
            card.Upgraded,
            RoguelikeCardGame.Core.Cards.CardTextFormatter.Format(
                def, upgraded: false, context, keywords, effects),
            def.IsUpgradable
                ? RoguelikeCardGame.Core.Cards.CardTextFormatter.Format(
                    def, upgraded: true, context, keywords, effects)
                : null);
    }
}

public sealed record RunStateDto(
    int SchemaVersion,
    int CurrentAct,
    int CurrentNodeId,
    IReadOnlyList<int> VisitedNodeIds,
    IReadOnlyDictionary<int, string> UnknownResolutions,
    string CharacterId,
    int CurrentHp, int MaxHp, int Gold,
    IReadOnlyList<CardInstanceDto> Deck,
    Core.BackpackState Backpack,
    BattlePlaceholderStateDto? ActiveBattle,
    RewardStateDto? ActiveReward,
    MerchantInventoryDto? ActiveMerchant,
    IReadOnlyList<string> Relics,
    long PlaySeconds,
    string Progress,
    EventInstanceDto? ActiveEvent,
    bool ActiveRestPending,
    bool ActiveRestCompleted,
    string SavedAtUtc,
    ActStartRelicChoiceDto? ActiveActStartRelicChoice,
    RestHealPreviewDto? RestHealPreview,
    string HostMemberId,
    IReadOnlyList<RunPartyMemberStateDto> PartyMembers)
{
    public FirstActPattern FirstAct { get; init; } = FirstActPattern.Legacy;

    /// <summary>イベント等で得た、ラン中ずっと続く能力値の補正。</summary>
    public RunStatBonusesDto StatBonuses { get; init; } = new(0, 0, 0, 0);

    /// <summary>次の戦闘に持ち越す効果の説明（日本語、1 件 1 行）。</summary>
    public IReadOnlyList<string> PendingBattleEffects { get; init; } = System.Array.Empty<string>();

    /// <summary>この層の「？」マスの中身が見えているか。</summary>
    public bool UnknownRoomsRevealed { get; init; }

    /// <summary>今の能力値（キャラの初期値 + レリック + イベントの補正。次の戦闘だけの持ち越しは含めない）。</summary>
    public HeroStatsDto? HeroStats { get; init; }

    /// <summary>ルームのランの時だけ付く（自分の席・ほかの人の在席・行き先の票）。ほかのランでは null。</summary>
    public RoomRunDto? Room { get; init; }
}

public sealed record RoomRunSeatDto(string MemberId, string AccountId, bool Connected);

/// <summary>
/// ルームのランで、ランの状態と一緒に渡す物。<c>MyMemberId</c> は問い合わせた人の席（その人が操作できる唯一のメンバー）。
/// <c>DestinationVotes</c> はメンバー → 行き先のマス。<c>HostGraceEndsAtUtc</c> はホストが切れている時の、ランが終わる期限。
/// </summary>
public sealed record RoomRunDto(
    string Code,
    string MyMemberId,
    string HostAccountId,
    IReadOnlyList<RoomRunSeatDto> Seats,
    IReadOnlyDictionary<string, int> DestinationVotes,
    System.DateTimeOffset? HostGraceEndsAtUtc);

public sealed record HeroStatsDto(int Attack, int Defense, int EnergyPerTurn, int DrawPerTurn);

public sealed record RunStatBonusesDto(int Attack, int Defense, int Energy, int Draw);

public sealed record RunPartyMemberStateDto(
    string MemberId,
    int SlotIndex,
    string CharacterId,
    string ControlMode,
    int CurrentHp,
    int MaxHp,
    int Gold,
    IReadOnlyList<CardInstanceDto> Deck,
    Core.BackpackState Backpack,
    IReadOnlyList<string> Relics,
    RewardStateDto? ActiveReward,
    MerchantInventoryDto? ActiveMerchant,
    EventInstanceDto? ActiveEvent,
    bool ActiveRestPending,
    bool ActiveRestCompleted,
    ActStartRelicChoiceDto? ActiveActStartRelicChoice,
    RestHealPreviewDto? RestHealPreview,
    int DiscardUsesSoFar)
{
    /// <summary>このメンバーの今の能力値（初期値 + レリック + イベントの補正）。カードの「5(自身のA)」の数に使う。</summary>
    public HeroStatsDto? HeroStats { get; init; }
}

public sealed record RestHealPreviewDto(
    int CurrentHpBefore,
    int MaxHpBefore,
    int BasePercent,
    int BaseHealAmount,
    int PassiveBonusAmount,
    int CurrentHpAfter,
    int MaxHpAfter)
{
    /// <summary>デッキのサモンカードの、休む前と後の HP（デッキの並び順。満タンで変わらないカードも入る）。</summary>
    public IReadOnlyList<RestSummonHealDto> SummonCards { get; init; } = System.Array.Empty<RestSummonHealDto>();
}

public sealed record RestSummonHealDto(int DeckIndex, int HpBefore, int HpAfter, int MaxHp);

/// <param name="Index">選ぶ時に送る番号（条件を満たさず隠した選択肢があっても元の番号のまま）。</param>
public sealed record EventChoiceSnapshotDto(
    string Label,
    string? ConditionSummary,
    bool ConditionMet,
    string ResultMessage,
    int Index = 0);

/// <param name="StartMessage">今の本文（多段イベントでは差し替わった本文）。</param>
/// <param name="ResultMessage">選んだ後の結果文（確率分岐で決まったものを含む）。未選択なら null。</param>
public sealed record EventInstanceDto(
    string EventId,
    string Name,
    string StartMessage,
    IReadOnlyList<EventChoiceSnapshotDto> Choices,
    int? ChosenIndex,
    string? ResultMessage = null,
    EventCardSelectionDto? PendingCardSelection = null,
    EventRelicSelectionDto? PendingRelicSelection = null,
    string? BackgroundId = null,
    // パーティで 1 つの答えにそろえるイベントか（戦闘が始まるかもしれない選択肢がある）と、このメンバーが入れた票。
    bool SharedDecision = false,
    int? VoteIndex = null);

/// <summary>デッキから選ぶ保留。Operation: remove / upgrade / duplicate / transform。</summary>
public sealed record EventCardSelectionDto(
    string Operation,
    int Count,
    string Prompt,
    IReadOnlyList<EventDeckCandidateDto> Candidates);

public sealed record EventDeckCandidateDto(
    int DeckIndex,
    string CardId,
    bool Upgraded,
    string? Description = null,
    string? UpgradedDescription = null);

/// <summary>レリックを選ぶ保留（Lose=true なら手放すもの）。</summary>
public sealed record EventRelicSelectionDto(bool Lose, string Prompt, IReadOnlyList<string> RelicIds);

public static class RunSnapshotDtoMapper
{
    public static RunSnapshotDto From(RunState s, DungeonMap map, DataCatalog data)
    {
        // Legacy run actions still mutate the host projection on the root. Capture
        // that view before returning the authoritative member list in the same response.
        s = RunPartyAccess.CaptureRootIntoHost(s);

        BattlePlaceholderStateDto? battle = null;
        if (s.ActiveBattle is { } b)
        {
            var enemies = new List<PlaceholderEnemyInstanceDto>();
            foreach (var e in b.Enemies)
            {
                var def = data.Enemies[e.EnemyDefinitionId];
                enemies.Add(new PlaceholderEnemyInstanceDto(e.EnemyDefinitionId, def.Name, def.ImageId,
                    e.CurrentHp, e.MaxHp, e.CurrentMoveId));
            }
            battle = new BattlePlaceholderStateDto(b.EncounterId, enemies, b.Outcome.ToString());
        }

        var reward = ToRewardDto(s, data);
        var merchant = s.ActiveMerchant is { } m ? MerchantInventoryDto.From(m) : null;

        var resolutions = new Dictionary<int, string>();
        foreach (var kv in s.UnknownResolutions) resolutions[kv.Key] = kv.Value.ToString();

        var activeEvent = ToEventDto(s, data);
        var restHealPreview = ToRestHealPreviewDto(s, data);
        var partyMembers = RunPartyAccess.EffectiveMembers(s)
            .OrderBy(member => member.SlotIndex)
            .Select(member => ToPartyMemberDto(
                member,
                RunPartyAccess.ProjectMemberToRoot(s, member.MemberId),
                data))
            .ToArray();

        var run = new RunStateDto(
            s.SchemaVersion, s.CurrentAct, s.CurrentNodeId, s.VisitedNodeIds, resolutions,
            s.CharacterId, s.CurrentHp, s.MaxHp, s.Gold,
            s.Deck.Select(c => CardInstanceDto.From(c, data)).ToArray(),
            s.Backpack,
            battle, reward, merchant, s.Relics, s.PlaySeconds, s.Progress.ToString(),
            activeEvent, s.ActiveRestPending, s.ActiveRestCompleted,
            s.SavedAtUtc.ToString("O"),
            s.ActiveActStartRelicChoice is null ? null : new ActStartRelicChoiceDto(s.ActiveActStartRelicChoice.RelicIds),
            restHealPreview,
            RunPartyAccess.EffectiveHostMemberId(s),
            partyMembers)
        {
            FirstAct = FirstActPattern.Find(s.FirstActPatternId)!,
            StatBonuses = s.StatBonuses is { } bonus
                ? new RunStatBonusesDto(bonus.Attack, bonus.Defense, bonus.Energy, bonus.Draw)
                : new RunStatBonusesDto(0, 0, 0, 0),
            PendingBattleEffects = s.PendingBattleEffects.IsDefaultOrEmpty
                ? System.Array.Empty<string>()
                : s.PendingBattleEffects
                    .Select(effect => Core.Events.EventText.DescribeEffect(new Core.Events.EventEffect.NextBattle(effect), data))
                    .ToArray(),
            UnknownRoomsRevealed = s.UnknownRoomsRevealed,
            HeroStats = ToHeroStats(s, data),
        };
        return new RunSnapshotDto(run, MapDtoMapper.From(map, s));
    }

    private static RunPartyMemberStateDto ToPartyMemberDto(
        RunPartyMemberState member,
        RunState memberView,
        DataCatalog data) =>
        new(
            member.MemberId,
            member.SlotIndex,
            member.CharacterId,
            member.ControlMode.ToString(),
            member.CurrentHp,
            member.MaxHp,
            member.Gold,
            member.Deck.Select(card => CardInstanceDto.From(card, data)).ToArray(),
            member.Backpack,
            member.Relics,
            ToRewardDto(memberView, data),
            member.ActiveMerchant is { } merchant ? MerchantInventoryDto.From(merchant) : null,
            ToEventDto(memberView, data),
            member.ActiveRestPending,
            member.ActiveRestCompleted,
            member.ActiveActStartRelicChoice is null
                ? null
                : new ActStartRelicChoiceDto(member.ActiveActStartRelicChoice.RelicIds),
            ToRestHealPreviewDto(memberView, data),
            member.DiscardUsesSoFar)
        {
            HeroStats = ToHeroStats(memberView, data),
        };

    private static RewardStateDto? ToRewardDto(RunState state, DataCatalog data)
    {
        if (state.ActiveReward is not { } reward) return null;
        bool rerollAvailable = reward.CardPoolKind == CardRewardPoolKind.Class
            && PassiveModifiers.HasPassiveCapability("rewardRerollAvailable", state, data);
        return new RewardStateDto(
            reward.Gold,
            reward.GoldClaimed,
            reward.PotionId,
            reward.PotionClaimed,
            reward.CardChoices,
            reward.CardStatus.ToString(),
            reward.RelicId,
            reward.RelicClaimed,
            reward.IsBossReward,
            reward.RerollUsed,
            rerollAvailable,
            reward.SummonCardId,
            reward.SummonCardClaimed,
            reward.CardPoolKind.ToString(),
            reward.Source.ToString());
    }

    /// <summary>戦闘開始時に主人公へ入る値と同じ計算（BattleEngine.Start）。</summary>
    private static HeroStatsDto? ToHeroStats(RunState s, DataCatalog data)
    {
        if (!data.TryGetCharacter(s.CharacterId, out var character)) return null;
        var bonus = s.StatBonuses ?? RunStatBonuses.None;
        return new HeroStatsDto(
            System.Math.Max(0, PassiveModifiers.ApplyAttackPowerBonus(character.Attack, s, data) + bonus.Attack),
            System.Math.Max(0, PassiveModifiers.ApplyDefensePowerBonus(character.Defense, s, data) + bonus.Defense),
            System.Math.Max(0, PassiveModifiers.ApplyEnergyPerTurnBonus(character.EnergyPerTurn, s, data) + bonus.Energy),
            System.Math.Max(0, PassiveModifiers.ApplyCardsDrawnPerTurnBonus(character.DrawPerTurn, s, data) + bonus.Draw));
    }

    private static EventInstanceDto? ToEventDto(RunState state, DataCatalog data) =>
        state.ActiveEvent is null
            ? null
            : EventInstanceDtoFactory.From(state.ActiveEvent, state, data);

    private static RestHealPreviewDto? ToRestHealPreviewDto(
        RunState state,
        DataCatalog data)
    {
        if (!state.ActiveRestPending || state.ActiveRestCompleted) return null;
        var preview = RestActions.PreviewHeal(state, data);
        return new RestHealPreviewDto(
            preview.CurrentHpBefore,
            preview.MaxHpBefore,
            preview.BasePercent,
            preview.BaseHealAmount,
            preview.PassiveBonusAmount,
            preview.CurrentHpAfter,
            preview.MaxHpAfter)
        {
            SummonCards = preview.SummonCards
                .Select(card => new RestSummonHealDto(card.DeckIndex, card.HpBefore, card.HpAfter, card.MaxHp))
                .ToArray(),
        };
    }

    public static RunResultDto ToResult(string accountId, RunState s, DungeonMap currentMap, RunProgress outcome)
    {
        var rec = RunHistoryBuilder.From(accountId, s, currentMap, outcome);
        return ToResultDto(rec);
    }

    public static RunResultDto ToResultDto(RunHistoryRecord rec)
    {
        var deck = new List<RunResultCardDto>();
        foreach (var c in rec.FinalDeck) deck.Add(new RunResultCardDto(c.Id, c.Upgraded));
        var journey = new List<RunResultJourneyEntryDto>();
        if (!rec.JourneyLog.IsDefault)
            foreach (var j in rec.JourneyLog)
                journey.Add(new RunResultJourneyEntryDto(j.Act, j.NodeId, j.Kind.ToString(), j.ResolvedKind?.ToString()));
        return new RunResultDto(
            rec.SchemaVersion, rec.AccountId, rec.RunId,
            rec.Outcome.ToString(), rec.ActReached, rec.NodesVisited,
            rec.PlaySeconds, rec.CharacterId, rec.FinalHp, rec.FinalMaxHp, rec.FinalGold,
            deck, System.Linq.Enumerable.ToList(rec.FinalRelics),
            rec.EndedAtUtc.ToString("O"),
            SafeList(rec.SeenCardBaseIds),
            SafeList(rec.AcquiredRelicIds),
            SafeList(rec.AcquiredPotionIds),
            SafeList(rec.EncounteredEnemyIds),
            journey,
            SafeList(rec.BroughtBackSummonCardIds), rec.DefeatedEncounterId);
    }

    private static IReadOnlyList<string> SafeList(System.Collections.Immutable.ImmutableArray<string> arr)
        => arr.IsDefault ? System.Array.Empty<string>() : (IReadOnlyList<string>)arr.ToArray();
}

public sealed record MerchantInventoryDto(
    IReadOnlyList<MerchantOfferDto> Cards,
    IReadOnlyList<MerchantOfferDto> Relics,
    IReadOnlyList<MerchantOfferDto> Potions,
    bool DiscardSlotUsed,
    int DiscardPrice)
{
    public IReadOnlyList<MerchantTradeDto> Trades { get; init; } = [];

    public static MerchantInventoryDto From(MerchantInventory inv)
    {
        var cards = inv.Cards.Select(o => new MerchantOfferDto(o.Kind, o.Id, o.Price, o.Sold)).ToArray();
        var relics = inv.Relics.Select(o => new MerchantOfferDto(o.Kind, o.Id, o.Price, o.Sold)).ToArray();
        var potions = inv.Potions.Select(o => new MerchantOfferDto(o.Kind, o.Id, o.Price, o.Sold)).ToArray();
        return new MerchantInventoryDto(cards, relics, potions, inv.DiscardSlotUsed, inv.DiscardPrice)
        {
            Trades = inv.Trades.Select(t => new MerchantTradeDto(t.TradeId, t.Kind, t.Id, t.Price,
                t.RecipientId, t.DeckIndex, t.Removal?.Upgraded ?? false, t.ExpiresAt)).ToArray()
        };
    }
}

public sealed record MerchantOfferDto(
    string Kind,
    string Id,
    int Price,
    bool Sold);

public sealed record MapDto(int StartNodeId, int BossNodeId, IReadOnlyList<MapNodeDto> Nodes,
    string? PatternId = null, string? LayerName = null);
public sealed record MapNodeDto(int Id, int Row, int Column, TileKind Kind, IReadOnlyList<int> OutgoingNodeIds,
    string? FieldId = null, string? PlaceName = null, string? BackgroundId = null);

public static class MapDtoMapper
{
    public static MapDto From(DungeonMap map, RunState? run = null)
    {
        bool city = run?.SecondActPatternId == "kyoshoku" && run.CurrentAct == 2;
        static string Place(TileKind kind) => kind switch
        {
            TileKind.Start => "無人改札", TileKind.Merchant => "自販機通り", TileKind.Treasure => "コインロッカー",
            TileKind.Rest => "軒下", TileKind.Boss => "中枢塔", TileKind.Enemy => "高架下", _ => "裏通り",
        };
        var nodes = new List<MapNodeDto>(map.Nodes.Length);
        foreach (var n in map.Nodes)
            nodes.Add(new MapNodeDto(n.Id, n.Row, n.Column, n.Kind, n.OutgoingNodeIds.ToArray(),
                city && n.Kind != TileKind.Unknown ? run!.FieldAt(n.Id) : null, city ? Place(n.Kind) : null,
                !city ? null : n.Kind == TileKind.Boss ? "kyoshoku-boss" : "kyoshoku-street"));
        return new MapDto(map.StartNodeId, map.BossNodeId, nodes, city ? "kyoshoku" : null, city ? "虚飾の廃都" : null);
    }
}
