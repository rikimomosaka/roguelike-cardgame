using System;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using RoguelikeCardGame.Server.Abstractions;

namespace RoguelikeCardGame.Server.Services.Rooms;

/// <summary>
/// ルームのランへの入り方。<see cref="AccountId"/> は要求した人、<see cref="RunKey"/> はランの保存先（ホストの別枠）、
/// <see cref="SeatMemberId"/> はその人の席（操作できるのは、このメンバーだけ）。
/// </summary>
public sealed record RunAccessResult(string AccountId, string RunKey, string SeatMemberId, Room Room)
{
    public bool IsHost => string.Equals(SeatMemberId, Room.Seats[0].MemberId, StringComparison.Ordinal);
}

/// <summary>
/// 要求に <c>X-Run-Slot: room</c> が付いていれば、要求した人の席から保存先とメンバーを決める（2026-12-07〜）。
/// 本人確認の後（Program.cs）に <see cref="TryEnter"/> を呼び、結果を要求に載せる。ランの API は、アカウント ID の代わりに
/// <see cref="RunKeyOf"/> の保存先を使う。ヘッダの無い要求（1 人のラン・1 人で複数キャラのラン）には何もしない。
/// </summary>
public static class RunAccess
{
    private const string ItemKey = "rcg.runAccess";
    private const string ApiRoot = "/api/v1";
    private static readonly string[] RunApiRoots = { "/runs", "/event", "/merchant", "/rest", "/act-start", "/debug" };

    /// <summary>この要求がルームのランの物なら、その入り方。違えば null。</summary>
    public static RunAccessResult? Of(HttpContext context) =>
        context.Items.TryGetValue(ItemKey, out var value) ? value as RunAccessResult : null;

    /// <summary>ランの保存先。ルームのランはホストの別枠、ほかは今までどおり。</summary>
    public static string RunKeyOf(HttpContext context, string accountId) => Of(context)?.RunKey ?? accountId;

    /// <summary>ランの持ち主が居るか。ルームのランは席を確かめてあるので居る。ほかは今までどおりアカウントを調べる。</summary>
    public static Task<bool> OwnerExistsAsync(
        HttpContext context, IAccountRepository accounts, string accountOrRunKey, CancellationToken ct) =>
        Of(context) is not null ? Task.FromResult(true) : accounts.ExistsAsync(accountOrRunKey, ct);

    /// <summary>
    /// ルームのランの要求なら、席を調べて要求に載せる。断る時は理由を返す（返り値が null なら通してよい）。
    /// </summary>
    public static (int Status, string Title)? TryEnter(HttpContext context, string accountId, RoomService rooms)
    {
        var request = context.Request;
        if (!string.Equals(request.Headers[RunSlots.Header].ToString(), RunSlots.Room, StringComparison.Ordinal))
            return null;

        // ランの API だけが対象。ロビー・図鑑・設定などは、ヘッダが付いていても今までどおり。
        string requestPath = request.Path.Value ?? string.Empty;
        if (!RunApiRoots.Any(root =>
                requestPath.StartsWith(ApiRoot + root, StringComparison.OrdinalIgnoreCase)))
            return null;

        var seat = rooms.Enabled ? rooms.SeatOf(accountId) : null;
        if (seat is not { Room.Phase: RoomPhase.InRun } found)
            return (StatusCodes.Status404NotFound, "ルームのランがありません。");

        var access = new RunAccessResult(
            accountId, RunSlots.RoomKey(found.Room.HostAccountId), found.Seat.MemberId, found.Room);

        // 操作できるのは自分の席のメンバーだけ。
        if (request.Query.TryGetValue(RunMemberScope.QueryKey, out var requested)
            && !string.IsNullOrWhiteSpace(requested)
            && !string.Equals(requested.ToString(), access.SeatMemberId, StringComparison.Ordinal))
            return (StatusCodes.Status403Forbidden, "ほかの人のキャラクターは操作できません。");

        if (!HttpMethods.IsGet(request.Method))
        {
            string path = request.Path.Value ?? string.Empty;
            bool Is(string tail) => path.Equals(ApiRoot + tail, StringComparison.OrdinalIgnoreCase);
            if (Is("/runs/new") || Is("/runs/playtest"))
                return (StatusCodes.Status400BadRequest, "ルームのランは、ロビーから開始します。");
            // 進行役（ホスト）だけの操作: あきらめる、経過時間、全員 CPU の時の「進める」、開発用の操作。
            bool hostOnly = Is("/runs/current/abandon") || Is("/runs/current/return-home")
                || Is("/runs/current/heartbeat")
                || Is("/runs/current/battle/advance")
                || path.StartsWith(ApiRoot + "/debug", StringComparison.OrdinalIgnoreCase);
            if (hostOnly && !access.IsHost)
                return (StatusCodes.Status403Forbidden, "この操作はホストだけができます。");
        }

        context.Items[ItemKey] = access;
        return null;
    }
}

