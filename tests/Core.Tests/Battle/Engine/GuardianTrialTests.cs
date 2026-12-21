using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Random;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class GuardianTrialTests
{
    private const string Sylvie = "guardian_sylvie", Baldo = "guardian_baldo";
    private static IRng Rng() => new SequentialRng(7);
    private static BattleState Start(params string[] ids) =>
        BattleEngine.Start(AllHuman(PartyRun(ids)), Encounter, Rng(), Catalog).Item1 with { ComboGauge = 10 };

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

    [Fact]
    public void Sylvie_refills_each_hit_and_spends_temporary_block_first()
    {
        var s = Start(Sylvie);
        var hero = s.Allies[0] with { Block = BlockPool.Settled(5) };
        s = Hit(s with { Allies = [hero] }, 5, 2, 2);
        Assert.Equal(8, s.Allies[0].EffectiveBlock());
        hero = s.Allies[0] with { Statuses = hero.Statuses.Add("fortify", 2).Add("steadfast", 1) };
        Assert.Equal(0, GuardianTurnEndRules.ApplyBlockCarry(hero).EffectiveBlock());
        s = Hit(s with { Allies = [hero with { Block = hero.Block.Add(6) }] }, 3);
        Assert.Equal(15, s.Allies[0].EffectiveBlock());
        Assert.Equal(4, GuardianTurnEndRules.ApplyBlockCarry(s.Allies[0]).EffectiveBlock());
    }

    [Fact]
    public void All_hit_refills_only_after_all_payments_even_for_a_second_participant()
    {
        var s = Start("default", Sylvie);
        var guard = s.Allies.Single(a => a.CharacterId == Sylvie) with { Block = BlockPool.Settled(3) };
        var first = s.Allies.Single(a => a.CharacterId == "default");
        var result = Hit(s with { Allies = [first, guard] }, 3);
        Assert.Equal(first.CurrentHp, result.Allies[0].CurrentHp);
        Assert.Equal(guard.CurrentHp - 3, result.Allies[1].CurrentHp);
        Assert.Equal(4, result.Allies[1].EffectiveBlock());
        Assert.Equal(8, Hit(s with { Allies = [first, guard with { Block = BlockPool.Settled(10) }] }, 3)
            .Allies[1].EffectiveBlock());
    }

    [Fact]
    public void Moon_parry_survives_until_enemy_actions_and_cannot_be_extended()
    {
        var s = Skill(Skill(Start(Sylvie), "tactical"), "ultimate");
        var hero = s.Allies[0];
        Assert.Equal(3, s.ComboGauge);
        Assert.Equal(2, hero.EffectiveBlock());
        Assert.Equal(10, hero.AttackSingle.Sum);
        var (next, _) = BattleEngine.EndTurn(Plan(s, 16, 4, 5), Rng(), Catalog);
        Assert.Equal(hero.CurrentHp - 1, next.Allies[0].CurrentHp);
        Assert.Equal(0, GuardianTurnEndRules.ApplyBlockCarry(hero).NextAttackBlockLimit);
    }

    [Fact]
    public void Moon_parry_ignores_zero_and_adds_exact_shortfall_once()
    {
        var s = Skill(Start(Sylvie), "ultimate");
        var hero = s.Allies[0] with { Phase = ActorPhase.Motion };
        s = Hit(s with { Allies = [hero] }, 0, 14);
        Assert.Equal(2, s.Allies[0].EffectiveBlock());
        Assert.Equal(0, s.Allies[0].NextAttackBlockLimit);
        Assert.Equal(hero.CurrentHp - 1, Hit(s with { Allies = [hero] }, 15).Allies[0].CurrentHp);
        var blocked = Hit(s with { Allies = [hero with { Block = BlockPool.Settled(2) }] }, 1);
        Assert.Equal(0, blocked.Allies[0].NextAttackBlockLimit);
        Assert.Equal(3, blocked.Allies[0].EffectiveBlock());
    }

    [Fact]
    public void Cover_does_not_consume_the_mark_and_afterglow_and_resonance_do_not_copy_it()
    {
        var s = Start(Sylvie, "default");
        var hero = s.Allies[0];
        var statuses = hero.Statuses.Add("resonance", 1).Add("afterglow", 1);
        s = Skill(s with { Allies = s.Allies.SetItem(0, hero with
            { Statuses = statuses, Block = BlockPool.Settled(1) }) }, "ultimate");
        var result = GuardianCombatRules.ApplyEnemyAttack(s, s.Enemies[0], s.Allies[1].InstanceId, 2, "single", 0);
        Assert.Equal(1, result.UpdatedTarget.MaxHp - result.UpdatedTarget.CurrentHp);
        var guard = result.State.Allies[0];
        Assert.Equal(14, guard.NextAttackBlockLimit);
        Assert.Equal(1, guard.GetStatus("resonance"));
        Assert.Equal(0, result.State.Allies[1].NextAttackBlockLimit);
        Assert.Equal(0, TurnEndProcessor.Process(result.State, Rng(), Catalog).Item1.Allies[0].NextAttackBlockLimit);
    }

    [Fact]
    public void Pursuit_and_normal_hits_share_rules_but_count_separately()
    {
        var s = Start(Sylvie, Baldo);
        var hero = s.Allies[0];
        var enemy = s.Enemies[0];
        var next = Hit(s with
        {
            Allies = s.Allies.SetItem(0, hero with { Block = BlockPool.Settled(2), Phase = ActorPhase.Calm,
                Statuses = hero.Statuses.Add("dexterity", 2) }),
            Enemies = [enemy with { Statuses = enemy.Statuses.Add("pursuit", 2) }],
        }, 4);
        Assert.Equal(14, next.Allies[0].EffectiveBlock());
        Assert.Equal(2, next.Allies[1].GetStatus("strength"));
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
    public void Baldo_must_pay_block_and_uses_missing_hp_before_heal()
    {
        var s = Start(Baldo);
        Assert.Throws<InvalidOperationException>(() => Skill(s, "tactical"));
        Assert.DoesNotContain(CpuCardPlayPolicy.UsableSkills(s, Baldo, s.Allies[0], Catalog), skill => skill.Id == "tactical");
        var hero = s.Allies[0] with { Block = BlockPool.Settled(1), CurrentHp = s.Allies[0].MaxHp - 11 };
        var after = Skill(s with { Allies = [hero] }, "tactical");
        Assert.Equal(0, after.Allies[0].EffectiveBlock());
        Assert.Equal(2, after.Allies[0].GetStatus("regeneration"));
        Assert.Equal(s.Hand.Length + 1, after.Hand.Length);
        var final = Skill(after, "ultimate");
        Assert.Equal(1, final.ComboGauge);
        Assert.Equal(7, final.Allies[0].AttackSingle.Sum);
        Assert.Equal(hero.CurrentHp + 8, final.Allies[0].CurrentHp);
    }
}
