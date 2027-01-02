using System;
using System.Collections.Generic;
using System.Linq;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// CPU の評価の重み（点。アタック 1 ダメージ = 1 点）。docs/current-cpu-card-play-policy.md の表と同じ値。
/// 優先順位は「勝ち切る > 被ダメージを減らす > 与ダメージ・査定の点」。自分側の HP 1 は相手の HP 1 の 2.5 倍以上に数えるので、
/// 勝ち切れる時を除き「少し受けて火力を上げる」より「受けずにほどほどの火力」の方が点が高い。
/// </summary>
internal sealed record CpuEvaluationWeights
{
    public static CpuEvaluationWeights Default { get; } = new();

    private static readonly System.Threading.AsyncLocal<CpuEvaluationWeights?> Scoped = new();

    /// <summary>
    /// 今、全部の CPU が使っている重み。ふだんは <see cref="Default"/>。<see cref="Use"/> で差し替えている間は、
    /// その呼び出しの流れの中だけ、そちらが返る（重みを変えてシミュレーションで比べる時用。本番では差し替えない）。
    /// </summary>
    public static CpuEvaluationWeights Current => Scoped.Value ?? Default;

    /// <summary>この呼び出しの流れの中だけ、重みを差し替える。戻り値を Dispose すると元に戻る。</summary>
    public static IDisposable Use(CpuEvaluationWeights weights)
    {
        ArgumentNullException.ThrowIfNull(weights);
        var previous = Scoped.Value;
        Scoped.Value = weights;
        return new Scope(previous);
    }

    private sealed class Scope : IDisposable
    {
        private readonly CpuEvaluationWeights? _previous;

        public Scope(CpuEvaluationWeights? previous) => _previous = previous;

        public void Dispose() => Scoped.Value = _previous;
    }

    /// <summary>勝ち（相手の全滅）・負けの重み。ほかの全部の合計より大きい。</summary>
    public double Win { get; init; } = 1_000_000;

    /// <summary>自分側の HP 1 の重み（満タンの時）。</summary>
    public double OwnHp { get; init; } = 2.5;

    /// <summary>HP が減るほど重くなる分。HP 1 の重み = OwnHp ×（1 + この値 ×（減っている割合の 2 乗））。0 に近いと 2.5 倍。</summary>
    public double OwnHpLowBoost { get; init; } = 1.5;

    /// <summary>主人公ではない味方（召喚）の HP・バフの重み（主人公を 1 として）。</summary>
    public double SummonWeight { get; init; } = 0.5;

    /// <summary>主人公が倒れた（パーティで、まだ負けではない）時の損。</summary>
    public double HeroDownPenalty { get; init; } = 400;

    /// <summary>召喚が倒れた時の損（その先の働きの分）。居ること自体の価値でもある。</summary>
    public double SummonPresence { get; init; } = 12;

    /// <summary>相手の HP 1 の重み。</summary>
    public double OpponentHp { get; init; } = 1.0;

    /// <summary>敵から見た、召喚の HP の重み（主人公を 1 として）。</summary>
    public double OpponentSummonWeight { get; init; } = 0.6;

    /// <summary>相手が次のターンへ持ち越すブロック 1 の重み。</summary>
    public double OpponentBlock { get; init; } = 0.5;

    /// <summary>相手を倒す価値 = その相手が 1 ターンに与えそうなダメージ × OwnHp × この値（ターン数）。</summary>
    public double KillThreatTurns { get; init; } = 1.5;
    public double MinKillBonus { get; init; } = 6;
    public double MaxKillBonus { get; init; } = 80;

    /// <summary>ターン終了時に手札に残るカードの価値に掛ける率。</summary>
    public double RetainedCard { get; init; } = 0.6;

    /// <summary>デッキの質（山札・捨札・手札のカード 1 枚ごとの「価値 − 1 エナジー分」の合計）が、計画を始めた時から増減した分 × この値。弱いカード・カースを除外すると上がる。</summary>
    public double DeckQuality { get; init; } = 0.5;

    /// <summary>自分側が次のターンへ持ち越すブロック 1 の重み。</summary>
    public double CarriedBlock { get; init; } = 0.5;

