using RoguelikeCardGame.Core.Battle.Projection;
using RoguelikeCardGame.Server.Dtos;
using RoguelikeCardGame.Server.Services.Rooms;

namespace RoguelikeCardGame.Server.Services;

/// <summary>同じジャーナルを各席から読めるよう、返す時にだけ閲覧者の予告を選ぶ。</summary>
internal readonly record struct BattleIntentView(string? MemberId, bool InRoom)
{
    internal static BattleIntentView From(HttpContext context, string? actingParticipantId)
    {
        if (RunAccess.Of(context) is { } room) return new(room.SeatMemberId, true);
        var member = context.Request.Query[RunMemberScope.QueryKey].ToString();
        return new(string.IsNullOrWhiteSpace(member) ? actingParticipantId : member, false);
    }

    public BattleStateDto Select(BattleStateDto state)
    {
        if (MemberId is null || (!state.Enemies.Any(enemy => enemy.IntentByMember != null)
            && state.Outlook?.Enemies.Any(row => row.ByMember != null) != true)) return state;
        var member = MemberId;
        bool room = InRoom;
        var enemies = state.Enemies.Select(enemy =>
            enemy.IntentByMember?.TryGetValue(member, out var intent) == true
                ? enemy with { Intent = intent, IntentByMember = room ? null : enemy.IntentByMember }
                : enemy).ToArray();
        return state with
        {
            Enemies = enemies,
            Outlook = state.Outlook is null ? null : state.Outlook with
            {
                Enemies = state.Outlook.Enemies.Select(row =>
                {
                    if (row.ByMember?.TryGetValue(member, out var attack) == true)
                        row = row with { ReservedHpLoss = attack.ReservedHpLoss, KillableByReserved = attack.KillableByReserved };
                    if (enemies.FirstOrDefault(e => e.InstanceId == row.InstanceId)?.Intent is { } intent)
                        row = row with { AttackTotal = BattleOutlookProjector.AttackTotal(
                            intent.AttackSingle, intent.AttackRandom, intent.AttackAll) };
                    return row;
                }).ToArray(),
            },
        };
    }

    private BattleReplayEntryDto Entry(BattleReplayEntryDto entry) => entry with
    {
        StateBefore = entry.StateBefore is null ? null : Select(entry.StateBefore),
        StateAfter = entry.StateAfter is null ? null : Select(entry.StateAfter),
    };

    public BattleReplayDto Select(BattleReplayDto feed) =>
        MemberId is null ? feed : feed with { Entries = feed.Entries.Select(Entry).ToArray() };

    public BattleActionResponseDto Select(BattleActionResponseDto response)
    {
        if (MemberId is null) return response;
        var state = Select(response.State);
        // ToActionResponse は全ステップで同じ最終状態を共有する。
        return response with
        {
            State = state,
            InitialState = response.InitialState is null ? null : Select(response.InitialState),
            Steps = state == response.State ? response.Steps :
                response.Steps.Select(step => step with { SnapshotAfter = state }).ToArray(),
            AutoEntries = response.AutoEntries?.Select(Entry).ToArray(),
        };
    }
}
