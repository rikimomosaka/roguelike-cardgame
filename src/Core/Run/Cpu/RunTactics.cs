using System.Collections.Immutable;

namespace RoguelikeCardGame.Core.Run.Cpu;

/// <summary>
/// デッキの軸。供給と需要の 1 ターンの量の少ない方だけが点になる（片方だけを集めても増えない）。
/// 量は、デッキの各カードの「タグの量 × 重み」を、引ける割合と使える割合で 1 ターンあたりに直した物。
/// </summary>
/// <param name="Points">1 組あたりの点（アタック 1 ダメージ = 1 点）。</param>
public sealed record RunAxis(
    string Name, double Points, ImmutableDictionary<string, double> Supply, ImmutableDictionary<string, double> Demand);

/// <summary>ターンの最初の 1 回だけ起きる特性。引いた手札に、タグを持つ札が 1 枚以上ある見込み × 点。</summary>
public sealed record RunFirstUse(string Tag, double Points);

/// <summary>
/// キャラ 1 人の戦術。素点（査定）に足す分だけを持ち、点数表は写さない。
/// 特性のうちデータから読める物（コンボ 0 のコスト軽減・終撃の残光）は <see cref="RunFighter"/> に入れ、ここには書かない。
/// <b>数はどれも仮の値</b>（2027-01-02）。出どころは docs/agent-log/2027-01-02-claude-12char-policy-result.md。
/// 値を変える時は <see cref="PolicyId"/> の版も上げ、係数の実測（<see cref="RunCalibration"/>）も採り直す。
/// </summary>
public sealed record RunTactics(string CharacterId, string PolicyId)
{
    /// <summary>ゲージ 1 の点。奥義 1 回の値打ち ÷ 必要なゲージが目安。</summary>
    public double GaugePoint { get; init; } = 2.5;

    /// <summary>タグ 1 つあたりに足す点。全員共通の補い（<see cref="Common"/>）にも足される。</summary>
    public ImmutableDictionary<string, double> Tags { get; init; } = Map();

    /// <summary>このキャラでは意味のない状態。査定が付けた点を引く。</summary>
    public ImmutableArray<string> Worthless { get; init; } = [];

    public ImmutableArray<RunAxis> Axes { get; init; } = [];
    public RunFirstUse? First { get; init; }

    /// <summary>アタック・ブロックの点の倍率（吸収・火力不足・ブロックの持ち越しなど）。</summary>
    public double AttackRate { get; init; } = 1;
    public double BlockRate { get; init; } = 1;

    /// <summary>アタック・ブロックの札がデッキのこの割合を切ると、足りない分を引く。</summary>
    public double AttackShare { get; init; } = 0.25;
    public double BlockShare { get; init; } = 0.25;

    /// <summary>「自身のブロック」「失った HP」「最大コンボ」を参照する効果の見込み。除外の枚数はデッキから出す。</summary>
    public double BlockKept { get; init; } = 1;
    public double HpLost { get; init; } = 20;
    public double MaxCombo { get; init; } = 3;

    /// <summary>位相（静・動）を、手札を使う順番の中で追う。動になるとゲージ +1。静でターンを終えた時は CalmEndPoints。</summary>
    public bool UsesPhases { get; init; }
    public double CalmEndPoints { get; init; }

    /// <summary>失う HP の割合が、セラ（実測で較正済み）の何倍か。順に、通常戦、第 1・2 層のボス、第 3 層のボス。</summary>
    public double NormalLoss { get; init; } = 1;
    public double BossLoss { get; init; } = 1;
    public double FinalBossLoss { get; init; } = 1;

    public double Weight(string tag) => Common.GetValueOrDefault(tag) + Tags.GetValueOrDefault(tag);

    private static ImmutableDictionary<string, double> Map(params (string Tag, double Value)[] items) =>
        items.ToImmutableDictionary(x => x.Tag, x => x.Value, StringComparer.Ordinal);

    /// <summary>
    /// 査定が 0 点（要判断）にしている効果の補い。1 人のランでの値打ち。
    /// 調合 1 つ = 3 は戦闘 CPU の試薬の点と同じ。復活は量（復活する HP）に掛ける。
    /// </summary>
    public static ImmutableDictionary<string, double> Common { get; } = Map(
        ("action:nextAttackBlock", 1), ("action:searchContingency", 5), ("action:brewItem", 3), ("action:dispelDebuff", 3), ("action:gatherMarks", 1),
        ("buff:defensiveStance", 2.5), ("buff:haste", 6), ("buff:growth", 30), ("buff:revive", 1.5), ("buff:reflect", 2),
        ("buff:continuity", 2), ("buff:handCostReduction", 5), ("buff:execution", 8));

