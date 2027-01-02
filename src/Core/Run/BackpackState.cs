using System.Collections.Immutable;
using System.Text.Json.Serialization;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Potions;

namespace RoguelikeCardGame.Core;

// 左下が原点。右・上に広げても座標を変更しない。形状文字列だけは見た目どおり上の行から書く。
public readonly record struct PackPosition(int X, int Y, int Rotation = 0);
// Merchant は旧セーブの取り消し可能な取引。満杯を了承して購入済みの品は Purchased。
public enum Receipt { Stored, Event, Merchant, Reward, RewardCard, Purchased }

public static class PackShape
{
    public const string Bottle = "#/#";
    public const string Card = "##/##/##";

    public static IEnumerable<(int X, int Y)> Cells(string shape, int rotation = 0)
    {
        var rows = shape.Split('/');
        int h = rows.Length, w = rows[0].Length;
        for (int y = 0; y < h; y++)
        for (int x = 0; x < w; x++)
            if (rows[h - 1 - y][x] == '#')
                yield return rotation switch
                {
                    0 => (x, y), 1 => (y, w - 1 - x),
                    2 => (w - 1 - x, h - 1 - y), 3 => (h - 1 - y, x),
                    _ => throw new ArgumentOutOfRangeException(nameof(rotation)),
                };
    }

    public static bool Valid(string shape)
    {
        if (string.IsNullOrEmpty(shape) || shape.Length > 89) return false;
        var rows = shape.Split('/');
        if (rows.Length > 9 || rows[0].Length > 9
            || rows.Any(row => row.Length != rows[0].Length || !row.Contains('#')
                || row.Any(c => c is not ('#' or '.')))
            || !rows.Any(r => r.StartsWith('#')) || !rows.Any(r => r.EndsWith('#'))) return false;
        var remaining = Cells(shape).ToHashSet();
        var stack = new Stack<(int, int)>();
        stack.Push(remaining.First());
        while (stack.TryPop(out var p))
        {
            if (!remaining.Remove(p)) continue;
            var (x, y) = p;
            stack.Push((x + 1, y));
            stack.Push((x - 1, y));
            stack.Push((x, y + 1));
            stack.Push((x, y - 1));
        }
        return remaining.Count == 0;
    }
}

public sealed record PackItem(
    int Id, string DefinitionId, string Shape, bool IsPotion, Receipt Origin,
    PackPosition? Position = null, PackPosition? LastStored = null,
    CardInstance? Card = null, bool Consumable = false, bool Brewed = false)
{
    public IEnumerable<(int, int)> CellsAt(PackPosition p) =>
        PackShape.Cells(Shape, p.Rotation).Select(c => (p.X + c.X, p.Y + c.Y));
}

public sealed record BackpackState(int Width, int Height, int NextId, ImmutableArray<PackItem> Items)
{
    public static readonly BackpackState Empty = new(3, 3, 1, []);
    [JsonIgnore] public ImmutableArray<string> UsedPotions { get; init; } = [];
    [JsonIgnore] public int PotionCount => Items.Count(i => i.Position is not null && i.IsPotion);
    [JsonIgnore] public int OccupiedCells => Items.Sum(i => i.Position is null ? 0 : i.Shape.Count(c => c == '#'));
    [JsonIgnore] public int FreeCells => Width * Height - OccupiedCells;
    [JsonIgnore] public bool HasOutside => Items.Any(i => i.Position is null);
    [JsonIgnore] public bool NeedsSorting => Items.Any(i => i.Position is null || i.Origin != Receipt.Stored);
    [JsonIgnore] public PackItem? RewardCard => Items.FirstOrDefault(i => i.Origin == Receipt.RewardCard);

    public PackItem Get(int id) => Items.FirstOrDefault(i => i.Id == id)
        ?? throw new InvalidOperationException("その品はありません。");

    public BackpackState Receive(PotionDefinition definition, Receipt origin, bool brewed = false) =>
        Add(new(NextId, definition.Id, definition.Shape, definition.IsPotion, origin, Brewed: brewed));