    /// <summary>ターン終了時の位相が次のターンへ残る価値（このターンの倍率は先読みの結果に入っている）。</summary>
    public double CalmAtTurnEnd { get; init; } = 2;
    public double MotionAtTurnEnd { get; init; } = 3;

    /// <summary>使わなかったエナジー 1 の価値（次のターンは規定値まで回復するので、ほぼ同点の時の決め手だけ）。</summary>
    public double LeftoverEnergy { get; init; } = 0.1;

    /// <summary>カード・戦技を 1 つ使うごとの加点（同点なら多く使う方）。</summary>
    public double ActionUsed { get; init; } = 0.05;

    /// <summary>まだ引いていないカード（探索の中のドロー）の期待値に掛ける率。</summary>
    public double UnknownDraw { get; init; } = 0.85;

    /// <summary>引くのが早いほど得（エナジーが残っているうちに引く）: 引いた枚数 × その時のエナジー（最大 3）× この値。</summary>
    public double DrawTiming { get; init; } = 0.3;

    /// <summary>発動待ちの伏策の価値に掛ける率。</summary>
    public double ArmedContingency { get; init; } = 0.8;

    /// <summary>次のターンへ残るゲージ 1 の、使い道を問わない価値。</summary>
    public double GaugePoint { get; init; } = 1.0;

    /// <summary>戦技・奥義を持たないキャラ（召喚ユニット）のゲージ 1 の価値。</summary>
    public double GaugePointWithoutSkill { get; init; } = 0.5;

    /// <summary>1 ターンに貯まるゲージの見込み（次のターンに戦技・奥義へ届くかの見積もりに使う）。</summary>
    public double ExpectedGaugeIncome { get; init; } = 2.5;

    /// <summary>戦技・奥義の効果の価値に掛ける率（次のターン以降に使う分なので割り引く）。</summary>
    public double GaugeSkillFuture { get; init; } = 0.8;

    // ---- 敵の目線（2027-01-02〜）。主人公の HP は次の戦闘へ持ち越すが、敵の HP はその戦闘で終わるので、比べ方を分ける。

    /// <summary>敵から見た、敵自身の HP 1 の重み。</summary>
    public double EnemyOwnHp { get; init; } = 1.0;

    /// <summary>敵の HP が減るほど重くなる分（<see cref="OwnHpLowBoost"/> の敵の分）。</summary>
    public double EnemyOwnHpLowBoost { get; init; } = 0.5;

    /// <summary>敵から見た、味方の HP 1 の重み。反射などで受けるダメージより、与えるダメージを重く見る。</summary>
    public double EnemyOpponentHp { get; init; } = 2.0;

    /// <summary>敵が 1 体倒れた時の損（その敵の、この先の働きの分）。</summary>
    public double EnemyDownPenalty { get; init; } = 40;

    /// <summary>
    /// どちらの陣営の目線で使うか。敵なら、上の「敵の目線」の値に置き換えた物を返す
    /// （点の付け方の式と探索は、味方と同じまま）。味方に呼んだ敵は味方の目線。
    /// </summary>
    public CpuEvaluationWeights For(ActorSide perspective) =>
        perspective != ActorSide.Enemy || CpuSearchLimits.Current.EnemyUsesHeroWeights
            ? this
            : this with
            {
                OwnHp = EnemyOwnHp,
                OwnHpLowBoost = EnemyOwnHpLowBoost,
                OpponentHp = EnemyOpponentHp,
                HeroDownPenalty = EnemyDownPenalty,
            };
}

/// <summary>1 回の計画の間、変わらない物（誰の目線か・相手の脅威・ゲージの価値・山の期待値）。</summary>
internal sealed class CpuEvaluationContext
{
    private readonly Dictionary<(string CardId, bool Upgraded), double> _worthCache = new();
    private readonly Dictionary<(string CardId, bool Upgraded), double> _futureCache = new();
    private readonly CombatActor? _rootActor;

    private CpuEvaluationContext(
        ActorSide perspective,
        string actorInstanceId,
        string participantId,
        DataCatalog catalog,
        CpuEvaluationWeights weights,
        CombatActor? rootActor)
    {
        Perspective = perspective;
        ActorInstanceId = actorInstanceId;
        ParticipantId = participantId;
        Catalog = catalog;
        Weights = weights;
        _rootActor = rootActor;
    }

