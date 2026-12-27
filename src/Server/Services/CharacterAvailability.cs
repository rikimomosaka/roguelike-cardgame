using System;
using System.Collections.Generic;
using Microsoft.Extensions.Configuration;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Server.Services;

/// <summary>
/// どのキャラクターで遊べるか（2026-12-05〜）。設定 <c>Characters:PlayableClasses</c> のクラスと <c>Characters:PlayableIds</c> で個別に指定したキャラを選べる。
/// それ以外のクラスのキャラは「準備中」: キャラ選択・図鑑に姿と説明は出すが、選べず、初期デッキも渡さない。
/// 設定が無い・空の時は全員遊べる。
/// </summary>
public sealed class CharacterAvailability
{
    private readonly HashSet<string> _playableClasses;
    private readonly HashSet<string> _playableIds;

    /// <summary>
    /// 1 つのランで選べるキャラの数（設定 <c>Party:MaxMembers</c>、1〜4。無ければ 1）。
    /// 2 以上にすると、キャラ選択で複数のキャラを選んで 1 人で動かせる（2026-12-06〜、開発用。共有用のサーバーは 1 のまま）。
    /// </summary>
    public int MaxPartyMembers { get; }

    public CharacterAvailability(IEnumerable<string> playableClasses, int maxPartyMembers = 1, IEnumerable<string>? playableIds = null)
    {
        _playableClasses = new HashSet<string>(playableClasses, StringComparer.OrdinalIgnoreCase);
        _playableIds = new HashSet<string>(playableIds ?? [], StringComparer.Ordinal);
        MaxPartyMembers = Math.Clamp(maxPartyMembers, 1, 4);
    }

    public static CharacterAvailability FromConfiguration(IConfiguration configuration) =>
        new(configuration.GetSection("Characters:PlayableClasses").Get<string[]>() ?? Array.Empty<string>(),
            configuration.GetValue<int?>("Party:MaxMembers") ?? 1,
            configuration.GetSection("Characters:PlayableIds").Get<string[]>());

    public bool IsPlayable(CharacterDefinition character) =>
        !character.Preparing && (_playableClasses.Count == 0 || _playableIds.Contains(character.Id)
            || _playableClasses.Contains(character.CharacterClass.ToString()));
}
