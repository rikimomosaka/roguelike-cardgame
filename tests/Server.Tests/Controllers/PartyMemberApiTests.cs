using System;
using System.Collections.Immutable;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Rewards;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>
/// 戦闘の外の API は、クエリ <c>?memberId=player:1</c> でそのメンバーの操作になる（無ければホスト）。
/// </summary>
public sealed class PartyMemberApiTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;
    public PartyMemberApiTests(TempDataFactory factory) => _factory = factory;

    private ISaveRepository Saves => _factory.Services.GetRequiredService<ISaveRepository>();
    private DataCatalog Catalog => _factory.Services.GetRequiredService<DataCatalog>();

    private async Task<RunState> LoadAsync(string accountId) =>
        (await Saves.TryLoadAsync(accountId, CancellationToken.None))!;

    private static RunPartyMemberState Member(RunState run, string memberId) =>
        run.PartyMembers.Single(m => m.MemberId == memberId);

    /// <summary>1 人のランを始めてから、セーブを 3 人のパーティ（全員その場にいる）に書き換える。</summary>
    private async Task<HttpClient> StartTrioAsync(string accountId, Func<RunState, RunState>? change = null)
    {
        _factory.ResetData();
        var client = _factory.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, accountId);
        BattleTestHelpers.WithAccount(client, accountId);
        (await client.PostAsync("/api/v1/runs/new", content: null)).EnsureSuccessStatusCode();
        await BattleTestHelpers.MarkActStartResolvedForTestAsync(_factory.Services, accountId);

        var solo = RunPartyAccess.EnsureInitialized(await LoadAsync(accountId));
        var host = solo.PartyMembers[0];
        var trio = solo with
        {
            PartyMembers = ImmutableArray.Create(
                host,
                host with { MemberId = "player:1", SlotIndex = 1, CharacterId = "striker_shion", Gold = 5000 },
                host with { MemberId = "player:2", SlotIndex = 2, CharacterId = "striker_cain", Gold = 5000 }),
        };
        if (change is not null) trio = change(trio);
        await Saves.SaveAsync(accountId, trio, CancellationToken.None);
        return client;
    }

    private static RunState ForAll(RunState run, Func<RunPartyMemberState, RunPartyMemberState> change)
    {
        var members = run.PartyMembers.Select(change).ToImmutableArray();
        return RunPartyAccess.ProjectMemberToRoot(run with { PartyMembers = members }, members[0].MemberId);
    }

    private static RewardState Reward(int gold, string cardId) => new(
        Gold: gold, GoldClaimed: false, PotionId: null, PotionClaimed: true,
        CardChoices: ImmutableArray.Create(cardId), CardStatus: CardRewardStatus.Pending);

    private EventInstance Event(string id) => new(id, Catalog.Events[id].Choices);

    [Fact]
    public async Task Reward_card_goes_to_the_member_in_the_query()
    {
        string card = Catalog.Cards.Keys.OrderBy(k => k, StringComparer.Ordinal).First();
        var client = await StartTrioAsync("party-reward", run =>
            ForAll(run, m => m with { ActiveReward = Reward(10 + m.SlotIndex, card) }));
        var before = await LoadAsync("party-reward");

        var res = await client.PostAsJsonAsync(
            "/api/v1/runs/current/reward/card?memberId=player:1", new { cardId = card });
        (await client.PostAsync("/api/v1/runs/current/reward/gold?memberId=player:1", null)).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
        var after = await LoadAsync("party-reward");
        Assert.Equal(Member(before, "player:1").Deck.Length + 1, Member(after, "player:1").Deck.Length);
        Assert.Equal(Member(before, "player:1").Gold + 11, Member(after, "player:1").Gold);
        // ほかの人は変わらない。直下はホストの写しのまま。
        Assert.Equal(Member(before, "player:0").Deck.Length, Member(after, "player:0").Deck.Length);
        Assert.Equal(Member(before, "player:2").Deck.Length, Member(after, "player:2").Deck.Length);
        Assert.Equal(before.Gold, after.Gold);
        Assert.Equal(before.Deck.Length, after.Deck.Length);
        Assert.Equal(CardRewardStatus.Pending, after.ActiveReward!.CardStatus);
    }

    [Fact]
    public async Task Without_member_id_the_host_acts()
    {
        string card = Catalog.Cards.Keys.OrderBy(k => k, StringComparer.Ordinal).First();
        var client = await StartTrioAsync("party-host", run =>
            ForAll(run, m => m with { ActiveReward = Reward(10, card) }));
        var before = await LoadAsync("party-host");

        (await client.PostAsync("/api/v1/runs/current/reward/gold", null)).EnsureSuccessStatusCode();

        var after = await LoadAsync("party-host");
        Assert.Equal(before.Gold + 10, after.Gold);
        Assert.Equal(before.Gold + 10, Member(after, "player:0").Gold);
        Assert.Equal(Member(before, "player:1").Gold, Member(after, "player:1").Gold);
    }

    [Fact]
    public async Task Unknown_member_id_is_a_bad_request()
    {
        string card = Catalog.Cards.Keys.OrderBy(k => k, StringComparer.Ordinal).First();
        var client = await StartTrioAsync("party-unknown", run =>
            ForAll(run, m => m with { ActiveReward = Reward(10, card) }));

        var res = await client.PostAsync("/api/v1/runs/current/reward/gold?memberId=player:7", null);

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Each_member_buys_from_their_own_shop()
    {
        string card = Catalog.Cards.Keys.OrderBy(k => k, StringComparer.Ordinal).First();
        var shop = new MerchantInventory(
            ImmutableArray.Create(new MerchantOffer("card", card, 500, false)),
            ImmutableArray<MerchantOffer>.Empty,
            ImmutableArray<MerchantOffer>.Empty,
            DiscardSlotUsed: false,
            DiscardPrice: 500);
        var client = await StartTrioAsync("party-shop", run => ForAll(run, m => m with { ActiveMerchant = shop }));
        var before = await LoadAsync("party-shop");

        var res = await client.PostAsJsonAsync(
            "/api/v1/merchant/buy?memberId=player:2", new { kind = "card", id = card });

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var after = await LoadAsync("party-shop");
        Assert.Equal(Member(before, "player:2").Gold - 500, Member(after, "player:2").Gold);
        Assert.True(Member(after, "player:2").ActiveMerchant!.Cards[0].Sold);
        Assert.False(Member(after, "player:0").ActiveMerchant!.Cards[0].Sold);
        Assert.False(Member(after, "player:1").ActiveMerchant!.Cards[0].Sold);
        Assert.Equal(before.Gold, after.Gold);

        var inventory = JsonDocument.Parse(await (await client.GetAsync(
            "/api/v1/merchant/inventory?memberId=player:2")).Content.ReadAsStringAsync());
        Assert.True(inventory.RootElement.GetProperty("cards")[0].GetProperty("sold").GetBoolean());
    }

    [Fact]
    public async Task Rest_is_per_member()
    {
        var client = await StartTrioAsync("party-rest", run =>
            ForAll(run, m => m with { CurrentHp = 10, ActiveRestPending = true, ActiveRestCompleted = false }));

        var res = await client.PostAsync("/api/v1/rest/heal?memberId=player:1", null);

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var after = await LoadAsync("party-rest");
        Assert.True(Member(after, "player:1").CurrentHp > 10);
        Assert.True(Member(after, "player:1").ActiveRestCompleted);
        Assert.Equal(10, Member(after, "player:0").CurrentHp);
        Assert.False(Member(after, "player:0").ActiveRestCompleted);
        Assert.Equal(10, after.CurrentHp);
    }

    [Fact]
    public async Task Act_start_relics_are_offered_to_everyone_and_chosen_per_member()
    {
        const string accountId = "party-actstart";
        var client = await StartTrioAsync(accountId, run => run with { VisitedNodeIds = ImmutableArray<int>.Empty });

        (await client.PostAsync("/api/v1/act-start/enter", null)).EnsureSuccessStatusCode();
        var offered = await LoadAsync(accountId);
        Assert.All(offered.PartyMembers, m => Assert.NotNull(m.ActiveActStartRelicChoice));

        string pick = Member(offered, "player:1").ActiveActStartRelicChoice!.RelicIds[0];
        var res = await client.PostAsJsonAsync("/api/v1/act-start/choose?memberId=player:1", new { relicId = pick });

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var after = await LoadAsync(accountId);
        Assert.Contains(pick, Member(after, "player:1").Relics);
        Assert.Null(Member(after, "player:1").ActiveActStartRelicChoice);
        Assert.NotNull(Member(after, "player:0").ActiveActStartRelicChoice);
        Assert.DoesNotContain(pick, Member(after, "player:0").Relics);
    }

    [Fact]
    public async Task Move_is_refused_until_every_member_is_done()
    {
        const string accountId = "party-move";
        string card = Catalog.Cards.Keys.OrderBy(k => k, StringComparer.Ordinal).First();
        var client = await StartTrioAsync(accountId, run =>
            ForAll(run, m => m.SlotIndex == 2 ? m with { ActiveReward = Reward(10, card) } : m));
        var snapshot = JsonDocument.Parse(await (await client.GetAsync("/api/v1/runs/current")).Content.ReadAsStringAsync());
        int start = snapshot.RootElement.GetProperty("run").GetProperty("currentNodeId").GetInt32();
        int target = snapshot.RootElement.GetProperty("map").GetProperty("nodes").EnumerateArray()
            .Single(n => n.GetProperty("id").GetInt32() == start)
            .GetProperty("outgoingNodeIds")[0].GetInt32();

        var refused = await client.PostAsJsonAsync(
            "/api/v1/runs/current/move", new { nodeId = target, elapsedSeconds = 0 });

        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Contains("player:2", await refused.Content.ReadAsStringAsync());

        (await client.PostAsJsonAsync(
            "/api/v1/runs/current/reward/proceed?memberId=player:2", new { elapsedSeconds = 0 })).EnsureSuccessStatusCode();
        var moved = await client.PostAsJsonAsync(
            "/api/v1/runs/current/move", new { nodeId = target, elapsedSeconds = 0 });

        Assert.Equal(HttpStatusCode.OK, moved.StatusCode);
        Assert.Equal(target, (await LoadAsync(accountId)).CurrentNodeId);
    }

    [Fact]
    public async Task Battle_event_choice_is_a_vote_until_everyone_voted()
    {
        const string accountId = "party-vote";
        // bandit_ambush: 0 = 戦う（戦闘開始）、1 = ゴールドを半分渡す、2 = 逃げる（HP -7）。
        var client = await StartTrioAsync(accountId, run =>
            ForAll(run, m => m with { ActiveEvent = Event("bandit_ambush"), Gold = 1000 }));

        var first = await client.PostAsJsonAsync("/api/v1/event/choose?memberId=player:1", new { choiceIndex = 1 });
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        var afterFirst = await LoadAsync(accountId);
        Assert.Equal(1, Member(afterFirst, "player:1").ActiveEvent!.VoteIndex);
        Assert.Null(Member(afterFirst, "player:1").ActiveEvent!.ChosenIndex);
        Assert.Equal(1000, Member(afterFirst, "player:1").Gold);

        // 票は画面を開き直しても残る（イベントの取得に出る）。
        var current = JsonDocument.Parse(await (await client.GetAsync(
            "/api/v1/event/current?memberId=player:1")).Content.ReadAsStringAsync());
        Assert.True(current.RootElement.GetProperty("sharedDecision").GetBoolean());
        Assert.Equal(1, current.RootElement.GetProperty("voteIndex").GetInt32());

        (await client.PostAsJsonAsync("/api/v1/event/choose", new { choiceIndex = 1 })).EnsureSuccessStatusCode();
        Assert.Null(Member(await LoadAsync(accountId), "player:0").ActiveEvent!.ChosenIndex);
        (await client.PostAsJsonAsync("/api/v1/event/choose?memberId=player:2", new { choiceIndex = 0 })).EnsureSuccessStatusCode();

        // 3 人の票がそろった: 多い方（1 = ゴールドを渡す）が全員に適用される。
        var after = await LoadAsync(accountId);
        Assert.All(after.PartyMembers, m =>
        {
            Assert.Equal(1, m.ActiveEvent!.ChosenIndex);
            Assert.Equal(500, m.Gold);
        });
        Assert.Null(after.ActiveBattle);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(2)]
    public async Task Fortune_teller_draws_per_member_regardless_of_request_order(int choiceIndex)
    {
        const string accountId = "party-fortune";
        var client = await StartTrioAsync(accountId, run => ForAll(run with
        {
            RngSeed = 42UL,
            PartyMembers = run.PartyMembers.Add(run.PartyMembers[0] with
            {
                MemberId = "player:3", SlotIndex = 3, CharacterId = "enhancer_lyra",
            }),
        }, m => m with { ActiveEvent = Event("fortune_teller"), Gold = 2000, Relics = [] }));
        var initial = await LoadAsync(accountId);

        async Task<string[]> Draw(int[] slots)
        {
            foreach (int slot in slots)
                (await client.PostAsJsonAsync($"/api/v1/event/choose?memberId=player:{slot}",
                    new { choiceIndex })).EnsureSuccessStatusCode();
            return (await LoadAsync(accountId)).PartyMembers.Select(m =>
            {
                var relics = choiceIndex == 0 ? m.Relics : m.ActiveEvent!.PendingRelicSelection!.RelicIds;
                Assert.Equal(choiceIndex == 0 ? 1 : 3, relics.Distinct().Count());
                return string.Join(",", relics.Order());
            }).ToArray();
        }

        var draws = await Draw([0, 1, 2, 3]);
        Assert.True(draws.Distinct().Count() > 1, string.Join(" / ", draws));
        await Saves.SaveAsync(accountId, initial, CancellationToken.None);
        Assert.Equal(draws, await Draw([3, 2, 1, 0]));
    }

    [Fact]
    public async Task An_ordinary_event_is_chosen_per_member()
    {
        const string accountId = "party-event";
        // blessing_fountain: 0 = HP +15。戦闘は始まらないので、各自が別々に選ぶ。
        var client = await StartTrioAsync(accountId, run =>
            ForAll(run, m => m with { ActiveEvent = Event("blessing_fountain"), CurrentHp = 20 }));

        var res = await client.PostAsJsonAsync("/api/v1/event/choose?memberId=player:1", new { choiceIndex = 0 });

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var after = await LoadAsync(accountId);
        Assert.Equal(35, Member(after, "player:1").CurrentHp);
        Assert.Equal(0, Member(after, "player:1").ActiveEvent!.ChosenIndex);
        Assert.Equal(20, Member(after, "player:0").CurrentHp);
        Assert.Null(Member(after, "player:0").ActiveEvent!.ChosenIndex);
    }

    [Fact]
    public async Task Snapshot_lists_every_members_own_state()
    {
        string card = Catalog.Cards.Keys.OrderBy(k => k, StringComparer.Ordinal).First();
        var client = await StartTrioAsync("party-snapshot", run =>
            ForAll(run, m => m with { ActiveReward = Reward(10 + m.SlotIndex, card) }));

        // メンバーを指定した操作の応答でも、直下はホスト、partyMembers は各自の物。
        var res = await client.PostAsJsonAsync(
            "/api/v1/runs/current/reward/proceed?memberId=player:1", new { elapsedSeconds = 0 });
        var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());

        var run = doc.RootElement.GetProperty("run");
        Assert.Equal(10, run.GetProperty("activeReward").GetProperty("gold").GetInt32());
        var members = run.GetProperty("partyMembers").EnumerateArray().ToArray();
        Assert.Equal(3, members.Length);
        Assert.Equal(10, members[0].GetProperty("activeReward").GetProperty("gold").GetInt32());
        Assert.Equal(JsonValueKind.Null, members[1].GetProperty("activeReward").ValueKind);
        Assert.Equal(12, members[2].GetProperty("activeReward").GetProperty("gold").GetInt32());
    }
}
