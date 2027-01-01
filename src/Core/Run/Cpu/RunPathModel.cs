using System.Text.Json;
using System.Text.Json.Serialization;
using RoguelikeCardGame.Core.Map;

namespace RoguelikeCardGame.Core.Run.Cpu;

/// <summary>見えている地図のマス。「？」は未公開なら Unknown のまま。</summary>
public sealed record RunMapNode(int Id, int Row, TileKind Kind, int[] Next);

/// <summary>
/// <see cref="VisibleRun.MapSummary"/> の読み取り。形は BalanceRunner の下書きに合わせた
/// <c>[{"id":0,"row":0,"kind":"Start","next":[1,2]}, …]</c>（暫定）。
/// </summary>
public sealed class RunMapView
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    // 地図を読めない時と、次の層（まだ見えない）に使う、平均的な 1 本道。
    private static readonly TileKind[] TypicalRows =
    [
        TileKind.Start, TileKind.Enemy, TileKind.Unknown, TileKind.Enemy, TileKind.Unknown, TileKind.Enemy,
        TileKind.Rest, TileKind.Elite, TileKind.Enemy, TileKind.Treasure, TileKind.Unknown, TileKind.Enemy,
        TileKind.Merchant, TileKind.Unknown, TileKind.Enemy, TileKind.Rest, TileKind.Boss,
    ];

    private readonly Dictionary<int, RunMapNode> _nodes;

    private RunMapView(IEnumerable<RunMapNode> nodes, bool known)
    {
        _nodes = nodes.ToDictionary(n => n.Id);
        Known = known;
    }

    /// <summary>実際の地図を読めたか。false なら平均的な 1 本道。</summary>
    public bool Known { get; }

    /// <summary>平均的な 1 本道（マスの番号 = 行）。</summary>
    public static RunMapView Typical { get; } = new(
        TypicalRows.Select((kind, row) => new RunMapNode(row, row, kind, row + 1 < TypicalRows.Length ? [row + 1] : [])), false);

    /// <summary>読めない文字列なら null。</summary>
    public static RunMapView? TryParse(string summary)
    {
        if (string.IsNullOrWhiteSpace(summary)) return null;
        try
        {
            var nodes = JsonSerializer.Deserialize<RunMapNode[]>(summary, Json);
            if (nodes is not { Length: > 0 } || nodes.Any(n => n.Next is null)
                || nodes.Select(n => n.Id).Distinct().Count() != nodes.Length)
                return null;
            // 後ろの行へだけ進む地図であること（計算が終わらなくなるのを防ぐ）。
            var rows = nodes.ToDictionary(n => n.Id, n => n.Row);
            return nodes.All(n => n.Next.All(id => rows.TryGetValue(id, out int row) && row > n.Row))
                ? new RunMapView(nodes, true) : null;
        }
        catch (JsonException) { return null; }
    }

    public RunMapNode? Find(int id) => _nodes.GetValueOrDefault(id);

    /// <summary>「？」の中身が全部 kind に変わった地図（イベントの効果）。</summary>
    public RunMapView WithUnknownAs(TileKind kind) =>
        new(_nodes.Values.Select(n => n.Kind == TileKind.Unknown ? n with { Kind = kind } : n), Known);
}

/// <summary>これからの道の見込み。Hp は、次の休憩かボスまでに増減する HP（最大 HP に対する割合）。</summary>
/// <param name="Value">ボスに勝つ見込みに、途中で得る物の価値を掛けた値。道を選ぶ時に使う。</param>
/// <param name="Clear">ボスに勝つ見込みそのもの。</param>
public readonly record struct PathOutlook(double Value, double Clear, double Hp);

/// <summary>道の見込みを計算する条件。割合は全部、最大 HP に対する値。</summary>
/// <param name="LossScale">失う HP の倍率（デッキが層の要求より強ければ 1 未満）。</param>
/// <param name="Heal">休憩で回復する割合。</param>
/// <param name="Items">強敵・ボスで使える持ち物の分。</param>
/// <param name="ShopValue">商人に寄る価値（所持金で決まる）。</param>
public sealed record PathConditions(int Act, double LossScale, double Heal, double Items, double ShopValue);

/// <summary>
/// ボスまでの道を後ろから計算する。今の HP で先のマスへ入った時の見込みを、HP 21 段階の表で持つ。
/// 敵ごとの損失は区分ごとの固定値（仮）。計測が出た後に、実測の中央値へ 1 回だけ置き換える。
/// </summary>
public sealed class RunPathModel
{
    private const int Steps = 20;

    // 途中で得る物の価値（以後の見込みを何割増やすか）。仮の値。
    private const double FightGain = 0.05, EliteGain = 0.15, TreasureGain = 0.08, UpgradeGain = 0.05, EventGain = 0.03;

    private static readonly (TileKind Kind, double Weight)[] UnknownMix =
    [
        (TileKind.Enemy, 0.25), (TileKind.Elite, 0.10), (TileKind.Merchant, 0.15),
        (TileKind.Rest, 0.25), (TileKind.Event, 0.25),
    ];

    private readonly RunMapView _map;
    private readonly PathConditions _conditions;
    private readonly Dictionary<int, PathOutlook[]> _tables = [];

