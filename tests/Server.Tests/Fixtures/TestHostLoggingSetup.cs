using System.Runtime.CompilerServices;

namespace RoguelikeCardGame.Server.Tests.Fixtures;

/// <summary>
/// テストで起こすサーバー（WebApplicationFactory）は、Windows のイベントログへ書かない。
/// 既定のホストは Windows でイベントログの出力先を足し、警告以上を書こうとする。書けない環境（権限の無い利用者・
/// 囲われた実行環境）では、警告を出すテスト（感想の API・戦闘の確定の失敗など）だけが、コードと関係なく落ちていた。
/// 本番の設定は変えない。テストの実行中だけ、環境変数で「EventLog には何も出さない」を渡す（全部の factory に効く）。
/// </summary>
internal static class TestHostLoggingSetup
{
    internal const string EventLogLevel = "Logging__EventLog__LogLevel__Default";

#pragma warning disable CA2255 // テスト用の初期化（ライブラリではない）
    [ModuleInitializer]
#pragma warning restore CA2255
    internal static void Initialize()
    {
        if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(EventLogLevel)))
            Environment.SetEnvironmentVariable(EventLogLevel, "None");
    }
}
