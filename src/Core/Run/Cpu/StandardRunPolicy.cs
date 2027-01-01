using System.Collections.Immutable;
using System.Globalization;
using System.Text.RegularExpressions;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Events;
using RoguelikeCardGame.Core.Map;
using RoguelikeCardGame.Core.Rest;

namespace RoguelikeCardGame.Core.Run.Cpu;

/// <summary>
/// ランCPU の標準方針。1 つの方針が 1 人のキャラを受け持つ（12 人をまとめて動かすのは <see cref="RosterRunPolicy"/>）。
/// 取得・削除・強化・休憩・買い物・道・イベントを、どれも「選んだ後の状態」に直して同じ式で比べる:
/// この層のボスに勝つ見込み × この先の層のボスに勝つ見込み（× 途中で得る物の価値）。
/// 状態を持たないので、1 つを全部のランで使い回せる（同時に呼んでもよい）。
/// 版ごとの違いは <see cref="RunCoefficients"/>、キャラごとの違いは <see cref="RunTactics"/>（セラには無い）だけにある。
/// </summary>
public sealed class StandardRunPolicy : IRunPolicy
{
    private const string Sera = "default";
    private const int BaseSamples = 256;
    private const int Samples = 96;

    private readonly DataCatalog _catalog;
    private readonly RunValueTable _values;
    private readonly DeckWorkEstimator _estimator;
    private readonly CharacterDefinition _character;
    private readonly RunFighter _fighter;
    private readonly double _baseWork;
    private readonly RunCoefficients _coefficients;

    /// <param name="coefficients">null なら、戦術と初期デッキの働き（と、あれば較正）から作る。セラは戦術が無いので、較正が要る。</param>
    private StandardRunPolicy(
        DataCatalog catalog, RunValueTable values, RunCoefficients? coefficients, RunTactics? tactics = null,
        RunCalibration? calibration = null)
    {
        _catalog = catalog;
        _values = values;
        _estimator = new DeckWorkEstimator(values, catalog, tactics);
        _character = catalog.Characters[tactics?.CharacterId ?? Sera];
        _fighter = new RunFighter(
            _character.Attack, _character.Defense, _character.EnergyPerTurn, _character.DrawPerTurn,
            _character.Trait?.AllClauses().Any(c => c.Clause.Trigger == CharacterTraitTrigger.OnFinisherUsed
                && c.Clause.Effects.Any(e => e.Action == "saveComboAttacks")) == true,
            OpenerDiscount(_character.Trait));
        var deck = _character.Deck.Select((id, i) => new RunDeckCard($"start{i}", id, false)).ToList();
        _baseWork = Math.Max(1, _estimator.Work(deck, _fighter, 0, BaseSamples));
        if (coefficients is null && calibration is null) ArgumentNullException.ThrowIfNull(tactics);
        _coefficients = coefficients ?? (calibration is null
            ? RunCoefficients.For(tactics!, _baseWork)
            : RunCoefficients.Calibrated(tactics, calibration, _baseWork));
    }

    // 「現在コンボが 0 なら、手札のコスト −1」の特性（カイン）。
    private static int OpenerDiscount(CharacterTraitDefinition? trait) =>
        -(trait?.EffectivePassives ?? [])
            .Where(e => e.Action == "modifyCardCost"
                && e.Condition is { Type: EffectConditions.ComboAtMost, Value: 0 })
            .Sum(e => e.Amount);

    /// <summary>
    /// 較正後の方針（sera-standard/2）を、査定 JSON の中身から作る。
    /// 今のデータと合わない JSON なら <see cref="StaleRunValuesException"/>（計測を始めない）。
    /// </summary>
    public static StandardRunPolicy Create(string cardValuesJson, DataCatalog catalog) =>
        new(catalog, RunValueTable.Load(cardValuesJson, catalog), RunCoefficients.V2);

    /// <summary>較正前の方針（sera-standard/1）。較正の前後を同じ条件で比べるために残す。</summary>
    public static StandardRunPolicy CreateV1(string cardValuesJson, DataCatalog catalog) =>
        new(catalog, RunValueTable.Load(cardValuesJson, catalog), RunCoefficients.V1);

