using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Potions;
using static RoguelikeCardGame.Core.Tests.TestHelpers.CpuSearchTestKit;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class BrewItemTests
{
    private const string Regen = "regeneration_potion";
    private static readonly DataCatalog Data = EmbeddedDataLoader.LoadCatalog();
    private static CardEffect Brew(string id, int count = 1) =>
        new("brewItem", EffectScope.Self, null, count, CardRefId: id);

    [Fact]
    public void Brew_cards_make_the_listed_bottles_in_both_forms_without_expanding_any_pool()
    {
        string[] expected = [
            "SXWCS06", "GXWCS06", "EXWRS06", "TXWCS03", "UXWRS03",
            "T1KES01", "T3KRA01", "T2KCA01", "T2KRS01", "T2DCA02", "T2PCA01", "T2KES02", "T2KES01",
            "T2PCS01", "T2PRA01", "T2PRS01", "T2PES01", "T2PEA01", "TXVLS02"
        ];
        var cards = Data.Cards.Values.Where(c => c.Effects.Any(e => e.Action == "brewItem")).ToArray();
        Assert.Equal(expected.Order(), cards.Select(c => c.Code).Order());
        foreach (var card in cards)
        {
            var brew = Assert.Single(card.Effects, e => e.Action == "brewItem");
            Assert.Equal(card.Code == "TXVLS02" ? 2 : 1, brew.Amount);
            Assert.Equal(brew, Assert.Single(card.UpgradedEffects!, e => e.Action == "brewItem"));
            foreach (bool plus in new[] { false, true })
                Assert.Contains($"を{brew.Amount}つ調合する。", CardTextFormatter.Format(card, plus));
        }
        foreach (var hero in Data.Characters.Values.Where(c => !c.Hidden))
        {
            var pool = Data.Cards.Values;
            for (int rarity = 1; rarity <= 3; rarity++)
            {
                var tier = pool.Where(c => (int)c.Rarity == rarity).ToArray();
                Assert.Equal(20, tier.Count(c => CardPoolRules.IsClassRewardFor(c, hero)));
                Assert.Equal(10, tier.Count(c => CardPoolRules.IsUniversalRewardFor(c, hero)));
            }
            var legends = pool.Where(c => CardPoolRules.IsLegendRewardFor(c, hero)).ToArray();
            Assert.Equal(3, legends.Length);
            Assert.Single(legends, c => c.PoolClass == CardPoolClass.Universal);
        }
    }

    [Theory]
    [InlineData("default", 0)]
    [InlineData(Alchemy.Character, 1)]
    public void Readiness_respects_capacity_and_only_Arle_refunds_energy(string character, int refund)
    {
        BattleState PlayWith(BackpackState bag)
        {
            var state = NewCharacterBattle(Data, character, ["universal_rare_readiness"], enemies: [new(80)]);
            state = BattleParticipantAccess.Replace(state, state.Participants[0] with
            {
                ControllerKind = BattleParticipantControllerKind.Human, Backpack = bag
            });
            return BattleEngine.PlayCard(state, Hero, 0, null, null, QuietRng(), Data).Item1;
        }

        const string insight = "insight_potion";
        var carried = BackpackState.FromItems([insight, Regen], Data);
        var played = PlayWith(carried);
        var bottle = Assert.Single(played.Backpack.Items, i => i.Brewed);
        Assert.Equal(insight, bottle.DefinitionId);
        Assert.Equal(carried.Items, played.Backpack.EndBattle(carried).Items.ToArray());
        var used = BattleEngine.UsePotion(played, Hero, bottle.Id, null, 0, QuietRng(), Data).Item1;
        Assert.Equal(played.Energy + refund, used.Energy);
        Assert.Equal(2, used.Allies[0].GetStatus("insight"));
        var full = BackpackState.FromItems([insight, Regen, "block_potion"], Data);
        var blocked = PlayWith(full);
        Assert.Equal(full, blocked.Backpack);
        Assert.Equal(4, blocked.Allies[0].EffectiveBlock());
    }

    [Fact]
    public void Auto_uses_crystal_tree_and_its_ice_bottle_to_cover_the_incoming_hit_without_Arle()
    {
        const string tree = "tactician_arle_ext_crystal_tree";
        var data = GameCatalog(Card("incoming", 1, CardType.Attack, Hit(7)));
        var state = NewCharacterBattle(data, "tactician_yuno", [tree], energy: 2, enemies: [new(80, "incoming")]);
        state = BattleParticipantAccess.Replace(state, state.Participants[0] with
        {
            ControllerKind = BattleParticipantControllerKind.Human
        });
        var actions = BattleEngine.AutoPlayTurn(state, Hero, QuietRng(), data).CpuActionsBeforeResolution;
        Assert.Equal(tree, actions[0].CardDefinitionId);
        Assert.Equal(Alchemy.Ice, actions[1].CardDefinitionId);
        Assert.True(actions[1].BackpackInput?.First.Brewed);
        Assert.Empty(actions[1].StateAfter!.Backpack.Items);
    }

    [Fact]
    public void Trial_example_keeps_all_acquisition_counts_and_is_absent_from_the_embedded_catalog()
    {
        const string id = "tactician_trial_regeneration";
        Assert.False(Data.Cards.ContainsKey(id));
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root != null && !File.Exists(Path.Combine(root.FullName, "RoguelikeCardGame.slnx")))
            root = root.Parent;
        Assert.NotNull(root);
        var json = File.ReadAllText(Path.Combine(root.FullName, "docs", "examples", id + ".json"));
        var candidate = AuthoringCandidate.Create(Data, [new("cards", id, json)], normal: false);
        var card = candidate.Cards[id];
        Assert.Empty(card.EffectivePoolKinds);
        Assert.Equal(CardPoolClass.Tactician, card.PoolClass);
        Assert.Equal("「再生ポーション」を1つ調合する。", CardTextFormatter.Format(card, false));
        Assert.Equal("「再生ポーション」を2つ調合する。", CardTextFormatter.Format(card, true));
        Assert.Equal(AuthoringCandidate.Counts(Data), AuthoringCandidate.Counts(candidate));
    }

    private static BattleState Play(DataCatalog data, params CardEffect[] effects)
    {
        var cards = data.Cards.ToDictionary();
        cards["brew"] = Card("brew", 1, CardType.Skill, effects);
        data = data with { Cards = cards };
        var state = NewCharacterBattle(data, Alchemy.Character, ["brew"], enemies: [new(80)]);
        state = BattleParticipantAccess.Replace(state, state.Participants[0] with
        {
            ControllerKind = BattleParticipantControllerKind.Human
        });
        return BattleEngine.PlayCard(state, Hero, 0, null, null, QuietRng(), data).Item1;
    }

    [Theory]
    [InlineData(Regen, "再生ポーション")]
    [InlineData(Alchemy.Spark, "火花の試薬")]
    public void Playing_a_skill_stores_the_requested_medicine_and_Arle_gains_energy_on_use(string id, string name)
    {
        var state = Play(Data, Brew(id, 2));
        Assert.Equal(2, state.Backpack.Items.Length);
        Assert.All(state.Backpack.Items, item =>
        {
            Assert.Equal(id, item.DefinitionId);
            Assert.True(item.Brewed && item.IsPotion);
            Assert.Equal(Receipt.Stored, item.Origin);
            Assert.Equal(PackShape.Bottle, item.Shape);
        });
        Assert.Equal(new PackPosition(1, 0), state.Backpack.Get(2).Position);
        var used = BattleEngine.UsePotion(state, Hero, 1, null, 0, QuietRng(), Data).Item1;
        Assert.Equal(state.Energy + 1, used.Energy);
        Assert.Single(used.Backpack.Items);
        Assert.Empty(used.Backpack.EndBattle(BackpackState.Empty).Items);
        Assert.Equal($"「{name}」を1つ調合する。", CardTextFormatter.FormatEffects([Brew(id)]));
        Assert.Equal($"「{name}」を3つ調合する。", CardTextFormatter.FormatEffects([Brew(id, 3)]));
    }

    [Fact]
    public void Full_or_unsettled_bags_do_not_change_and_a_partial_batch_keeps_only_what_fits()
    {
        var state = Play(Data, Brew(Alchemy.Spark));
        var carried = BackpackState.FromItems([Regen, "block_potion"], Data);
        BackpackState Apply(BackpackState bag) => EffectApplier.Apply(state with { Backpack = bag },
            state.Allies[0], Brew(Regen, 3), QuietRng(), Data).Item1.Backpack;
        var partial = Apply(carried);
        Assert.Equal(3, partial.Items.Length);
        Assert.Equal(carried.Items, partial.Items.Take(2));
        Assert.True(partial.Get(3).Brewed);
        Assert.Equal(new PackPosition(2, 0), partial.Get(3).Position);
        Assert.False(partial.HasOutside);
        Assert.Equal(partial, Apply(partial));
        var outside = carried.Move(1, null);
        Assert.Equal(outside, Apply(outside));
        Assert.Equal(carried.Items, partial.EndBattle(carried).Items.ToArray());
    }

    [Fact]
    public void Uses_the_definition_shape_even_when_it_is_not_a_bottle()
    {
        var potions = Data.Potions.ToDictionary();
        potions[Regen] = potions[Regen] with { Shape = "##/#." };
        var data = Data with { Potions = potions };
        var state = Play(data, Brew(Regen), Brew(Alchemy.Spark));
        Assert.Equal("##/#.", state.Backpack.Get(1).Shape);
        Assert.Equal(5, state.Backpack.OccupiedCells);
        Assert.True(state.Backpack.IsValid());
        var mixed = BattleEngine.MixPotions(state, Hero, 1, 2, QuietRng(), data);
        Assert.Equal(PackShape.Bottle, Assert.Single(mixed.Backpack.Items).Shape);
        Assert.True(mixed.Backpack.IsValid());
        var copy = Play(data, Brew(Regen), Brew(Alchemy.Dawn));
        Assert.Null(Alchemy.Preview(copy.Backpack.Get(1), copy.Backpack.Get(2), data));
    }

    [Fact]
    public void Trait_relic_and_both_skills_store_in_the_acting_party_members_bag()
    {
        var actors = Data.Characters.ToDictionary();
        var hero = actors[Alchemy.Character];
        actors[hero.Id] = hero with
        {
            Trait = new("bag", "薬箱", CharacterTraitTrigger.OnBattleStart, [Brew(Regen)]),
            Skills = [
                new("tactical", "戦技", new(), true, [Brew(Alchemy.Spark)]),
                new("ultimate", "奥義", new(), true, [Brew(Alchemy.Dawn)])
            ]
        };
        var relics = Data.Relics.ToDictionary();
        relics["trial_bag"] = new("trial_bag", "試験用", CardRarity.Common,
            [Brew("health_potion") with { Trigger = "OnBattleStart" }]);
        var data = Data with { Characters = actors, Relics = relics };
        DataCatalogIntegrityValidator.Validate(data);
        var run = BattlePartyStartTests.AllHuman(BattlePartyStartTests.PartyRun("default", hero.Id));
        run = BattlePartyStartTests.WithMember(run, "player:1", m => m with
        {
            Relics = ["trial_bag"], Backpack = BackpackState.Empty.Expand(false)
        });
        var rng = new Core.Random.SequentialRng(7);
        var start = BattleEngine.Start(run, BattlePartyStartTests.Encounter, rng, data).Item1;
        var tactical = BattleEngine.UseCharacterSkill(start, "player:1", "tactical", data, rng).Item1;
        var ultimate = BattleEngine.UseCharacterSkill(tactical, "player:1", "ultimate", data, rng).Item1;
        Assert.Empty(ultimate.Backpack.Items);
        var items = ultimate.Participants[1].Backpack.Items;
        Assert.All(items, item => Assert.True(item.Brewed));
        Assert.Equal(new[] { Regen, "health_potion", Alchemy.Spark, Alchemy.Dawn }.Order(),
            items.Select(i => i.DefinitionId).Order());
    }

    [Theory]
    [InlineData(1, 2)]
    [InlineData(2, 1)]
    public void Both_orders_use_the_medicine_as_catalyst_and_keep_its_position(int first, int second)
    {
        var state = Play(Data, Brew(Regen), Brew(Alchemy.Spark));
        var bag = state.Backpack;
        Assert.Equal(Alchemy.Star, Alchemy.Preview(bag.Get(first), bag.Get(second), Data)?.ResultId);
        var mixed = BattleEngine.MixPotions(state, Hero, first, second, QuietRng(), Data);
        var product = Assert.Single(mixed.Backpack.Items);
        Assert.Equal(Alchemy.Star, product.DefinitionId);
        Assert.Equal(bag.Get(2).Position, product.Position);
        Assert.True(product.Brewed);
        var copy = Play(Data, Brew(Regen), Brew(Alchemy.Dawn));
        var result = BattleEngine.MixPotions(copy, Hero, first, second, QuietRng(), Data);
        Assert.Equal(copy.Backpack.Get(1), result.Backpack.Get(1));
        Assert.Equal(Regen, result.Backpack.Get(2).DefinitionId);
        Assert.True(result.Backpack.Get(2).Brewed);
    }

    [Fact]
    public void Two_brewed_normal_potions_still_require_a_catalyst()
    {
        var state = Play(Data, Brew(Regen, 2));
        Assert.Null(Alchemy.Preview(state.Backpack.Get(1), state.Backpack.Get(2), Data));
        Assert.Throws<InvalidOperationException>(() => BattleEngine.MixPotions(state, Hero, 1, 2, QuietRng(), Data));
    }

    [Fact]
    public void Auto_can_brew_and_use_a_block_potion_from_an_empty_bag()
    {
        var data = GameCatalog(Card("incoming", 1, CardType.Attack, Hit(10)));
        var cards = data.Cards.ToDictionary();
        cards["brew"] = Card("brew", 1, CardType.Skill, Brew("block_potion"));
        data = data with { Cards = cards };
        var state = NewCharacterBattle(data, "tactician_yuno", ["brew"], energy: 1, enemies: [new(80, "incoming")]);
        state = BattleParticipantAccess.Replace(state, state.Participants[0] with
        {
            ControllerKind = BattleParticipantControllerKind.Human
        });
        var result = BattleEngine.AutoPlayTurn(state, Hero, QuietRng(), data);
        var actions = result.CpuActionsBeforeResolution;
        Assert.Equal("brew", actions[0].CardDefinitionId);
        Assert.True(actions[1].BackpackInput?.First.Brewed);
        Assert.Equal("block_potion", actions[1].CardDefinitionId);
        Assert.Empty(actions[1].StateAfter!.Backpack.Items);
    }

    [Fact]
    public void Vocabulary_and_unknown_reference_are_safe_for_preview()
    {
        Assert.Equal("調合品", CardKeywords.Get("brewed")?.Name);
        Assert.Contains("[K:brewed]", Data.Potions[Regen].Describe(CardActorContext.Empty, brewed: true));
        Assert.Contains("[K:brewed]", CharacterAbilityTextFormatter.FormatTrait(Data.Characters[Alchemy.Character].Trait));
        Assert.Contains("brewItem", ContentAuthoringCatalog.EffectActions);
        Assert.Equal("指定した薬を調合", ContentAuthoringCatalog.DisplayNames["actions:brewItem"]);
        Assert.Contains("調合品", ContentAuthoringCatalog.DisplayNames["characterTraitTriggers:OnBrewedItemUsed"]);
        Assert.Equal("「unknown_item」を1つ調合する。", CardTextFormatter.FormatEffects([Brew("unknown_item")]));
    }

    [Fact]
    public void Edited_recipe_and_names_use_the_candidate_catalog_without_changing_the_original()
    {
        var potions = Data.Potions.ToDictionary();
        potions[Regen] = potions[Regen] with { Name = "試遊用の薬" };
        var data = Data with { Potions = potions, Recipes = [new("trial", Alchemy.Spark, "*", "copySecond", null, 0)] };
        var context = CardActorContext.Empty with { Catalog = data };
        Assert.Equal("「試遊用の薬」を1つ調合する。", CardTextFormatter.FormatEffects([Brew(Regen)], context));
        Assert.Equal("「再生ポーション」を1つ調合する。", CardTextFormatter.FormatEffects([Brew(Regen)]));
        var state = Play(data, Brew(Regen), Brew(Alchemy.Spark));
        var bag = state.Backpack;
        Assert.True(Alchemy.Preview(bag.Get(1), bag.Get(2), data)?.CopyFirst);
        var mixed = BattleEngine.MixPotions(state, Hero, 1, 2, QuietRng(), data);
        Assert.Equal(bag.Get(1), mixed.Backpack.Get(1));
        Assert.Equal(Regen, mixed.Backpack.Get(2).DefinitionId);
    }

    [Fact]
    public void A_brew_requires_self_and_fixed_count_and_addCard_still_requires_a_card()
    {
        foreach (var invalid in new[] { Brew(Regen) with { Scope = EffectScope.All },
            Brew(Regen) with { AmountSource = "selfAttack" }, Brew(Regen) with { Action = "addCard" } })
            Assert.Throws<DataCatalogException>(() =>
                DataCatalogIntegrityValidator.ValidateEffects(Data, "trial", [invalid]));
    }

    [Theory]
    [InlineData("spark_candy", 1)]
    [InlineData("missing", 1)]
    [InlineData("regeneration_potion+", 1)]
    [InlineData("arle_spark+", 1)]
    [InlineData("universal_basic_attack", 1)]
    [InlineData("", 1)]
    [InlineData(Regen, 0)]
    [InlineData(Regen, -1)]
    public void Invalid_brew_targets_and_counts_are_rejected(string id, int count)
    {
        Assert.Throws<DataCatalogException>(() =>
            DataCatalogIntegrityValidator.ValidateEffects(Data, "trial", [Brew(id, count)]));
    }
}
