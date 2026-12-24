using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services;
using RoguelikeCardGame.Server.Services.FileBacked;
using RoguelikeCardGame.Server.Services.Rooms;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers(options => options.Filters.Add<RoomSeatParticipantFilter>())
    .AddJsonOptions(opts =>
    {
        opts.JsonSerializerOptions.Converters.Add(
            new System.Text.Json.Serialization.JsonStringEnumConverter());
    });
builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();

builder.Services.Configure<DataStorageOptions>(
    builder.Configuration.GetSection(DataStorageOptions.SectionName));

builder.Services.AddSingleton<IAccountRepository, FileAccountRepository>();
builder.Services.AddSingleton<AccountTokenService>();
builder.Services.AddSingleton<LoginThrottle>(_ => new LoginThrottle());
builder.Services.AddSingleton<IAudioSettingsRepository, FileAudioSettingsRepository>();
builder.Services.AddSingleton<ITutorialProgressRepository, FileTutorialProgressRepository>();
builder.Services.AddSingleton<ISaveRepository, FileSaveRepository>();
builder.Services.AddSingleton<IHistoryRepository, FileHistoryRepository>();
builder.Services.AddSingleton<IBestiaryRepository, FileBestiaryRepository>();

builder.Services.AddSingleton<MapGenerationConfig>(_ => MapGenerationConfigLoader.LoadAct1());
builder.Services.AddSingleton<IDungeonMapGenerator, DungeonMapGenerator>();
// Phase 10.5.J: DataCatalog をミュータブルに保つため Provider 経由に差し替え。
// Provider 自体は Singleton。controller 側は DataCatalog を直 inject しているので、
// Transient で都度 Provider.Current を返すと controller は無修正のまま最新 catalog を見る。
builder.Services.AddSingleton<DataCatalogProvider>();
builder.Services.AddTransient<DataCatalog>(sp =>
    sp.GetRequiredService<DataCatalogProvider>().Current);
builder.Services.AddSingleton<DevContentService>();

// DevCardWriter: override / base / backup の disk I/O を担うヘルパ (DEV 専用)。
// 本番環境でも DI に登録するが、controller 側で IsDevelopment ガードしているので呼ばれない。
builder.Services.AddSingleton<DevCardWriter>(sp =>
{
    var env = sp.GetRequiredService<Microsoft.AspNetCore.Hosting.IWebHostEnvironment>();
    var repoRoot = Path.GetFullPath(Path.Combine(env.ContentRootPath, "..", ".."));
    var overrideRoot = Path.Combine(repoRoot, "data-local", "dev-overrides");
    var baseCardsDir = Path.Combine(repoRoot, "src", "Core", "Data", "Cards");
    var backupRoot = Path.Combine(repoRoot, "data-local", "backups");
    return new DevCardWriter(overrideRoot, baseCardsDir, backupRoot);
});
// DevRelicWriter: relic 用 (Phase 10.5.L1)。card と並列に override/base/backup を扱う。
builder.Services.AddSingleton<DevRelicWriter>(sp =>
{
    var env = sp.GetRequiredService<Microsoft.AspNetCore.Hosting.IWebHostEnvironment>();
    var repoRoot = Path.GetFullPath(Path.Combine(env.ContentRootPath, "..", ".."));
    var overrideRoot = Path.Combine(repoRoot, "data-local", "dev-overrides");
    var baseRelicsDir = Path.Combine(repoRoot, "src", "Core", "Data", "Relics");
    var backupRoot = Path.Combine(repoRoot, "data-local", "backups");
    return new DevRelicWriter(overrideRoot, baseRelicsDir, backupRoot);
});
builder.Services.AddSingleton<RunStartService>(sp =>
{
    var provider = sp.GetRequiredService<DataCatalogProvider>();
    return new RunStartService(
        sp.GetRequiredService<IDungeonMapGenerator>(),
        provider.CurrentMapConfig,
        sp.GetRequiredService<ISaveRepository>(),
        catalogSource: () => provider.Current,
        mapConfigSource: () => provider.CurrentMapConfig);
});
builder.Services.AddSingleton<BattleSessionStore>();
builder.Services.AddSingleton<RunFinisher>();
builder.Services.AddSignalR();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<RoomPresence>(sp => new RoomPresence(sp.GetRequiredService<TimeProvider>()));
// 見張り: 席を外した人を CPU へ渡す・戻った人へ返す・ホストが戻らないランを終える（1 秒ごと）。
builder.Services.AddSingleton<RoomWatchdog>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<RoomWatchdog>());
builder.Services.AddSingleton<RoomNotifier>();

