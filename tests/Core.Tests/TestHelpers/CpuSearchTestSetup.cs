using System.Runtime.CompilerServices;
using RoguelikeCardGame.Core.Battle.Engine;

namespace RoguelikeCardGame.Core.Tests.TestHelpers;

/// <summary>
/// テストの間は、CPU の探索の「時間の歯止め」を外し、探索の中の想定外の例外をそのまま投げる。
/// 時間の歯止めは遅い機械・並列実行で結果を変えてしまう（貪欲法へ切り替わる）ので、テストでは数の上限だけで決める。
/// 例外を握りつぶして貪欲法へ切り替える本番の動きは、不具合を隠すので、テストでは使わない。
/// どちらの切り替えも、上限を渡せる入口を使う専用のテストで確かめる。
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
