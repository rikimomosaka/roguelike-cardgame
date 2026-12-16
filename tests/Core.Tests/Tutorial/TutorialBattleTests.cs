using System;
using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Tutorial;
using Xunit;
using Xunit.Abstractions;

namespace RoguelikeCardGame.Core.Tests.Tutorial;

/// <summary>
/// バトルのチュートリアルを台本（docs/proposed-tutorial-script.md §5・§6）どおりに最後まで進め、
/// 手札・敵の行動・数値が台本の前提と合っていることを確かめる。
/// </summary>
public sealed class TutorialBattleTests
{
    private static readonly DataCatalog Catalog = EmbeddedDataLoader.LoadCatalog();
    private readonly ITestOutputHelper _output;

    public TutorialBattleTests(ITestOutputHelper output) => _output = output;

    private const string Jab = "universal_common_jab";
    private const string Attack = "universal_basic_attack";
    private const string Heavy = "universal_common_heavy_strike";
    private const string Defense = "universal_basic_defense";
    private const string Deterrence = "universal_rare_deterrence";
    private const string Breakthrough = "universal_epic_breakthrough";
    private const string Response = "universal_common_immediate_response";
    private const string Brace = "universal_common_brace";

    [Fact]
    public void Tutorial_battle_follows_the_script_to_victory()
    {
        var rng = new SystemRng(7);
        var run = TutorialBattle.CreateRun(Catalog, new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero));
        var (state, _) = BattleEngine.Start(run, TutorialBattle.EncounterId, rng, Catalog, out _, TutorialBattle.StartOptions);

        // ---- 1 ターン目 ----
        Assert.Equal(new[] { Jab, Attack, Heavy, Defense, Defense }, HandIds(state));
        Assert.Equal(new[] { "enemy_common_attack", "enemy_common_defend" }, PlannedCards(state));
        Log("T1 start", state);
        state = Play(state, rng, Jab);
        state = Play(state, rng, Attack);
        state = Play(state, rng, Heavy);
        Assert.Equal(3, state.MaxComboThisTurn);
        state = Play(state, rng, Defense);
        state = Play(state, rng, Defense);
        Assert.Equal(0, state.Energy);
        Log("T1 before READY", state);
        (state, _) = BattleEngine.EndTurn(state, rng, Catalog);

        // ---- 2 ターン目 ----
        Log("T2 start", state);
        Assert.Equal(2, state.Turn);
        Assert.Equal(80, Hero(state).CurrentHp); // 6 ダメージを 8 ブロックで全部防いだ。
        Assert.Equal(new[] { Deterrence, Breakthrough, Attack, Defense, Brace }, HandIds(state));
        Assert.Equal(new[] { "enemy_hobgoblin_rush", "enemy_common_attack" }, PlannedCards(state));
        Assert.True(state.ComboGauge >= 3, $"戦技にはゲージ 3 が要る（今 {state.ComboGauge}）");
        var (afterTactical, tacticalEvents) = BattleEngine.UseCharacterSkill(state, BattleEngine.TacticalSkillId, Catalog, rng);
        _output.WriteLine("tactical events: " + string.Join(", ", tacticalEvents.Select(e => e.Kind + ":" + e.Note)));
        _output.WriteLine("hand: " + string.Join(", ", HandIds(afterTactical)) + " / draw: " + string.Join(", ", afterTactical.DrawPile.Select(c => c.CardDefinitionId)));
        state = afterTactical;
        Assert.Contains(Response, HandIds(state));
        Log("T2 after tactical", state);
        state = Play(state, rng, Deterrence);
        Log("T2 after deterrence", state);
        state = Play(state, rng, Breakthrough);
        state = Play(state, rng, Response);
        state = Play(state, rng, Attack);
        Assert.Equal(4, state.MaxComboThisTurn);
        state = Play(state, rng, Defense);
        state = Play(state, rng, Brace);
        // 即応 2 + 防御の基本 4 + 身構え 3 = 9 ブロック（台本 2-14）。
        Assert.Equal(9, Hero(state).Block.Sum);
        Log("T2 before READY", state);
        (state, _) = BattleEngine.EndTurn(state, rng, Catalog);