    /// <summary>
    /// キャラを指定して作る。セラ（<c>default</c>）は、版 2 までは <see cref="Create"/> と同じ物。
    /// 査定 JSON にそのキャラの項目が無い・キャラの定義が変わっている時も <see cref="StaleRunValuesException"/>。
    /// 戦術を持たないキャラ（チュートリアル専用など）は <see cref="NotSupportedException"/>。
    /// </summary>
    /// <param name="version">
    /// 1 なら較正前。2 以上なら、係数を実測に置き換えた版（shion-standard/2 など）で、査定 JSON にその版の較正が無い・古い時は例外。
    /// セラは /2 の値を <see cref="RunCoefficients.V2"/> に持つので、較正が要るのは 3 から。
    /// </param>
    public static StandardRunPolicy CreateFor(
        string cardValuesJson, DataCatalog catalog, string characterId, int version = 1) =>
        CreateFor(RunValueTable.Load(cardValuesJson, catalog), catalog, characterId, version);

    internal static StandardRunPolicy CreateFor(
        RunValueTable values, DataCatalog catalog, string characterId, int version = 1)
    {
        if (characterId == Sera)
            return version < 3
                ? new(catalog, values, RunCoefficients.V2)
                // 較正用の記録（roster-standard/1）の中で、セラは sera-standard/2 で歩いている。
                : new(catalog, values, null, null,
                    values.RequireCalibration(Sera, RunCoefficients.V2.PolicyId, version));
        if (!RunTactics.All.TryGetValue(characterId, out var tactics))
            throw new NotSupportedException($"標準方針に {characterId} の戦術がありません");
        values.RequireCharacter(characterId);
        return new(catalog, values, null, tactics,
            version > 1 ? values.RequireCalibration(characterId, tactics.PolicyId, version) : null);
    }

    public string Id => _coefficients.PolicyId;

    public RunDecision Choose(
        VisibleRun view, DecisionPoint point, IReadOnlyList<LegalMove> options, IChoiceRandom policyRandom)
    {
        ArgumentNullException.ThrowIfNull(view);
        ArgumentNullException.ThrowIfNull(point);
        ArgumentNullException.ThrowIfNull(policyRandom);
        if (options is not { Count: > 0 }) throw new ArgumentException("合法な手がありません", nameof(options));
        if (view.CharacterId != _character.Id)
            throw new NotSupportedException($"{Id} は {_character.Id} だけに対応しています: {view.CharacterId}");

        // 種は 1 つの場面で 1 つ。全候補を同じ引きで比べる。
        var scorer = new Scorer(this, view, point, policyRandom.NextInt(int.MaxValue));
        var scored = options.Select(move => scorer.Score(move, options)).ToList();
        // 同点は先に出た候補（OrderBy は並びを保つ）。
        var ranked = scored.OrderByDescending(s => s.Value).ToList();
        var best = ranked[0];
        string reason = ranked.Count == 1 ? "only-option" : Reason(best, ranked[1]);
        return new RunDecision(
            best.Forecast.MoveId, $"{point.Kind}:{best.Kind}:{reason}", [.. scored.Select(s => s.Forecast)]);
    }

    // 2 番目の候補との差が、どちらの層の見込みから来たか。
    private static string Reason(Scored best, Scored second)
    {
        if (best.Value - second.Value < 1e-9) return "tie";
        static double Gap(double a, double b) => Math.Log(Math.Max(a, 1e-9) / Math.Max(b, 1e-9));
        double thisAct = Gap(best.ThisAct, second.ThisAct);
        double nextAct = Gap(best.NextAct, second.NextAct);
        return thisAct >= nextAct ? "this-act" : "next-act";
    }

    /// <summary>候補 1 つの点。ThisAct・NextAct は途中で得る物の価値も入れた値（記録の見込みは確率だけ）。</summary>
    private sealed record Scored(string Kind, double Value, double ThisAct, double NextAct, MoveForecast Forecast);