    public BackpackState Receive(string id, string shape, bool potion, Receipt origin) =>
        Add(new(NextId, id, shape, potion, origin));

    // イベントで直接受け取るカードは、整理前から消耗付きで選び直しもない。
    public BackpackState ReceiveCard(CardInstance card, Receipt origin = Receipt.RewardCard) =>
        Add(new(NextId, card.Id, PackShape.Card, false, origin, Card: card, Consumable: origin == Receipt.Event));

    private BackpackState Add(PackItem item) =>
        this with { Items = Items.Add(item), NextId = checked(NextId + 1) };

    public BackpackState Expand(bool right, int amount = 1)
    {
        if (amount < 1 || amount > 9 - (right ? Width : Height))
            throw new InvalidOperationException("これ以上広げられません。");
        return right ? this with { Width = Width + amount } : this with { Height = Height + amount };
    }

    internal BackpackState ExpandForBattle(int rows) =>
        rows <= 0 || Height == 9 ? this : Expand(false, Math.Min(rows, 9 - Height));

    internal BackpackState EndBattle(BackpackState original)
    {
        var bag = this with { UsedPotions = [], Items = Items.RemoveAll(i => i.Brewed) };
        return bag.Width == original.Width && bag.Height == original.Height
            ? bag : bag.RestoreSize(original);
    }

    // 縮小時は品全体が収まるかを確認する。整理中の復帰用座標は全品を同じ時点にそろえ、
    // 拡張前の場所に別の品を置いた場合も重ならないようにする。消費済みの個体は戻さない。
    internal BackpackState RestoreSize(BackpackState original)
    {
        var resized = this with { Width = original.Width, Height = original.Height };
        var items = Items.Select(item =>
            item.Position is { } p && item.CellsAt(p).Any(c => c.Item1 >= resized.Width || c.Item2 >= resized.Height)
                ? item with { Position = null } : item).ToImmutableArray();
        if (items.Any(i => i.Origin == Receipt.Stored && i.Position is null))
        {
            items = items.Select(i => i.Origin == Receipt.Stored
                ? i with { LastStored = original.Get(i.Id).LastStored } : i).ToImmutableArray();
        }
        return resized.Checkpoint(items);
    }

    public bool CanPlace(string shape, PackPosition p, int? moving = null)
    {
        if (p.Rotation != 0 || p.X < 0 || p.Y < 0 || p.X >= Width || p.Y >= Height) return false;
        var occupied = Items.Where(i => i.Id != moving && i.Position != null)
            .SelectMany(i => i.CellsAt(i.Position!.Value)).ToHashSet();
        return PackShape.Cells(shape).All(c => p.X + c.X < Width && p.Y + c.Y < Height
            && !occupied.Contains((p.X + c.X, p.Y + c.Y)));
    }

    public PackPosition? FindSpace(string shape)
    {
        for (int y = 0; y < Height; y++)
        for (int x = 0; x < Width; x++)
            if (CanPlace(shape, new(x, y))) return new(x, y);
        return null;
    }

    // 協力イベントの確定時に本人が既存品を外へ出している場合、その空きは仮のもの。
    // 全品を戻せる保存座標が確定するまでは、新規品も同じ整理画面で受け取る。
    internal PackPosition? FindReceiptSpace(string shape) =>
        Items.Any(i => i.Origin == Receipt.Stored && i.Position == null) ? null : FindSpace(shape);

    public BackpackState Move(int id, PackPosition? position)
    {
        var item = Get(id);
        if (position == item.Position || (position is { } p && !CanPlace(item.Shape, p, id)))
            throw new InvalidOperationException("そこには置けません。");
        return Checkpoint(Items.Replace(item, item with
        {
            Position = position,
            Consumable = item.Consumable || item.Card != null && position != null,
        }));
    }

