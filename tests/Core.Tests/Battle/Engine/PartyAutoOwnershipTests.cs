using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using BattleOutcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome;
using static RoguelikeCardGame.Core.Tests.Battle.Engine.BattlePartyStartTests;

namespace RoguelikeCardGame.Core.Tests.Battle.Engine;

public class PartyAutoOwnershipTests
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Guest_contingency_keeps_the_owners_piles_and_trait(bool pause)
    {
        const string id = "tactician_basic_flank_shot";
        var rng = new SequentialRng(7UL);
        var state = BattleEngine.Start(AllHuman(PartyRun("default", "tactician_yuno")), Encounter, rng, Catalog).Item1;
        var owner = state.Participants[1];
        var card = new BattleCardInstance("ambush", id, false, null);
        var definition = Catalog.Cards[id];
        var data = pause ? Catalog with
        {
            Cards = Catalog.Cards.ToImmutableDictionary().SetItem(id, definition with
            {
                Effects = [new CardEffect("discard", EffectScope.Self, null, 1, Pile: "hand", Select: "choose"), .. definition.Effects],
            }),
        } : Catalog;
        state = BattleParticipantAccess.Replace(state, owner with
        {
            ExhaustPile = [card],
            ArmedContingencies = [new(card.InstanceId, owner.ActorInstanceId,
                new ContingencyTriggerDefinition(ContingencyTriggerTiming.BeforeEnemyAttack), 1)],
        });

        var fired = ContingencyResolutionEngine.ResolveBeforeEnemyAttack(state, rng, data);
        Assert.Equal(pause, fired.PausedForChoice);
        var after = pause
            ? BattleEngine.ResolveCardChoice(fired.State, owner.ParticipantId, [owner.Hand[0].InstanceId], rng, data).Item1
            : fired.State;
        var guest = after.Participants[1];
        Assert.Equal(owner.CharacterId, guest.CharacterId);
        Assert.Equal(state.Hand, after.Hand);
        Assert.Equal(owner.DrawPile, guest.DrawPile);
        Assert.Equal(owner.Hand.Length - (pause ? 1 : 0), guest.Hand.Length);
        Assert.Empty(guest.ArmedContingencies);
        Assert.Empty(guest.ExhaustPile);
        Assert.Null(guest.PendingCardPlay);
        Assert.Contains(card, guest.DiscardPile);
        Assert.Single(guest.CharacterTraitUsesThisTurn);
        Assert.True(after.Enemies[0].CurrentHp < state.Enemies[0].CurrentHp);
    }

    [Theory]
    [InlineData("default", "guardian_mireille")]
    [InlineData("guardian_mireille", "default")]
    public void Four_humans_keep_their_character_and_deck_after_auto(string first, string second)
    {
        string[] ids = [first, second, "tactician_yuno", "enhancer_lyra"];
        var run = AllHuman(PartyRun(ids));
        var rng = new SequentialRng(7UL);
        var state = BattleEngine.Start(run, Encounter, rng, Catalog).Item1;
        var start = state.Turn;
        for (int i = 0; i < 16 && state.Outcome == BattleOutcome.Pending; i++)
        {
            var next = state.Participants.First(p => !p.IsReady &&
                state.Allies.Any(a => a.InstanceId == p.ActorInstanceId && a.IsAlive));
            state = BattleEngine.AutoPlayTurn(state, next.ParticipantId, rng, Catalog).State;
            Assert.Equal(ids, state.Allies.Select(a => a.CharacterId));
            Assert.Equal(ids, state.Participants.Select(p => p.CharacterId));
            foreach (var p in state.Participants.Skip(1))
            {
                Assert.DoesNotContain(p.Hand.Concat(p.DrawPile).Concat(p.DiscardPile).Concat(p.ExhaustPile),
                    c => c.InstanceId.StartsWith("card_inst_") && !c.InstanceId.StartsWith($"card_inst_p{p.OwnerPlayerSlot}_"));
            }
        }
        Assert.True(state.Turn > start);

        // 戦闘を勝利で閉じ、ランに戻したデッキも保存・復元後に本人のまま。
        var (finished, _) = BattleEngine.Finalize(
            state with { Phase = BattlePhase.Resolved, Outcome = BattleOutcome.Victory }, run);
        var reloaded = RunStateSerializer.Deserialize(RunStateSerializer.Serialize(finished));
        Assert.Equal(ids, reloaded.PartyMembers.Select(m => m.CharacterId));
        foreach (var member in run.PartyMembers)
            Assert.Equal<CardInstance>(member.Deck, reloaded.PartyMembers[member.SlotIndex].Deck);
    }
}
