using System.Collections.Immutable;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using Xunit;

namespace RoguelikeCardGame.Server.Tests.Controllers;

/// <summary>イベントの保留選択（POST /event/select-cards, /event/choose-relic）と多段・確率の DTO。</summary>
public class EventSelectionControllerTests : IClassFixture<TempDataFactory>
{
    private readonly TempDataFactory _factory;
    public EventSelectionControllerTests(TempDataFactory f) => _factory = f;

    private async Task<HttpClient> StartWithEventAsync(string accountId, params EventChoice[] choices)
    {
        _factory.ResetData();
        var client = _factory.CreateClient();
        await BattleTestHelpers.EnsureAccountAsync(client, accountId);
        BattleTestHelpers.WithAccount(client, accountId);
        (await client.PostAsync("/api/v1/runs/new", content: null)).EnsureSuccessStatusCode();
        var repo = _factory.Services.GetRequiredService<ISaveRepository>();
        var s = (await repo.TryLoadAsync(accountId, CancellationToken.None))!;
        var inst = new EventInstance("blessing_fountain", ImmutableArray.Create(choices));
        await repo.SaveAsync(accountId, s with { ActiveEvent = inst, Gold = 0 }, CancellationToken.None);
        return client;
    }

    private async Task<RunState> LoadAsync(string accountId) =>
        (await _factory.Services.GetRequiredService<ISaveRepository>().TryLoadAsync(accountId, CancellationToken.None))!;

    private static EventChoice Choice(string label, params EventEffect[] effects) =>
        new(label, null, ImmutableArray.Create(effects), "result");

    [Fact]
    public async Task RemoveCard_PendsUntilSelected_AndBlocksMoving()
    {
        const string AccountId = "ev-sel-remove";
        var client = await StartWithEventAsync(AccountId, Choice("削る",
            new EventEffect.ModifyDeck(EventDeckOperation.Remove, EventPickMode.Choose),
            new EventEffect.GainGold(10)));
        var before = await LoadAsync(AccountId);

        var chosen = await client.PostAsJsonAsync("/api/v1/event/choose", new { choiceIndex = 0 });
        chosen.EnsureSuccessStatusCode();
        using (var doc = JsonDocument.Parse(await chosen.Content.ReadAsStringAsync()))
        {
            var ev = doc.RootElement.GetProperty("run").GetProperty("activeEvent");
            var pending = ev.GetProperty("pendingCardSelection");
            Assert.Equal("remove", pending.GetProperty("operation").GetString());
            Assert.Equal(1, pending.GetProperty("count").GetInt32());
            Assert.Equal(before.Deck.Length, pending.GetProperty("candidates").GetArrayLength());
            Assert.Equal("削除するカードを1枚選んでください", pending.GetProperty("prompt").GetString());
        }

        var move = await client.PostAsJsonAsync("/api/v1/runs/current/move", new { nodeId = 1 });
        Assert.Equal(HttpStatusCode.Conflict, move.StatusCode);

        var bad = await client.PostAsJsonAsync("/api/v1/event/select-cards", new { deckIndices = new[] { 0, 1 } });
        Assert.Equal(HttpStatusCode.Conflict, bad.StatusCode);

        var ok = await client.PostAsJsonAsync("/api/v1/event/select-cards", new { deckIndices = new[] { 0 } });
        ok.EnsureSuccessStatusCode();
        var after = await LoadAsync(AccountId);
        Assert.Equal(before.Deck.Length - 1, after.Deck.Length);
        Assert.Equal(10, after.Gold);
        Assert.False(after.ActiveEvent!.HasPendingSelection);
    }

