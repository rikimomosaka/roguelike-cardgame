using System;
using System.Collections.Immutable;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>2〜4 人のランの開始と、パーティの戦闘の API（参加者ごとの操作、手動／CPU の切り替え、全員 CPU の時の進行）。</summary>
public sealed class PartyBattleApiTests : IClassFixture<TempDataFactory>
{
    private static readonly string[] Trio = { "default", "striker_shion", "striker_cain" };
    private const string Battle = "/api/v1/runs/current/battle";

    private readonly TempDataFactory _factory;
    public PartyBattleApiTests(TempDataFactory factory) => _factory = factory;

    /// <summary>複数キャラを選べる設定（<c>Party:MaxMembers</c> = 4）のサーバー。</summary>
    private WebApplicationFactory<Program> PartyFactory()
    {
        _factory.ResetData();
        return _factory.WithWebHostBuilder(builder => builder.UseSetting("Party:MaxMembers", "4"));
    }

    private static async Task<HttpClient> ClientAsync(WebApplicationFactory<Program> factory, string accountId)
    {
        var client = factory.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, accountId);
        return BattleTestHelpers.WithAccount(client, accountId);
    }

    private static async Task<BattleStateDto> StartBattleAsync(
        WebApplicationFactory<Program> factory, HttpClient client, string accountId)
    {
        await BattleTestHelpers.StartRunAndMoveToEnemyAsync(client, factory.Services, accountId, Trio);
        var start = await client.PostAsync($"{Battle}/start", null);
        start.EnsureSuccessStatusCode();
        return (await start.Content.ReadFromJsonAsync<BattleActionResponseDto>())!.State;
    }

    private static async Task<BattleStateDto> ReadyAsync(HttpClient client, string participantId)
    {
        var res = await client.PostAsJsonAsync(
            $"{Battle}/set-ready", new SetBattleParticipantReadyRequestDto(participantId, true));
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<BattleActionResponseDto>())!.State;
    }

    private static BattleParticipantDto P(BattleStateDto state, string id) =>
        state.Participants!.Single(p => p.ParticipantId == id);

    [Fact]
    public async Task A_run_can_start_with_three_characters()
    {
        using var factory = PartyFactory();
        var client = await ClientAsync(factory, "party-start");

        var res = await client.PostAsJsonAsync("/api/v1/runs/new", new { characterIds = Trio });

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var members = doc.RootElement.GetProperty("run").GetProperty("partyMembers").EnumerateArray().ToArray();
        Assert.Equal(Trio, members.Select(m => m.GetProperty("characterId").GetString()));
        Assert.All(members, m => Assert.Equal("Human", m.GetProperty("controlMode").GetString()));
        Assert.Equal(new[] { "player:0", "player:1", "player:2" }, members.Select(m => m.GetProperty("memberId").GetString()));
    }

    [Fact]
    public async Task More_characters_than_the_server_allows_is_refused()
    {
        _factory.ResetData();
        var client = await ClientAsync(_factory, "party-limit"); // 既定は 1 人まで

        var res = await client.PostAsJsonAsync("/api/v1/runs/new", new { characterIds = Trio });

        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        var characters = await client.GetFromJsonAsync<JsonElement>("/api/v1/catalog/party");
        Assert.Equal(1, characters.GetProperty("maxMembers").GetInt32());
    }

    [Fact]
    public async Task Each_participant_plays_its_own_cards()
    {
        using var factory = PartyFactory();
        var client = await ClientAsync(factory, "party-battle");
        var state = await StartBattleAsync(factory, client, "party-battle");

        Assert.Equal(new[] { "player:0", "player:1", "player:2" },
            state.Participants!.Where(p => p.ParticipantId.StartsWith("player:")).Select(p => p.ParticipantId));
        Assert.All(state.Participants!, p => Assert.True(p.HumanOwned));
        Assert.All(state.Participants!, p => Assert.NotEmpty(p.Hand));
        int turn = state.Turn;

        state = await ReadyAsync(client, "player:1");
        Assert.True(P(state, "player:1").IsReady);
        Assert.False(P(state, "player:0").IsReady);
        Assert.Equal(turn, state.Turn);
        state = await ReadyAsync(client, "player:0");
        state = await ReadyAsync(client, "player:2");

        Assert.Equal(turn + 1, state.Turn);
    }

    private static async Task<BattleStateDto> SetControllerAsync(HttpClient client, string participantId, string kind)
    {
        var res = await client.PostAsJsonAsync(
            $"{Battle}/set-controller", new { participantId, controllerKind = kind, commandId = $"auto-{participantId}-{kind}-{Guid.NewGuid():N}" });
        Assert.True(res.IsSuccessStatusCode, await res.Content.ReadAsStringAsync());
        return (await res.Content.ReadFromJsonAsync<BattleActionResponseDto>())!.State;
    }

    [Fact]
    public async Task A_hero_left_to_the_cpu_is_played_by_the_cpu_at_once()
    {
        using var factory = PartyFactory();
        var client = await ClientAsync(factory, "party-cpu");
        var state = await StartBattleAsync(factory, client, "party-cpu");
        var before = P(state, "player:2");

        state = await SetControllerAsync(client, "player:2", "Cpu");

        // その場で CPU に替わり、残りの手札を CPU が使って READY まで済ませる。
        var after = P(state, "player:2");
        Assert.Equal("Cpu", after.ControllerKind);
        Assert.Null(after.PendingControllerKind);
        Assert.True(after.HumanOwned);
        Assert.True(after.IsReady);
        Assert.True(after.Hand.Count < before.Hand.Count || after.Energy < before.Energy);
        // CPU が使ったカードは、行動の記録に CPU の行動として残る（ほかの画面がそれを流す）。
        var replay = await client.GetFromJsonAsync<BattleReplayDto>($"{Battle}/replay?afterSequence=0");
        Assert.Contains(replay!.Entries, e => e.ParticipantId == "player:2" && e.Card is not null);
        // CPU に任せたキャラは、人間の命令を受け付けない。
        var refused = await client.PostAsJsonAsync(
            $"{Battle}/set-ready", new SetBattleParticipantReadyRequestDto("player:2", false));
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        // 残りの 2 人が READY にすればターンが進む。
        int turn = state.Turn;
        state = await ReadyAsync(client, "player:0");
        state = await ReadyAsync(client, "player:1");
        Assert.True(state.Turn > turn || state.Outcome != "Pending");
    }

    private static async Task<BattleActionResponseDto> AutoAsync(HttpClient client, string participantId)
    {
        var res = await client.PostAsJsonAsync(
            $"{Battle}/auto-play", new { participantId, commandId = $"auto-{participantId}-{Guid.NewGuid():N}" });
        Assert.True(res.IsSuccessStatusCode, await res.Content.ReadAsStringAsync());
        return (await res.Content.ReadFromJsonAsync<BattleActionResponseDto>())!;
    }

    [Fact]
    public async Task Auto_play_lets_the_cpu_finish_the_turn_and_hands_control_straight_back()
    {
        using var factory = PartyFactory();
        var client = await ClientAsync(factory, "party-auto");
        var state = await StartBattleAsync(factory, client, "party-auto");
        var before = P(state, "player:2");

        var response = await AutoAsync(client, "player:2");

        // CPU の判断で残りを使って READY。操作は手動のまま。
        var after = P(response.State, "player:2");
        Assert.Equal("Human", after.ControllerKind);
        Assert.Null(after.PendingControllerKind);
        Assert.True(after.IsReady);
        Assert.True(after.Hand.Count < before.Hand.Count || after.Energy < before.Energy);
        // 使ったカードは 1 枚ずつ、前後の状態つきで返る（画面が順に再生する）。
        Assert.NotNull(response.AutoEntries);
        Assert.NotEmpty(response.AutoEntries!);
        Assert.All(response.AutoEntries!, entry =>
        {
            Assert.Equal("player:2", entry.ParticipantId);
            Assert.NotNull(entry.StateBefore);
            Assert.NotNull(entry.StateAfter);
            Assert.Contains(":auto:", entry.CommandId);
        });
        // 最後の 1 件は「もう使えるカードが無い」の区切り（カード無し）。
        Assert.Contains(response.AutoEntries!, entry => entry.Card is not null);
        // 同じカードの演出を、まとめの演出でもう一度流さない。
        Assert.DoesNotContain(response.Steps, step => step.Event.Kind == "PlayCard");
        // 取り直した状態も手動のまま。
        var fetched = await client.GetFromJsonAsync<BattleStateDto>(Battle);
        Assert.Equal("Human", P(fetched!, "player:2").ControllerKind);

        // READY は自分で外せて、そのまま自分で続けられる（AUTO を外す操作は要らない）。
        var unready = await client.PostAsJsonAsync(
            $"{Battle}/set-ready", new SetBattleParticipantReadyRequestDto("player:2", false));
        Assert.True(unready.IsSuccessStatusCode, await unready.Content.ReadAsStringAsync());
        state = (await unready.Content.ReadFromJsonAsync<BattleActionResponseDto>())!.State;
        Assert.False(P(state, "player:2").IsReady);
    }

    [Fact]
    public async Task Auto_play_tells_which_card_each_effect_came_from()
    {
        using var factory = PartyFactory();
        var client = await ClientAsync(factory, "party-auto-source");
        await StartBattleAsync(factory, client, "party-auto-source");

        var played = (await AutoAsync(client, "player:2")).AutoEntries!.Where(entry => entry.Card is not null).ToList();

        Assert.NotEmpty(played);
        Assert.All(played, entry => Assert.Contains(entry.Effects, effect =>
            effect.Source is { Kind: "CardEffect" } source
            && source.DefinitionId == entry.Card!.DefinitionId
            && source.InstanceId == entry.Card.CardInstanceId
            && source.ActorInstanceId == entry.ActorInstanceId));
    }

    [Fact]
    public async Task Auto_play_by_the_last_unready_hero_resolves_the_turn_and_the_next_turn_is_manual()
    {
        using var factory = PartyFactory();
        var client = await ClientAsync(factory, "party-auto-last");
        var state = await StartBattleAsync(factory, client, "party-auto-last");
        state = await ReadyAsync(client, "player:0");
        state = await ReadyAsync(client, "player:1");
        int turn = state.Turn;

        state = (await AutoAsync(client, "player:2")).State;

        Assert.True(state.Turn > turn || state.Outcome != "Pending");
        if (state.Outcome == "Pending")
        {
            Assert.Equal("Human", P(state, "player:2").ControllerKind);
            Assert.False(P(state, "player:2").IsReady);
            Assert.NotEmpty(P(state, "player:2").Hand);
        }
    }

    [Fact]
    public async Task Auto_play_is_refused_for_a_hero_the_cpu_controls()
    {
        using var factory = PartyFactory();
        var client = await ClientAsync(factory, "party-auto-cpu");
        await StartBattleAsync(factory, client, "party-auto-cpu");
        await SetControllerAsync(client, "player:2", "Cpu");

        var res = await client.PostAsJsonAsync($"{Battle}/auto-play", new { participantId = "player:2" });

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Handing_the_last_unready_hero_to_the_cpu_resolves_the_turn()
    {
        using var factory = PartyFactory();
        var client = await ClientAsync(factory, "party-cpu-last");
        var state = await StartBattleAsync(factory, client, "party-cpu-last");
        state = await ReadyAsync(client, "player:0");
        state = await ReadyAsync(client, "player:1");
        int turn = state.Turn;

        state = await SetControllerAsync(client, "player:2", "Cpu");

        Assert.True(state.Turn > turn || state.Outcome != "Pending");
    }

    [Fact]
    public async Task Taking_a_hero_back_from_the_cpu_hands_the_turn_back_at_once()
    {
        using var factory = PartyFactory();
        var client = await ClientAsync(factory, "party-cpu-back");
        await StartBattleAsync(factory, client, "party-cpu-back");
        var state = await SetControllerAsync(client, "player:2", "Cpu");
        Assert.True(P(state, "player:2").IsReady);

        state = await SetControllerAsync(client, "player:2", "Human");

        Assert.Equal("Human", P(state, "player:2").ControllerKind);
        Assert.Null(P(state, "player:2").PendingControllerKind);
        Assert.False(P(state, "player:2").IsReady);
        // 自分で READY を押せる。
        state = await ReadyAsync(client, "player:2");
        Assert.True(P(state, "player:2").IsReady);
    }

    [Fact]
    public async Task With_every_hero_on_cpu_the_turn_advances_without_ready()
    {
        using var factory = PartyFactory();
        var client = await ClientAsync(factory, "party-allcpu");
        var state = await StartBattleAsync(factory, client, "party-allcpu");

        var early = await client.PostAsync($"{Battle}/advance", null);
        Assert.Equal(HttpStatusCode.BadRequest, early.StatusCode); // まだ人間が操作している

        // 3 人とも AUTO にする。最後の 1 人で全員の READY がそろい、ターンが解決する。その後は誰の READY も待たない。
        foreach (var id in new[] { "player:0", "player:1", "player:2" })
            state = await SetControllerAsync(client, id, "Cpu");
        Assert.Equal("Pending", state.Outcome);
        Assert.All(new[] { "player:0", "player:1", "player:2" }, id => Assert.Equal("Cpu", P(state, id).ControllerKind));
        int turn = state.Turn;
        Assert.True(turn >= 2);

        var res = await client.PostAsync($"{Battle}/advance", null);

        res.EnsureSuccessStatusCode();
        state = (await res.Content.ReadFromJsonAsync<BattleActionResponseDto>())!.State;
        Assert.True(state.Turn > turn || state.Outcome != "Pending");
    }

    [Fact]
    public async Task A_party_battle_can_be_resumed_after_reloading()
    {
        using var factory = PartyFactory();
        var client = await ClientAsync(factory, "party-resume");
        var started = await StartBattleAsync(factory, client, "party-resume");
        await ReadyAsync(client, "player:1");

        var again = await client.GetFromJsonAsync<BattleStateDto>(Battle);

        Assert.Equal(3, again!.Participants!.Count(p => p.ParticipantId.StartsWith("player:")));
        Assert.True(P(again, "player:1").IsReady);
        Assert.Equal(
            P(started, "player:2").Hand.Select(c => c.InstanceId),
            P(again, "player:2").Hand.Select(c => c.InstanceId));
    }

    [Fact]
    public async Task Winning_gives_every_member_a_reward()
    {
        using var factory = PartyFactory();
        var client = await ClientAsync(factory, "party-win");
        await StartBattleAsync(factory, client, "party-win");
        // 戦闘を勝ちにする: 敵を全滅させた状態にして、1 人が READY にする（解決で勝利になる）。
        var sessions = factory.Services.GetRequiredService<BattleSessionStore>();
        Assert.True(sessions.TryGet("party-win", out var session));
        sessions.Set("party-win", session with
        {
            State = session.State with
            {
                Enemies = session.State.Enemies.Select(e => e with { CurrentHp = 0 }).ToImmutableArray(),
                Allies = session.State.Allies
                    .Select(a => a.InstanceId == "hero_inst_2" ? a with { CurrentHp = 0 } : a)
                    .ToImmutableArray(),
            },
        });
        var state = await ReadyAsync(client, "player:0");
        state = await ReadyAsync(client, "player:1");
        Assert.Equal("Victory", state.Outcome);

        var finalize = await client.PostAsync($"{Battle}/finalize", null);

        finalize.EnsureSuccessStatusCode();
        var saves = factory.Services.GetRequiredService<ISaveRepository>();
        var run = (await saves.TryLoadAsync("party-win", CancellationToken.None))!;
        Assert.Equal(3, run.PartyMembers.Length);
        Assert.All(run.PartyMembers, m => Assert.NotNull(m.ActiveReward));
        // 倒れていたメンバーは HP 1 で戻る。
        Assert.Equal(1, run.PartyMembers.Single(m => m.MemberId == "player:2").CurrentHp);
        using var doc = JsonDocument.Parse(await finalize.Content.ReadAsStringAsync());
        Assert.Equal(3, doc.RootElement.GetProperty("run").GetProperty("partyMembers").GetArrayLength());
    }
}