    /// <summary>護衛は、守る味方がいない 1 人のランでは誰にも意味がない。</summary>
    private const string Cover = "buff:cover";

    private static readonly RunAxis StrengthAndHits = new(
        "攻勢 × 撃数", 1.5, Map(("buff:strength", 1)), Map(("attack:hits", 1)));

    /// <summary>セラ（default）以外の 11 人。セラは <see cref="RunCoefficients.V2"/> のまま動かす。</summary>
    public static ImmutableDictionary<string, RunTactics> All { get; } = new RunTactics[]
    {
        // ---- ストライカー ----
        // シオン: 動でターンを終えてアタック 1.5 倍、守りのターンは静。動に入るたびゲージが増え、両極拳（ゲージ 7）が回る。
        new("striker_shion", "shion-standard/1")
        {
            GaugePoint = 5, UsesPhases = true, CalmEndPoints = 2,
            Tags = Map(("action:invertPhase", 2), ("keyword:bipolar", 1)),
            Worthless = [Cover],
            NormalLoss = 1.15, BossLoss = 1.0, FinalBossLoss = 1.05,
        },
        // カイン: コンボを切って 1 枚目を軽くし、除外の枚数で殴る。代償と「断絶」は損ではなく燃料。
        new("striker_cain", "cain-standard/1")
        {
            GaugePoint = 2,
            Tags = Map(("keyword:sacrifice", 1.5), ("addCurse:hand", 3), ("addCurse:discard", 1), ("ability:finisher", 2)),
            Worthless = [Cover],
            NormalLoss = 1.05, BossLoss = 1.05, FinalBossLoss = 1.05,
        },

        // ---- ガーディアン ----
        // ミレイユ: 堅持で残したブロックを、ブロック参照のアタックと鉄壁反攻で返す。火力不足で第 1 層のボスに負けるので、アタックを重く見る。
        new("guardian_mireille", "mireille-standard/1.1")
        {
            GaugePoint = 2.1, AttackRate = 1.25, AttackShare = 0.35, BlockShare = 0.3, BlockKept = 1.5,
            // 堅持は毎ターン特性で 1 付くので、重ねても長さが延びるだけ。
            Tags = Map(("buff:steadfast", -1.5), ("buff:fortify", 0.5), ("buff:defensiveStance", 0.5)),
            Worthless = [Cover],
            NormalLoss = 0.9, BossLoss = 1.2, FinalBossLoss = 1.3,
        },
        // シルヴィ: 小刻みなブロックでジャストガードを狙い、攻勢とゲージを得て多段で返す。大きな 1 枚のブロックより枚数。
        new("guardian_sylvie", "sylvie-standard/1.1")
        {
            GaugePoint = 2.1, AttackShare = 0.35, BlockShare = 0.3,
            Tags = Map(("attack:hits", 0.8), ("buff:steadfast", -1)),
            Worthless = [Cover],
            Axes = [StrengthAndHits, new("ジャストガード × 多段", 1.5, Map(("block:cards", 1)), Map(("attack:hits", 0.7)))],
            NormalLoss = 0.6, BossLoss = 0.6, FinalBossLoss = 1.0,
        },
        // バルド: ターン終了でブロックは 0 になり再生に変わる。攻勢をためて多段の奥義で殴る。持ち越し（堅持・堅牢）は働かない。
        new("guardian_baldo", "baldo-standard/1.1")
        {
            GaugePoint = 2.2, AttackShare = 0.35, BlockShare = 0.2, BlockRate = 1.1, HpLost = 40,
            Tags = Map(("buff:strength", 2), ("buff:regeneration", 0.5)),
            Worthless = [Cover, "buff:steadfast", "buff:fortify"],
            Axes = [StrengthAndHits],
            NormalLoss = 0.5, BossLoss = 0.5, FinalBossLoss = 0.75,
        },

        // ---- タクティシャン ----
        // ユノ: 伏策を毎ターン 1 枚は発動させて加速を得る。奥義で伏策を写すので、伏策の質と枚数が要る。
        new("tactician_yuno", "yuno-standard/1.1")
        {
            GaugePoint = 2, AttackShare = 0.3,
            Tags = Map(("ability:contingency", 1.5)),
            Worthless = [Cover],
            First = new("ability:contingency", 5),
            Axes = [new("標的・手薄 × 撃数", 1.5, Map(("debuff:marked", 1), ("debuff:vulnerable", 0.7)), Map(("attack:hits", 1)))],
            NormalLoss = 1.15, BossLoss = 0.85, FinalBossLoss = 1.15,
        },
        // テオ: 毎ターン最初のワイルドで連環とドロー。コンボを伸ばして大車輪（全体にコンボ × 3）。
        new("tactician_theo", "theo-standard/1.1")
        {
            GaugePoint = 2.8, AttackShare = 0.3, MaxCombo = 4,
            Tags = Map(("wild", 0.5), ("buff:comboCarryover", 2)),
            Worthless = [Cover],
            First = new("wild", 5),
            NormalLoss = 1.15, BossLoss = 0.75, FinalBossLoss = 1.1,
        },
        // アルル: ターン最初の調合品使用でエナジー +1。本数・占有・空きによる打点は参照元の見込みで数える。
        new("tactician_arle", "arle-standard/1.1")
        {
            GaugePoint = 3, AttackShare = 0.3,
            Tags = Map(("action:brewItem", 3)),
            Worthless = [Cover],
            NormalLoss = 0.95, BossLoss = 0.65, FinalBossLoss = 1.0,
        },

        // ---- エンハンサー ----
        // リラ: 共鳴で自己強化を 2 回分にし、余韻で元気を残す。本人の HP が 54 なので第 3 層のボスは短く終わらせる。
        new("enhancer_lyra", "lyra-standard/1.1")
        {
            GaugePoint = 2.5, AttackRate = 1.1, AttackShare = 0.35,
            Tags = Map(("buff:resonance", 2)),
            Worthless = [Cover],
            Axes =
            [
                // 攻勢・守勢は 1 つが重く、洞察・再生は軽い。
                new("共鳴 × 自己強化", 4, Map(("buff:resonance", 1)), Map(
                    ("buff:strength", 1.5), ("buff:dexterity", 1.5), ("buff:vigor", 1), ("buff:regeneration", 0.4),
                    ("buff:insight", 0.4), ("buff:resistance", 0.5))),
                new("元気 × 余韻", 3, Map(("buff:vigor", 1)), Map(("buff:afterglow", 1))),
            ],
            NormalLoss = 0.75, BossLoss = 0.8, FinalBossLoss = 1.5,
        },
        // セレス: 回復でランを通して HP を保つ。火力が無いとボスが長引いて負けるので、アタックの枚数を保つ。
        new("enhancer_ceres", "ceres-standard/1.1")
        {
            GaugePoint = 3, AttackRate = 1.3, AttackShare = 0.4,
            Tags = Map(("action:heal", 0.2), ("buff:regeneration", 0.3), ("buff:vigor", 1)),
            Worthless = [Cover],
            // 癒光自体は査定の17点に含まれる。回復する手段と組み合わせた分だけを加点する。
            Axes =
            [
                new("攻勢・元気 × 撃数", 1.5, Map(("buff:strength", 1), ("buff:vigor", 1)), Map(("attack:hits", 1))),
                new("再生 × 再生中の追加効果", 3, Map(("buff:regeneration", 1)), Map(("requires:regeneration", 1))),
                new("癒光 × 回復機会", 3, Map(("buff:healingLight", 1)), Map(("buff:regeneration", 1), ("action:heal", 0.2))),
            ],
            NormalLoss = 0.75, BossLoss = 1.4, FinalBossLoss = 1.5,
        },
        // リリス: 減らした HP の半分を回復するので、アタックが守りも兼ねる。手薄・全体・多段で吸う量を増やす。
        new("enhancer_lilith", "lilith-standard/1.1")
        {
            GaugePoint = 2, AttackRate = 1.35, AttackShare = 0.4, BlockShare = 0.2,
            Tags = Map(("attack:all", 1)),
            Worthless = [Cover],
            Axes = [new("手薄 × 撃数", 2, Map(("debuff:vulnerable", 1)), Map(("attack:hits", 1))), StrengthAndHits],
            NormalLoss = 0.75, BossLoss = 1.3, FinalBossLoss = 1.5,
        },
    }.ToImmutableDictionary(t => t.CharacterId, StringComparer.Ordinal);
}
