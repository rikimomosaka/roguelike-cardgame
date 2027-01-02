using System.Collections.Immutable;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Controllers;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Tests.Services;

public class EnemySkillDtoTests
{
    private static readonly DataCatalog Data = EmbeddedDataLoader.LoadCatalog();
    private const string Id = "briar_dancer";

    private static BattleState Start(DataCatalog data, string encounter)
    {
        var run = RunState.NewSoloRun(data, 42, 0, ImmutableDictionary<int, TileKind>.Empty,
            [], [], [], [], DateTimeOffset.UnixEpoch);
        return BattleEngine.Start(run, encounter, new SystemRng(42), data).Item1;
    }

    private static JsonElement CatalogEnemy(DataCatalog data, string id)
    {
        var result = Assert.IsType<OkObjectResult>(new CatalogController(data).GetEnemies());
        return JsonSerializer.SerializeToElement(result.Value, JsonSerializerOptions.Web).GetProperty(id);
    }

    [Fact]
    public void Tape_has_the_same_target_in_battle_and_catalog()
    {
        var state = Start(Data, "enc_city_boss_3");
        var owner = BattleParticipantAccess.GetPrimary(state);
        var bag = Core.BackpackState.Empty.Receive(Data.Potions["insulating_tape"], Core.Receipt.Reward)
            .Move(1, new(0, 0)).Close([]);
        state = BattleParticipantAccess.Replace(state, owner with { Backpack = bag });
        var dto = BattleStateDtoMapper.ToDto(state, Data);
        Assert.Equal("Either", dto.Participants![0].Backpack.Targets![1]);
        var result = Assert.IsType<OkObjectResult>(new CatalogController(Data).GetPotions());
        var catalog = JsonSerializer.SerializeToElement(result.Value, JsonSerializerOptions.Web);
        Assert.Equal("Either", catalog.GetProperty("insulating_tape").GetProperty("targetSide").GetString());
    }

    [Fact]
    public void City_contract_separates_charge_and_exposes_field_and_shared_skills()
    {
        var dto = BattleStateDtoMapper.ToDto(Start(Data, "enc_city_boss_3"), Data);
        Assert.Equal("thunderstorm", dto.FieldId);
        Assert.Equal("kyoshoku-boss", dto.BackgroundId);
        var enemy = Assert.Single(dto.Enemies);
        Assert.True(enemy.UsesCharge);
        Assert.True(enemy.Charge > 0);
        Assert.InRange(enemy.InscribedThisTurn, 1, 2); // 始動1、初手に発電があればさらに1
        Assert.DoesNotContain("charge", enemy.Statuses.Keys);
        Assert.True(enemy.UltimateSkill!.Effects[0].DrainAll);
        Assert.Equal("全能放電", enemy.UltimateSkill.Name);
        Assert.Equal("放電X(Xは自身の帯電):敵全体に(X×自身のA)ダメージ。\n自身に[S:strength][N:2]を付与。", enemy.UltimateSkill.Description);
        Assert.Equal("ターン開始時、全体に帯電+1。ターン終了時、全体にXダメージ(Xはそれぞれの帯電の数)。", dto.FieldDescription);
        Assert.Equal(Enumerable.Range(0, dto.ChargeEvents!.Count), dto.ChargeEvents.Select(e => e.Sequence));
        var light = BattleStateDtoMapper.ToDto(Start(Data, "enc_city_boss_1"), Data);
        Assert.Equal("奇数ターンの開始時、HPが最も多い敵全てに標的+1。偶数ターンの開始時、HPが最も多い味方全てに標的+1。", light.FieldDescription);
        Assert.Equal("ally", light.NextLightSide);
        Assert.Equal(light.Allies[0].InstanceId, Assert.Single(light.NextLightTargets!));
        Assert.Equal(2, light.Enemies[0].UltimateSkill!.Effects[0].Repeat);
        var result = Assert.IsType<OkObjectResult>(new CatalogController(Data).GetSummonCards());
        var sources = JsonSerializer.SerializeToElement(result.Value, JsonSerializerOptions.Web).GetProperty("sources");
        Assert.All(sources.EnumerateObject(), s => Assert.False(s.Value.TryGetProperty("allyDifference", out _)));
        Assert.False(CatalogEnemy(Data, "kyoshoku_c13").TryGetProperty("allyDifference", out _));
    }