    public ActorSide Perspective { get; }
    public string ActorInstanceId { get; }
    public string ParticipantId { get; }
    public DataCatalog Catalog { get; }
    public CpuEvaluationWeights Weights { get; }

    /// <summary>相手ごとの「倒す価値」。</summary>
    public Dictionary<string, double> KillBonusByOpponentId { get; } = new(StringComparer.Ordinal);

    /// <summary>
    /// 計画を始めた時に生きていた自分側のキャラ（値 = 本体か。味方の主人公と敵は本体、召喚は本体ではない）。
    /// 倒れた召喚は場から取り除かれるので、「居なくなった」ことはこの一覧と比べて見つける。
    /// </summary>
    public Dictionary<string, bool> OwnAliveAtRoot { get; } = new(StringComparer.Ordinal);

    public bool CanSpendItems { get; private set; }
    public bool Boss { get; private set; }
    public bool BrewEnergy { get; private set; }
    public bool EnergyFromItems { get; private set; }
    private BackpackState _rootBag = BackpackState.Empty;

    // 2→1 の合成は使用ではない。収納カードは取り出した時だけ数える。
    public int ItemsSpent(BackpackState bag) =>
        bag.UsedPotions.Length - _rootBag.UsedPotions.Length
        + _rootBag.Items.Count(item => item.Card != null && !bag.Items.Any(i => i.Id == item.Id));

    public int CarryLoss(BackpackState bag) =>
        _rootBag.Items.Count(item => !item.Brewed && !bag.Items.Any(i => i.Id == item.Id && !i.Brewed));

    /// <summary>計画を始めた時のデッキの質（ここからの増減だけを点にする）。</summary>
    public double RootDeckQuality { get; private set; }

    /// <summary>ゲージで使う戦技・奥義（ゲージのコストと、ゲージの素の価値を上回る分）。</summary>
    private readonly List<(int Cost, double Surplus)> _gaugeSkills = new();

    /// <summary>まだ引いていないカード 1 枚の期待値（添字 = その時に残っているエナジー）。</summary>
    public double[] ExpectedDrawWorthByEnergy { get; private set; } = new double[CpuCardWorth.MaxEnergyIndex + 1];

    public double AverageHiddenCost { get; private set; } = 1;

    public bool IsEnemy => Perspective == ActorSide.Enemy;

    public static CpuEvaluationContext Create(
        BattleState root,
        ActorSide perspective,
        string actorInstanceId,
        string participantId,
        DataCatalog catalog,
        CpuEvaluationWeights? weights = null)
    {
        var own = perspective == ActorSide.Ally ? root.Allies : root.Enemies;
        var opponents = perspective == ActorSide.Ally ? root.Enemies : root.Allies;
        var actor = own.FirstOrDefault(candidate => candidate.InstanceId == actorInstanceId);
        var context = new CpuEvaluationContext(
            perspective, actorInstanceId, participantId, catalog,
            (weights ?? CpuEvaluationWeights.Current).For(perspective), actor);

        foreach (var candidate in own)
        {
            if (candidate.IsAlive)
                context.OwnAliveAtRoot[candidate.InstanceId] =
                    candidate.Side == ActorSide.Enemy || BattleCpuPlanningCoordinator.IsHeroActor(candidate);
        }
        foreach (var opponent in opponents)
        {
            if (opponent.IsAlive)
                context.KillBonusByOpponentId[opponent.InstanceId] = context.KillBonus(root, opponent);
        }

        var participant = context.FindParticipant(root);
        context.CollectGaugeSkills(participant);
        if (participant is not null)
        {
            // 山札が残り少ない時は、捨札を混ぜ直して引くことになるので、捨札も「まだ引いていないカード」に数える。
            IEnumerable<BattleCardInstance> hidden = participant.DrawPile.Length >= 2
                ? participant.DrawPile
                : participant.DrawPile.Concat(participant.DiscardPile);
            context.ExpectedDrawWorthByEnergy = CpuCardWorth.ExpectedDrawWorthByEnergy(
                hidden, actor, catalog, out double averageCost);
            context.AverageHiddenCost = Math.Max(0.5, averageCost);
            context._rootBag = participant.Backpack;
            context.CanSpendItems |= !participant.Backpack.Items.IsEmpty || participant.Hand.Any(card =>
                catalog.TryGetCard(card.CardDefinitionId, out var def)
                && (card.IsUpgraded ? def.UpgradedEffects ?? def.Effects : def.Effects).Any(e => e.Action == "brewItem"));
            context.Boss = perspective == ActorSide.Ally && context.CanSpendItems
                && catalog.Encounters.TryGetValue(root.EncounterId, out var encounter)
                && encounter.Pool.Tier == Definitions.EncounterGroup.Boss;
            context.BrewEnergy = context.CanSpendItems && CpuAlchemy.CanGainBrewEnergy(participant, catalog);
            context.EnergyFromItems = context.BrewEnergy || context.Boss && participant.Backpack.Items.Any(i =>
                i.Card == null && catalog.TryGetPotion(i.DefinitionId, out var potion)
                && potion.Effects.Any(e => e.Action == "gainEnergy" && e.Amount > 0));
            context.RootDeckQuality = context.DeckQuality(participant);
        }
        return context;
    }

