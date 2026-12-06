using System.Collections.Immutable;
using System.Linq;
using System.Text.Json.Nodes;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Run;
using Xunit;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Run;

/// <summary>マップに効く物は全員で共有し、能力値の補正は選んだ本人に付く（マルチプレイ段階 1）。</summary>
public class PartyMapRulesTests
{
    /// <summary>コンパス: ？マスで宝箱が出やすくなる（+20）。</summary>
    private const string Compass = "act1_start_05";

    private static RunPartyMemberState Member(RunState run, string id) =>
        run.PartyMembers.Single(m => m.MemberId == id);

    private static RunState WithRelics(RunState run, string memberId, params string[] relics)
    {
        run = WithMember(run, memberId, m => m with { Relics = relics.ToImmutableArray() });
        // 直下はホストの写しなので、ホストを変えた時は直下も合わせる。
        return RunPartyAccess.ProjectMemberToRoot(run, "player:0");
    }

    private static double TreasureWeight(RunState run)
    {
        var config = Catalog.UnknownConfig!;
        return PassiveModifiers.ApplyUnknownWeightDeltas(config, run, Catalog)[TileKind.Treasure]
            - config.Weights[TileKind.Treasure];
    }

    /// <summary>メンバーがイベントの選択肢を選んだ、という形で効果を起こす。</summary>
    private static RunState ChooseAs(RunState run, string memberId, params EventEffect[] effects)
    {
        var asMember = RunPartyAccess.ProjectMemberToRoot(run, memberId) with
        {
            ActiveEvent = new EventInstance(
                "test_event",
                ImmutableArray.Create(new EventChoice("選ぶ", null, effects.ToImmutableArray()))),
        };
        var chosen = EventResolver.ApplyChoice(asMember, 0, Catalog, new SequentialRng(2UL));
        return RunPartyAccess.CommitRootToMember(chosen, memberId);
    }

    [Fact]
    public void Unknown_tile_weight_uses_the_strongest_member_only()
    {
        var run = AllHuman(PartyRun(Trio));
        Assert.Equal(0, TreasureWeight(run));

        // ゲスト 1 人が持っているだけでも、パーティに効く。
        Assert.Equal(20, TreasureWeight(WithRelics(run, "player:1", Compass)));
        // 2 人が 1 個ずつ → 足さない（+40 ではなく +20）。
        var both = WithRelics(WithRelics(run, "player:0", Compass), "player:1", Compass);
        Assert.Equal(20, TreasureWeight(both));
        // 1 人が 2 個 → その人の合計の +40。
        Assert.Equal(40, TreasureWeight(WithRelics(both, "player:2", Compass, Compass)));
    }

    [Fact]
    public void Solo_unknown_tile_weight_is_the_sum_of_the_relics()
    {
        var run = WithRelics(PartyRun("default"), "player:0", Compass, Compass);

        Assert.Equal(40, TreasureWeight(run));
    }

    [Fact]
    public void Reveal_map_from_any_member_reveals_for_the_party()
    {
        var run = AllHuman(PartyRun(Trio));
        Assert.False(run.UnknownRoomsRevealed);

        var after = ChooseAs(run, "player:1", new EventEffect.RevealMap());

        Assert.True(after.UnknownRoomsRevealed);
    }

    [Fact]
    public void Next_battle_effect_from_any_member_applies_to_the_shared_battle()
    {
        var run = AllHuman(PartyRun(Trio));

        var after = ChooseAs(run, "player:2",
            new EventEffect.NextBattle(new PendingBattleEffect(Attack: 2, EnemyHpPercent: 50)));

        Assert.Single(after.PendingBattleEffects);
        var plain = BattleEngine.Start(run, Encounter, new SequentialRng(7UL), Catalog).Item1;
        var state = BattleEngine.Start(after, Encounter, new SequentialRng(7UL), Catalog).Item1;
        // 全員の攻撃力が +2、敵の HP は半分（人数の補正と掛け合わせ）。
        for (int i = 0; i < Trio.Length; i++)
            Assert.Equal(plain.Allies[i].AttackPower + 2, state.Allies[i].AttackPower);
        Assert.Equal((plain.Enemies[0].MaxHp + 1) / 2, state.Enemies[0].MaxHp);
    }

