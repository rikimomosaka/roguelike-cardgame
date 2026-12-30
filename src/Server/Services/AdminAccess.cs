using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Mvc.ApplicationModels;
using Microsoft.Extensions.Options;
using RoguelikeCardGame.Server.Abstractions;

namespace RoguelikeCardGame.Server.Services;

// 旧実装は単体試験用に残す。開発環境でも Debug は新しい層スキップだけを登録する。
public sealed class DisableLegacyAdmin(bool development) : IApplicationModelConvention
{
    public void Apply(ApplicationModel model)
    {
        foreach (var c in model.Controllers.ToArray())
        {
            if (development && c.ControllerType.AsType() == typeof(Controllers.DebugController))
            {
                foreach (var action in c.Actions.Where(a => a.ActionMethod.Name != nameof(Controllers.DebugController.SkipAct)).ToArray())
                    c.Actions.Remove(action);
            }
            else if (c.ControllerName.StartsWith("Dev", StringComparison.Ordinal) || c.ControllerName == "Debug")
                model.Controllers.Remove(c);
        }
    }
}

internal sealed class AdminRegistrationException(string message) : InvalidOperationException(message);

public sealed class AdminAccess(IWebHostEnvironment env, IConfiguration config, IOptions<DataStorageOptions> data,
    IAccountRepository accounts, AccountTokenService tokens, TimeProvider clock, LoginThrottle throttle)
{
    private const string AdminId = "test";
    public string Root { get; } = Path.GetFullPath(Path.Combine(data.Value.RootDirectory, "admin"));
    private string Registration => Path.Combine(Root, "owner");
    private readonly object gate = new();
    private string? session;
    private string? owner;
    private DateTimeOffset expires;
    public bool Supported => env.IsDevelopment() || (env.IsEnvironment("E2E")
        && Path.GetFileName(Path.GetDirectoryName(Root)) == ".e2e-data");

    internal static string Fingerprint(Account a, string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{a.Id}\n{a.CreatedAt:O}\n{token}")));

    public void CheckStorage()
    {
        for (DirectoryInfo? dir = new(Root); dir != null; dir = dir.Parent)
            if (dir.LinkTarget != null || dir.Exists && dir.Attributes.HasFlag(FileAttributes.ReparsePoint))
                throw new IOException("管理領域にはリンクを使用できません。");
        if (Directory.Exists(Root) && Directory.EnumerateFileSystemEntries(Root)
                .Any(p => File.GetAttributes(p).HasFlag(FileAttributes.ReparsePoint)))
            throw new IOException("管理ファイルにリンクを使用できません。");
    }

    // ログインと同じく検索・照合だけで大小文字を無視し、トークンと登録情報には保存済みの表記を使う。
    private static bool IsAdminId(string? id) => string.Equals(id, AdminId, StringComparison.OrdinalIgnoreCase);

    private async Task<Account?> GetAdminAccount(CancellationToken ct)
    {
        var account = await accounts.GetAsync(AdminId, ct);
        return IsAdminId(account?.Id) ? account : null;
    }

    // HTTP からは呼び出せないローカル登録。パスワード未設定の旧アカウントは拒否する。
    internal async Task Register(string password)
    {
        if (!Supported)
            throw new AdminRegistrationException("この環境では管理者登録できません。開発用の Development 環境で実行してください。");
        var a = await GetAdminAccount(default);
        if (a is null)
            throw new AdminRegistrationException("test アカウントが見つかりません。データの保存先を確認してください。");
        if (string.IsNullOrEmpty(a.PasswordHash))
            throw new AdminRegistrationException("パスワードが未設定です。先に通常のログインで設定してください。");
        if (!PasswordHasher.Verify(password, a.PasswordHash))
            throw new AdminRegistrationException("パスワードが違います。");
        CheckStorage();
        Directory.CreateDirectory(Root);
        var temp = Path.Combine(Root, Guid.NewGuid().ToString("N"));
        File.WriteAllText(temp, Fingerprint(a, tokens.Issue(a)!) + "." + Guid.NewGuid().ToString("N"));
        File.Move(temp, Registration, true);
    }

    public async Task<int> Authorize(HttpContext ctx)
    {
        var req = ctx.Request;
        var ip = ctx.Connection.RemoteIpAddress;
        if (!Supported || ip == null || !IPAddress.IsLoopback(ip)
            || req.Host.Host is not ("localhost" or "127.0.0.1" or "[::1]")
            || req.Headers.Keys.Any(k => k.StartsWith("X-Forwarded-", StringComparison.OrdinalIgnoreCase)
                || k.Equals("Forwarded", StringComparison.OrdinalIgnoreCase))
            || req.Headers.ContainsKey("X-Run-Slot") || req.Query.ContainsKey("memberId")) return 404;
        var origin = req.Headers.Origin.ToString();
        if ((!HttpMethods.IsGet(req.Method) || origin.Length > 0)
            && (!Uri.TryCreate(origin, UriKind.Absolute, out var uri) || !uri.IsLoopback || uri.Port == 4173
                || origin != (config["Admin:Origin"] ?? "http://localhost:5173"))) return 404;
        CheckStorage();
        if (!File.Exists(Registration)) { Revoke(); return 404; }
        var registration = File.ReadAllText(Registration);
        if (string.IsNullOrEmpty(req.Headers["X-Account-Id"]) || string.IsNullOrEmpty(req.Headers[AccountTokenService.HeaderName])) return 401;
        if (!IsAdminId(req.Headers["X-Account-Id"].ToString())) return 404;
        var a = await GetAdminAccount(ctx.RequestAborted);
        var token = req.Headers[AccountTokenService.HeaderName].ToString();
        if (a is not { PasswordHash.Length: > 0 } || !tokens.IsValid(a, token)) return 401;
        if (!registration.StartsWith(Fingerprint(a, token) + ".", StringComparison.Ordinal)) return 404;
        ctx.Items[typeof(Account)] = a;
        ctx.Items[typeof(AdminAccess)] = registration;
        var path = req.Path.Value;
        if (path is "/api/v1/admin/access" or "/api/v1/admin/open" or "/api/v1/admin/logout") return 200;
        lock (gate)
        {
            if (registration != owner || session == null || clock.GetUtcNow() >= expires
                || session != req.Headers["X-Admin-Session"].ToString()) return 401;
            expires = clock.GetUtcNow().AddMinutes(15);
        }
        return 200;
    }

    public IResult Open(HttpContext ctx, string? password)
    {
        var a = (Account)ctx.Items[typeof(Account)]!;
        if (throttle.SecondsUntilAllowed(a.Id) > 0) return Results.StatusCode(429);
        if (string.IsNullOrEmpty(password) || !PasswordHasher.Verify(password, a.PasswordHash!))
        {
            throttle.RecordFailure(a.Id);
            return Results.Unauthorized();
        }
        throttle.RecordSuccess(a.Id);
        lock (gate)
        {
            owner = (string)ctx.Items[typeof(AdminAccess)]!;
            expires = clock.GetUtcNow().AddMinutes(15);
            session = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            return Results.Ok(new { session });
        }
    }

    public void Revoke() { lock (gate) session = null; }
}

public sealed record AdminLogin(string? Password);