    [Fact]
    public void Conductor_has_the_same_departure_on_both_sides()
    {
        var state = Start(Data, "enc_city_late_3");
        var enemy = state.Enemies.Single(a => a.DefinitionId == "kyoshoku_c11");
        var copy = enemy with { Side = ActorSide.Ally, InstanceId = "ally-c11", SlotIndex = 1, PlannedEffects = [] };
        var dto = BattleStateDtoMapper.ToDto(state with { Allies = state.Allies.Add(copy) }, Data);
        var original = dto.Enemies.Single(a => a.InstanceId == enemy.InstanceId).TacticalSkill!;
        var summoned = dto.Allies.Single(a => a.InstanceId == copy.InstanceId).TacticalSkill!;
        Assert.Equal("発車", summoned.Name);
        Assert.Equal(original.Description, summoned.Description);
        Assert.Equal(1, summoned.Effects.Last().Amount);
    }

    [Fact]
    public void EnemySkill_party_save_keeps_encounter_and_both_views_share_the_live_plan()
    {
        var run = RunState.NewPartyRun(Data, ["default", "striker_shion"], 42, 0,
            ImmutableDictionary<int, TileKind>.Empty, [], [], [], [], DateTimeOffset.UnixEpoch) with
        {
            ActiveBattle = new("enc_b_act3_boss", [new("act3_boss", 480, 480, "")],
                Core.Battle.BattleOutcome.Pending),
        };
        // v12 のラン保存は遭遇まで。敵の定義や技をセーブへ複製しない。
        var json = RunStateSerializer.Serialize(run);
        Assert.DoesNotContain("ultimateSkill", json);
        var restored = RunStateSerializer.Deserialize(json);
        var rng = new SystemRng(42);
        var (state, _) = BattleEngine.Start(restored, restored.ActiveBattle!.EncounterId, rng, Data);
        var store = new BattleSessionStore();
        store.Set("party", new BattleSession(state, rng));
        Assert.True(store.TryGet("party", out var session));
        var dto = BattleStateDtoMapper.ToDto(session.State, Data);
        Assert.Equal(2, dto.Participants!.Count);
        foreach (var participant in dto.Participants)
        {
            var memberView = new BattleIntentView(participant.ParticipantId, InRoom: true).Select(dto);
            var boss = Assert.Single(memberView.Enemies);
            Assert.Equal(state.EnemyParticipants[0].ComboGauge, boss.Gauge);
            Assert.Equal(10, boss.UltimateSkill!.NextTurn);
            Assert.Equal(9, boss.UltimateSkill.TurnsRemaining);
            Assert.False(boss.UltimateSkill.Planned);
            Assert.NotNull(boss.Intent);
        }
    }

    [Fact]
    public void EnemySkill_final_boss_warns_before_turn_ten_and_resolves_nine_all_hits()
    {
        var state = Start(Data, "enc_b_act3_boss");
        var rng = new SystemRng(91);
        state = state with { Allies = [state.Allies[0] with { CurrentHp = 20000, MaxHp = 20000 }] };
        var entry = CatalogEnemy(Data, "act3_boss").GetProperty("ultimateSkill");
        Assert.Equal(10, entry.GetProperty("firstTurn").GetInt32());
        Assert.Contains("999", entry.GetProperty("description").GetString());
        Assert.Contains("[N:9]", entry.GetProperty("description").GetString());
        Assert.Equal("10ターンに1度だけ使用可能。", entry.GetProperty("triggerText").GetString());
        for (int turn = 1; turn <= 10; turn++)
        {
            var enemy = Assert.Single(BattleStateDtoMapper.ToDto(state, Data).Enemies);
            var skill = enemy.UltimateSkill!;
            Assert.Equal(turn, state.Turn);
            Assert.Equal(10, skill.NextTurn);
            Assert.Equal(10 - turn, skill.TurnsRemaining);
            Assert.Equal(turn == 10, skill.Planned);
            Assert.Equal(turn == 10, skill.Ready);
            Assert.Equal(9, skill.Effects.Count);
            Assert.All(skill.Effects, e => { Assert.Equal("all", e.Scope); Assert.Equal(999, e.Amount); });
            if (turn == 10)
            {
                Assert.True(enemy.Intent!.AttackAllHits >= 9);
                Assert.True(enemy.Intent.AttackAll >= 999 * 9);
            }
            var (next, events) = BattleEngine.EndTurn(state, rng, Data);
            var hits = events.Where(e => e.Kind == Core.Battle.Events.BattleEventKind.DealDamage
                && e.Source?.DefinitionId == "ultimate").ToArray();
            Assert.Equal(turn == 10 ? 9 : 0, hits.Length);
            if (turn == 10)
            {
                Assert.All(hits, e => Assert.Equal(999, e.Amount));
                var used = Assert.Single(events, e => e.SkillName == "終焉の九刻");
                Assert.Equal("終焉の九刻", BattleStateDtoMapper.ToEventDto(used).SkillName);
            }
            state = next;
        }
        Assert.Equal(20, BattleStateDtoMapper.ToDto(state, Data).Enemies[0].UltimateSkill!.NextTurn);
    }