    /// <summary>
    /// デッキの質: この戦闘で自分の物として働いているカード（手札・山札・捨札と、場に出したアーツ・呼んでいる間のユニットのカード）
    /// 1 枚ごとに（価値 − 1 エナジー分）を足した物。弱いカード・カースを除外すると上がり、カースを混ぜられると下がる。
    /// 値そのものではなく、計画を始めた時との差を点にする。
    /// 場に出したアーツと、呼んでいる間のユニットのカードは、山を回らなくなるだけで、失ったわけではない
    /// （これからの発動・ユニットの働きは別に数える）。ここから外すと「場に出す = 良いカードをデッキから失う」ことになり、
    /// 待機つきのアーツを、エナジーが余っていても手札に抱えたままにする。
    /// </summary>
    public double DeckQuality(BattleParticipantState participant, CombatActor? actor = null)
    {
        // 先読みで成立したジャストガードも反映する。敵は手札を持ち越さず、軽業のコスト差だけを見る。
        double Value(BattleCardInstance card)
        {
            if (IsEnemy && card.KeigyoUses == 0 && (actor ?? _rootActor) is not { JustGuardCount: > 0 }) return 0;
            double value = IsEnemy ? 0 : WorthOf(card) - CpuCardWorth.PerEnergy;
            if (!IsEnemy && (actor == null || actor.JustGuardCount == _rootActor?.JustGuardCount)) return value;
            if (!Catalog.TryGetCard(card.CardDefinitionId, out var definition)) return value;
            var current = CpuCardWorth.KeigyoCostWorth(card, definition, actor ?? _rootActor);
            return IsEnemy ? current : value + current - CpuCardWorth.KeigyoCostWorth(card, definition, _rootActor);
        }

        double total = 0;
        foreach (var card in participant.Hand)
            total += Value(card);
        foreach (var card in participant.DrawPile)
            total += Value(card);
        foreach (var card in participant.DiscardPile)
            total += Value(card);
        if (!participant.PowerCards.IsDefaultOrEmpty)
        {
            foreach (var card in participant.PowerCards)
                total += Value(card);
        }
        if (!participant.SummonHeld.IsDefaultOrEmpty)
        {
            foreach (var card in participant.SummonHeld)
                total += Value(card);
        }
        return total;
    }

    /// <summary>計画している本人の参加者（味方は Participants、敵は EnemyParticipants）。</summary>
    public BattleParticipantState? FindParticipant(BattleState state)
    {
        if (IsEnemy)
            return EnemyCardPlanner.TryGetParticipant(state, ActorInstanceId, out var enemyParticipant)
                ? enemyParticipant
                : null;
        return BattleParticipantAccess.TryGet(state, ParticipantId, out var participant)
            ? participant
            : null;
    }

    public CombatActor? FindActor(BattleState state)
    {
        var own = IsEnemy ? state.Enemies : state.Allies;
        foreach (var actor in own)
        {
            if (actor.InstanceId == ActorInstanceId)
                return actor;
        }
        return null;
    }

