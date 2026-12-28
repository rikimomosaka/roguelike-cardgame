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
    IWebHostEnvironment environment) : ControllerBase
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
        var attempt = log.Begin(accountId, ClientAddress());
        if (attempt.Reason != null)
            await log.RejectAsync(attempt, attempt.Reason, Request.ContentLength, null);
        else
            await ReadAsync(attempt, HttpContext.RequestAborted);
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

    private async Task ReadAsync(FeedbackAttempt attempt, CancellationToken ct)
    {
        // MVC の自動バインドより先に上限を判定。長さ不明でも上限+1バイトまでしか読まない。
        long? bytes = Request.ContentLength;
        if (bytes > MaxBytes)
        {
            await log.RejectAsync(attempt, "size", bytes, null);
            return;
        }
        if (!Request.HasJsonContentType())
        {
            await log.RejectAsync(attempt, "json", bytes, null);
            return;
        }
        FeedbackSubmission? input;
        try
        {
            var buffer = new byte[MaxBytes + 1];
            int read = await Request.Body.ReadAtLeastAsync(buffer, buffer.Length, throwOnEndOfStream: false, ct);
            bytes = read;
            if (read > MaxBytes)
            {
                await log.RejectAsync(attempt, "size", bytes, null);
                return;
            }
            input = JsonSerializer.Deserialize<FeedbackSubmission>(buffer.AsSpan(0, read), Json);
        }
        catch (JsonException)
        {
            // 解析例外に含まれうる入力の一部もログへ渡さない。
            input = null;
        }
        catch (BadHttpRequestException ex)
        {
            await log.RejectAsync(attempt, ex.StatusCode == 413 ? "size" : "json", bytes, null);
            return;
        }
        if (input == null)
        {
            await log.RejectAsync(attempt, "json", bytes, null);
            return;
        }
        var reason = FeedbackContent.Check(input, out var accepted);
        if (reason != null)
        {
            await log.RejectAsync(attempt, reason, bytes, input.Text?.Length);
            return;
        }
        var runId = await CurrentRunIdAsync(attempt.AccountId, accepted!.Room == true, ct);
        await log.AcceptAsync(attempt, accepted, runId);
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
