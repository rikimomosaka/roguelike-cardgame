using System;
using System.Collections.Generic;
using Microsoft.Extensions.Configuration;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Server.Services;

/// <summary>
/// どのキャラクターで遊べるか（2026-12-05〜）。設定 <c>Characters:PlayableClasses</c> に書いたクラスのキャラだけ選べる。
/// それ以外のクラスのキャラは「準備中」: キャラ選択・図鑑に姿と説明は出すが、選べず、初期デッキも渡さない。
/// 設定が無い・空の時は全員遊べる。
/// </summary>
public sealed class CharacterAvailability
{
    private readonly HashSet<string> _playableClasses;

    public CharacterAvailability(IEnumerable<string> playableClasses)
    {
        _playableClasses = new HashSet<string>(playableClasses, StringComparer.OrdinalIgnoreCase);
    }

    public static CharacterAvailability FromConfiguration(IConfiguration configuration) =>
        new(configuration.GetSection("Characters:PlayableClasses").Get<string[]>() ?? Array.Empty<string>());

    public bool IsPlayable(CharacterDefinition character) =>
        _playableClasses.Count == 0 || _playableClasses.Contains(character.CharacterClass.ToString());
}
