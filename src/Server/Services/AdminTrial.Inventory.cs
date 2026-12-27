using RoguelikeCardGame.Core;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Merchant;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Relics;
using RoguelikeCardGame.Core.Rest;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Server.Services;

public sealed partial class AdminTrial
{
    /// <summary>
    /// 試遊の持ち物をそろえる。順番は、盤面の大きさ → レリック（取得時の拡張を含む）→ 収納カード → 消耗品 → 実画面で試す品。
    /// subject・itemId は、分類を指定して試す入口（専用薬・調合・盤面、商人で買わない時のレリック・消耗品）の品。
    /// request.Relic・request.Potion は、実画面（商人・工房・休憩所・幕開け）で試す入口の品。
    /// </summary>
    private static RunState PrepareInventory(RunState run, TrialRequest request, DataCatalog data, string? subject, string itemId)
    {
        var setup = request.Setup;
        // 寸法の 0 は「盤面の定義（標準のバックパック）のまま」。指定する時は 3〜9。
        if (setup.PackWidth is not (0 or >= 3 and <= 9) || setup.PackHeight is not (0 or >= 3 and <= 9) ||
            setup.Potions?.Length > 81 || (setup.PackedCards?.Length ?? 0) + (setup.StoredCards?.Length ?? 0) > 13)
            throw new InvalidDataException("バックパックの寸法・個数を確認してください。");
        if (!request.Normal && (setup.PackWidth > 0 || setup.PackHeight > 0))
            run = run with
            {
                Backpack = run.Backpack with
                {
                    Width = setup.PackWidth > 0 ? setup.PackWidth : run.Backpack.Width,
                    Height = setup.PackHeight > 0 ? setup.PackHeight : run.Backpack.Height
                }
            };
        var relics = (setup.Relics ?? []).ToList();
        if (subject == "relics") relics.Add(itemId);
        if (!request.Normal && request.Relic is { } relic) relics.Add(relic);
        foreach (var id in relics.Distinct())
        {
            if (!data.Relics.ContainsKey(id)) throw new InvalidDataException($"relics/{id} が見つかりません。");
            run = NonBattleRelicEffects.ApplyOnPickup(run with { Relics = [..run.Relics, id] }, id, data);
        }
        var pack = run.Backpack;
        foreach (var id in setup.PackedCards ?? [])
        {
            if (!data.Cards.TryGetValue(id, out var card) || card.IsEnemyCard ||
                pack.FindSpace(PackShape.Card) is not { } position)
                throw new InvalidDataException($"cards/{id} を収納できません。");
            pack = pack.ReceiveCard(new(id), Receipt.Event).Move(pack.NextId, position).Close([]);
        }
        var supplies = (setup.Potions ?? []).ToList();
        if (subject == "potions")
            supplies.Insert(0, request.Upgraded ? PotionDefinition.UpgradedIdOf(itemId) : itemId);
        if (subject == "medicines") supplies.Insert(0, itemId);
        if (subject == "recipes")
        {
            var recipe = AuthoringCandidate.RecipeById(data, itemId);
            var second = recipe.Second == "*" ? data.Potions.Values
                .Where(p => p.IsPotion && p.Shape == PackShape.Bottle)
                .OrderBy(p => p.Id, StringComparer.Ordinal)
                .FirstOrDefault(p => data.Recipes?.FirstOrDefault(r => r.First == recipe.First &&
                    (r.Second == p.Id || r.Second == "*"))?.Id == recipe.Id || data.Recipes == null)?.Id
                ?? throw new InvalidDataException("このレシピが優先される通常の瓶がありません。") : recipe.Second;
            supplies.InsertRange(0, [recipe.First, second]);
        }
        foreach (var potion in supplies)
        {
            if (!data.TryGetPotion(potion, out var definition)) throw new InvalidDataException($"消耗品 {potion} がありません。");
            var position = pack.FindSpace(definition.Shape)
                ?? throw new InvalidDataException("指定した消耗品がバックパックに入りません。");
            pack = pack.Receive(definition, Receipt.Stored, brewed: data.Medicines.ContainsKey(potion)).Move(pack.NextId, position);
        }
        foreach (var id in setup.StoredCards ?? [])
        {
            if (!data.Cards.TryGetValue(id, out var stored) || stored.IsEnemyCard)
                throw new InvalidDataException("収納できない札です。");
            var position = pack.FindSpace(PackShape.Card) ?? throw new InvalidDataException("収納札には横2×縦3の空きが必要です。");
            pack = pack.ReceiveCard(new(id), Receipt.Stored).Move(pack.NextId, position);
        }
        // 指定した試作品が入らなければ、イベントで受け取った時と同じく外から整理する。
        if (!request.Normal && request.Potion is { } trial)
        {
            var item = data.Potions[trial];
            if (request.Upgraded) item = item.AsUpgraded();
            pack = pack.FindSpace(item.Shape) is { } position
                ? pack.Receive(item, Receipt.Stored).Move(pack.NextId, position)
                : pack.Receive(item, Receipt.Event);
        }
        return run with { Backpack = pack };
    }