    [Fact]
    public async Task GainRelic_Choose_ReturnsCandidates_AndChosenRelicIsGranted()
    {
        const string AccountId = "ev-sel-relic";
        var client = await StartWithEventAsync(AccountId, Choice("選ぶ",
            new EventEffect.GainRelic(EventPickMode.Choose, Count: 2)));
        var chosen = await client.PostAsJsonAsync("/api/v1/event/choose", new { choiceIndex = 0 });
        chosen.EnsureSuccessStatusCode();
        string relicId;
        using (var doc = JsonDocument.Parse(await chosen.Content.ReadAsStringAsync()))
        {
            var pending = doc.RootElement.GetProperty("run").GetProperty("activeEvent").GetProperty("pendingRelicSelection");
            Assert.False(pending.GetProperty("lose").GetBoolean());
            var ids = pending.GetProperty("relicIds").EnumerateArray().Select(e => e.GetString()!).ToArray();
            Assert.Equal(2, ids.Length);
            relicId = ids[1];
        }

        var notOffered = await client.PostAsJsonAsync("/api/v1/event/choose-relic", new { relicId = "no_such_relic" });
        Assert.Equal(HttpStatusCode.BadRequest, notOffered.StatusCode);

        var ok = await client.PostAsJsonAsync("/api/v1/event/choose-relic", new { relicId });
        ok.EnsureSuccessStatusCode();
        Assert.Contains(relicId, (await LoadAsync(AccountId)).Relics);
    }

    [Fact]
    public async Task Continue_ShowsNextMessageAndChoices_WithJapaneseConditionAndOriginalIndex()
    {
        const string AccountId = "ev-sel-continue";
        var next = new EventEffect.Continue("次の場面", ImmutableArray.Create(
            new EventChoice("お金持ち限定", new EventCondition.MinGold(999), ImmutableArray<EventEffect>.Empty, "", HideWhenUnmet: true),
            new EventChoice("進む", new EventCondition.MinHp(1), ImmutableArray.Create<EventEffect>(new EventEffect.GainGold(5)), "進んだ")));
        var client = await StartWithEventAsync(AccountId, Choice("続く", next));
        var chosen = await client.PostAsJsonAsync("/api/v1/event/choose", new { choiceIndex = 0 });
        chosen.EnsureSuccessStatusCode();
        using (var doc = JsonDocument.Parse(await chosen.Content.ReadAsStringAsync()))
        {
            var ev = doc.RootElement.GetProperty("run").GetProperty("activeEvent");
            Assert.Equal("次の場面", ev.GetProperty("startMessage").GetString());
            Assert.Equal(JsonValueKind.Null, ev.GetProperty("chosenIndex").ValueKind);
            var choice = Assert.Single(ev.GetProperty("choices").EnumerateArray());
            Assert.Equal(1, choice.GetProperty("index").GetInt32());
            Assert.Equal("HP1以上", choice.GetProperty("conditionSummary").GetString());
        }
        var second = await client.PostAsJsonAsync("/api/v1/event/choose", new { choiceIndex = 1 });
        second.EnsureSuccessStatusCode();
        using var done = JsonDocument.Parse(await second.Content.ReadAsStringAsync());
        Assert.Equal("進んだ", done.RootElement.GetProperty("run").GetProperty("activeEvent").GetProperty("resultMessage").GetString());
        Assert.Equal(5, (await LoadAsync(AccountId)).Gold);
    }

    [Fact]
    public async Task ModifyStat_IsExposedOnSnapshot()
    {
        const string AccountId = "ev-sel-stat";
        var client = await StartWithEventAsync(AccountId, Choice("鍛える",
            new EventEffect.ModifyStat(RunStat.Attack, 2),
            new EventEffect.NextBattle(new PendingBattleEffect(Energy: 1))));
        var chosen = await client.PostAsJsonAsync("/api/v1/event/choose", new { choiceIndex = 0 });
        chosen.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await chosen.Content.ReadAsStringAsync());
        var run = doc.RootElement.GetProperty("run");
        Assert.Equal(2, run.GetProperty("statBonuses").GetProperty("attack").GetInt32());
        Assert.Equal("次の戦闘でエナジー+1", Assert.Single(run.GetProperty("pendingBattleEffects").EnumerateArray()).GetString());
    }
}
