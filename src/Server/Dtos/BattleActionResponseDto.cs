using System.Collections.Generic;

namespace RoguelikeCardGame.Server.Dtos;

public sealed record BattleActionResponseDto(
    BattleStateDto State,
    IReadOnlyList<BattleEventStepDto> Steps)
{
    /// <summary>戦闘開始の応答だけ: 登場時行動を使う直前の状態（登場時行動が無い時は null）。画面はこれを先に出す。</summary>
    public BattleStateDto? InitialState { get; init; }

    /// <summary>
    /// AUTO（auto-play）の応答だけ: CPU がこの命令で使ったカードの記録（前後の状態つき、使った順）。
    /// 画面はこれを 1 枚ずつ再生してから、<see cref="Steps"/>（READY と、そろった時のターンの解決）を流す。
    /// </summary>
    public IReadOnlyList<BattleReplayEntryDto>? AutoEntries { get; init; }
}