    /// <summary>1 つの場面の計算。</summary>
    private sealed class Scorer
    {
        private const double UnknownItem = 12;       // 点の分からない持ち物（収納したカードなど）
        private const double LeftOutside = 6;        // 袋の外に残して捨てる品
        private const int UsefulItems = 3;           // 数える持ち物の数。袋の空きが見えないので、これ以上は得と数えない
        private const double ItemHp = 0.6;           // 持ち物の点を、強敵・ボスで減らせる HP に直す率（2027-01-02 の実測と合う）

        private readonly StandardRunPolicy _policy;
        private readonly RunCoefficients _coefficients;
        private readonly DataCatalog _catalog;
        private readonly VisibleRun _view;
        private readonly RunMapView _map;
        private readonly int _node;
        private readonly int _seed;
        private readonly RunEventModel _events;
        private readonly RunProjection _now;

        public Scorer(StandardRunPolicy policy, VisibleRun view, DecisionPoint point, int seed)
        {
            _policy = policy;
            _coefficients = policy._coefficients;
            _catalog = policy._catalog;
            _view = view;
            _seed = seed;
            var map = RunMapView.TryParse(view.MapSummary);
            if (map is not null && int.TryParse(point.NodeId, NumberStyles.None, CultureInfo.InvariantCulture, out int node)
                && map.Find(node) is not null)
                (_map, _node) = (map, node);
            else
                (_map, _node) = (RunMapView.Typical, Math.Clamp(view.Row, 0, 16));
            _events = new RunEventModel(_catalog, Strength, Fight);
            _now = new RunProjection(
                [.. view.Deck.Select(c => new RunDeckCard(c.InstanceKey, c.CardId, c.Upgraded))],
                view.Hp, Math.Max(1, view.MaxHp), view.Gold, view.RelicIds, view.ItemIds);
        }

        public Scored Score(LegalMove move, IReadOnlyList<LegalMove> options)
        {
            double uncertainty = _map.Known ? 0.35 : 0.5;
            int? enter = null;
            IReadOnlyList<RunOutcome> outcomes;
            if (move.Kind == "event-choice")
            {
                var choice = _events.Find(move, options);
                outcomes = choice is null ? [new(1, _now)] : _events.Apply(choice.Effects, _now, move.Price);
                if (choice is null) uncertainty = 1;
                else if (outcomes.Count > 1 || choice.Effects.Any(e => e is EventEffect.Continue)) uncertainty += 0.3;
            }
            else
            {
                var after = Project(move);
                outcomes = [new(1, after ?? _now)];
                if (move.Kind == "route" && TryNode(move.Id, out int id)) enter = id;
                else if (after is null) uncertainty = 1;
            }

            double value = 0, thisAct = 0, nextAct = 0, clear = 0, next = 0, work = 0, hp = 0, gold = 0;
            foreach (var (weight, state) in outcomes)
            {
                double strength = Strength(state);
                work += weight * strength * _policy._baseWork;
                hp += weight * (state.Hp - _view.Hp);
                gold += weight * (state.Gold - _view.Gold);
                if (state.Hp <= 0) continue;
                double rate = state.Hp / state.MaxHp;
                var map = state.UnknownAs is { } kind ? _map.WithUnknownAs(kind) : _map;
                var model = new RunPathModel(
                    map, Conditions(state, strength, _view.Act, _view.Row, 1), _coefficients);
                var path = enter is { } target ? model.Enter(target, rate) : model.Leave(_node, rate);
                var later = LaterActs(state, strength);
                value += weight * path.Value * later.Value;
                thisAct += weight * path.Value;
                nextAct += weight * later.Value;
                clear += weight * path.Clear;
                next += weight * later.Clear;
                hp += weight * path.Hp * state.MaxHp;
            }
            // 中身を読めなかった手は、ほかの「何も変わらない手」より少しだけ後に回す。
            if (uncertainty >= 1) value *= 0.999;
            return new Scored(move.Kind, value, thisAct, nextAct, new MoveForecast(
                move.Id, Math.Round(work, 3), Math.Round(hp, 2), (int)Math.Round(gold),
                Math.Round(clear, 5), Math.Round(next, 5), Math.Min(1, uncertainty)));
        }