// ルームで集まる協力プレイ（設定 Rooms）。
builder.Services.Configure<RoomOptions>(builder.Configuration.GetSection(RoomOptions.SectionName));
builder.Services.AddSingleton<RoomService>(sp =>
{
    var provider = sp.GetRequiredService<DataCatalogProvider>();
    return new RoomService(
        sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<RoomOptions>>().Value,
        sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<DataStorageOptions>>().Value.RootDirectory,
        () => provider.Current,
        CharacterAvailability.FromConfiguration(sp.GetRequiredService<IConfiguration>()),
        sp.GetRequiredService<RunStartService>());
});

const string CorsPolicyName = "ClientCors";
var allowedOrigins = builder.Configuration
    .GetSection("Cors:AllowedOrigins")
    .Get<string[]>() ?? Array.Empty<string>();

builder.Services.AddCors(options =>
{
    options.AddPolicy(CorsPolicyName, policy =>
    {
        if (allowedOrigins.Length > 0)
        {
            policy.WithOrigins(allowedOrigins)
                .AllowAnyHeader()
                .AllowAnyMethod();
        }
    });
});

// 戦闘の返事は大きい（主人公 4 人の行動の記録は 7 MB を超える）ので、受け取れる相手には gzip で送る（20 分の 1 ほどになる）。
// Brotli は使わない: 速い設定では、この返事では gzip より大きく遅かった。
// HTTPS では圧縮しない既定は変えない（共有の時は、手前の vite とこのサーバーの間が HTTP）。
builder.Services.AddResponseCompression(options =>
{
    options.MimeTypes = ["application/json", "application/problem+json"];
    options.Providers.Add<GzipCompressionProvider>();
});
builder.Services.Configure<GzipCompressionProviderOptions>(options =>
    options.Level = System.IO.Compression.CompressionLevel.Optimal);

var app = builder.Build();

app.UseResponseCompression();

// CPU の探索が不具合・時間切れで貪欲法へ切り替えたら、ログに残す（本番は握りつぶして戦闘を続けるので、残さないと気づけない）。
CpuSearchLogging.Attach(app.Services.GetRequiredService<Microsoft.Extensions.Logging.ILoggerFactory>());

if (app.Environment.IsDevelopment() || app.Environment.IsEnvironment("E2E"))
{
    app.MapOpenApi();
}

app.UseCors(CorsPolicyName);
app.UseExceptionHandler();
app.UseStatusCodePages();

// パス区切り文字を URL エンコードで迂回する試行 (%2F / %5C) を 400 で拒否する。
// ルーティングは %2F を '/' に復号してセグメント分割するため、事前に rawPath で判定する。
app.Use(async (context, next) =>
{
    var path = context.Request.Path.Value ?? string.Empty;
    if (path.Contains("%2F", StringComparison.OrdinalIgnoreCase) ||
        path.Contains("%5C", StringComparison.OrdinalIgnoreCase))
    {
        context.Response.StatusCode = StatusCodes.Status400BadRequest;
        await context.Response.WriteAsync("エンコードされたパス区切り文字は許可されていません。");
        return;
    }
    await next();
});