    public RunPathModel(RunMapView map, PathConditions conditions)
    {
        _map = map;
        _conditions = conditions;
    }

    /// <summary>
    /// 1 戦で失う HP の目安（最大 HP に対する割合。デッキが要求どおりの強さの時）。
    /// 実測があるのは第 1 層のボス以外だけ（初期デッキのセラで平均 7.7%。docs/current-cpu-card-play-policy.md §12）。
    /// 敵と強敵の分け方・ボス・第 2 層から先は仮の値。
    /// </summary>
    public static double TypicalLoss(int act, TileKind kind, int row) => (Math.Clamp(act, 1, 3), kind) switch
    {
        (1, TileKind.Boss) => 0.50, (2, TileKind.Boss) => 0.55, (_, TileKind.Boss) => 0.70,
        (1, TileKind.Elite) => 0.15, (2, TileKind.Elite) => 0.20, (_, TileKind.Elite) => 0.28,
        (1, TileKind.Enemy) => row <= 3 ? 0.06 : 0.08,
        (2, TileKind.Enemy) => row <= 3 ? 0.09 : 0.11,
        (_, TileKind.Enemy) => row <= 3 ? 0.13 : 0.16,
        _ => 0,
    };

    /// <summary>HP の割合 hp で、平均 loss を失う戦いに勝つ見込み。</summary>
    public static double Survive(double hp, double loss)
    {
        if (hp <= 0) return 0;
        double spread = Math.Max(0.02, 0.25 * loss);
        return 1 / (1 + Math.Exp((loss - hp) / spread));
    }

    /// <summary>これからそのマスへ入る時の見込み。</summary>
    public PathOutlook Enter(int nodeId, double hp) => Read(Table(nodeId), hp);

    /// <summary>今いるマスを済ませて、次のマスを選ぶ時の見込み。先が無ければ層は抜けている。</summary>
    public PathOutlook Leave(int nodeId, double hp)
    {
        if (hp <= 0) return default;
        var next = _map.Find(nodeId)?.Next ?? [];
        if (next.Length == 0) return new PathOutlook(1, 1, 0);
        var best = Enter(next[0], hp);
        foreach (int id in next.Skip(1))
        {
            var other = Enter(id, hp);
            if (other.Value > best.Value) best = other;
        }
        return best;
    }

    private PathOutlook[] Table(int nodeId)
    {
        if (_tables.TryGetValue(nodeId, out var table)) return table;
        var node = _map.Find(nodeId) ?? throw new ArgumentException($"地図に無いマスです: {nodeId}", nameof(nodeId));
        table = new PathOutlook[Steps + 1];
        for (int i = 1; i <= Steps; i++)
        {
            double hp = (double)i / Steps;
            if (node.Kind == TileKind.Unknown)
            {
                double value = 0, clear = 0, change = 0;
                foreach (var (kind, weight) in UnknownMix)
                {
                    var part = Visit(node, kind, hp);
                    value += weight * part.Value;
                    clear += weight * part.Clear;
                    change += weight * part.Hp;
                }
                table[i] = new PathOutlook(value, clear, change);
            }
            else table[i] = Visit(node, node.Kind, hp);
        }
        return _tables[nodeId] = table;
    }

    private PathOutlook Visit(RunMapNode node, TileKind kind, double hp)
    {
        PathOutlook After(double left, double gain)
        {
            var next = Leave(node.Id, left);
            return next with { Value = next.Value * (1 + gain) };
        }

        switch (kind)
        {
            case TileKind.Enemy or TileKind.Elite or TileKind.Boss:
                double loss = TypicalLoss(_conditions.Act, kind, node.Row) * _conditions.LossScale;
                double items = kind switch
                {
                    TileKind.Boss => _conditions.Items,
                    TileKind.Elite => _conditions.Items * 0.5,
                    _ => 0,
                };
                double win = Survive(hp + items, loss);
                if (kind == TileKind.Boss) return new PathOutlook(win, win, 0);
                double left = Math.Max(0.05, hp - Math.Max(0, loss - items));
                var after = After(left, kind == TileKind.Elite ? EliteGain : FightGain);
                return new PathOutlook(win * after.Value, win * after.Clear, left - hp + after.Hp);
            case TileKind.Rest:
                // 回復と強化の、見込みの高い方。Hp は「休憩まで」なので、ここで 0 に戻る。
                var healed = After(Math.Min(1, hp + _conditions.Heal), 0);
                var upgraded = After(hp, UpgradeGain);
                return (healed.Value >= upgraded.Value ? healed : upgraded) with { Hp = 0 };
            case TileKind.Merchant: return After(hp, _conditions.ShopValue);
            case TileKind.Treasure: return After(hp, TreasureGain);
            case TileKind.Event: return After(hp, EventGain);
            default: return After(hp, 0);
        }
    }

    private static PathOutlook Read(PathOutlook[] table, double hp)
    {
        double at = Math.Clamp(hp, 0, 1) * Steps;
        int low = Math.Min((int)at, Steps - 1);
        double rest = at - low;
        PathOutlook a = table[low], b = table[low + 1];
        return new PathOutlook(
            a.Value + (b.Value - a.Value) * rest,
            a.Clear + (b.Clear - a.Clear) * rest,
            a.Hp + (b.Hp - a.Hp) * rest);
    }
}