    private static IRng NodeRng(RunState run) => new SystemRng(RunRngSeed.Derive(
        run.RngSeed, run.CurrentAct, run.CurrentNodeId, RunRngPurpose.NodeContent));

    private static RunState OpenShop(RunState run, TrialRequest request, DataCatalog data)
    {
        var rng = NodeRng(run);
        var shop = NodeEffectResolver.Resolve(run, TileKind.Merchant, 1, data, rng);
        // 指定試遊だけ、価格表にある試作品を先頭に置く。売買・満杯確認はゲームと同じ。
        if (request.Normal || request.Potion is not { } id ||
            !data.MerchantPrices!.Potions.TryGetValue(data.Potions[id].Rarity, out var price)) return shop;
        return PartyNodeFlow.ForEachMember(RunPartyAccess.CaptureRootIntoHost(shop), m =>
        {
            var stock = m.ActiveMerchant!;
            if (stock.Potions.Any(p => p.Id == id)) return m;
            var offer = new MerchantOffer("potion", id,
                MerchantInventoryGenerator.RollOfferPrice(price, m, data, rng), false);
            return m with { ActiveMerchant = stock with { Potions = stock.Potions.SetItem(0, offer) } };
        });
    }

    private static RunState Visit(RunState run, string action, TrialRequest request, DataCatalog data)
    {
        if (action == "shop") return RunPartyAccess.CaptureRootIntoHost(OpenShop(run, request, data));
        if (action == "rest") return RunPartyAccess.CaptureRootIntoHost(
            NodeEffectResolver.Resolve(run, TileKind.Rest, 1, data, NodeRng(run)));
        var scene = EventInstance.Create(data.Events["alchemist_workshop"], NodeRng(run));
        if (!request.Normal && request.Potion is { } id && data.Potions[id].IsPotion)
        {
            // 支払額・条件・選択後の解決は変えず、薬の抽選結果だけを固定。
            scene = scene with { Choices = [..scene.Choices.Select(c => c with
            {
                Effects = [..c.Effects.Select(e => e is EventEffect.GainPotion { Mode: EventPickMode.Random } gain
                    ? gain with { Mode = EventPickMode.Specific, PotionId = id } : e)]
            })] };
        }
        return PartyNodeFlow.ForEachMember(run, m => NonBattleRelicEffects.ApplyOnMapTileResolved(
            m with { ActiveEvent = scene, ActiveRestCompleted = false }, data));
    }

    /// <summary>実画面で試す入口の、戦闘の外の操作（幕開けの選択・盤面・商人・休憩所）。該当しなければ null。</summary>
    private static RunState? InventoryAction(RunState s, TrialStep cmd, DataCatalog data) => cmd.Action switch
    {
        "act-choice" => ActStartActions.ChooseRelic(s, cmd.RelicId!, data),
        "backpack" => cmd.PackAction switch
        {
            "move" => BackpackActions.Move(s, cmd.ItemId, cmd.Position),
            "close" => BackpackActions.Close(s, cmd.Confirmed ?? [], cmd.RewardCardId),
            "use" => RunPotionActions.UseOutsideBattle(s, cmd.ItemId, data),
            "chooseCard" => BackpackActions.ChooseCard(s, cmd.Id!, data),
            "reselect" => BackpackActions.Reselect(s, cmd.ItemId),
            _ => throw new InvalidOperationException("戦闘外の整理操作を確認してください。")
        },
        "buy" when cmd.Kind == "potion" => MerchantActions.BuyPotion(s, cmd.Id!, data, cmd.ConfirmFull),
        "buy" when cmd.Kind == "relic" => MerchantActions.BuyRelic(s, cmd.Id!, data),
        "buy" when cmd.Kind == "card" => MerchantActions.BuyCard(s, cmd.Id!, data),
        "discard" => MerchantActions.DiscardCard(s, cmd.DeckIndex, data),
        "leave" => MerchantActions.Leave(s),
        "heal" => RestActions.Heal(s, data),
        "upgrade" => RestActions.UpgradeCard(s, cmd.DeckIndex, data),
        _ => null
    };
}
