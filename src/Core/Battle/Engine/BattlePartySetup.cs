using System;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// 戦闘開始時に、パーティのメンバー 1 人分の主人公 actor・山札・参加者を作る。
/// 能力値・エナジー・ドローは「そのメンバーを直下へ映したラン」（<see cref="RunPartyAccess.ProjectMemberToRoot"/>）から計算するので、
/// レリックの補正は持ち主にだけ効く。
/// </summary>
internal static class BattlePartySetup
{
    /// <summary>主人公 actor の ID。スロット 0 は今までどおり hero_inst、ほかは hero_inst_{スロット}。</summary>
    public static string HeroInstanceId(int slotIndex) =>
        slotIndex == 0 ? "hero_inst" : $"hero_inst_{slotIndex}";

    /// <summary>カードの ID。スロット 0 は今までどおり card_inst_{n}、ほかは card_inst_p{スロット}_{n}。</summary>
    public static string CardInstanceId(int slotIndex, int index) =>
        slotIndex == 0 ? $"card_inst_{index}" : $"card_inst_p{slotIndex}_{index}";

    public static CombatActor CreateHero(
        RunState memberRun, int slotIndex, DataCatalog catalog, BattleStartBonuses bonuses)
    {
        catalog.TryGetCharacter(memberRun.CharacterId, out var character);
        string instanceId = HeroInstanceId(slotIndex);
        return new CombatActor(
            InstanceId: instanceId, DefinitionId: "hero",
            Side: ActorSide.Ally, SlotIndex: slotIndex,
            CurrentHp: memberRun.CurrentHp, MaxHp: memberRun.MaxHp,
            Block: BlockPool.Empty,
            AttackSingle: AttackPool.Empty,
            AttackRandom: AttackPool.Empty,
            AttackAll: AttackPool.Empty,
            Statuses: bonuses.SelfStatuses
                .Where(pair => pair.Value > 0)
                .ToImmutableDictionary(pair => pair.Key, pair => pair.Value),
            CurrentMoveId: null,
            RemainingLifetimeTurns: null,
            AssociatedSummonHeldInstanceId: null)
        {
            OwnerPlayerSlot = slotIndex,
            OwnerActorInstanceId = instanceId,
            CharacterId = memberRun.CharacterId,
            CharacterClass = character?.CharacterClass,
            // 基礎値（キャラクター定義）+ レリックの補正 + イベント等の補正。
            AttackPower = Math.Max(0, Relics.PassiveModifiers.ApplyAttackPowerBonus(
                character?.Attack ?? 0, memberRun, catalog) + bonuses.Attack),
            DefensePower = Math.Max(0, Relics.PassiveModifiers.ApplyDefensePowerBonus(
                character?.Defense ?? 0, memberRun, catalog) + bonuses.Defense),
            TraitPassives = (character?.Trait?.EffectivePassives ?? Array.Empty<Cards.CardEffect>()).ToImmutableArray(),
        };
    }

    /// <summary>デッキを戦闘用のカードにして、山札の並びを決める（keepOrder ならデッキの並びのまま）。</summary>
    public static ImmutableArray<BattleCardInstance> CreateDrawPile(
        RunState memberRun, int slotIndex, IRng rng, bool keepOrder, DataCatalog? catalog = null)
    {
        var cards = memberRun.Deck
            .Select((card, index) => new BattleCardInstance(
                CardInstanceId(slotIndex, index), card.Id, card.Upgraded, null)
            {
                // ラン中に刻印されたカードは、毎バトル刻印された状態で始まる。
                Augments = DeckCardAugments.ToBattle(card),
            })
            .ToArray();
        if (!keepOrder)
        {
            for (int i = cards.Length - 1; i > 0; i--)
            {
                int j = rng.NextInt(0, i + 1);
                (cards[i], cards[j]) = (cards[j], cards[i]);
            }
        }
        var pile = cards.ToImmutableArray();
        // 引く順番を決めた戦闘（チュートリアルなど）では、初動でも並びを変えない。
        return keepOrder || catalog is null ? pile : MoveInnateToTop(pile, catalog);
    }