// Resolve the stored account first. Besides keeping filesystem-backed repositories portable
// across case-sensitive and case-insensitive hosts, this prevents arbitrary unknown header
// values from permanently allocating entries in BattleSessionStore's command-gate table.
// Run state and battle state are both read-modify-write resources, so every mutation for the
// same canonical account is serialized.
app.Use(async (context, next) =>
{
    var request = context.Request;
    bool isApiMutation = request.Path.StartsWithSegments(
            new PathString("/api/v1"), StringComparison.OrdinalIgnoreCase)
        && (HttpMethods.IsPost(request.Method)
            || HttpMethods.IsPut(request.Method)
            || HttpMethods.IsPatch(request.Method)
            || HttpMethods.IsDelete(request.Method));

    if (!request.Path.StartsWithSegments(
            new PathString("/api/v1"), StringComparison.OrdinalIgnoreCase)
        || !request.Headers.TryGetValue("X-Account-Id", out var rawAccountId))
    {
        await next();
        return;
    }

    // Controllers consistently use the first header value; do the same so an additional
    // header value cannot make middleware and controller resolve different identities.
    var accountId = rawAccountId.FirstOrDefault();
    if (string.IsNullOrWhiteSpace(accountId))
    {
        await next();
        return;
    }

    // ヘッダーには日本語などをそのまま入れられないので、画面はアカウント ID を % の形で送る。ここで元に戻す
    // （英数字だけの ID は % を含まないので、そのまま）。後ろのコントローラーも戻した ID を読む。
    if (accountId.Contains('%'))
    {
        accountId = Uri.UnescapeDataString(accountId);
        request.Headers["X-Account-Id"] = accountId;
    }

    Account? account;
    try
    {
        var accounts = context.RequestServices.GetRequiredService<IAccountRepository>();
        account = await accounts.GetAsync(accountId, context.RequestAborted);
    }
    catch (ArgumentException)
    {
        // Invalid values remain the controller's responsibility so its existing
        // ProblemDetails/status stays unchanged.
        await next();
        return;
    }

    if (account is null)
    {
        bool isAccountCreation = HttpMethods.IsPost(request.Method)
            && request.Path.Equals(
                new PathString("/api/v1/accounts"), StringComparison.OrdinalIgnoreCase);
        if (isApiMutation && !isAccountCreation)
        {
            // Do not let an unknown-ID mutation race account creation between this lookup
            // and a controller lookup. Account creation itself has its own repository gate.
            await Results.Problem(
                statusCode: StatusCodes.Status404NotFound,
                title: $"アカウントが見つかりません: {accountId}")
                .ExecuteAsync(context);
            return;
        }

        // Reads and account creation keep their endpoint-specific response behavior.
        await next();
        return;
    }

    // パスワードを設定済みのアカウントは、ログインで受け取ったトークンが無いと操作できない
    // （ID を知っているだけの他人が遊んだり上書きしたりできないようにする）。
    // 作成とログインそのものは本人確認の入口なので対象外。パスワード未設定のアカウントは従来どおり通す。
    bool isAuthEntry = HttpMethods.IsPost(request.Method)
        && (request.Path.Equals(
                new PathString("/api/v1/accounts"), StringComparison.OrdinalIgnoreCase)
            || request.Path.Equals(
                new PathString("/api/v1/accounts/login"), StringComparison.OrdinalIgnoreCase));
    if (!isAuthEntry && !string.IsNullOrEmpty(account.PasswordHash))
    {
        var tokens = context.RequestServices.GetRequiredService<AccountTokenService>();
        var token = request.Headers[AccountTokenService.HeaderName].FirstOrDefault();
        if (!tokens.IsValid(account, token))
        {
            await Results.Problem(
                statusCode: StatusCodes.Status401Unauthorized,
                title: "ログインし直してください。")
                .ExecuteAsync(context);
            return;
        }
    }

    // Downstream repositories use account IDs as filenames. Always give them the exact stored
    // spelling so Alice/alice behaves identically on Linux and Windows.
    request.Headers["X-Account-Id"] = account.Id;

    // ルームのラン（X-Run-Slot: room）: 要求した人の席から、保存先（ホストの別枠）とメンバーを決める。
    // 席が無い・ほかの人のキャラを操作しようとした・ホストだけの操作は、ここで断る。
    var roomRefusal = RunAccess.TryEnter(
        context, account.Id, context.RequestServices.GetRequiredService<RoomService>());
    if (roomRefusal is { } refusal)
    {
        await Results.Problem(statusCode: refusal.Status, title: refusal.Title).ExecuteAsync(context);
        return;
    }
    var roomAccess = RunAccess.Of(context);
    if (!isApiMutation)
    {
        await next();
        return;
    }

    var sessions = context.RequestServices.GetRequiredService<BattleSessionStore>();
    // 同じランへの変更は 1 本に並べる。ルームのランは、席の全員が同じ保存先で並ぶ。
    await using var commandLock = await sessions.AcquireCommandLockAsync(
        RunAccess.RunKeyOf(context, account.Id), context.RequestAborted);
    await next();

    // ルームのランへの変更が成功したら、同じルームの全員へ「変わった」と知らせる（画面は取り直す）。
    if (roomAccess is not null && context.Response.StatusCode is >= 200 and < 300)
    {
        if (!context.Items.ContainsKey("DuplicateBattleCommand")
            && !request.Path.Value!.EndsWith("/heartbeat", StringComparison.OrdinalIgnoreCase))
            context.RequestServices.GetRequiredService<RoomPresence>().Touch(account.Id);
        await context.RequestServices.GetRequiredService<RoomNotifier>()
            .AfterRunMutationAsync(roomAccess, request.Path);
    }
});

// ルームのハブ: 席にいる本人だけがつなげる。
app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments(new PathString(RoguelikeCardGame.Server.Hubs.RoomHub.Path))
        && await RoguelikeCardGame.Server.Hubs.RoomHub.AuthorizeAsync(context) is { } refused)
    {
        context.Response.StatusCode = refused;
        return;
    }
    await next();
});

// ルームの知らせを、起動時からつないでおく（ルームの変化 → ハブ）。
app.Services.GetRequiredService<RoomNotifier>();
app.MapHub<RoguelikeCardGame.Server.Hubs.RoomHub>(RoguelikeCardGame.Server.Hubs.RoomHub.Path);

app.MapControllers();

app.Run();

public partial class Program { }