        /// <summary>イベント以外の手を選んだ後の状態。知らない手は null（何も変わらないとみなす）。</summary>
        private RunProjection? Project(LegalMove move)
        {
            var paid = _now with { Gold = Math.Max(0, _now.Gold - (move.Price ?? 0)) };
            string? item = move.ItemId ?? move.CardId;
            switch (move.Kind)
            {
                case "skip" or "leave" or "auto-store" or "route":
                    return _now;
                case "take-card" or "buy-card" when move.CardId is not null:
                    return paid.AddCard(move.CardId);
                case "remove-card" when Find(move) is { } card:
                    return paid.RemoveCard(card.Key);
                case "upgrade" when Find(move) is { } card:
                    return _now.UpgradeCard(card.Key);
                case "heal":
                    return _now.ChangeHp(Heal(_now));
                case "take-relic" or "buy-relic" when item is not null:
                    return paid.GainRelic(item, _catalog);
                case "lose-relic" when item is not null:
                    return _now with { RelicIds = _now.RelicIds.Remove(item) };
                case "take-potion" or "buy-potion" or "take-item" or "buy-item" when item is not null:
                    return paid with { ItemIds = paid.ItemIds.Add(item) };
                case "discard-item" when item is not null:
                    return _now with { ItemIds = _now.ItemIds.Remove(item) };
                case "place":
                    // 置いた後に、まだ外にある品は捨てる。
                    return _now with { ExtraItemPoints = -LeftOutside / 2 };
                case "close":
                    return _now with { ExtraItemPoints = -LeftOutside };
                case "take-gold":
                    string digits = Regex.Match(move.Label, "[0-9]+").Value;
                    return _now with { Gold = _now.Gold + (int.TryParse(digits, out int amount) ? amount : 1) };
            }
            // イベントのカード操作は "event-remove"（下書きの今の書き方）と "Remove" のどちらでも読む。
            string name = move.Kind.StartsWith("event-", StringComparison.Ordinal) ? move.Kind["event-".Length..] : move.Kind;
            return Enum.TryParse<EventDeckOperation>(name, ignoreCase: true, out var operation) && Find(move) is { } target
                ? _events.Change(_now, target, operation)
                : null;
        }

        private RunDeckCard? Find(LegalMove move) =>
            _now.Deck.FirstOrDefault(c => c.Key == move.CardInstanceKey)
            ?? _now.Deck.FirstOrDefault(c => move.CardInstanceKey is null && c.CardId == move.CardId);

        private bool TryNode(string id, out int node) =>
            int.TryParse(id, NumberStyles.None, CultureInfo.InvariantCulture, out node)
            && _map.Known && _map.Find(node) is not null;

        /// <summary>強さ。1 = 初期デッキで、補正もレリックも無い時の働き。</summary>
        private double Strength(RunProjection s)
        {
            int attack = s.AttackBonus, defense = s.DefenseBonus, energy = s.EnergyBonus, draw = s.DrawBonus;
            double points = 0, extra = s.ExtraStrength;
            foreach (string id in s.RelicIds)
            {
                if (!_catalog.TryGetRelic(id, out var relic) || !relic.Implemented) continue;
                foreach (var effect in relic.Effects)
                {
                    if (effect.Trigger != "Passive") continue;
                    switch (effect.Action)
                    {
                        case "attackPowerBonus": attack += effect.Amount; break;
                        case "defensePowerBonus": defense += effect.Amount; break;
                        case "energyPerTurnBonus": energy += effect.Amount; break;
                        case "cardsDrawnPerTurnBonus": draw += effect.Amount; break;
                        case "goldRewardMultiplier": extra += 0.0004 * effect.Amount; break;
                        case "shopPriceMultiplier": extra -= 0.0004 * effect.Amount; break;
                        case "rewardCardChoicesBonus": extra += 0.03 * effect.Amount; break;
                        case "rewardRerollAvailable": extra += 0.02; break;
                        case "unknownTileWeightDelta": extra += 0.005; break;
                    }
                }
                foreach (var effect in _policy._values.Relic(id))
                    points += effect.Points * PerTurn(effect.Trigger);
            }
            var me = _policy._fighter;
            var fighter = me with
            {
                Attack = me.Attack + attack, Defense = me.Defense + defense,
                Energy = me.Energy + energy, Draw = me.Draw + draw,
            };
            double work = _policy._estimator.Work(s.Deck, fighter, _seed, Samples);
            return Math.Max(0.1, (work + points) / _policy._baseWork + extra);
        }