    [Fact]
    public void EnemySkill_battle_and_catalog_distinguish_spent_planned_and_ready()
    {
        var enemies = Data.Enemies.ToDictionary();
        enemies[Id] = enemies[Id] with
        {
            TacticalSkill = new("返り棘", [new CardEffect("block", EffectScope.Self, null, 3)], GaugeCost: 1),
            UltimateSkill = new("棘の雨", [new CardEffect("attack", EffectScope.All, EffectSide.Enemy, 5)],
                PeriodTurns: 3, FirstTurn: 1)
        };
        var data = Data with { Enemies = enemies };
        var state = Start(data, "enc_w_nest");
        var dto = BattleStateDtoMapper.ToDto(state, data);
        var enemy = dto.Enemies[0];
        Assert.Equal(0, enemy.Gauge);
        Assert.Equal(10, enemy.GaugeMax);
        Assert.True(enemy.TacticalSkill!.Planned);
        Assert.False(enemy.TacticalSkill.Ready);
        Assert.Equal(1, enemy.TacticalSkill.GaugeCost);
        Assert.Null(enemy.TacticalSkill.NextTurn);
        Assert.Equal("gauge", enemy.TacticalSkill.TriggerKind);
        Assert.Equal("turnCycle", enemy.UltimateSkill!.TriggerKind);
        Assert.True(enemy.UltimateSkill.Planned);
        Assert.True(enemy.UltimateSkill.Ready);
        Assert.Equal(1, enemy.UltimateSkill.NextTurn);
        Assert.Equal(0, enemy.UltimateSkill.TurnsRemaining);
        Assert.Null(enemy.UltimateSkill.GaugeCost);
        Assert.Null(dto.Enemies[1].TacticalSkill);
        Assert.Null(dto.Allies[0].UltimateSkill);
        Assert.Null(dto.Allies[0].Gauge);
        var ally = Assert.Single(dto.Participants!);
        Assert.Equal(state.DrawPile.Length, ally.DrawPile.Count);
        Assert.Equal(state.DiscardPile.Length, ally.DiscardPile.Count);
        Assert.Equal(state.ComboGauge, ally.ComboGauge);
        var later = state with
        {
            Turn = 2,
            Enemies = [state.Enemies[0] with { PlannedEffects = [] }],
            EnemyParticipants = [state.EnemyParticipants[0] with { ComboGauge = 2 }],
        };
        var next = BattleStateDtoMapper.ToDto(later, data).Enemies[0];
        Assert.True(next.TacticalSkill!.Ready);
        Assert.False(next.TacticalSkill.Planned);
        Assert.Equal(4, next.UltimateSkill!.NextTurn);
        Assert.Equal(2, next.UltimateSkill.TurnsRemaining);
        Assert.False(next.UltimateSkill.Ready);
        var catalog = CatalogEnemy(data, Id);
        var tactical = catalog.GetProperty("tacticalSkill");
        Assert.Equal("返り棘", tactical.GetProperty("name").GetString());
        Assert.Equal("ゲージ1で使用", tactical.GetProperty("triggerText").GetString());
        Assert.Contains("ブロック", tactical.GetProperty("description").GetString());
        Assert.Equal(3, catalog.GetProperty("ultimateSkill").GetProperty("periodTurns").GetInt32());
        Assert.Equal(JsonValueKind.Null, CatalogEnemy(data, "moon_dormouse").GetProperty("ultimateSkill").ValueKind);
    }
}
