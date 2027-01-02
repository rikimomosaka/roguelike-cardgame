using System.Collections.Generic;

namespace RoguelikeCardGame.Core.Cards;

/// <summary>
/// カードキーワード ID → 表示名 / 説明文 のマッピング。
/// formatter のキーワード行表示と Client tooltip popup が共有する。
/// 将来は JSON catalog 化を検討 (現状は ワイルド / スーパーワイルド のみ)。
/// </summary>
public static class CardKeywords
{
    /// <summary>消耗。収納した個体だけに付くため、カード定義用の一覧には含めない。</summary>
    public const string Consumable = "consumable";

    /// <summary>調合品。消耗品の個体に付く。</summary>
    public const string Brewed = "brewed";

    public const string Keigyo = "keigyo";

    /// <summary>双究（位相のキーワード。カードに後から付く）。</summary>
    public const string Bipolar = "bipolar";

    /// <summary>初動: 戦闘開始時、山札の一番上に置かれる（最初の手札に来る）。2026-12-08〜。</summary>
    public const string Innate = "innate";

    /// <summary>霧散: ターン終了時に手札にあると除外される（待機などで手札に残る時は除外されない）。2026-12-08〜。</summary>
    public const string Ethereal = "ethereal";

    /// <summary>固着: ランの間デッキから削除・変化されない（カースなどのデメリット用）。戦闘中の除外などは可能。</summary>
    public const string Permanent = "permanent";

    /// <summary>
    /// デッキのこのカードが、削除・変化の対象にならないか。
    /// キーワード「固着」が強化前後どちらかに付いている時と、サモンカードの時（カードの決まり。キーワードは持たせない）。
    /// </summary>
    public static bool IsPermanent(CardDefinition definition) =>
        (definition.Keywords?.Contains(Permanent) ?? false)
        || (definition.UpgradedKeywords?.Contains(Permanent) ?? false)
        || Summons.SummonCardId.IsSummonCardId(definition.Id);

    /// <summary>
    /// 代償: 使う時に、手札のほかのカードをランダムに除外する（カースがあればカースから）。
    /// 枚数はキーワードを重ねた数（"sacrifice" を 2 つ書けば代償2 = 2 枚。2026-12-06〜）。
    /// </summary>
    public const string Sacrifice = "sacrifice";

    /// <summary>代償の数（除外する枚数）。キーワードに "sacrifice" が並んでいる数。無ければ 0。</summary>
    public static int SacrificeCount(IReadOnlyList<string>? keywords)
    {
        if (keywords is null) return 0;
        int count = 0;
        foreach (var keyword in keywords)
            if (keyword == Sacrifice) count++;
        return count;
    }

    /// <summary>
    /// 数を持つキーワード（重ねて書くと数が増える）。表示は「代償2」のように数を付け、説明の X にその数が入る。
    /// それ以外のキーワードは、重ねて書いても 1 つとして扱う。
    /// </summary>
    public static bool IsCounted(string id) => id == Sacrifice;

    public sealed record KeywordMeta(string Id, string Name, string Description);