    /// <summary>
    /// キーワード「初動」のカードを山札の一番上へ寄せる（最初の手札に来る。ほかのカードの並びはそのまま）。
    /// 最初に引く枚数より多ければ、あふれた分は次のターンに引く。
    /// </summary>
    public static ImmutableArray<BattleCardInstance> MoveInnateToTop(
        ImmutableArray<BattleCardInstance> pile, DataCatalog catalog)
    {
        bool IsInnate(BattleCardInstance card) =>
            catalog.TryGetCard(card.CardDefinitionId, out var definition)
            && (definition.EffectiveKeywords(card.IsUpgraded)?.Contains(Cards.CardKeywords.Innate) ?? false);
        if (!pile.Any(IsInnate)) return pile;
        return pile.Where(IsInnate).Concat(pile.Where(card => !IsInnate(card))).ToImmutableArray();
    }

    /// <summary>ターン開始時のエナジーとドロー枚数（キャラクター定義 + レリック + イベント等の補正）。</summary>
    public static (int EnergyPerTurn, int DrawPerTurn) TurnResources(
        RunState memberRun, DataCatalog catalog, BattleStartBonuses bonuses)
    {
        int energy = BattleEngine.InitialEnergy;
        int draw = TurnStartProcessor.BaseDrawPerTurn;
        if (catalog.TryGetCharacter(memberRun.CharacterId, out var character))
        {
            energy = character.EnergyPerTurn;
            draw = character.DrawPerTurn;
        }
        energy = Relics.PassiveModifiers.ApplyEnergyPerTurnBonus(energy, memberRun, catalog);
        draw = Relics.PassiveModifiers.ApplyCardsDrawnPerTurnBonus(draw, memberRun, catalog);
        return (Math.Max(0, energy + bonuses.Energy), Math.Max(0, draw + bonuses.Draw));
    }

    /// <summary>
    /// ホスト以外のメンバーの参加者（ターン 1 の開始処理の前の状態。手札は空で、開始処理が全員に配る）。
    /// </summary>
    public static BattleParticipantState CreateGuestParticipant(
        RunPartyMemberState member, RunState memberRun, CombatActor hero, int allyIndex, int? targetEnemyIndex,
        DataCatalog catalog, BattleStartBonuses bonuses, IRng rng, bool keepDeckOrder)
    {
        var (energyPerTurn, drawPerTurn) = TurnResources(memberRun, catalog, bonuses);
        return new BattleParticipantState(
            ParticipantId: member.MemberId,
            ActorInstanceId: hero.InstanceId,
            ControllerKind: ControllerOf(member),
            OwnerPlayerSlot: member.SlotIndex,
            CharacterId: member.CharacterId,
            TargetAllyIndex: allyIndex,
            TargetEnemyIndex: targetEnemyIndex,
            Energy: 0,
            EnergyPerTurn: energyPerTurn,
            DrawPerTurn: drawPerTurn,
            DrawPile: CreateDrawPile(memberRun, member.SlotIndex, rng, keepDeckOrder, catalog),
            Hand: ImmutableArray<BattleCardInstance>.Empty,
            DiscardPile: ImmutableArray<BattleCardInstance>.Empty,
            ExhaustPile: ImmutableArray<BattleCardInstance>.Empty,
            SummonHeld: ImmutableArray<BattleCardInstance>.Empty,
            PowerCards: ImmutableArray<BattleCardInstance>.Empty,
            ComboCount: 0,
            MaxComboThisTurn: 0,
            ComboGauge: 0,
            LastPlayedOrigCost: null,
            NextCardComboFreePass: false,
            WildUsedInCurrentCombo: false,
            UsedCharacterSkillIdsThisTurn: ImmutableHashSet<string>.Empty,
            CharacterSkillUsesThisTurn: ImmutableDictionary<string, int>.Empty,
            CardUsesThisTurn: ImmutableDictionary<string, int>.Empty,
            CardUseLockedThisTurn: false,
            OwnedRelicIds: memberRun.Relics.ToImmutableArray(),
            Backpack: memberRun.Backpack,
            PotionUsesThisTurn: ImmutableDictionary<string, int>.Empty,
            PendingCardPlay: null,
            IsReady: false);
    }

    public static BattleParticipantControllerKind ControllerOf(RunPartyMemberState member) =>
        member.ControlMode == RunMemberControlMode.Cpu
            ? BattleParticipantControllerKind.Cpu
            : BattleParticipantControllerKind.Human;
}