    /// <summary>カード 1 枚のおおよその価値（同じカードは 1 回だけ計算する）。</summary>
    public double WorthOf(BattleCardInstance card)
    {
        if (card.KeigyoUses != 0 || !card.EffectiveAugments.IsEmpty)
            return CpuCardWorth.Of(card, _rootActor, Catalog);
        var key = (card.CardDefinitionId, card.IsUpgraded);
        if (!_worthCache.TryGetValue(key, out double worth))
        {
            worth = CpuCardWorth.Of(card, _rootActor, Catalog);
            _worthCache[key] = worth;
        }
        return worth;
    }

    public double FutureTriggerWorthOf(BattleCardInstance card)
    {
        var key = (card.CardDefinitionId, card.IsUpgraded);
        if (!_futureCache.TryGetValue(key, out double worth))
        {
            worth = CpuCardWorth.FutureTriggerWorth(card, _rootActor, Catalog);
            _futureCache[key] = worth;
        }
        return worth;
    }

    // 放電できる量は公開されている定義だけから計画ごとに一度調べる。山・手札・抽選は参照しない。
    private readonly Dictionary<(string Actor, string Definition), (int Cost, bool DrainAll)> _discharges = new();

    public double ChargeValue(CombatActor actor, BattleState state)
    {
        if (actor.Charge <= 0) return 0;
        var key = (actor.InstanceId, actor.DefinitionId);
        if (!_discharges.TryGetValue(key, out var use))
        {
            use = Discharges(actor, state);
            _discharges.Add(key, use);
        }

        int charge = Math.Min(actor.Charge, CpuStatusValues.MaxCountedStacks);
        double value = 0;
        if (use.Cost > 0)
        {
            double reach = Math.Min(1, (double)charge / use.Cost);
            value = 1.5 * use.Cost * reach * reach;
        }
        if (use.DrainAll)
            value = Math.Max(value, Math.Min(15, charge * actor.AttackPower * 0.35));
        // 今回の落雷は既に解決済み。残る帯電による負担だけを引く。
        if (state.FieldId == FieldRules.Rain && !actor.LightningImmune)
            value -= charge * (actor.GetStatus(BattleStatusIds.Barrier) > 0 ? 0.5 : 1);
        return value;
    }

    private (int Cost, bool DrainAll) Discharges(CombatActor actor, BattleState state)
    {
        int cost = 0;
        bool drainAll = false;
        void Inspect(IReadOnlyList<CardEffect>? effects)
        {
            if (effects == null) return;
            foreach (var effect in effects)
            {
                if (effect.Discharge > 0 && (cost == 0 || effect.Discharge < cost))
                    cost = effect.Discharge;
                drainAll |= effect.DrainAll;
            }
        }
        if (Catalog.TryGetEnemy(actor.DefinitionId, out var enemy))
        {
            Inspect(enemy.TacticalSkill?.Effects);
            Inspect(enemy.UltimateSkill?.Effects);
            foreach (var entry in enemy.EffectiveDeck)
                if (Catalog.TryGetCard(entry.CardId, out var card))
                    Inspect(entry.Upgraded ? card.UpgradedEffects ?? card.Effects : card.Effects);
        }
        if (actor.Side == ActorSide.Ally && !IsEnemy)
        {
            foreach (var owner in state.Participants)
                if (owner.ActorInstanceId == actor.InstanceId && !owner.OwnedRelicIds.IsDefaultOrEmpty)
                    foreach (string id in owner.OwnedRelicIds)
                        if (Catalog.TryGetRelic(id, out var relic)) Inspect(relic.Effects);
        }
        return (cost, drainAll);
    }

