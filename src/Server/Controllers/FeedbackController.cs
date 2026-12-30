using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.FileBacked;
using RoguelikeCardGame.Server.Services.Rooms;

namespace RoguelikeCardGame.Server.Controllers;

[ApiController]
[Route("api/v1/feedback")]
public sealed class FeedbackController(FeedbackLog log, ISaveRepository saves, RoomService rooms,
    IHistoryRepository history, IWebHostEnvironment environment) : ControllerBase
{
    internal const int MaxBytes = 8192;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        MaxDepth = 4, AllowDuplicateProperties = false, PropertyNameCaseInsensitive = false,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
    };

    [HttpPost]
    [RequestSizeLimit(64 * 1024)]
    public async Task<IActionResult> Post()
    {
        // 既存の認証ミドルウェアが存在・トークンを照合し、保存済みの表記にそろえる。
        var accountId = Request.Headers["X-Account-Id"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(accountId))
            return Problem(statusCode: 400, title: "ヘッダ X-Account-Id が必要です。");
        try { AccountIdValidator.Validate(accountId); }
        catch (ArgumentException ex) { return Problem(statusCode: 400, title: ex.Message); }

        // 読み残しが Kestrel の上限を超えると、応答後のドレインで接続が切れる。
        // HTTP/1.x は成否・サイズによらず次の送信を新しい接続にする。
        if (HttpProtocol.IsHttp11(Request.Protocol) || HttpProtocol.IsHttp10(Request.Protocol))
            Response.Headers.Connection = "close";
        // 回数は、今までどおり本文を読む前に数える（断る送信の本文は読まない）。
        // どの枠で数えるか（感想・落ちた知らせ）は、本文を読まなくても分かるよう URL の ?kind=crash で受ける。
        // 本文の kind が URL と食い違う送信は、数えた枠のまま "kind" で断る（別の枠を借りて送れない）。
        var declared = Request.Query["kind"].ToString() == FeedbackContent.Crash ? FeedbackContent.Crash : FeedbackContent.Note;
        var attempt = log.Begin(accountId, ClientAddress(), declared);
        if (attempt.Reason != null)
        {
            await log.RejectAsync(attempt, attempt.Reason, Request.ContentLength, null);
            return Ok(new { ok = true });
        }
        var (input, failure, bytes) = await ReadAsync(HttpContext.RequestAborted);
        if (failure != null || input == null)
            await log.RejectAsync(attempt, failure ?? "json", bytes, null);
        else if (FeedbackContent.KindOf(input) != declared)
            await log.RejectAsync(attempt, "kind", bytes, input.Text?.Length);
        else
            await CheckAsync(attempt, input, bytes, HttpContext.RequestAborted);
        return Ok(new { ok = true });
    }

    private IPAddress? ClientAddress()
    {
        var peer = HttpContext.Connection.RemoteIpAddress;
        if (peer?.IsIPv4MappedToIPv6 == true) peer = peer.MapToIPv4();
        // share.ps1 の localhost 限定の中継を信頼する。X-Forwarded-For は一切使わない。
        if (environment.IsEnvironment("Share") && peer != null && IPAddress.IsLoopback(peer)
            && Request.Headers["CF-Connecting-IP"] is { Count: 1 } values
            && IPAddress.TryParse(values[0], out var visitor))
            return visitor.IsIPv4MappedToIPv6 ? visitor.MapToIPv4() : visitor;
        return peer;
    }

    /// <summary>本文を読む。読めない時は理由（size・json）を返し、解析例外も入力の一部も外へ出さない。</summary>
    private async Task<(FeedbackSubmission? Input, string? Failure, long? Bytes)> ReadAsync(CancellationToken ct)
    {
        // MVC の自動バインドより先に上限を判定。長さ不明でも上限+1バイトまでしか読まない。
        long? bytes = Request.ContentLength;
        if (bytes > MaxBytes) return (null, "size", bytes);
        if (!Request.HasJsonContentType()) return (null, "json", bytes);
        try
        {
            var buffer = new byte[MaxBytes + 1];
            int read = await Request.Body.ReadAtLeastAsync(buffer, buffer.Length, throwOnEndOfStream: false, ct);
            bytes = read;
            if (read > MaxBytes) return (null, "size", bytes);
            var input = JsonSerializer.Deserialize<FeedbackSubmission>(buffer.AsSpan(0, read), Json);
            return input == null ? (null, "json", bytes) : (input, null, bytes);
        }
        catch (JsonException)
        {
            // 解析例外に含まれうる入力の一部もログへ渡さない。
            return (null, "json", bytes);
        }
        catch (BadHttpRequestException ex)
        {
            return (null, ex.StatusCode == 413 ? "size" : "json", bytes);
        }
    }

    private async Task CheckAsync(FeedbackAttempt attempt, FeedbackSubmission input, long? bytes, CancellationToken ct)
    {
        var reason = FeedbackContent.Check(input, out var accepted);
        if (reason != null)
        {
            await log.RejectAsync(attempt, reason, bytes, input.Text?.Length);
            return;
        }
        // 結果の画面は、旅が終わった直後。その旅の番号は、いちばん新しい旅の記録にある。
        var runId = accepted!.Screen == "result"
            ? await LastRunIdAsync(attempt.AccountId, ct)
            : await CurrentRunIdAsync(attempt.AccountId, accepted.Room == true, ct);
        await log.AcceptAsync(attempt, accepted, runId);
    }

    private async Task<string?> LastRunIdAsync(string accountId, CancellationToken ct)
    {
        try
        {
            var list = await history.ListAsync(accountId, ct);
            return list.Count > 0 ? list[0].RunId : null;
        }
        catch (IOException)
        {
            return null;
        }
    }

    private async Task<string?> CurrentRunIdAsync(string accountId, bool room, CancellationToken ct)
    {
        var key = accountId;
        if (room)
        {
            if (!rooms.Enabled || rooms.SeatOf(accountId) is not { Room.Phase: RoomPhase.InRun } seat)
                return null;
            key = RunSlots.RoomKey(seat.Room.HostAccountId);
        }
        try
        {
            var run = await saves.TryLoadAsync(key, ct);
            return run?.Progress == RunProgress.InProgress ? run.RunId : null;
        }
        catch (IOException)
        {
            // セーブを読めない時の感想も受け取る。
            return null;
        }
    }
}
