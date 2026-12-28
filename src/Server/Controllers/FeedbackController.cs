using Microsoft.AspNetCore.Mvc;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.FileBacked;
using RoguelikeCardGame.Server.Services.Rooms;

namespace RoguelikeCardGame.Server.Controllers;

[ApiController]
[Route("api/v1/feedback")]
public sealed class FeedbackController(FeedbackLog log, ISaveRepository saves, RoomService rooms) : ControllerBase
{
    public sealed record FeedbackRequest(string? Text, string? Build, string? Screen, bool Room);

    [HttpPost]
    public async Task<IActionResult> Post(FeedbackRequest request, CancellationToken ct)
    {
        // 既存の認証ミドルウェアが存在・トークンを照合し、保存済みの表記にそろえる。
        var accountId = Request.Headers["X-Account-Id"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(accountId))
            return Problem(statusCode: 400, title: "ヘッダ X-Account-Id が必要です。");
        try { AccountIdValidator.Validate(accountId); }
        catch (ArgumentException ex) { return Problem(statusCode: 400, title: ex.Message); }

        var text = request.Text?.Trim();
        if (text is not { Length: >= 1 and <= 1000 })
            return Problem(statusCode: 400, title: "感想は前後の空白を除いて1〜1000字で入力してください。");
        if (request.Screen is not ("map" or "battle" or "event" or "reward" or "merchant" or "rest" or "relic"))
            return Problem(statusCode: 400, title: "画面名（screen）が正しくありません。");
        if (request.Build?.Length > 64)
            return Problem(statusCode: 400, title: "版の印（build）は64字以内で入力してください。");

        var runId = await CurrentRunIdAsync(accountId, request.Room, ct);
        if (!await log.TryAppendAsync(accountId, text, request.Build, request.Screen, request.Room, runId, ct))
            return Problem(statusCode: 429, title: "感想は1時間に10件までです。時間を空けてお試しください。");
        return Ok(new { ok = true });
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