    private void CollectGaugeSkills(BattleParticipantState? participant)
    {
        if (participant is null)
            return;
        IReadOnlyList<CharacterSkillDefinition> skills =
            Catalog.TryGetCharacter(participant.CharacterId, out var character)
                ? character.EffectiveSkills
                : Catalog.TryGetUnit(participant.CharacterId, out var unit)
                    ? unit.EffectiveSkills
                    : Array.Empty<CharacterSkillDefinition>();
        foreach (var skill in skills)
        {
            CanSpendItems |= skill.Effects.Any(e => e.Action is "brewReagent" or "fillReagents" or "brewItem");
            if (!skill.Cost.IsValid || skill.Cost.ComboGauge <= 0)
                continue;
            double worth = CpuCardWorth.EffectsWorth(skill.Effects, _rootActor, Catalog);
            // 持込品を残したまま作れる空きが少なければ、標準4本の補充をそのまま期待しない。
            if (skill.Effects.Any(effect => effect.Action == "fillReagents"))
            {
                var bag = participant.Backpack;
                var kept = bag with { Items = [.. bag.Items.Where(item => !item.Brewed)] };
                worth *= CpuAlchemy.Slots(kept, 4) / 4.0;
            }
            if (skill.PhaseEffects is { Count: > 0 } phaseEffects)
                worth += phaseEffects.Values.Max(effects => CpuCardWorth.EffectsWorth(effects, _rootActor, Catalog));
            worth -= skill.Cost.Energy * CpuCardWorth.PerEnergy;
            double surplus = Weights.GaugeSkillFuture * worth - Weights.GaugePoint * skill.Cost.ComboGauge;
            _gaugeSkills.Add((skill.Cost.ComboGauge, Math.Max(0, surplus)));
        }
    }

    /// <summary>次の収入で埋まる見込みの分も、今確保している実残量ならわずかに評価する。</summary>
    public double GaugeValue(int gauge)
    {
        double income = Math.Clamp(Weights.ExpectedGaugeIncome, 0, BattleEngine.MaxComboGauge);
        // 予想収入を先に引くと、残量8～10が同点になり、実際に拾える分を捨ててしまう。
        double actual = Math.Clamp(gauge, 0, BattleEngine.MaxComboGauge);
        double available = Math.Min(BattleEngine.MaxComboGauge, actual + income);
        // 見込みと重なる分は1割。1手の加点(0.05)で空撃ちせず、技の温存価値は過大にしない。
        double held = available - income;
        held += (actual - held) * 0.1;
        if (_gaugeSkills.Count == 0)
            return Weights.GaugePointWithoutSkill * held;

        // 届き具合の二乗なので、一方へ先に満額まで割り当て、残りを他方に回す両順だけでよい。
        double best = 0;
        for (int i = 0; i < _gaugeSkills.Count; i++)
        {
            var first = _gaugeSkills[i];
            double value = Bonus(first, available);
            double rest = available - first.Cost;
            if (rest > 0)
            {
                double other = 0;
                for (int j = 0; j < _gaugeSkills.Count; j++)
                    if (j != i) other = Math.Max(other, Bonus(_gaugeSkills[j], rest));
                value += other;
            }
            best = Math.Max(best, value);
        }
        return Weights.GaugePoint * held + best;

        static double Bonus((int Cost, double Surplus) skill, double amount)
        {
            double reach = Math.Min(1, amount / skill.Cost);
            return skill.Surplus * reach * reach;
        }
    }

    /// <summary>
    /// 相手 1 体を倒す価値。その相手が 1 ターンに与えそうなダメージ（今の予告と、攻撃力 × 1 ターンのカード枚数の大きい方）から決める。
    /// 敵から見た味方は、主人公を倒せば勝ちなので別枠（ここでは召喚だけ決まった値）。
    /// </summary>
    private double KillBonus(BattleState root, CombatActor opponent)
    {
        if (Perspective == ActorSide.Enemy)
            return BattleCpuPlanningCoordinator.IsHeroActor(opponent) ? 0 : Weights.SummonPresence;

        double planned = 0;
        int strength = opponent.GetStatus(BattleStatusIds.Strength);
        if (!opponent.PlannedEffects.IsDefaultOrEmpty)
        {
            foreach (var plannedEffect in opponent.PlannedEffects)
            {
                var effect = plannedEffect.Effect;
                if (effect.Action != "attack") continue;
                int amount = effect.AmountSource == "selfAttack"
                    ? AmountSourceEvaluator.Scale(opponent.AttackPower, effect.AmountScalePercent)
                    : effect.Amount;
                planned += Math.Max(0, amount + strength);
            }
        }
        int cardsPerTurn = EnemyCardPlanner.TryGetParticipant(root, opponent.InstanceId, out var participant)
            ? Math.Max(1, Math.Min(participant.EnergyPerTurn, participant.DrawPerTurn))
            : 1;
        double typical = Math.Max(0, opponent.AttackPower + strength) * cardsPerTurn * 0.7;
        double perTurn = Math.Max(planned, typical);
        return Math.Clamp(
            perTurn * Weights.OwnHp * Weights.KillThreatTurns,
            Weights.MinKillBonus,
            Weights.MaxKillBonus);
    }
}

