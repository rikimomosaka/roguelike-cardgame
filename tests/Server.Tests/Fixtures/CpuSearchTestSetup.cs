using System.Runtime.CompilerServices;
using RoguelikeCardGame.Core.Battle.Engine;

namespace RoguelikeCardGame.Server.Tests.Fixtures;

/// <summary>
/// テストの間は、CPU の探索の「時間の歯止め」を外し、探索の中の想定外の例外をそのまま投げる
/// （遅い機械・並列実行で結果が変わらないように。Core.Tests の同名のクラスと同じ）。
/// </summary>
internal static class CpuSearchTestSetup
{
#pragma warning disable CA2255 // テスト用の初期化（ライブラリではない）
    [ModuleInitializer]
#pragma warning restore CA2255
    internal static void Initialize()
    {
        CpuSearchLimits.Current = CpuSearchLimits.Default with
        {
            MaxMillisecondsPerCall = 0,
            ThrowOnSearchError = true,
        };
    }
}