    private static readonly Dictionary<string, KeywordMeta> _map = new()
    {
        ["storeCharge"] = new("storeCharge", "蓄電", "このカードが手札に加わるたび、自身の帯電+1。"),
        [Keigyo] = new(Keigyo, "軽業",
            "このカードのコスト−X（Xはこの戦闘中、自身がジャストガードした回数）。1枚引く。この戦闘中、このカードのコスト+1。"),
        [Brewed] = new(Brewed, "調合品",
            "戦闘終了時に消滅する。調合できるキャラは、専用薬を含む薬2つを材料にして新たな調合品を作れる。"),
        ["wild"] = new("wild", "ワイルド",
            "このカード及び次に使うカードではコンボが途切れない。このコンボ中、以降のワイルドを無効にする。"),
        ["superwild"] = new("superwild", "スーパーワイルド",
            "このカード及び次に使うカードではコンボが途切れない。"),
        // Phase 10.5.M2/M4: retainSelf action から keyword 化。
        ["wait"] = new("wait", "待機",
            "手札にある限り、次のターンに持ち越される。"),
        // Phase 10.5.M3/M4: exhaustSelf action から keyword 化。M4 で名前 喪失 に変更。
        ["exhaust"] = new("exhaust", "喪失",
            "このカードを除外する。"),
        // Phase 10.5.M6.7: summon action の用語 "召喚" を keyword 化。tooltip 二段目で
        //  "召喚 — 指定されたユニットを味方として呼び出す。" を表示。
        //  色は status と同じオレンジ系で「動詞的な作用」を表現。
        ["summon"] = new("summon", "召喚",
            "指定されたユニットを味方として呼び出す。"),
        // 2026-12-06〜。手札がこのカードだけの時は何も除外せずに使える。
        ["sacrifice"] = new("sacrifice", "代償",
            "手札のカードをランダムに[N:X]枚除外する。カースがあればカースから除外する。"),
        ["momentum"] = new("momentum", "乗勢",
            "効果の実行時、自身のこのターンの最大コンボがX以上であれば適用される。"),
        ["finisher"] = new("finisher", "終撃",
            "効果の適用後、ゲージ+1し、現在コンボを0にする。"),
        ["reprise"] = new("reprise", "再演",
            "再演条件を満たし、この戦闘中に最後に効果の解決を完了した自身のカード1枚の効果を再実行する。"),
        ["contingency"] = new("contingency", "伏策",
            "使用時は効果が実行されず、発動待ちとして除外する。伏策条件を満たした時に効果を実行し、捨札へ移動する。"),
        ["bipolar"] = new("bipolar", "双究",
            "位相が[P:calm]の時、手札にある限り、次のターンに持ち越される。\n位相が[P:motion]の時、発動時にエナジーを+[N:X]する。"),
        // カードに【 】内のキーワードや効果を後から足す。刻印したものはカードの発動後に消える（2026-11-30〜）。表示側は X を実際の数に置き換える。
        // 表示名は「刻印」（2026-11-28 に エンハンス から改名。クラス名エンハンサーと紛らわしいため）。ID は enhance のまま。
        ["enhance"] = new("enhance", "刻印",
            "【 】内の効果をカードに付与する。刻印した効果は、そのカードを使用すると消滅する。"),
        ["invert"] = new("invert", "反転",
            "位相を持つ場合、対となる位相に変更する。"),
        // 登場時行動として使ったカードの説明の一行目に付く（カードのデータには書かない）。
        ["permanent"] = new("permanent", "固着",
            "ランの間、デッキから削除・変化されない。"),
        // 2026-12-08〜。
        ["innate"] = new("innate", "初動",
            "戦闘開始時、最初の手札に加わる。"),
        ["ethereal"] = new("ethereal", "霧散",
            "ターン終了時に手札にあると除外される。"),
        ["opening"] = new("opening", "登場時行動",
            "山札に含まれず、バトル開始時にコストを支払わず自動的に実行される。使用後は消滅する。"),
    };

    /// <summary>
    /// カードに後から付くキーワードの最大数。null は上限なし（重ねると数が増える）。
    /// 双究は 2026-11-27 から 1（何度付いても双究 1 つ、エナジーも 1）。重ねる仕組み自体は残している。
    /// </summary>
    private static readonly Dictionary<string, int> _maxCount = new()
    {
        [Bipolar] = 1,
        [Keigyo] = 1,
    };

    public static int? MaxCount(string id) =>
        _maxCount.TryGetValue(id, out var max) ? max : null;

    public static KeywordMeta? Get(string id) =>
        _map.TryGetValue(id, out var meta) ? meta : null;

    public static IReadOnlyDictionary<string, KeywordMeta> All => _map;
}