/// <summary>
/// 先読みした状態（ターン終了の処理まで進めた物）に点を付ける。味方・敵・召喚ユニットのどの CPU も同じ式を使い、
/// 目線（自分側がどちらか）だけが違う。
/// </summary>
internal static class CpuStateEvaluator
{
    public static double Evaluate(BattleState state, CpuEvaluationContext context)
    {
        var weights = context.Weights;
        bool allyView = context.Perspective == ActorSide.Ally;
        var own = allyView ? state.Allies : state.Enemies;
        var opponents = allyView ? state.Enemies : state.Allies;

        // 通常・強敵戦の持込消失だけに平常時のHP約10点分の温存価値を課す。
        int spent = allyView && context.CanSpendItems && !context.Boss && context.FindParticipant(state) is { } owner
            ? context.CarryLoss(owner.Backpack) : 0;
        double value = -spent * 10 * weights.OwnHp;
        bool terminal = state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending;
        if (state.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Victory)
            value += allyView ? weights.Win : -weights.Win;
        else if (state.Outcome == RoguelikeCardGame.Core.Battle.State.BattleOutcome.Defeat)
            value += allyView ? -weights.Win : weights.Win;

        int ownAlive = 0;
        foreach (var actor in own)
        {
            if (!actor.IsAlive) continue;
            value += OwnActorValue(actor, state, context, terminal);
            if (context.OwnAliveAtRoot.ContainsKey(actor.InstanceId))
                ownAlive++;
        }
        if (ownAlive < context.OwnAliveAtRoot.Count)
        {
            // 計画を始めた時に居て、今は居ない（倒れた・場から取り除かれた）自分側のキャラの分。
            foreach (var (instanceId, mainBody) in context.OwnAliveAtRoot)
            {
                bool alive = false;
                foreach (var actor in own)
                {
                    if (actor.IsAlive && actor.InstanceId == instanceId)
                    {
                        alive = true;
                        break;
                    }
                }
                if (!alive)
                    value -= mainBody ? weights.HeroDownPenalty : weights.SummonPresence;
            }
        }
        foreach (var actor in opponents)
            value -= OpponentActorValue(actor, state, context, terminal);

        if (!terminal)
            value += ResourceValue(state, context);
        return value;
    }

    private static double OwnActorValue(CombatActor actor, BattleState state, CpuEvaluationContext context, bool terminal)
    {
        var weights = context.Weights;
        bool mainBody = actor.Side == ActorSide.Enemy || BattleCpuPlanningCoordinator.IsHeroActor(actor);
        double weight = mainBody ? 1.0 : weights.SummonWeight;
        double value = weight * OwnHpValue(actor.CurrentHp, actor.MaxHp, weights);
        if (terminal)
            return value;

        value += weight * (CpuStatusValues.TotalForHolder(actor) + context.ChargeValue(actor, state));
        value += weights.CarriedBlock * actor.EffectiveBlock();
        value += actor.Phase switch
        {
            ActorPhase.Calm => weights.CalmAtTurnEnd,
            ActorPhase.Motion => weights.MotionAtTurnEnd,
            _ => 0,
        };
        return value;
    }

    /// <summary>自分側の HP の価値。減っているほど 1 点が重い（HP 1 の重み = OwnHp ×（1 + OwnHpLowBoost ×（1 − HP の割合）²））。</summary>
    internal static double OwnHpValue(int hp, int maxHp, CpuEvaluationWeights weights)
    {
        if (hp <= 0) return 0;
        double max = Math.Max(1, maxHp);
        double ratio = Math.Min(1.0, hp / max);
        double missing = 1 - ratio;
        return weights.OwnHp * (hp + weights.OwnHpLowBoost * max * (1 - missing * missing * missing) / 3.0);
    }