/// <summary>
/// ルームのランの戦闘のコマンド: 要求の <c>ParticipantId</c> を自分の席にそろえる。
/// 付いていなければ席を補い、ほかの人の席なら 403。ルームでない要求には何もしない。
/// </summary>
public sealed class RoomSeatParticipantFilter : IActionFilter, IResultFilter
{
    /// <summary>ルームのランの応答: ランの状態に、席・在席・行き先の票を添える（応答を作る全部の API に効く）。</summary>
    public void OnResultExecuting(ResultExecutingContext context)
    {
        var access = RunAccess.Of(context.HttpContext);
        if (access is null
            || context.Result is not ObjectResult { Value: Dtos.RunSnapshotDto snapshot } result)
            return;
        var services = context.HttpContext.RequestServices;
        var rooms = (RoomService)services.GetService(typeof(RoomService))!;
        var presence = (RoomPresence)services.GetService(typeof(RoomPresence))!;
        var room = rooms.FindByCode(access.Room.Code) ?? access.Room;
        result.Value = snapshot with
        {
            Run = snapshot.Run with
            {
                Room = new Dtos.RoomRunDto(
                    room.Code,
                    access.SeatMemberId,
                    room.HostAccountId,
                    room.Seats
                        .Select(seat => new Dtos.RoomRunSeatDto(
                            seat.MemberId, seat.AccountId, presence.IsConnected(seat.AccountId)))
                        .ToList(),
                    rooms.DestinationVotes(room.Code),
                    rooms.HostGraceEndsAt(room, presence)),
            },
        };
    }

    public void OnResultExecuted(ResultExecutedContext context)
    {
    }

    public void OnActionExecuting(ActionExecutingContext context)
    {
        var access = RunAccess.Of(context.HttpContext);
        if (access is null) return;

        // 中身の無い命令は、席をそろえられない（サーバーは「最初の主人公」= ホストの物として扱う）ので断る。
        foreach (var parameter in context.ActionDescriptor.Parameters)
        {
            var participantProperty = parameter.ParameterType.GetProperty(
                "ParticipantId", BindingFlags.Public | BindingFlags.Instance);
            if (participantProperty is null || participantProperty.PropertyType != typeof(string)) continue;
            if (context.ActionArguments.TryGetValue(parameter.Name, out var bound) && bound is not null) continue;
            context.Result = new ObjectResult(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "ルームのランの命令には、中身（participantId）が要ります。",
            })
            { StatusCode = StatusCodes.Status400BadRequest };
            return;
        }

        foreach (var argument in context.ActionArguments.Values.Where(value => value is not null))
        {
            var property = argument!.GetType().GetProperty(
                "ParticipantId", BindingFlags.Public | BindingFlags.Instance);
            if (property is null || property.PropertyType != typeof(string)) continue;

            string? requested = property.GetValue(argument) as string;
            if (string.IsNullOrWhiteSpace(requested))
            {
                if (property.CanWrite) property.SetValue(argument, access.SeatMemberId);
                continue;
            }
            if (!string.Equals(requested, access.SeatMemberId, StringComparison.Ordinal))
            {
                context.Result = new ObjectResult(new ProblemDetails
                {
                    Status = StatusCodes.Status403Forbidden,
                    Title = "ほかの人のキャラクターは操作できません。",
                })
                { StatusCode = StatusCodes.Status403Forbidden };
                return;
            }
        }
    }

    public void OnActionExecuted(ActionExecutedContext context)
    {
    }
}
