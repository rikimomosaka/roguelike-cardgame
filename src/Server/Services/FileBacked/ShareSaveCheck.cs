using System.Text.Json;
using RoguelikeCardGame.Core.Bestiary;
using RoguelikeCardGame.Core.Json;
using RoguelikeCardGame.Core.Run;
using RoguelikeCardGame.Core.Settings;
using RoguelikeCardGame.Server.Abstractions;
using RoguelikeCardGame.Server.Services.Rooms;

namespace RoguelikeCardGame.Server.Services.FileBacked;

/// <summary>公開前の控えを読む。通常のリポジトリの自動復元・読み飛ばしは行わない。</summary>
internal static class ShareSaveCheck
{
    internal static int Run(string root, TextWriter output)
    {
        if (!Directory.Exists(root))
        {
            output.WriteLine("Share data directory unavailable.");
            return 1;
        }

        var ok = true;
        Check("accounts", json => JsonSerializer.Deserialize<Account>(json, JsonOptions.Default)
            is { Id.Length: > 0 });
        Check("saves", json => RunStateSerializer.Deserialize(json) is not null);
        Check("saves", json => RunStateSerializer.Deserialize(json) is not null, suffix: ".bak");
        Check("bestiary", json => BestiaryStateSerializer.Deserialize(json) is not null);
        Check("history", json => FileHistoryRepository.DeserializeRecord(json) is { RunId.Length: > 0 });
        Check("rooms", json => RoomService.DeserializeRoom(json) is { Code.Length: > 0, Seats.IsDefaultOrEmpty: false });
        Check("audio_settings", json => AudioSettingsSerializer.Deserialize(json) is not null);
        Check("tutorial", json => JsonSerializer.Deserialize<TutorialProgress>(json, JsonOptions.Default) is not null);
        return ok ? 0 : 1;

        void Check(string directory, Func<string, bool> readable, string suffix = "")
        {
            var path = Path.Combine(root, directory);
            if (!Directory.Exists(path) && !File.Exists(path)) return;
            var kind = directory + suffix;
            int count = 0, failed = 0;
            try
            {
                foreach (var file in Directory.EnumerateFiles(path, "*.json" + suffix, SearchOption.AllDirectories))
                {
                    count++;
                    try
                    {
                        if (!readable(File.ReadAllText(file))) failed++;
                    }
                    catch (Exception)
                    {
                        // 旧形式の移行中の例外も数え、個人情報を含み得るパスや例外文を出さずに次へ進む。
                        failed++;
                    }
                }
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                output.WriteLine($"{kind}: enumeration failed");
                ok = false;
            }
            output.WriteLine($"{kind}: {count} (failed: {failed})");
            if (failed != 0) ok = false;
        }
    }
}