    private static double OpponentActorValue(CombatActor actor, BattleState state, CpuEvaluationContext context, bool terminal)
    {
        if (!actor.IsAlive) return 0;
        var weights = context.Weights;
        bool hero = BattleCpuPlanningCoordinator.IsHeroActor(actor);
        double weight = actor.Side == ActorSide.Enemy || hero ? 1.0 : weights.OpponentSummonWeight;
        double value = weights.OpponentHp * weight * actor.CurrentHp;
        // 倒す価値は「あとどれだけで倒せるか」に応じて先に少しずつ入る（倒しかけの相手へ集中する）。
        double killBonus = context.KillBonusByOpponentId.GetValueOrDefault(actor.InstanceId, weights.MinKillBonus);
        value += killBonus * Math.Sqrt(Math.Min(1.0, actor.CurrentHp / (double)Math.Max(1, actor.MaxHp)));
        if (terminal)
            return value;

        value += weight * (CpuStatusValues.TotalForOpponent(actor) + context.ChargeValue(actor, state));
        if (actor.Side == ActorSide.Enemy)
            value += weights.OpponentBlock * actor.EffectiveBlock();
        return value;
    }

    /// <summary>計画している本人の、次のターンへ残る物（ゲージ・手札に残るカード・デッキの質・場のアーツ・伏策）。</summary>
    private static double ResourceValue(BattleState state, CpuEvaluationContext context)
    {
        var participant = context.FindParticipant(state);
        if (participant is null) return 0;
        var weights = context.Weights;
        // デッキの質は計画開始時との差だけを数える。
        double value = weights.DeckQuality *
            (context.DeckQuality(participant, context.FindActor(state)) - context.RootDeckQuality);
        if (context.IsEnemy) return value;

        value += context.GaugeValue(participant.ComboGauge);
        // 調合品を空飲みしても得にしない。規定値を超えて残る分も公開情報から見込める支払いまで。
        double extra = Math.Max(0, participant.Energy - participant.EnergyPerTurn);
        if (!context.EnergyFromItems)
            value += weights.LeftoverEnergy * participant.Energy;
        else if (extra > 0)
        {
            var actor = context.FindActor(state);
            double demand = participant.Hand.Sum(c => context.Catalog.TryGetCard(c.CardDefinitionId, out var def)
                ? (double)(CpuCardWorth.CostOf(c, def, actor) ?? 0) : 0);
            demand += Math.Min(participant.DrawPerTurn, participant.DrawPile.Length + participant.DiscardPile.Length)
                * context.AverageHiddenCost;
            extra = Math.Min(extra, Math.Max(0, demand - participant.EnergyPerTurn));
        }
        value += CpuCardWorth.PerEnergy * 0.8 * extra;

        foreach (var card in participant.Hand)
        {
            double worth = context.WorthOf(card);
            value += worth > 0 ? weights.RetainedCard * worth : 0.3 * worth;
        }

        foreach (var card in participant.PowerCards)
            value += context.FutureTriggerWorthOf(card);

        if (!participant.ArmedContingencies.IsDefaultOrEmpty)
        {
            foreach (var armed in participant.ArmedContingencies)
            {
                foreach (var card in participant.ExhaustPile)
                {
                    if (card.InstanceId != armed.CardInstanceId) continue;
                    value += weights.ArmedContingency * Math.Max(0, context.WorthOf(card));
                    break;
                }
            }
        }
        return value;
    }

    /// <summary>
    /// 探索の中で引いた「まだ中身を知らないカード」の期待値。山全体の平均から出し、引いたカードの中身は見ない。
    /// 残りのエナジーで使えるコストのカードだけ数える（2 枚目以降は、前の 1 枚にエナジーを使った前提で減らす）。
    /// </summary>
    public static double UnknownDrawValue(int unknownCount, int energy, CpuEvaluationContext context)
    {
        if (unknownCount <= 0) return 0;
        double total = 0;
        double remaining = energy;
        for (int i = 0; i < unknownCount; i++)
        {
            int index = (int)Math.Clamp(Math.Floor(remaining), 0, CpuCardWorth.MaxEnergyIndex);
            total += context.ExpectedDrawWorthByEnergy[index];
            remaining -= context.AverageHiddenCost;
        }
        return total * context.Weights.UnknownDraw;
    }
}
