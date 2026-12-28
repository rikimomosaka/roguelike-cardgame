using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Battle;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Tests.Controllers;

public sealed class BattleIntentApiTests(TempDataFactory factory) : IClassFixture<TempDataFactory>
{
    const string Path = "/api/v1/runs/current/battle";

    private static void Prepare(IServiceProvider services, string key, int slot, bool sameIntent = false)
    {
        var store = services.GetRequiredService<BattleSessionStore>();
        Assert.True(store.TryGet(key, out var session));
        var state = session!.State;
        var allies = state.Allies;
        for (int i = 0; i < state.Participants.Length; i++)
        {
            var hero = allies.Single(a => a.InstanceId == state.Participants[i].ActorInstanceId);
            allies = allies.Replace(hero, hero with
            {
                Statuses = i == slot && !sameIntent ? hero.Statuses.Clear().Add("vulnerable", 2) : hero.Statuses.Clear(),
                AttackAll = AttackPool.Empty.Add(4 + i), AttackRandom = AttackPool.Empty.Add(99),
                Phase = ActorPhase.None,
            });
        }
        var enemy = state.Enemies[0];
        var hit = new PlannedCardEffect(new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, 10),
            CombatSource.Unattributed);
        store.Set(key, session with { State = state with
        {
            Allies = allies,
            Enemies = state.Enemies.SetItem(0, enemy with
            {
                Statuses = enemy.Statuses.Clear().Add("weak", 1), PlannedEffects = [hit, hit], Phase = ActorPhase.None,
                Block = BlockPool.Settled(2), CurrentHp = 30, MaxHp = 30,
            }),
        } });
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Solo_or_selected_party_member_sees_own_power(bool party)
    {
        factory.ResetData();
        using var app = factory.WithWebHostBuilder(builder => builder.UseSetting("Party:MaxMembers", "4"));
        const string id = "preview-party";
        var client = app.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, id);
        BattleTestHelpers.WithAccount(client, id);
        await BattleTestHelpers.StartRunAndMoveToEnemyAsync(client, app.Services, id, party ? ["default", "striker_shion"] : null);
        (await client.PostAsync(Path + "/start", null)).EnsureSuccessStatusCode();
        Prepare(app.Services, id, party ? 1 : 0);
        var host = await client.GetFromJsonAsync<BattleStateDto>(Path);
        Assert.Equal(party ? 14 : 20, host!.Enemies[0].Intent!.AttackSingle);
        Assert.Equal(party ? 14 : 20, host.Outlook!.Enemies[0].AttackTotal);
        Assert.Equal(20, host.Outlook.Enemies[0].AttackBaseTotal);
        Assert.Equal(2, host.Outlook.Enemies[0].ReservedHpLoss);
        Assert.Equal(host.Enemies[0].InstanceId, host.Outlook.Enemies[0].InstanceId);
        Assert.Equal([7, 7], host.Outlook.Allies.Single(a => a.InstanceId == host.Allies[0].InstanceId).Hits.Take(2));
        if (!party) return;

        var selected = await client.GetFromJsonAsync<BattleStateDto>(Path + "?memberId=player%3A1");
        Assert.Equal(20, selected!.Enemies[0].Intent!.AttackSingle);
        Assert.Equal(20, selected.Outlook!.Enemies[0].AttackTotal);
        Assert.Equal(3, selected.Outlook.Enemies[0].ReservedHpLoss);
        Assert.Equal(host.Outlook.Allies[0].IncomingTotal, selected.Outlook.Allies[0].IncomingTotal);
        Assert.Equal(14, selected.Enemies[0].IntentByMember!["player:0"].AttackSingle);
        var ready = await client.PostAsJsonAsync(Path + "/set-ready", new SetBattleParticipantReadyRequestDto("player:1", true));
        var action = await ready.Content.ReadFromJsonAsync<BattleActionResponseDto>();
        Assert.Equal(20, action!.State.Enemies[0].Intent!.AttackSingle);
        Assert.Equal(20, action.State.Outlook!.Enemies[0].AttackTotal);
        Assert.Equal(3, action.State.Outlook.Enemies[0].ReservedHpLoss);
        Assert.All(action.Steps, step => Assert.Equal(20, step.SnapshotAfter.Enemies[0].Intent!.AttackSingle));
        var feed = await client.GetFromJsonAsync<BattleReplayDto>(Path + "/replay?memberId=player%3A1");
        Assert.Equal(20, feed!.Entries.Last().StateAfter!.Enemies[0].Intent!.AttackSingle);
        Assert.Equal(3, feed.Entries.Last().StateAfter!.Outlook!.Enemies[0].ReservedHpLoss);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Same_room_journal_is_projected_for_each_authenticated_seat(bool sameIntent)
    {
        factory.ResetData();
        using var app = RoomRun.WithRooms(factory);
        var room = await RoomRun.StartAsync(app, "preview-host", "preview-guest");
        var data = app.Services.GetRequiredService<DataCatalog>();
        await room.ChangeAsync(run => BattlePlaceholder.StartEncounter(run, data.Encounters.Keys.First(), data));
        (await room.Host.PostAsJsonAsync(Path + "/start", new { })).EnsureSuccessStatusCode();
        Prepare(app.Services, room.RunKey, 1, sameIntent);
        Assert.Equal(System.Net.HttpStatusCode.Forbidden,
            (await room.Guest.GetAsync(Path + "?memberId=player%3A0")).StatusCode);
        var guestResponse = await room.Guest.GetAsync(Path);
        var json = await guestResponse.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var row = json.GetProperty("outlook").GetProperty("enemies")[0];
        Assert.Equal(3, row.GetProperty("reservedHpLoss").GetInt32());
        Assert.False(row.TryGetProperty("byMember", out _));
        var guest = await room.Guest.GetFromJsonAsync<BattleStateDto>(Path);
        int guestPower = sameIntent ? 14 : 20;
        Assert.Equal(guestPower, guest!.Enemies[0].Intent!.AttackSingle);
        Assert.Null(guest.Enemies[0].IntentByMember);
        var command = new SetTargetRequestDto("Enemy", 0, "player:1", CommandId: "preview-target");
        var result = await room.Guest.PostAsJsonAsync(Path + "/set-target", command);
        result.EnsureSuccessStatusCode();
        Assert.Equal(guestPower, (await result.Content.ReadFromJsonAsync<BattleStateDto>())!.Enemies[0].Intent!.AttackSingle);
        foreach (var (client, power, loss) in new[] { (room.Host, 14, 2), (room.Guest, guestPower, 3), (room.Host, 14, 2) })
        {
            var feed = await client.GetFromJsonAsync<BattleReplayDto>(Path + "/replay?afterSequence=0");
            var entry = Assert.Single(feed!.Entries, e => e.CommandId == command.CommandId);
            Assert.Equal(power, entry.StateBefore!.Enemies[0].Intent!.AttackSingle);
            Assert.Equal(power, entry.StateAfter!.Enemies[0].Intent!.AttackSingle);
            Assert.Equal(power, entry.StateBefore.Outlook!.Enemies[0].AttackTotal);
            Assert.Equal(power, entry.StateAfter.Outlook!.Enemies[0].AttackTotal);
            Assert.Equal(20, entry.StateAfter.Outlook.Enemies[0].AttackBaseTotal);
            Assert.Equal(loss, entry.StateBefore.Outlook.Enemies[0].ReservedHpLoss);
            Assert.Equal(loss, entry.StateAfter.Outlook.Enemies[0].ReservedHpLoss);
        }
    }
}
