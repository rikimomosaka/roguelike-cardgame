using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Server.Services;

namespace RoguelikeCardGame.Server.Tests.Controllers;

// 旧処理の回帰検査専用。アプリの設定や環境変数から再開できる経路は設けない。
internal static class LegacyControllerFixture
{
    public static void IncludeUnmappedControllers(IWebHostBuilder builder) =>
        builder.ConfigureServices(s => s.PostConfigure<MvcOptions>(o =>
        {
            foreach (var c in o.Conventions.OfType<DisableLegacyAdmin>().ToArray()) o.Conventions.Remove(c);
        }));
}
