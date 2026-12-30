using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using RoguelikeCardGame.Server.Tests.Controllers;

namespace RoguelikeCardGame.Server.Tests.Fixtures;

public sealed class TestHostLoggingSetupTests
{
    [Fact]
    public void Test_hosts_never_write_to_the_windows_event_log()
    {
        // 本番の設定ファイルには書かず、テストの実行中だけ環境変数で渡している（TestHostLoggingSetup）。
        using var app = new TempDataFactory();
        var config = app.Services.GetRequiredService<IConfiguration>();
        Assert.Equal("None", config["Logging:EventLog:LogLevel:Default"]);
    }
}