    [Fact]
    public void Stat_bonus_from_an_event_stays_with_the_member_who_chose_it()
    {
        var run = AllHuman(PartyRun(Trio));

        var after = ChooseAs(run, "player:1",
            new EventEffect.ModifyStat(RunStat.Attack, 1),
            new EventEffect.ModifyStat(RunStat.Energy, 1));

        Assert.Equal(1, Member(after, "player:1").StatBonuses.Attack);
        Assert.Equal(0, Member(after, "player:0").StatBonuses.Attack);
        Assert.Equal(0, Member(after, "player:2").StatBonuses.Attack);
        Assert.Equal(0, after.StatBonuses.Attack); // 直下はホストの写し

        var plain = BattleEngine.Start(run, Encounter, new SequentialRng(7UL), Catalog).Item1;
        var state = BattleEngine.Start(after, Encounter, new SequentialRng(7UL), Catalog).Item1;
        Assert.Equal(plain.Allies[1].AttackPower + 1, state.Allies[1].AttackPower);
        Assert.Equal(plain.Allies[0].AttackPower, state.Allies[0].AttackPower);
        Assert.Equal(plain.Allies[2].AttackPower, state.Allies[2].AttackPower);
        Assert.Equal(plain.Participants[1].EnergyPerTurn + 1, state.Participants[1].EnergyPerTurn);
        Assert.Equal(plain.Participants[0].EnergyPerTurn, state.Participants[0].EnergyPerTurn);
        Assert.Equal(plain.Participants[2].EnergyPerTurn, state.Participants[2].EnergyPerTurn);
    }

    [Fact]
    public void Host_stat_bonus_survives_a_trip_through_the_members()
    {
        var run = ChooseAs(AllHuman(PartyRun(Trio)), "player:0", new EventEffect.ModifyStat(RunStat.Defense, 3));

        // ほかのメンバーを処理しても、ホストの補正はホストに残る。
        var after = PartyNodeFlow.ForEachMember(run, member => member);

        Assert.Equal(3, after.StatBonuses.Defense);
        Assert.Equal(3, Member(after, "player:0").StatBonuses.Defense);
        Assert.Equal(0, Member(after, "player:1").StatBonuses.Defense);
    }

    [Fact]
    public void V8_save_moves_the_stat_bonuses_to_the_host()
    {
        // v8 の保存: 補正は直下にだけあり、メンバーには無い。
        var run = PartyRun("default") with { StatBonuses = new RunStatBonuses(Attack: 2, Draw: 1) };
        var json = JsonNode.Parse(RunStateSerializer.Serialize(run))!.AsObject();
        json["schemaVersion"] = 8;
        foreach (var member in json["partyMembers"]!.AsArray())
            member!.AsObject().Remove("statBonuses");

        var loaded = RunStateSerializer.Deserialize(json.ToJsonString());

        Assert.Equal(9, RunState.CurrentSchemaVersion);
        Assert.Equal(RunState.CurrentSchemaVersion, loaded.SchemaVersion);
        Assert.Equal(new RunStatBonuses(Attack: 2, Draw: 1), Member(loaded, "player:0").StatBonuses);
        Assert.Equal(new RunStatBonuses(Attack: 2, Draw: 1), loaded.StatBonuses);
        // もう一度保存しても、メンバーの補正が残る。
        var again = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(loaded));
        Assert.Equal(new RunStatBonuses(Attack: 2, Draw: 1), Member(again, "player:0").StatBonuses);
    }

    [Fact]
    public void Member_stat_bonuses_round_trip_through_a_save()
    {
        var run = ChooseAs(AllHuman(PartyRun(Trio)), "player:2", new EventEffect.ModifyStat(RunStat.Draw, 1));

        var loaded = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(run));

        Assert.Equal(1, Member(loaded, "player:2").StatBonuses.Draw);
        Assert.Equal(0, Member(loaded, "player:0").StatBonuses.Draw);
    }
}