        // 1 ターンあたりに起きる回数の目安（仮。1 戦 5 ターン）。
        private static double PerTurn(string trigger) => trigger switch
        {
            "OnBattleStart" => 0.2, "OnTurnStart" or "OnTurnEnd" or "OnDamageReceived" => 1,
            "OnEnemyDeath" => 0.4, "OnHit" => 1.5, "OnPlayCard" => 3, _ => 0,
        };

        private double LossScale(RunProjection s, double strength, int act, int row) =>
            Math.Clamp(Math.Pow(_coefficients.Demand(act, row) / strength, _coefficients.StrengthPower), 0.5, 2.5)
            * _policy._character.MaxHp / s.MaxHp;

        private PathConditions Conditions(RunProjection s, double strength, int act, int row, double itemShare) => new(
            act, LossScale(s, strength, act, row), Heal(s) / s.MaxHp, Items(s) * itemShare,
            Math.Clamp(s.Gold, 0, 2000) / 1000.0 * _coefficients.GoldValue);

        /// <summary>
        /// この先の層のボスに勝つ見込み。HP は全回復で入る。この層の残りで強くなる分は、要求の伸びと同じとみなす。
        /// Value は係数の指定で第 3 層までの積にする（第 2 層はほぼ全員が抜けるので、次の層だけではデッキの差が出ない）。
        /// Clear は記録の ClearNextAct の定義どおり、次の層だけ。第 3 層には次が無いので 1。
        /// </summary>
        private PathOutlook LaterActs(RunProjection s, double strength)
        {
            int act = Math.Max(1, _view.Act);
            if (act >= RunConstants.MaxAct) return new PathOutlook(1, 1, 0);
            double demand = _coefficients.Demand(act, _view.Row);
            if (!_coefficients.LooksToFinalAct)
                return Act(act + 1, strength + _coefficients.Demand(act, 16) - demand);

            var next = Act(act + 1, strength + _coefficients.Demand(act + 1, 0) - demand);
            double value = next.Value;
            for (int later = act + 2; later <= RunConstants.MaxAct; later++)
                value *= Act(later, strength + _coefficients.Demand(later, 0) - demand).Value;
            return next with { Value = value };

            PathOutlook Act(int to, double grown) =>
                new RunPathModel(RunMapView.Typical, Conditions(s, grown, to, 0, 0.3), _coefficients).Leave(0, 1);
        }

        private double Items(RunProjection s)
        {
            double points = s.ItemIds.Select(id => ItemPoints(id)).OrderDescending().Take(UsefulItems).Sum() + s.ExtraItemPoints;
            return Math.Clamp(points * ItemHp / s.MaxHp, 0, 0.45);
        }

        // 強化したポーション（ID の末尾が "+"）は 2 倍とみなす。
        private double ItemPoints(string id)
        {
            double? points = _policy._values.Potion(id);
            if (points is null && id.EndsWith('+')) points = _policy._values.Potion(id[..^1]) * 2;
            return Math.Max(4, points ?? UnknownItem);
        }

        private double Heal(RunProjection s)
        {
            int bonus = 0;
            foreach (string id in s.RelicIds)
                if (_catalog.TryGetRelic(id, out var relic) && relic.Implemented)
                    bonus += relic.Effects.Where(e => e.Trigger == "Passive" && e.Action == "restHealBonus").Sum(e => e.Amount);
            return Math.Max(0, Math.Ceiling(s.MaxHp * (RestActions.HealPercent / 100.0)) + bonus);
        }

        private (double Win, double Hp) Fight(RunProjection s, int act, TileKind kind, int row)
        {
            double loss = _coefficients.TypicalLoss(act, kind, row) * LossScale(s, Strength(s), _view.Act, _view.Row);
            double win = _coefficients.Win(act, kind, s.Hp / s.MaxHp, loss);
            return (win, Math.Max(1, s.Hp - loss * s.MaxHp));
        }
    }
}
