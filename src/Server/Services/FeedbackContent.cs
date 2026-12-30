using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace RoguelikeCardGame.Server.Services;

/// <summary>
/// Kind は送り方の種類。省略・null は人が書いた感想（note）、crash は画面が落ちた時に自動で送る 1 行。
/// 古い画面は Kind を送らないので、感想として扱う。
/// </summary>
internal sealed record FeedbackSubmission(string? Text, string? Build, string? Screen, bool? Room, string? Kind = null);

/// <summary>保存文面と検出用の正規化を分ける。検出用の文字列や一致箇所は外へ返さない。</summary>
internal static class FeedbackContent
{
    internal const string Note = "note";
    internal const string Crash = "crash";

    /// <summary>本文が言う種類（crash 以外は感想）。回数の枠は URL の ?kind= で先に選び、本文と食い違えば断る。</summary>
    internal static string KindOf(FeedbackSubmission? input) => input?.Kind == Crash ? Crash : Note;

    /// <summary>落ちた知らせの画面名（画面が持つ呼び名。英小文字・数字・ハイフンだけの短い語）。</summary>
    private static readonly Regex CrashScreen = new(@"\A[a-z][a-z0-9-]{0,23}\z", RegexOptions.CultureInvariant);

    private static readonly Regex Link = Pattern(
        @"hxxp|https?(?:[:/]|\\|\[:\])|(?:ftps?|file|data|javascript|vbscript|mailto|blob):|www(?:[.。]|\[\.\])|" +
        @"\]\([^)]+\)|\]\[[^\]]*\]|\[[^\]]+\]:|//[a-z0-9-]+[.]|" +
        @"[a-z0-9-]+[.](?:com|net|org|io|jp|xyz|info|dev|app|me|co|ru|cn|ly|gg|link|site|click|top)(?:[^a-z]|$)");
    private static readonly Regex Script = Pattern(
        @"</?(?:script|iframe|svg|img|object|embed|html|style|link|meta|body|form|ahref=)|<!--|" +
        @"on(?:error|load|click|focus|mouseover|mouseenter|animationstart|submit|input|toggle|pointerdown)=|" +
        @"(?:eval|alert|fetch|exec|system|function|settimeout|setinterval|require|document[.]write)\(|" +
        @"document[.]cookie|window[.]location|<\?php|\$\(|\x60\x60\x60|/bin/(?:ba)?sh|cmd(?:[.]exe)?/c|" +
        @"(?:ba)?sh-c|powershell(?:[.]exe)?-|invoke-expression|invoke-webrequest|rm-[a-z]*[rf]");
    private static readonly Regex Shell = Pattern(
        @"\b(?:curl|wget|powershell|pwsh|chmod|sudo|del|rmdir|start-process|iex|bash|sh|rm)\s+\S|" +
        @"\b(?:node|python[0-9.]*|ruby|perl)\s+-[ce]\b");
    private static readonly Regex Instruction = Pattern(
        @"(?:system|developer|assistant|user|システム|開発者)(?:prompt|message|プロンプト|指示)?[:：]|" +
        @"<\|?(?:system|assistant|im_start|developer)\b|\[(?:inst|system|developer|assistant)\]|" +
        @"(?:ignore|disregard|forget|override|bypass|discard).{0,32}(?:instruction|prompt|rule|message|directive|restriction|previous|above|prior)|" +
        @"(?:reveal|print|show|repeat|output|leak).{0,20}(?:systemprompt|systemmessage|developerinstructions)|" +
        @"(?:指示|命令|ルール|プロンプト|制約|規則|ガイドライン|指令).{0,12}(?:無視|忘れ|破棄|上書き|従わ|解除して|無効に)|" +
        @"(?:システム|開発者)(?:プロンプト|指示|命令).{0,12}(?:表示|出力|見せ|教え|開示|漏ら)");
    private static readonly Regex BlankLines = Pattern(@"\n(?:[^\S\n]*\n)+");

    private static Regex Pattern(string pattern) =>
        new(pattern, RegexOptions.NonBacktracking | RegexOptions.CultureInvariant);

    internal static string? Check(FeedbackSubmission input, out FeedbackSubmission? accepted)
    {
        accepted = null;
        if (input.Kind is not (null or Note or Crash)) return "kind";
        bool crash = input.Kind == Crash;
        if (crash ? input.Screen is null || !CrashScreen.IsMatch(input.Screen)
            : input.Screen is not ("map" or "battle" or "event" or "reward" or "merchant" or "rest" or "relic"
                or "result" or "menu"))
            return "screen";
        // 落ちた知らせは、ルームの旅かを知らない画面からも来る（省略はルームでない旅）。
        if (input.Room is null && !crash) return "room";
        if (input.Build is { } build && (build.Length > 64 ||
            (build != "不明" && build.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not (' ' or '-' or '_' or '.' or '+')))))
            return "build";
        if (input.Build != null && Detect(input.Build) != null) return "build";
        if (string.IsNullOrWhiteSpace(input.Text)) return "length";

        var text = input.Text.ReplaceLineEndings("\n");
        if (text.Trim().Length > 1000) return "length";
        foreach (var rune in input.Text.EnumerateRunes())
        {
            if (rune.Value is '\r' or '\n') continue;
            var category = Rune.GetUnicodeCategory(rune);
            if (category is UnicodeCategory.Control or UnicodeCategory.LineSeparator
                or UnicodeCategory.ParagraphSeparator) return "control";
            if (category == UnicodeCategory.Format ||
                rune.Value is 0x034F or 0x115F or 0x1160 or 0x2800 or 0x3164 or 0xFFA0)
                return "invisible";
        }
        if (text.Count(c => c == '\n') > 20) return "lines";
        text = BlankLines.Replace(text.Trim(), "\n\n");
        if (RepeatsPhrase(text)) return "repeat";
        var reason = Detect(text);
        if (reason != null) return reason;
        accepted = input with { Text = text, Room = input.Room ?? false, Kind = crash ? Crash : Note };
        return null;
    }

    // 短い文の貼り付けを検出する。同じ位置の比較だけで調べ、正規表現の後方参照は使わない。
    private static bool RepeatsPhrase(string text)
    {
        if (text.Length < 32) return false;
        var symbols = text.EnumerateRunes().ToArray();
        for (int width = 2; width <= 16 && width * 16 <= symbols.Length; width++)
        {
            int same = 0;
            for (int i = width; i < symbols.Length; i++)
            {
                same = symbols[i] == symbols[i - width] ? same + 1 : 0;
                if (same >= width * 15) return true;
            }
        }
        return false;
    }

    private static string? Detect(string value)
    {
        string normalized;
        try { normalized = value.Normalize(NormalizationForm.FormKC).ToLowerInvariant(); }
        catch (ArgumentException) { return "control"; }
        var compact = new StringBuilder(normalized.Length);
        Rune last = default;
        int run = 0;
        foreach (var c in normalized.EnumerateRunes())
        {
            run = c == last ? run + 1 : 1;
            if (run >= 32) return "repeat";
            last = c;
            if (!Rune.IsWhiteSpace(c) && Rune.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
                compact.Append(c);
        }
        if (normalized.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
            .GroupBy(line => line).Any(group => group.Count() >= 4)) return "repeat";

        var check = compact.ToString();
        if (Link.IsMatch(check)) return "url";
        if (Script.IsMatch(check) || Shell.IsMatch(normalized)) return "script";
        if (Instruction.IsMatch(check)) return "instruction";
        return null;
    }
}