    // 使った品・捨てた品は保存しない。全ての既存品が入った直近の座標だけを保持する。
    private BackpackState Checkpoint(ImmutableArray<PackItem> items)
    {
        if (items.All(i => i.Origin != Receipt.Stored || i.Position != null))
            items = items.Select(i => i.Origin == Receipt.Stored ? i with { LastStored = i.Position } : i)
                .ToImmutableArray();
        return this with { Items = items };
    }

    public BackpackState Remove(int id) => Checkpoint(Items.Remove(Get(id)));

    public BackpackState UsePotion(int id)
    {
        var item = Get(id);
        return Remove(id) with { UsedPotions = UsedPotions.Add(item.DefinitionId) };
    }

    public BackpackState Close(IReadOnlyList<int> confirmed)
    {
        // 古い画面の確認で別の品を捨てない。
        if (!Items.Where(i => i.Position == null).Select(i => i.Id).Order().SequenceEqual(confirmed.Order()))
            throw new InvalidOperationException("外に残した品を確認してください。");
        return Checkpoint(Items.Where(i => i.Position != null)
            .Select(i => i with { Origin = Receipt.Stored }).ToImmutableArray());
    }

    public BackpackState SettleCpu()
    {
        var bag = this;
        foreach (var item in Items.Where(i => i.Origin == Receipt.Stored && i.Position == null))
        {
            if (bag.FindSpace(item.Shape) is { } free) bag = bag.Move(item.Id, free);
            else
            {
                bag = this with { Items = Items.Select(i => i with { Position = i.LastStored }).ToImmutableArray() };
                break;
            }
        }
        foreach (var item in bag.Items.Where(i => i.Position == null && i.Origin is Receipt.Event or Receipt.Purchased))
            if (bag.FindSpace(item.Shape) is { } p) bag = bag.Move(item.Id, p);
        return bag.Close(bag.Items.Where(i => i.Position == null).Select(i => i.Id).ToArray());
    }

    public static BackpackState FromItems(IEnumerable<string> ids, DataCatalog? catalog = null)
    {
        var bag = Empty;
        foreach (var id in ids.Where(id => id != ""))
        {
            var next = catalog != null && catalog.TryGetPotion(id, out var def)
                ? bag.Receive(def, Receipt.Event) : bag.Receive(id, PackShape.Bottle, true, Receipt.Event);
            if (bag.FindSpace(next.Get(bag.NextId).Shape) is { } p) bag = next.Move(bag.NextId, p);
        }
        return bag.Close([]);
    }

    public bool IsValid()
    {
        if (Width is < 3 or > 9 || Height is < 3 or > 9 || NextId < 1 || Items.IsDefault
            || Items.Count(i => i.Origin == Receipt.RewardCard) > 1) return false;
        var ids = new HashSet<int>();
        var current = new HashSet<(int, int)>();
        var saved = new HashSet<(int, int)>();
        bool Fits(PackItem item, PackPosition p, HashSet<(int, int)> used) =>
            p.Rotation == 0 && p.X >= 0 && p.X < Width && p.Y >= 0 && p.Y < Height
            && item.CellsAt(p).All(c => c.Item1 < Width && c.Item2 < Height && used.Add(c));
        foreach (var item in Items)
        {
            if (item.Id < 1 || item.Id >= NextId || !ids.Add(item.Id) || !Enum.IsDefined(item.Origin)
                || string.IsNullOrWhiteSpace(item.DefinitionId) || !PackShape.Valid(item.Shape)
                || (item.Origin == Receipt.Stored) != (item.LastStored != null)
                || (item.Position is { } p && !Fits(item, p, current))
                || (item.LastStored is { } old && !Fits(item, old, saved))
                || item.Card is null && (item.Consumable || item.Origin == Receipt.RewardCard)
                || item.Card is { } card && (item.Shape != PackShape.Card || card.Id != item.DefinitionId
                    || item.IsPotion || !item.Consumable && (item.Position != null || item.Origin == Receipt.Stored)))
                return false;
        }
        return true;
    }
}
