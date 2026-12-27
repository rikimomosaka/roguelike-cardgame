using System;
using System.Collections.Immutable;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>
/// ルームの戦闘の行動記録: ほかの人のカードが自分のキャラに効いた時、
/// 画面が「○○ の「△△」を受けた」を出せるだけの中身（誰が・何を・誰に）が記録に載る。
/// </summary>
public sealed class RoomBattleJournalTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;
    public RoomBattleJournalTests(TempDataFactory factory) => _factory = factory;

    [Fact]
    public async Task Guest_guard_selection_is_in_host_replay_and_cannot_be_changed_by_host()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "guard-host", "guard-guest", guestCharacter: "guardian_baldo");
        var data = app.Services.GetRequiredService<DataCatalog>();
        await room.ChangeAsync(run => BattlePlaceholder.StartEncounter(run, data.Encounters.Keys.First(), data));
        const string path = "/api/v1/runs/current/battle";
        var start = await room.Host.PostAsJsonAsync(path + "/start", new { });
        var state = (await start.Content.ReadFromJsonAsync<BattleActionResponseDto>())!.State;
        var guard = state.Participants!.Single(p => p.ParticipantId == "player:1");
        var target = state.Participants!.Single(p => p.ParticipantId == "player:0").ActorInstanceId;
        var index = state.Allies.ToList().FindIndex(actor => actor.InstanceId == target);
        var command = new SetTargetRequestDto("Ally", index, guard.ParticipantId, guard.ActorInstanceId,
            "pick-guard", state.ActionRevision);
        Assert.False((await room.Host.PostAsJsonAsync(path + "/set-target", command)).IsSuccessStatusCode);
        var response = await room.Guest.PostAsJsonAsync(path + "/set-target", command);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        var own = await response.Content.ReadFromJsonAsync<BattleStateDto>();
        Assert.Equal(target, own!.Participants!.Single(p => p.ParticipantId == guard.ParticipantId).GuardTargetInstanceId);
        var replay = await room.Host.GetFromJsonAsync<BattleReplayDto>(path + "/replay?afterSequence=0");
        var entry = Assert.Single(replay!.Entries, e => e.CommandId == command.CommandId);
        Assert.Equal(target, entry.StateAfter!.Participants!.Single(p => p.ActorInstanceId == guard.ActorInstanceId).GuardTargetInstanceId);
        Assert.Equal(index, entry.StateAfter.Participants!.Single(p => p.ActorInstanceId == guard.ActorInstanceId).TargetAllyIndex);
        var restored = await room.Host.GetFromJsonAsync<BattleStateDto>(path);
        Assert.Equal(target, restored!.Participants!.Single(p => p.ActorInstanceId == guard.ActorInstanceId).GuardTargetInstanceId);
        // 旧フィールドは読み捨てる。自己選択に別の個体 ID を付けてもかばえない。
        var clear = new
        {
            Side = "Ally", SlotIndex = state.Allies.ToList().FindIndex(a => a.InstanceId == guard.ActorInstanceId),
            guard.ParticipantId, guard.ActorInstanceId, CommandId = "select-self",
            ExpectedRevision = own.ActionRevision, GuardTargetInstanceId = target,
        };
        (await room.Guest.PostAsJsonAsync(path + "/set-target", clear)).EnsureSuccessStatusCode();
        var release = await room.Host.GetFromJsonAsync<BattleReplayDto>(path + "/replay?afterSequence=" + replay.LatestSequence);
        var latest = Assert.Single(release!.Entries, e => e.CommandId == clear.CommandId).StateAfter!;
        var legacy = await room.Guest.PostAsJsonAsync(path + "/set-target", new
        {
            Side = "Ally", SlotIndex = -1, guard.ParticipantId, guard.ActorInstanceId,
            CommandId = "legacy-clear", ExpectedRevision = latest.ActionRevision, ClearGuardTarget = true,
        });
        Assert.Equal(System.Net.HttpStatusCode.BadRequest, legacy.StatusCode);
        Assert.Null(latest.Participants!.Single(p => p.ActorInstanceId == guard.ActorInstanceId).GuardTargetInstanceId);
    }

    [Fact]
    public async Task A_card_played_on_another_seats_hero_names_that_hero_in_the_replay_entry()
    {
        using var app = RoomRun.WithRooms(_factory);
        var room = await RoomRun.StartAsync(app, "journal-host-1", "journal-guest-1");
        var data = app.Services.GetRequiredService<DataCatalog>();
        string encounter = data.Encounters.Keys.OrderBy(k => k, StringComparer.Ordinal).First();
        await room.ChangeAsync(run => BattlePlaceholder.StartEncounter(run, encounter, data));
        (await room.Host.PostAsJsonAsync("/api/v1/runs/current/battle/start", new { })).EnsureSuccessStatusCode();

        // ゲストの手札を、味方 1 人にブロックを与えるカードだけにする。
        var store = app.Services.GetRequiredService<BattleSessionStore>();
        Assert.True(store.TryGet(room.RunKey, out var session));
        var guest = session!.State.Participants.Single(p => p.ParticipantId == "player:1") with
        {
            Energy = 10,
            Hand = ImmutableArray.Create(new BattleCardInstance(
                "forced-covering-hand", "guardian_rare_covering_hand", IsUpgraded: false, CostOverride: null)),
        };
        store.Set(room.RunKey, session with { State = BattleParticipantAccess.Replace(session.State, guest) });
        string hostHeroId = session.State.Participants.Single(p => p.ParticipantId == "player:0").ActorInstanceId;
        var hostHero = session.State.Allies.Single(a => a.InstanceId == hostHeroId);
        int blockBefore = hostHero.Block.Sum;

        var played = await room.Guest.PostAsJsonAsync(
            "/api/v1/runs/current/battle/play-card",
            new PlayCardRequestDto(0, null, hostHero.SlotIndex, ParticipantId: "player:1", CommandId: "guest-cover-1"));
        Assert.True(played.IsSuccessStatusCode, await played.Content.ReadAsStringAsync());

        // ホストの画面が取る行動記録。
        var replay = await (await room.Host.GetAsync("/api/v1/runs/current/battle/replay?afterSequence=0"))
            .Content.ReadFromJsonAsync<BattleReplayDto>();
        var entry = Assert.Single(replay!.Entries, e => e.Card?.DefinitionId == "guardian_rare_covering_hand");
        Assert.Equal("player:1", entry.ParticipantId);
        Assert.Equal("guest-cover-1", entry.CommandId);
        Assert.True(
            entry.TargetActorInstanceIds.Contains(hostHeroId)
            || entry.Effects.Any(effect => effect.TargetActorInstanceId == hostHeroId),
            "the entry names the host's hero as a target");
        Assert.NotNull(entry.StateBefore);
        Assert.NotNull(entry.StateAfter);

        Assert.True(store.TryGet(room.RunKey, out var after));
        Assert.True(after!.State.Allies.Single(a => a.InstanceId == hostHeroId).Block.Sum > blockBefore);
    }
}
