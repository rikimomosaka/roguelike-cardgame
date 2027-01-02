using System.Text.Json;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class GuardianTrialTests
{
    private const string Sylvie = "guardian_sylvie", Baldo = "guardian_baldo";
    private static IRng Rng() => new SequentialRng(7);
    private static BattleState Start(params string[] ids) =>
        WithGauge(BattleEngine.Start(AllHuman(PartyRun(ids)), Encounter, Rng(), Catalog).Item1, 10);

    private static BattleState Plan(BattleState s, params int[] hits) => s with
    {
        Enemies = [s.Enemies[0] with
        {
            PlannedEffects = [.. hits.Select(n => new PlannedCardEffect(
                new CardEffect("attack", EffectScope.All, EffectSide.Enemy, n), CombatSource.Unattributed))],
        }],
    };

    private static BattleState Hit(BattleState s, params int[] hits) =>
        EnemyAttackingResolver.Resolve(Plan(s, hits), Rng(), Catalog).Item1;

    private static BattleState Skill(BattleState s, string id) =>
        BattleEngine.UseCharacterSkill(s, id, Catalog, Rng()).Item1;

    private static BattleState WithGauge(BattleState s, int gauge, int slot = 0) =>
        BattleParticipantAccess.Replace(s, s.Participants[slot] with { ComboGauge = gauge });

    private static BattleState WithBlock(BattleState s, int block, int slot = 0) =>
        s with { Allies = s.Allies.SetItem(slot, s.Allies[slot] with { Block = BlockPool.Settled(block) }) };

    private static BattleState WithCard(BattleState s, int slot, string id, bool upgraded = false) =>
        BattleParticipantAccess.Replace(s, s.Participants[slot] with
        {
            Hand = [new BattleCardInstance("guard-card", id, upgraded, null)],
            ComboGauge = 0,
        });

    [Fact]
    public void Mikiri_stacks_across_cards_survives_turn_end_and_is_spent_on_one_hit()
    {
        var s = Start("guardian_mireille");
        foreach (var id in new[] { "guardian_sylvie_turning_moon", "guardian_sylvie_ext_light_steps" })
            s = BattleEngine.PlayCard(WithCard(s, 0, id), 0, null, null, Rng(), Catalog).Item1;
        Assert.Equal(9, s.Allies[0].GetStatus("mikiri"));
        Assert.Equal(9, TurnEndProcessor.Process(s, Rng(), Catalog).Item1.Allies[0].GetStatus("mikiri"));
        var after = Hit(s, 7, 3).Allies[0];
        Assert.Equal(0, after.GetStatus("mikiri"));
        Assert.Equal(s.Allies[0].CurrentHp - 3, after.CurrentHp);
    }

    [Theory]
    [InlineData(Sylvie, 110, 6)]
    [InlineData(Baldo, 130, 5)]
    public void Existing_run_keeps_saved_hp_and_deck_but_uses_current_defense(
        string id, int savedMax, int defense)
    {
        var run = WithMember(PartyRun("default", id), "player:1", m => m with
        {
            CurrentHp = savedMax - 1, MaxHp = savedMax,
            Deck = m.Deck.RemoveAt(0).SetItem(0, m.Deck[1] with { Upgraded = true }),
        });
        var s = BattleEngine.Start(AllHuman(run), Encounter, Rng(), Catalog).Item1;
        var hero = s.Allies.Single(a => a.CharacterId == id);
        Assert.Equal((savedMax - 1, savedMax, defense), (hero.CurrentHp, hero.MaxHp, hero.DefensePower));
        var owner = s.Participants.Single(p => p.CharacterId == id);
        var cards = owner.Hand.Concat(owner.DrawPile);
        Assert.Equal(run.PartyMembers[1].Deck.Select(c => (c.Id, c.Upgraded)).Order(),
            cards.Select(c => (c.CardDefinitionId, c.IsUpgraded)).Order());
        Assert.All(cards, c => Assert.True(Catalog.TryGetCard(c.CardDefinitionId, out _)));
    }

    [Theory]
    [InlineData(false, 2)]
    [InlineData(true, 3)]
    public void Ally_block_defaults_to_the_only_hero(bool upgraded, int amount)
    {
        var s = WithCard(Start("guardian_mireille"), 0, "guardian_common_support_posture", upgraded);
        var (next, _) = BattleEngine.PlayCard(s, 0, null, null, Rng(), Catalog);
        Assert.Equal(amount, Assert.Single(next.Allies).EffectiveBlock());
    }

    [Fact]
    public void Cover_line_gives_block_to_the_selected_teammate_and_cover_to_the_caster()
    {
        var s = WithCard(Start("default", "guardian_mireille"), 1, "guardian_basic_cover_line", true);
        var caster = s.Participants[1].ParticipantId;
        s = BattleEngine.SetTarget(s, caster, ActorSide.Ally, 0);
        var (next, _) = BattleEngine.PlayCard(s, caster, 0, null, null, Rng(), Catalog);

        Assert.Equal(16, next.Allies[0].EffectiveBlock());
        Assert.Equal(0, next.Allies[0].GetStatus("cover"));
        Assert.Equal(0, next.Allies[1].EffectiveBlock());
        Assert.Equal(1, next.Allies[1].GetStatus("cover"));
        Assert.Equal(next.Allies[0].InstanceId, next.Allies[1].GuardTargetInstanceId);
    }

    [Fact]
    public void Sylvie_keeps_block_received_from_another_guardian_on_just_guard()
    {
        var s = WithCard(WithGauge(Start("guardian_mireille", Sylvie), 0, 1), 0, "guardian_rare_layered_wall");
        var (next, _) = BattleEngine.PlayCard(s, s.Participants[0].ParticipantId, 0, null, 1, Rng(), Catalog);
        Assert.Null(next.Allies[0].GuardTargetInstanceId);
        Assert.Equal(0, next.Allies[0].EffectiveBlock());
        Assert.Equal(2, next.Allies[1].Block.AddCount);
        Assert.Equal(13, next.Allies[1].EffectiveBlock());

        var after = Hit(next, 13, 4);
        Assert.Equal(13, after.Allies[1].EffectiveBlock());
        Assert.Equal(next.Allies[1].CurrentHp, after.Allies[1].CurrentHp);
        Assert.Equal(1, after.Allies[1].GetStatus("strength"));
        Assert.Equal(next.Participants[1].ComboGauge + 1, after.Participants[1].ComboGauge);
        Assert.Equal(next.Participants[0].ComboGauge, after.Participants[0].ComboGauge);
    }

    [Fact]
    public void All_enemy_attack_can_shield_one_ally_without_selecting_an_enemy()
    {
        var s = WithCard(Start(Baldo, "default"), 0, "guardian_epic_split_sea");
        var (next, _) = BattleEngine.PlayCard(s, 0, null, 1, Rng(), Catalog);
        Assert.Equal(15, next.Allies[0].AttackAll.Sum);
        Assert.Equal(s.TargetEnemyIndex, next.TargetEnemyIndex);
        Assert.Equal(0, next.Allies[0].EffectiveBlock());
        Assert.Equal(9, next.Allies[1].EffectiveBlock());
    }

    [Theory]
    [InlineData(0, 0)]
    [InlineData(12, 1)]
    public void Auto_shields_the_endangered_ally_unless_already_protected(int frontBlock, int expectedTarget)
    {
        var s = WithCard(Start(Sylvie, "guardian_mireille"), 1, "guardian_epic_guarding_zone");
        s = s with { Allies = s.Allies.SetItem(0, s.Allies[0] with { CurrentHp = 4 }) };
        s = Plan(WithBlock(s, frontBlock), 7);

        var result = BattleEngine.AutoPlayTurn(s, s.Participants[1].ParticipantId, Rng(), Catalog);
        var action = Assert.Single(result.CpuActionsBeforeResolution);
        Assert.Equal("guardian_epic_guarding_zone", action.CardDefinitionId);
        Assert.Equal(expectedTarget, action.TargetAllyIndex);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(12)]
    public void Auto_only_spends_pure_block_when_the_single_attack_will_get_through(int frontBlock)
    {
        // 余剰ブロックを再生に変えるバルドや、堅持で持ち越すミレイユは置かない。
        var s = WithCard(WithBlock(Start("default", "striker_shion", Sylvie), frontBlock), 2,
            "guardian_epic_guarding_zone");
        var caster = s.Participants[2].ParticipantId;
        s = BattleEngine.SetTarget(s, caster, ActorSide.Ally, 1);
        // 最大コンボ更新によるゲージ獲得も除き、ブロックだけの価値を比べる。
        s = BattleParticipantAccess.Replace(s, s.Participants[2] with { MaxComboThisTurn = 1 });
        s = s with
        {
            Enemies = [s.Enemies[0] with
            {
                PlannedEffects = [new PlannedCardEffect(
                    new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, 7), CombatSource.Unattributed)],
            }],
        };

        var result = BattleEngine.AutoPlayTurn(s, caster, Rng(), Catalog);
        Assert.Equal(s.Allies[1].InstanceId, result.State.Allies[2].GuardTargetInstanceId);
        if (frontBlock == 0)
            Assert.Equal(0, Assert.Single(result.CpuActionsBeforeResolution).TargetAllyIndex);
        else
            Assert.Empty(result.CpuActionsBeforeResolution);
    }

    [Theory]
    [InlineData(15, 1, 5)]
    [InlineData(10, 0, 0)]
    [InlineData(16, 0, 1)]
    public void Guard_uses_the_block_at_each_impact(int damage, int gauge, int loss)
    {
        var s = WithBlock(WithGauge(Start("default"), 0), 15);
        var (next, events) = EnemyAttackingResolver.Resolve(
            damage == 15 ? Plan(s, damage, 5) : Plan(s, damage), Rng(), Catalog);
        Assert.Equal(gauge, next.ComboGauge);
        Assert.Equal(s.Allies[0].CurrentHp - loss, next.Allies[0].CurrentHp);
        Assert.Equal(Math.Max(0, 15 - damage), next.Allies[0].EffectiveBlock());
        var hit = events.First(e => e.Kind == BattleEventKind.DealDamage);
        Assert.Equal(s.Allies[0].InstanceId, hit.TargetInstanceId);
        Assert.Equal(damage, hit.BlockImpact!.Damage);
        Assert.Equal(15, hit.BlockImpact.Block);
        Assert.Equal(damage == 15 ? GuardKind.JustGuard : damage < 15 ? GuardKind.Guard : null,
            hit.BlockImpact.Kind);
        Assert.Equal(gauge, events.Count(e => e.Kind == BattleEventKind.ComboGaugeChanged));
    }

    [Fact]
    public void Compares_adjusted_attack_to_effective_block_before_vulnerable()
    {
        var s = WithGauge(Start(Sylvie), 0);
        var hero = s.Allies[0];
        var enemy = s.Enemies[0];
        var (next, events) = EnemyAttackingResolver.Resolve(Plan(s with
        {
            Allies = [hero with
            {
                Block = BlockPool.Empty.Add(8),
                Phase = ActorPhase.Calm,
                Statuses = hero.Statuses.Add("dexterity", 2).Add("vulnerable", 1),
            }],
            Enemies = [enemy with { Statuses = enemy.Statuses.Add("weak", 1) }],
        }, 20), Rng(), Catalog);
        Assert.Equal(new BlockImpact(15, 15, 0), events.Single(e => e.Kind == BattleEventKind.DealDamage).BlockImpact);
        Assert.Equal(1, next.ComboGauge);
        Assert.Equal(15, next.Allies[0].EffectiveBlock());
    }

    [Fact]
    public void Sylvie_preserves_the_first_exact_block_and_all_later_blocks_until_turn_end()
    {
        var s = WithBlock(WithGauge(Start(Sylvie), 0), 15);
        var (next, events) = EnemyAttackingResolver.Resolve(Plan(s, 15, 10, 20), Rng(), Catalog);
        var hits = events.Where(e => e.Kind == BattleEventKind.DealDamage).ToArray();
        Assert.Equal(new int?[] { 0, 0, 5 }, hits.Select(e => e.ActualHpLoss));
        Assert.Equal(new GuardKind?[] { GuardKind.JustGuard, GuardKind.Guard, null },
            hits.Select(e => e.BlockImpact!.Kind));
        Assert.All(hits, e => Assert.Equal(0, e.BlockImpact!.Consumed));
        Assert.Equal(1, next.ComboGauge);
        var hero = next.Allies[0];
        Assert.Equal(1, hero.GetStatus("strength"));
        Assert.Equal(15, hero.EffectiveBlock());
        Assert.True(hero.PreserveBlockThisTurn);
        var end = TurnEndProcessor.Process(next with { Allies = [hero with
            { Statuses = hero.Statuses.Add("fortify", 5).Add("steadfast", 1) }] }, Rng(), Catalog).Item1;
        Assert.False(end.Allies[0].PreserveBlockThisTurn);
        Assert.Equal(10, end.Allies[0].EffectiveBlock());
        Assert.Equal(7, Hit(end, 3).Allies[0].EffectiveBlock());
    }

    [Fact]
    public void Keigyo_is_on_seven_guardian_rewards_in_both_forms_without_a_turn_cap()
    {
        var cards = Catalog.Cards.Values.Where(c => c.Keywords?.Contains(CardKeywords.Keigyo) == true).ToArray();
        Assert.Equal(10, cards.Length);
        Assert.Equal(7, cards.Count(c => !c.Id.StartsWith("guardian_basic_")));
        Assert.Equal("guardian_sylvie_moon_walk", Assert.Single(cards, c => c.Cost == 0 && !c.Id.StartsWith("guardian_basic_")).Id);
        Assert.All(cards, def =>
        {
            Assert.Equal(CardPoolClass.Guardian, def.PoolClass);
            Assert.Contains(CardKeywords.Keigyo, def.UpgradedKeywords!);
            foreach (bool upgraded in new[] { false, true })
            {
                Assert.False(def.EffectiveUsesPerTurn(upgraded) > 0);
                Assert.Contains("[K:keigyo]", CardTextFormatter.Format(def, upgraded));
            }
        });
    }

    [Fact]
    public void Keigyo_cpu_values_draw_discount_and_individual_reuse_cost()
    {
        var owner = Start(Sylvie).Allies[0];
        var card = new BattleCardInstance("test", "guardian_common_parry", false, null);
        var def = Catalog.Cards[card.CardDefinitionId];
        var plain = def with { Keywords = [] };
        double score = CpuCardWorth.Of(card, plain, owner, Catalog);
        Assert.Equal(score + CpuCardWorth.DrawPoints(1), CpuCardWorth.Of(card, def, owner, Catalog));
        foreach (var side in new[] { ActorSide.Ally, ActorSide.Enemy })
        {
            var actor = owner with { Side = side, JustGuardCount = 2 };
            double discounted = CpuCardWorth.Of(card, def, actor, Catalog);
            Assert.Equal(score + 3 + 2 * CpuCardWorth.PerEnergy, discounted);
            Assert.Equal(discounted - CpuCardWorth.PerEnergy,
                CpuCardWorth.Of(card with { KeigyoUses = 1 }, def, actor, Catalog));
        }
    }

    [Fact]
    public void Keigyo_discount_applies_to_a_late_backpack_card_and_generated_copy_even_after_confusion()
    {
        var s = Hit(WithBlock(Start(Sylvie), 5), 5, 5);
        var p = s.Participants[0];
        const string id = "guardian_sylvie_ext_silver_gale";
        var bag = BackpackState.Empty.ReceiveCard(new(id, true)).Move(1, new(0, 0)).Close([]);
        s = BattleParticipantAccess.Replace(s, p with { Hand = [], Backpack = bag });
        var after = BattleEngine.AddBackpackCardToHand(s, p.ParticipantId, 1, Rng(), Catalog);
        var card = Assert.Single(after.Hand);
        var owner = after.Allies[0];
        Assert.Equal(1, BattleCardCostCalculator.EvaluateForHand(after, card, Catalog.Cards[id], owner).PayableCost);
        var generated = new BattleCardInstance("token", id, false, 2) { KeigyoUses = 1 };
        Assert.Equal(1, BattleCardCostCalculator.GetCostBeforeCombo(generated, Catalog.Cards[id], owner, false));
        Assert.Equal(0, Start(Sylvie).Allies[0].JustGuardCount);
    }

    [Fact]
    public void Keigyo_counts_previous_guards_even_when_inscribed_later_and_leaves_only_the_surcharge()
    {
        var state = WithCard(Hit(WithBlock(Start(Sylvie), 5), 5, 5), 0, "universal_basic_defense");
        var card = state.Hand[0].AddKeyword(CardKeywords.Keigyo, 2);
        state = BattleParticipantAccess.Replace(state, state.Participants[0] with { Hand = [card] });
        var def = Catalog.Cards[card.CardDefinitionId];
        Assert.Equal(2, state.Allies[0].JustGuardCount); // ゲージ満タン
        Assert.Equal(0, BattleCardCostCalculator.GetCostBeforeCombo(card, def, state.Allies[0], false));
        var after = BattleEngine.PlayCard(state, 0, null, null, Rng(), Catalog).Item1;
        Assert.Equal(state.Energy, after.Energy);
        Assert.Single(after.Hand);
        var used = Assert.Single(after.DiscardPile, c => c.InstanceId == card.InstanceId);
        Assert.False(used.HasKeyword(def, CardKeywords.Keigyo));
        Assert.Equal(2, BattleCardCostCalculator.GetCostBeforeCombo(used, def, after.Allies[0], false));
        Assert.Equal(0, BattleCardCostCalculator.GetCostBeforeCombo(
            used.AddKeyword(CardKeywords.Keigyo, 1), def, after.Allies[0], false));
    }

    [Fact]
    public void Keigyo_draws_at_positive_cost_and_repeated_play_only_increases_this_copy()
    {
        var state = WithCard(WithBlock(Start(Sylvie), 5), 0, "guardian_common_parry");
        var original = state.Hand[0];
        var def = Catalog.Cards[original.CardDefinitionId];
        var first = BattleEngine.PlayCard(state, 0, null, null, Rng(), Catalog).Item1;
        Assert.Equal(state.Energy - 2, first.Energy);
        Assert.Single(first.Hand);
        var used = Assert.Single(first.DiscardPile, c => c.InstanceId == original.InstanceId);
        Assert.Equal(3, BattleCardCostCalculator.GetCostBeforeCombo(used, def, first.Allies[0], false));
        var guarded = Hit(WithBlock(first, 5), 5, 5);
        var hero = guarded.Allies[0];
        Assert.Equal(1, BattleCardCostCalculator.GetCostBeforeCombo(used, def, hero, false));
        Assert.Equal(0, BattleCardCostCalculator.GetCostBeforeCombo(original, def, hero, false));
        var again = BattleParticipantAccess.Replace(guarded, guarded.Participants[0] with
        {
            Hand = [used], DiscardPile = [], DrawPile = first.Hand,
        });
        var second = BattleEngine.PlayCard(again, 0, null, null, Rng(), Catalog).Item1;
        Assert.Equal(again.Energy - 1, second.Energy);
        Assert.Single(second.Hand);
        Assert.Equal(2, second.LastPlayedOrigCost);
        var cost = BattleCardCostCalculator.Evaluate(Assert.Single(second.DiscardPile), def, hero, false, false);
        Assert.Equal(2, cost.PayableCost);
        Assert.Equal(new long[] { -2, 2 }, cost.Changes.Select(c => c.Value));
    }

    [Fact]
    public void Sylvie_repeats_just_guard_even_when_the_gauge_cannot_increase()
    {
        var s = WithBlock(WithGauge(Start(Sylvie), 0), 15);
        var (next, events) = EnemyAttackingResolver.Resolve(Plan(s, 15, 15), Rng(), Catalog);
        Assert.Equal(2, next.ComboGauge);
        Assert.Equal(2, next.Allies[0].JustGuardCount);
        Assert.Equal(2, TurnEndProcessor.Process(next, Rng(), Catalog).Item1.Allies[0].JustGuardCount);
        Assert.Equal(2, next.Allies[0].GetStatus("strength"));
        Assert.Equal(15, next.Allies[0].EffectiveBlock());
        Assert.Equal(new int?[] { 0, 1 }, events.Where(e => e.BlockImpact?.Kind == GuardKind.JustGuard)
            .Select(e => e.HitIndex));
        var stopped = Hit(s with { Allies = [s.Allies[0] with
            { Statuses = s.Allies[0].Statuses.Add("stagnation", 1) }] }, 15);
        Assert.Equal(0, stopped.ComboGauge);
        Assert.Equal(1, stopped.Allies[0].JustGuardCount);
        Assert.Equal(1, stopped.Allies[0].GetStatus("strength"));
        Assert.Equal(10, Hit(WithGauge(s, 9), 15, 15).ComboGauge);
    }

    [Fact]
    public void Cover_compares_the_shortfall_and_credits_the_second_participant_each_time()
    {
        var s = WithBlock(WithBlock(WithGauge(Start("default", Sylvie), 0, 1), 3), 12, 1);
        s = BattleEngine.SetTarget(s, s.Participants[1].ParticipantId, ActorSide.Ally, 0);
        var first = s.Allies[0];
        var guard = s.Allies[1];
        var (next, events) = EnemyAttackingResolver.Resolve(Plan(s, 15, 12), Rng(), Catalog);
        var cover = events.Where(e => e.Kind == BattleEventKind.CoverBlockSpent).ToArray();
        Assert.Equal(first.InstanceId, next.Allies[1].GuardTargetInstanceId);
        Assert.Equal(2, cover.Length);
        Assert.All(cover, e =>
        {
            Assert.Equal(guard.InstanceId, e.TargetInstanceId);
            Assert.Equal(new BlockImpact(12, 12, 0), e.BlockImpact);
        });
        Assert.Equal(first.CurrentHp, next.Allies[0].CurrentHp);
        Assert.Equal(guard.CurrentHp - 3, next.Allies[1].CurrentHp);
        Assert.Equal(12, next.Allies[1].EffectiveBlock());
        Assert.Equal(3, next.Allies[1].GetStatus("strength"));
        Assert.Equal(3, next.Participants[1].ComboGauge);
        Assert.Equal(3, next.Allies[1].JustGuardCount);
        Assert.Equal(0, next.Allies[0].JustGuardCount);
        Assert.Equal(s.ComboGauge, next.ComboGauge);
    }

    [Theory]
    [InlineData("tactical", "半歩の間合い", 1)]
    [InlineData("ultimate", "月輪の受け流し", 6)]
    public void Hero_skill_event_identifies_caster_and_cost(string id, string name, int cost)
    {
        var s = Start(Sylvie);
        var (after, events) = BattleEngine.UseCharacterSkill(s, id, Catalog, Rng());
        var use = Assert.Single(events, e => e.Kind == BattleEventKind.UseCharacterSkill);
        Assert.Equal((s.Allies[0].InstanceId, "Hero", id, name),
            (use.CasterInstanceId, use.SkillCasterKind, use.Note, use.SkillName));
        Assert.Equal(10 - cost, after.ComboGauge);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Sylvie_starters_and_skill_text(bool upgraded)
    {
        var hero = Catalog.Characters[Sylvie];
        var expected = new[] { "universal_basic_attack", "universal_basic_attack",
            "universal_basic_defense", "universal_basic_defense", "guardian_basic_slip_past",
            "guardian_basic_light_step", "guardian_basic_blade_bind", "guardian_basic_needle_point",
            "guardian_basic_leg_sweep", "guardian_basic_leg_sweep" };
        Assert.Equal(expected.Order(), hero.Deck.Order());
        void Check(string id, int cost, string keyword, params string[] lines)
        {
            var card = Catalog.Cards["guardian_basic_" + id];
            Assert.Equal(cost, upgraded ? card.UpgradedCost ?? card.Cost : card.Cost);
            var text = CardTextFormatter.Format(card, upgraded);
            Assert.Contains($"[K:{keyword}]", text);
            foreach (var line in lines) Assert.Contains(line, text);
            Assert.Equal(lines.Length, (upgraded ? card.UpgradedEffects! : card.Effects).Count);
        }
        Check("blade_bind", 3, "keigyo", upgraded ? "敵単体に[N:14]アタック。" : "敵単体に[N:10]アタック。",
            "自身に[S:mikiri][N:3]を付与。");
        Check("slip_past", 0, "keigyo", upgraded ? "ゲージ+[N:2]。" : "ゲージ+[N:1]。");
        Check("light_step", 1, upgraded ? "superwild" : "wild",
            upgraded ? "自身に[S:mikiri][N:3]を付与。" : "自身に[S:mikiri][N:2]を付与。");
        Check("needle_point", 2, "keigyo", upgraded ? "[V:A250|自身のA×2.5]" : "[V:A200|自身のA×2]");
        var ultimate = hero.EffectiveSkills.Single(skill => skill.Id == "ultimate");
        Assert.Equal("ターン中1度だけ使用可能(0/1)。\n自身に[S:mikiri][N:6]を付与。",
            CharacterAbilityTextFormatter.FormatSkillWithUsage(ultimate, CardActorContext.Empty));
    }

    [Fact]
    public void Active_content_has_no_legacy_supplements_even_before_normalization()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root != null && !File.Exists(Path.Combine(root.FullName, "RoguelikeCardGame.slnx")))
            root = root.Parent;
        Assert.NotNull(root);
        var data = Path.Combine(root.FullName, "src", "Core", "Data");
        var grants = new List<string>();
        foreach (var file in Directory.EnumerateFiles(data, "*.json", SearchOption.AllDirectories))
        {
            var json = File.ReadAllText(file);
            if (!json.Contains("nextAttackBlock") && !json.Contains("blockReserve") && !json.Contains("mikiri")) continue;
            using var doc = JsonDocument.Parse(json);
            var active = doc.RootElement;
            if (active.TryGetProperty("activeVersion", out var version))
                active = active.GetProperty("versions").EnumerateArray()
                    .Single(v => v.GetProperty("version").GetString() == version.GetString());
            var text = active.GetRawText();
            Assert.DoesNotContain("nextAttackBlock", text);
            Assert.DoesNotContain("blockReserve", text);
            if (text.Contains("mikiri")) grants.Add(Path.GetFileNameWithoutExtension(file));
        }
        Assert.Equal(["guardian_basic_blade_bind", "guardian_basic_light_step", Sylvie,
            "guardian_sylvie_ext_bouncing_buckler", "guardian_sylvie_ext_light_steps",
            "guardian_sylvie_turning_moon"], grants.Order(StringComparer.Ordinal));
        foreach (var id in grants.Where(id => id != Sylvie))
        {
            var card = Catalog.Cards[id];
            foreach (var effects in new[] { card.Effects, card.UpgradedEffects! })
                Assert.Single(effects, e => e is { Action: "buff", Name: "mikiri" });
        }
    }

    [Fact]
    public void Old_save_merges_both_counters_once_and_old_effects_become_buffs()
    {
        var saved = JsonSerializer.SerializeToNode(Start(Sylvie).Allies[0])!;
        saved["BlockReserve"] = 4;
        saved["NextAttackBlockLimit"] = 3;
        var restored = saved.Deserialize<CombatActor>()!;
        Assert.Equal(7, restored.GetStatus("mikiri"));
        var json = JsonSerializer.Serialize(restored);
        Assert.DoesNotContain("BlockReserve", json);
        Assert.DoesNotContain("NextAttackBlockLimit", json);
        Assert.Equal(7, JsonSerializer.Deserialize<CombatActor>(json)!.GetStatus("mikiri"));
        foreach (var id in new[] { "blockReserve", "nextAttackBlock" })
        {
            var effect = new CardEffect(id, EffectScope.Self, null, 3);
            Assert.Equal(("buff", "mikiri"), (effect.Action, effect.Name));
        }
    }

    [Fact]
    public void Ally_and_enemy_can_use_mikiri_up_to_the_limit()
    {
        var s = Start("default", "striker_shion");
        s = BattleEngine.SetTarget(s, s.Participants[0].ParticipantId, ActorSide.Ally, 1);
        var grant = new CardEffect("buff", EffectScope.Single, EffectSide.Ally, 3, "mikiri");
        Assert.Equal("味方単体に[S:mikiri][N:3]を付与。", CardTextFormatter.FormatEffects([grant]));
        (s, _) = EffectApplier.Apply(s, s.Allies[0], grant, Rng(), Catalog);
        Assert.Equal(0, s.Allies[0].GetStatus("mikiri"));
        var ally = s.Allies[1];
        Assert.Equal(3, ally.GetStatus("mikiri"));
        var hit = GuardianCombatRules.ApplyEnemyAttack(WithBlock(s, 2, 1), s.Enemies[0], ally.InstanceId,
            8, "single", 0, Catalog, Rng());
        Assert.Equal(ally.CurrentHp - 3, hit.State.Allies[1].CurrentHp);
        Assert.Equal(0, hit.State.Allies[1].GetStatus("mikiri"));
        Assert.Equal(3, Assert.Single(hit.Events, e => e.Kind == BattleEventKind.GainBlock).Amount);
        var foe = BattleStatusRules.AddSaturating(s.Enemies[0], "mikiri", 3);
        var (after, events, _) = DealDamageHelper.Apply(s.Allies[0], foe, 4, "single", 0);
        Assert.Equal(foe.CurrentHp - 1, after.CurrentHp);
        Assert.Equal(0, after.GetStatus("mikiri"));
        Assert.Equal(["mikiri", "mikiri"], events.Where(e => e.Kind is BattleEventKind.GainBlock
            or BattleEventKind.RemoveStatus).Select(e => e.Note));
    }

    [Fact]
    public void Ultimate_and_card_share_one_stack_and_cover_can_save_it()
    {
        var s = Skill(Start(Sylvie), "ultimate");
        s = BattleEngine.PlayCard(WithCard(s, 0, "guardian_sylvie_ext_light_steps"), 0, null, null, Rng(), Catalog).Item1;
        Assert.Equal(9, s.Allies[0].GetStatus("mikiri"));
        Assert.Equal(0, Hit(s, 1).Allies[0].GetStatus("mikiri"));

        s = WithBlock(Start(Sylvie, "guardian_mireille"), 5, 1);
        var hero = BattleStatusRules.AddSaturating(s.Allies[0], "mikiri", 3);
        var guard = BattleStatusRules.AddSaturating(s.Allies[1], "cover", 1);
        var result = GuardianCombatRules.ApplyEnemyAttack(s with { Allies = [hero, guard] },
            s.Enemies[0], hero.InstanceId, 4, "single", 0, Catalog, Rng());
        Assert.Equal(3, result.UpdatedTarget.GetStatus("mikiri"));
        Assert.Equal(1, result.State.Allies[1].EffectiveBlock());
    }

    [Fact]
    public void Tactical_is_repeatable_and_ultimate_is_once_even_with_enough_gauge()
    {
        var s = Skill(Skill(Start(Sylvie), "tactical"), "tactical");
        Assert.Equal(8, s.ComboGauge);
        Assert.Equal(2, s.Allies[0].EffectiveBlock());
        Assert.Throws<InvalidOperationException>(() => Skill(WithGauge(s, 5), "ultimate"));
        s = Skill(s, "ultimate");
        Assert.Equal(2, s.ComboGauge);
        Assert.Equal(6, s.Allies[0].GetStatus("mikiri"));
        Assert.Equal(0, s.Allies[0].AttackSingle.Sum);
        Assert.Throws<InvalidOperationException>(() => Skill(WithGauge(s, 10), "ultimate"));
        var (next, _) = BattleEngine.EndTurn(Plan(s, 8, 4, 9), Rng(), Catalog);
        Assert.Equal(s.Allies[0].CurrentHp - 1, next.Allies[0].CurrentHp);
        Assert.Equal(0, next.Allies[0].GetStatus("mikiri"));
        Assert.False(next.Allies[0].PreserveBlockThisTurn);
    }

    [Fact]
    public void Mikiri_only_fills_the_first_shortfall_without_phase_scaling()
    {
        var s = WithBlock(Skill(Start(Sylvie), "ultimate"), 8);
        var hero = s.Allies[0] with { Phase = ActorPhase.Motion };
        s = Hit(s with { Allies = [hero] }, 0, 3, 9);
        Assert.Equal(9, s.Allies[0].EffectiveBlock());
        Assert.Equal(0, s.Allies[0].GetStatus("mikiri"));
        s = Hit(s, 11, 16);
        Assert.Equal(9, s.Allies[0].EffectiveBlock());
        Assert.Equal(0, s.Allies[0].GetStatus("mikiri"));
        Assert.Equal(hero.CurrentHp - 9, s.Allies[0].CurrentHp);
        Assert.Equal(1, s.Allies[0].GetStatus("strength"));
    }

    [Fact]
    public void Mikiri_resonates_and_is_used_only_by_the_guardian_taking_the_hit()
    {
        var s = Start(Sylvie, "default");
        var hero = s.Allies[0];
        var statuses = hero.Statuses.Add("resonance", 1).Add("afterglow", 1);
        s = Skill(s with { Allies = s.Allies.SetItem(0, hero with { Statuses = statuses }) }, "ultimate");
        Assert.Equal(6, s.Allies[1].GetStatus("mikiri"));
        Assert.Equal(12, s.Allies[0].GetStatus("mikiri"));
        Assert.Equal(0, s.Allies[0].GetStatus("resonance"));
        s = BattleEngine.SetTarget(s, s.Participants[0].ParticipantId, ActorSide.Ally, 1);
        var cover = GuardianCombatRules.ApplyEnemyAttack(
            s, s.Enemies[0], s.Allies[1].InstanceId, 2, "single", 0, Catalog, Rng(), 0);
        s = cover.State;
        var gain = Assert.Single(cover.Events, e => e.Kind == BattleEventKind.GainBlock);
        var payment = Assert.Single(cover.Events, e => e.Kind == BattleEventKind.CoverBlockSpent);
        Assert.Equal(hero.InstanceId, gain.TargetInstanceId);
        Assert.True(gain.Order < payment.Order);
        Assert.Equal(new BlockImpact(2, 2, 0), payment.BlockImpact);
        Assert.Equal(0, s.Allies[0].GetStatus("mikiri"));
        Assert.Equal(2, s.Allies[0].EffectiveBlock());
        Assert.Equal(s.Allies[1].MaxHp, s.Allies[1].CurrentHp);
        Assert.Equal(6, TurnEndProcessor.Process(s, Rng(), Catalog).Item1.Allies[1].GetStatus("mikiri"));
    }

    [Fact]
    public void Pursuit_and_normal_hits_share_rules_but_count_separately()
    {
        var s = WithGauge(Start(Sylvie, Baldo), 0);
        var hero = s.Allies[0];
        var enemy = s.Enemies[0];
        var next = Hit(s with
        {
            Allies = s.Allies.SetItem(0, hero with { Block = BlockPool.Settled(2) }),
            Enemies = [enemy with { Statuses = enemy.Statuses.Add("pursuit", 2) }],
        }, 2);
        Assert.Equal(2, next.Allies[0].EffectiveBlock());
        Assert.Equal(2, next.ComboGauge);
        Assert.Equal(2, next.Allies[0].GetStatus("strength"));
        Assert.Equal(2, next.Allies[1].GetStatus("strength"));
    }

    [Fact]
    public void Enemy_and_cpu_summon_have_their_own_gauge()
    {
        var s = Start("default");
        var enemy = s.Enemies[0];
        var hero = s.Allies[0];
        var before = s.EnemyParticipants.Single(p => p.ActorInstanceId == enemy.InstanceId);
        var (after, events) = PlayerAttackingResolver.Resolve(s with
        {
            Allies = [hero with { AttackAll = hero.AttackAll.Add(4) }],
            Enemies = [enemy with { Block = BlockPool.Settled(4) }],
        }, Rng(), Catalog);
        Assert.Equal(GuardKind.JustGuard, events.Single(e => e.Kind == BattleEventKind.DealDamage).BlockImpact!.Kind);
        Assert.Equal(before.ComboGauge + 1, after.EnemyParticipants.Single(p =>
            p.ActorInstanceId == enemy.InstanceId).ComboGauge);
        Assert.Equal(s.ComboGauge, after.ComboGauge);

        var wisp = new BattleCardInstance("pet", "summon.wisp.r1.c3.hf", false, null);
        s = BattleParticipantAccess.Replace(s, s.Participants[0] with { Hand = [wisp], Energy = 3 });
        s = BattleEngine.PlayCard(s, "player:0", 0, null, null, Rng(), Catalog).Item1;
        s = BattleCpuPlanningCoordinator.EnsureParticipants(s, Rng(), Catalog);
        var pet = s.Allies.Single(a => a.DefinitionId == "wisp");
        var participant = s.Participants.Single(p => p.ActorInstanceId == pet.InstanceId);
        s = BattleParticipantAccess.Replace(s, participant with { ComboGauge = 0 });
        var result = Hit(WithBlock(s, 2, s.Allies.IndexOf(pet)), 2);
        Assert.Equal(1, result.Participants.Single(p => p.ActorInstanceId == pet.InstanceId).ComboGauge);
        Assert.Equal(s.ComboGauge, result.ComboGauge);
    }

    [Fact]
    public void Zero_barrier_and_non_attack_damage_cannot_trigger_just_guard()
    {
        var s = WithGauge(Skill(Start(Sylvie), "ultimate"), 0);
        Assert.Equal(6, Hit(s, 0).Allies[0].GetStatus("mikiri"));
        Assert.Equal(6, Hit(WithBlock(s, 4), 3).Allies[0].GetStatus("mikiri"));
        Assert.Equal(0, Hit(s, 0).ComboGauge);
        s = WithBlock(s, 3);
        var hero = s.Allies[0];
        var barrier = Hit(s with { Allies = [hero with { Statuses = hero.Statuses.Add("barrier", 1) }] }, 4);
        Assert.Equal(hero.CurrentHp, barrier.Allies[0].CurrentHp);
        Assert.Equal(0, barrier.ComboGauge);
        Assert.Equal(6, barrier.Allies[0].GetStatus("mikiri"));
        Assert.False(barrier.Allies[0].PreserveBlockThisTurn);
        var self = EffectApplier.Apply(s, hero, new CardEffect("selfDamage", EffectScope.Self, null, 3), Rng(), Catalog);
        var reflect = PlayerAttackingResolver.Resolve(s with
        {
            Allies = [hero with { AttackAll = hero.AttackAll.Add(3) }],
            Enemies = [s.Enemies[0] with { Statuses = s.Enemies[0].Statuses.Add("reflect", 3) }],
        }, Rng(), Catalog);
        var poison = TurnStartProcessor.Process(s with
            { Allies = [hero with { Statuses = hero.Statuses.Add("poison", 3) }] }, Rng(), Catalog);
        foreach (var ((next, events), hpLoss, remainingBlock) in new[]
        {
            (self, 3, 3), (reflect, 0, 0), (poison, 3, 3),
        })
        {
            Assert.Equal(hero.CurrentHp - hpLoss, next.Allies[0].CurrentHp);
            Assert.Equal(0, next.ComboGauge);
            Assert.Equal(remainingBlock, next.Allies[0].EffectiveBlock());
            Assert.Equal(6, next.Allies[0].GetStatus("mikiri"));
            Assert.False(next.Allies[0].PreserveBlockThisTurn);
            Assert.DoesNotContain(events, e => e.BlockImpact?.Kind != null);
        }
    }

    [Theory]
    [InlineData("poison")]
    [InlineData("burn")]
    [InlineData("reflect")]
    [InlineData("selfDamage")]
    public void Other_hp_loss_does_not_award_strength(string kind)
    {
        var s = Start(Baldo);
        var hero = s.Allies[0];
        var enemy = s.Enemies[0];
        var next = kind switch
        {
            "reflect" => PlayerAttackingResolver.Resolve(s with
            {
                Allies = [hero with { AttackSingle = hero.AttackSingle.Add(3) }],
                Enemies = [enemy with { Statuses = enemy.Statuses.Add("reflect", 3) }],
            }, Rng(), Catalog).Item1,
            "selfDamage" => EffectApplier.Apply(s, hero,
                new CardEffect("selfDamage", EffectScope.Self, null, 3), Rng(), Catalog).Item1,
            _ => TurnStartProcessor.Process(s with
                { Allies = [hero with { Statuses = hero.Statuses.Add(kind, 3) }] }, Rng(), Catalog).Item1,
        };
        Assert.True(next.Allies[0].CurrentHp < hero.CurrentHp);
        Assert.Equal(0, next.Allies[0].GetStatus("strength"));
    }

    [Fact]
    public void Revived_Baldo_triggers_once_and_shares_strength_via_resonance()
    {
        var s = Start(Baldo, "default");
        var hero = s.Allies[0];
        var next = Hit(s with { Allies = s.Allies.SetItem(0, hero with
            { CurrentHp = 1, Statuses = hero.Statuses.Add("revive", 4).Add("resonance", 1) }) }, 2);
        Assert.Equal(4, next.Allies[0].CurrentHp);
        // 共鳴は本人にももう一度付与する。
        Assert.Equal(2, next.Allies[0].GetStatus("strength"));
        Assert.Equal(0, next.Allies[0].GetStatus("resonance"));
        Assert.Equal(1, next.Allies[1].GetStatus("strength"));
    }

    [Fact]
    public void Baldo_gains_strength_only_when_enemy_hits_take_hp()
    {
        var s = Start(Baldo);
        var hero = s.Allies[0] with { Block = BlockPool.Settled(3) };
        var next = Hit(s with { Allies = [hero] }, 3, 1, 2);
        Assert.Equal(2, next.Allies[0].GetStatus("strength"));
        var (other, _) = PowerTriggerProcessor.FireOnDamageReceived(
            next, hero.InstanceId, Catalog, Rng(), orderStart: 0);
        Assert.Equal(2, other.Allies[0].GetStatus("strength"));
        var barrier = hero with { Statuses = hero.Statuses.Add("barrier", 1) };
        Assert.Equal(0, Hit(s with { Allies = [barrier] }, 6).Allies[0].GetStatus("strength"));
    }

    [Fact]
    public void Baldo_regenerates_without_block_and_draws_only_with_block()
    {
        var s = Start(Baldo);
        var empty = Skill(s, "tactical");
        Assert.Equal(6, empty.ComboGauge);
        Assert.Equal(s.Hand.Length, empty.Hand.Length);
        Assert.Equal(1, empty.Allies[0].GetStatus("regeneration"));
        Assert.Throws<InvalidOperationException>(() => Skill(empty, "tactical"));
        var after = Skill(WithBlock(s, 1), "tactical");
        Assert.Equal(0, after.Allies[0].EffectiveBlock());
        Assert.Equal(1, after.Allies[0].GetStatus("regeneration"));
        Assert.Equal(s.Hand.Length + 1, after.Hand.Length);
    }

    [Theory]
    [InlineData(0, 0)]
    [InlineData(1, 1)]
    [InlineData(10, 1)]
    [InlineData(11, 2)]
    public void Baldo_converts_remaining_block_before_carry(int block, int regen)
    {
        var s = WithBlock(Start("default", Baldo), block, 1);
        var owner = s.Allies[1];
        s = s with { Allies = s.Allies.SetItem(1, owner with { Statuses = owner.Statuses.SetItem("fortify", 20) }) };
        var after = TurnEndProcessor.Process(s, Rng(), Catalog).Item1;
        Assert.Equal(0, after.Allies[1].EffectiveBlock());
        Assert.Equal(regen, after.Allies[1].GetStatus("regeneration"));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(3)]
    public void Baldo_queues_one_point_hits_at_current_strength(int count)
    {
        var s = Start(Baldo);
        var hero = s.Allies[0];
        var after = Skill(s with { Allies = [hero with { Statuses = hero.Statuses.SetItem("strength", count) }] }, "ultimate");
        Assert.Equal(0, after.ComboGauge);
        Assert.Equal(count, after.Allies[0].AttackSingle.AddCount);
        Assert.All(after.Allies[0].AttackSingle.Hits, hit =>
        {
            Assert.Equal(1, hit.Amount);
            Assert.Equal(s.Enemies[0].InstanceId, hit.TargetInstanceId);
        });
    }

    [Fact]
    public void Redirected_hp_damage_triggers_Baldo_instead_of_the_original_target()
    {
        var s = WithBlock(Start("default", Baldo), 2, 1);
        s = BattleEngine.SetTarget(s, s.Participants[1].ParticipantId, ActorSide.Ally, 0);
        var after = Hit(s, 5);
        Assert.Equal(s.Allies[0].CurrentHp, after.Allies[0].CurrentHp);
        Assert.Equal(s.Allies[1].CurrentHp - 8, after.Allies[1].CurrentHp);
        Assert.Equal(2, after.Allies[1].GetStatus("strength"));
    }
}