        // ---- 3 ターン目 ----
        Log("T3 start", state);
        Assert.Equal(3, state.Turn);
        // 14 ダメージを 9 ブロックで受けて 5 ダメージ（台本 2-15）。ポーションで元に戻す（台本 3-0b）。
        Assert.Equal(75, Hero(state).CurrentHp);
        Assert.Equal(TutorialBattle.PotionId, state.Backpack.Items[0].DefinitionId);
        (state, _) = BattleEngine.UsePotion(state, 1, null, 0, rng, Catalog);
        Assert.Equal(80, Hero(state).CurrentHp);
        Assert.Empty(state.Backpack.Items);
        Assert.Equal(new[] { Jab, Attack, Heavy, Defense, Brace }, HandIds(state));
        Assert.True(state.ComboGauge >= 5, $"奥義にはゲージ 5 が要る（今 {state.ComboGauge}）");
        (state, _) = BattleEngine.UseCharacterSkill(state, BattleEngine.UltimateSkillId, Catalog, rng);
        Log("T3 after ultimate", state);
        // 奥義だけ・奥義＋小突き＋攻撃の基本では倒しきれない（最後のターンの 3 枚に意味がある）。
        Assert.NotEqual(BattleOutcome.Victory, BattleEngine.EndTurn(state, new SystemRng(7), Catalog).Item1.Outcome);
        state = Play(state, rng, Jab);
        state = Play(state, rng, Attack);
        var withoutHeavy = BattleEngine.EndTurn(state, new SystemRng(7), Catalog).Item1;
        Log("T3 if READY without heavy", withoutHeavy);
        Assert.NotEqual(BattleOutcome.Victory, withoutHeavy.Outcome);
        state = Play(state, rng, Heavy);
        Log("T3 before READY", state);
        (state, _) = BattleEngine.EndTurn(state, rng, Catalog);

        Log("end", state);
        Assert.Equal(BattleOutcome.Victory, state.Outcome);
    }

    private static string[] HandIds(BattleState state) =>
        state.Hand.Select(card => card.CardDefinitionId).ToArray();

    private static CombatActor Hero(BattleState state) => state.Allies[0];

    private static string[] PlannedCards(BattleState state) =>
        state.Enemies[0].PlannedEffects.Select(effect => effect.Source.DefinitionId ?? "?").Distinct().ToArray();

    private static BattleState Play(BattleState state, IRng rng, string cardId)
    {
        int index = state.Hand.ToList().FindIndex(card => card.CardDefinitionId == cardId);
        Assert.True(index >= 0, $"手札に {cardId} がない: {string.Join(", ", state.Hand.Select(c => c.CardDefinitionId))}");
        var (next, _) = BattleEngine.PlayCard(state, index, 0, null, rng, Catalog);
        return next;
    }

    private void Log(string label, BattleState state)
    {
        var hero = Hero(state);
        var enemy = state.Enemies[0];
        _output.WriteLine(
            $"{label}: turn={state.Turn} energy={state.Energy} gauge={state.ComboGauge} maxCombo={state.MaxComboThisTurn} " +
            $"hero hp={hero.CurrentHp} block={hero.Block.Sum} str={hero.GetStatus("strength")} | " +
            $"enemy hp={enemy.CurrentHp} block={enemy.Block.Sum} weak={enemy.GetStatus("weak")} vuln={enemy.GetStatus("vulnerable")} " +
            $"planned=[{string.Join(", ", enemy.PlannedEffects.Select(e => $"{e.Source.DefinitionId}:{e.Effect.Action}{e.Effect.Amount}"))}]");
    }
}
