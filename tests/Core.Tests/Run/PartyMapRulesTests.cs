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
    public void Next_battle_effect_belongs_to_the_member_who_got_it()
    {
        var run = AllHuman(PartyRun(Trio));

        var after = ChooseAs(run, "player:2",
            new EventEffect.NextBattle(new PendingBattleEffect(Attack: 2, Energy: 1, EnemyHpPercent: 50)));

        Assert.Single(Member(after, "player:2").PendingBattleEffects);
        Assert.Empty(Member(after, "player:0").PendingBattleEffects);
        Assert.Empty(Member(after, "player:1").PendingBattleEffects);
        Assert.Empty(after.PendingBattleEffects); // 直下はホストの写し

        var plain = BattleEngine.Start(run, Encounter, new SequentialRng(7UL), Catalog).Item1;
        var state = BattleEngine.Start(after, Encounter, new SequentialRng(7UL), Catalog).Item1;
        // 自分に掛かる分（攻撃力・エナジー）は、得た本人だけ。
        Assert.Equal(plain.Allies[2].AttackPower + 2, state.Allies[2].AttackPower);
        Assert.Equal(plain.Allies[0].AttackPower, state.Allies[0].AttackPower);
        Assert.Equal(plain.Allies[1].AttackPower, state.Allies[1].AttackPower);
        Assert.Equal(plain.Participants[2].EnergyPerTurn + 1, state.Participants[2].EnergyPerTurn);
        Assert.Equal(plain.Participants[0].EnergyPerTurn, state.Participants[0].EnergyPerTurn);
        // 敵に掛かる分（敵の HP）は、敵が全員で 1 つなので、誰の物でもその戦闘に効く。
        Assert.Equal((plain.Enemies[0].MaxHp + 1) / 2, state.Enemies[0].MaxHp);
    }

    [Fact]
    public void The_same_enemy_side_effect_from_several_members_applies_once()
    {
        var run = AllHuman(PartyRun(Trio));
        var weaken = new EventEffect.NextBattle(new PendingBattleEffect(
            EnemyStatuses: ImmutableDictionary<string, int>.Empty.Add("weak", 2), EnemyHpPercent: 50));
        var one = ChooseAs(run, "player:1", weaken);
        var two = ChooseAs(one, "player:2", weaken);
        // 強さが違う時は、一番強い 1 人分。
        var stronger = ChooseAs(two, "player:0", new EventEffect.NextBattle(new PendingBattleEffect(
            EnemyStatuses: ImmutableDictionary<string, int>.Empty.Add("weak", 3), EnemyHpPercent: 80)));

        var a = BattleEngine.Start(one, Encounter, new SequentialRng(7UL), Catalog).Item1;
        var b = BattleEngine.Start(two, Encounter, new SequentialRng(7UL), Catalog).Item1;
        var c = BattleEngine.Start(stronger, Encounter, new SequentialRng(7UL), Catalog).Item1;

        Assert.Equal(a.Enemies[0].MaxHp, b.Enemies[0].MaxHp);            // 50% を 2 回掛けない
        Assert.Equal(2, a.Enemies[0].GetStatus("weak"));
        Assert.Equal(2, b.Enemies[0].GetStatus("weak"));                 // 2 + 2 にしない
        Assert.Equal(a.Enemies[0].MaxHp, c.Enemies[0].MaxHp);            // 50% の方が 80% より強い
        Assert.Equal(3, c.Enemies[0].GetStatus("weak"));
    }

    [Fact]
    public void Next_battle_effects_are_used_up_per_member()
    {
        var run = ChooseAs(AllHuman(PartyRun(Trio)), "player:2",
            new EventEffect.NextBattle(new PendingBattleEffect(Attack: 2)));
        run = ChooseAs(run, "player:0",
            new EventEffect.NextBattle(new PendingBattleEffect(Battles: 2, Defense: 1)));
        var state = BattleEngine.Start(run, Encounter, new SequentialRng(7UL), Catalog).Item1 with
        {
            Phase = RoguelikeCardGame.Core.Battle.State.BattlePhase.Resolved,
            Outcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory,
        };

        var (after, _) = BattleEngine.Finalize(state, run);

        Assert.Empty(Member(after, "player:2").PendingBattleEffects);
        Assert.Equal(1, Assert.Single(Member(after, "player:0").PendingBattleEffects).Battles);
        Assert.Equal(1, Assert.Single(after.PendingBattleEffects).Battles);
    }

    [Fact]
    public void V9_save_moves_the_next_battle_effects_to_the_host()
    {
        var run = PartyRun("default") with
        {
            PendingBattleEffects = ImmutableArray.Create(new PendingBattleEffect(Attack: 3)),
        };
        var json = JsonNode.Parse(RunStateSerializer.Serialize(run))!.AsObject();
        json["schemaVersion"] = 9;
        foreach (var member in json["partyMembers"]!.AsArray())
            member!.AsObject().Remove("pendingBattleEffects");

        var loaded = RunStateSerializer.Deserialize(json.ToJsonString());

        Assert.Equal(10, RunState.CurrentSchemaVersion);
        Assert.Equal(3, Assert.Single(Member(loaded, "player:0").PendingBattleEffects).Attack);
        Assert.Equal(3, Assert.Single(loaded.PendingBattleEffects).Attack);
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
