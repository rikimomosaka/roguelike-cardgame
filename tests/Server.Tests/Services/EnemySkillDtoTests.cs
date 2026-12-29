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
