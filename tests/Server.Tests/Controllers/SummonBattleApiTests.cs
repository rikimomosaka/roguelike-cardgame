using System;
using System.Collections.Immutable;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Tests.Fixtures;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>サモンカードを戦闘の API で使う: 呼んだユニットは、呼んだターンから行動する（2026-12-24〜）。</summary>
public sealed class SummonBattleApiTests : IClassFixture<TempDataFactory>
{
    private const string Battle = "/api/v1/runs/current/battle";
    private const string Hero = "player:0";
    private const string Worm = "summon.jaw_worm.r1.c1.hf";
    /// <summary>呼んだユニットが 1 枚引く。前は、AUTO のターンが終わらなかった。</summary>
    private const string DrawingWorm = "summon.jaw_worm.r2.c1.hf.own_draw_1";

    private readonly TempDataFactory _factory;
    public SummonBattleApiTests(TempDataFactory factory) => _factory = factory;

    /// <summary>デッキが全部そのサモンカードの戦闘を、始めた所まで進める。</summary>
    private async Task<(HttpClient Client, BattleStateDto State)> StartAsync(string accountId, string cardId)
    {
        var (client, _) = await BattleControllerFixtures.SetupRunWithActiveBattleAsync(_factory, accountId);
        var saves = _factory.Services.GetRequiredService<ISaveRepository>();
        var run = (await saves.TryLoadAsync(accountId, CancellationToken.None))!;
        await saves.SaveAsync(accountId,
            run with { Deck = run.Deck.Select(card => card with { Id = cardId }).ToImmutableArray() }, CancellationToken.None);
        return (client, (await PostAsync(client, "start", null)).State);
    }

    private static async Task<BattleActionResponseDto> PostAsync(HttpClient client, string action, object? body)
    {
        var res = await client.PostAsJsonAsync($"{Battle}/{action}", body ?? new { });
        Assert.True(res.IsSuccessStatusCode, await res.Content.ReadAsStringAsync());
        return (await res.Content.ReadFromJsonAsync<BattleActionResponseDto>())!;
    }

    private static Task<BattleActionResponseDto> SummonAsync(HttpClient client, BattleStateDto state, string commandId) =>
        PostAsync(client, "play-card", new PlayCardRequestDto(
            0, null, null, Hero, CardInstanceId: state.Hand[0].InstanceId, CommandId: commandId));

    private static BattleParticipantDto UnitOf(BattleStateDto state) =>
        Assert.Single(state.Participants!, participant => participant.ParticipantId != Hero && participant.ControllerKind == "Cpu");

    private static async Task<BattleReplayEntryDto[]> ActionsOfAsync(HttpClient client, BattleParticipantDto unit) =>
        (await client.GetFromJsonAsync<BattleReplayDto>($"{Battle}/replay?afterSequence=0"))!
            .Entries.Where(entry => entry.ActorInstanceId == unit.ActorInstanceId && entry.Card is not null).ToArray();

    [Fact]
    public async Task A_summoned_unit_acts_within_the_command_that_summoned_it()
    {
        var (client, state) = await StartAsync("summon-battle-1", Worm);

        var after = (await SummonAsync(client, state, "call-1")).State;

        var unit = UnitOf(after);
        Assert.True(unit.IsReady);
        Assert.Equal(state.Turn, after.Turn);
        var acted = await ActionsOfAsync(client, unit);
        Assert.NotEmpty(acted);
        // 主人公は、まだ自分の番のまま。取り直しても（開き直しても）同じ。
        var again = (await client.GetFromJsonAsync<BattleStateDto>(Battle))!;
        Assert.False(again.Participants!.Single(participant => participant.ParticipantId == Hero).IsReady);
        Assert.True(UnitOf(again).IsReady);
        Assert.Equal(UnitOf(after).Hand.Count, UnitOf(again).Hand.Count);
    }

    [Fact]
    public async Task Sending_the_same_command_again_neither_summons_nor_acts_twice()
    {
        var (client, state) = await StartAsync("summon-battle-2", Worm);
        var first = (await SummonAsync(client, state, "call-twice")).State;
        var acted = await ActionsOfAsync(client, UnitOf(first));

        var second = await client.PostAsJsonAsync($"{Battle}/play-card", new PlayCardRequestDto(
            0, null, null, Hero, CardInstanceId: state.Hand[0].InstanceId, CommandId: "call-twice"));

        // 受け付けたことにして同じ状態を返すか、断るか。どちらでも、もう 1 体は出ない。
        Assert.True((int)second.StatusCode < 500, await second.Content.ReadAsStringAsync());
        var now = (await client.GetFromJsonAsync<BattleStateDto>(Battle))!;
        Assert.Equal(first.Allies.Count, now.Allies.Count);
        Assert.Equal(first.Hand.Count, now.Hand.Count);
        Assert.Equal(acted.Length, (await ActionsOfAsync(client, UnitOf(now))).Length);
    }

    [Fact]
    public async Task Ready_after_summoning_resolves_the_turn_with_the_unit()
    {
        var (client, state) = await StartAsync("summon-battle-3", Worm);
        var called = (await SummonAsync(client, state, "call-ready")).State;
        var unit = UnitOf(called);
        var acted = await ActionsOfAsync(client, unit);

        var resolved = await PostAsync(client, "set-ready", new SetBattleParticipantReadyRequestDto(Hero, true));

        Assert.True(resolved.State.Turn > called.Turn || resolved.State.Outcome != "Pending");
        // 呼んだユニットは、呼ばれた時に決めた行動のほかに、このターンの行動を足さない。
        Assert.Equal(acted.Select(entry => entry.EntryId),
            (await ActionsOfAsync(client, unit)).Where(entry => entry.Turn == called.Turn).Select(entry => entry.EntryId));
    }

    [Theory]
    [InlineData(Worm)]
    [InlineData(DrawingWorm)]
    public async Task Auto_summons_and_finishes_the_turn(string cardId)
    {
        var (client, state) = await StartAsync($"summon-battle-auto-{cardId.Length}", cardId);

        var response = await PostAsync(client, "auto-play", new { participantId = Hero, commandId = "auto-summon" });

        Assert.True(response.State.Turn > state.Turn || response.State.Outcome != "Pending");
        var summon = Assert.Single(response.AutoEntries!, entry => entry.Card?.DefinitionId == cardId
            && entry.StateAfter!.Allies.Count > entry.StateBefore!.Allies.Count);
        var unit = UnitOf(summon.StateAfter!);
        Assert.NotEmpty(await ActionsOfAsync(client, unit));
    }
}
