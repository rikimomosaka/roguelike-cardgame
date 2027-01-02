using System;
using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Battle.Statuses;
using RoguelikeCardGame.Core.Cards;
using RoguelikeCardGame.Core.Data;

namespace RoguelikeCardGame.Core.Battle.Engine;

internal enum CpuPlannedStepKind
{
    /// <summary>手札のカードを使う。</summary>
    Card,

    /// <summary>戦技・奥義を使う。</summary>
    Skill,

    /// <summary>計画を始めた時に残っていた、カードの選択待ちに答える。</summary>
    Choice,
    Backpack,
    Mix,
}

/// <summary>計画の 1 手。カードは手札の番号ではなくカード個体の ID で覚える（実行する時の手札から探し直す）。</summary>
/// <param name="ChoiceSelections">この手で出る選択待ちへの答え（出た順）。</param>
/// <param name="PredictedFingerprint">この手を（選択まで）済ませた後の状態の指紋。本番がこれと違えば計画し直す。</param>
/// <param name="RevealsHiddenInfo">探索の中でこの手がカードを引いた・効いている乱数を使った（本番の結果は別物になりうる）。</param>
internal sealed record CpuPlannedStep(
    CpuPlannedStepKind Kind,
    string CardInstanceId,
    string CardDefinitionId,
    int? TargetEnemyIndex,
    int? TargetAllyIndex,
    string? SkillId,
    ImmutableArray<ImmutableArray<string>> ChoiceSelections,
    ulong PredictedFingerprint,
    bool RevealsHiddenInfo,
    CpuBackpackInput? Input = null)
{
    public int? BackpackItemId => Input?.First.Id;
    public int? SecondBackpackItemId => Input?.Second?.Id;
}

/// <summary>1 回の計画の結果。Steps が空なら「これ以上は使わない」。</summary>
/// <param name="Value">選んだ計画の点（ランダムな効果がある時は標本の平均）。</param>
/// <param name="StopValue">何も使わずに終えた時の点。</param>
/// <param name="Incomplete">1 手目の候補を読み切る前に上限に当たった（この結果は使わず、貪欲法へ切り替える）。</param>
/// <param name="MayContinue">
/// 読む手数の上限まで読んだ、または途中でノードの上限に当たった（続きがあるかもしれないので、この計画を使い切ったら計画し直す）。
/// </param>
/// <param name="HadLegalAction">計画を始めた時に、使えるカード・戦技が 1 つでもあった。</param>
/// <param name="Truncated">ノード・時間の上限に当たって、全部の順番は読み切れなかった（読めた範囲の最善を返している）。</param>
/// <param name="TargetVariantsTried">攻撃対象の仕上げで、対象を入れ替えて確かめた通りの数。</param>
/// <param name="TargetsReassigned">攻撃対象の仕上げで見つけた（対象を入れ替えた）計画を選んだ。</param>
internal sealed record CpuTurnPlan(
    ImmutableArray<CpuPlannedStep> Steps,
    double Value,
    double StopValue,
    int NodesUsed,
    bool Incomplete,
    bool MayContinue,
    int SampleCount,
    bool HadLegalAction,
    bool Truncated = false,
    int TargetVariantsTried = 0,
    bool TargetsReassigned = false,
    int ReplayNodes = 0);

/// <summary>
/// CPU のターン内探索（2026-12-13〜。docs/current-cpu-card-play-policy.md）。
/// 状態は不変なので「複製」は参照を持つだけで済み、エンジンの本物の処理（カードの使用・戦技・選択・ターンの解決）を
/// 探索用の乱数で進めて結果を比べる。味方（主人公・召喚）も敵も同じ探索を使い、違うのは
/// 「カードを使う入口」と「どちらの目線で点を付けるか」。消耗品は味方だけが使う。
///
/// 知らない物は使わない:
/// - 本番の乱数を受け取らない（引数に無い）。探索用の乱数の種は、見えている物だけから作る。
/// - 山札は「何が入っているか」だけを使う。探索を始める前に全員の山札を決まった順に並べてから探索用の乱数で混ぜるので、本当の順番は結果に影響しない。
/// - 探索の中で引いたカードは「まだ中身を知らないカード」として、使う候補にせず、山全体の平均で点を付ける。
/// - 各手はターン終了で評価。味方の最終比較だけ、公開情報から次ターンを標本化できる。
/// </summary>
internal sealed partial class CpuTurnSearch
{
    private const double Epsilon = 1e-9;

    private readonly DataCatalog _catalog;
    private readonly CpuSearchLimits _limits;
    private readonly CpuEvaluationContext _context;
    private readonly bool _isEnemy;
    private readonly string _participantId;
    private readonly string _actorId;
    private readonly bool _enemySummon;
    private readonly bool _guardian;
    private readonly IReadOnlyDictionary<string, int> _priorities;
    private readonly bool _cardsAllowed;
    private readonly bool _guardFinish;
    private readonly ImmutableArray<CombatActor> _alliesAtRoot;
    /// <summary>木を広げるのに使えるノードの数（全体の上限から、仕上げの分を引いた数）。</summary>
    private readonly int _nodeCap;

    /// <summary>貪欲法の続きを本物のノードにする所までで使えるノードの数（全体の上限から、攻撃対象の仕上げの分を引いた数）。</summary>
    private readonly int _diveCap;

    /// <summary>この計画で数えてよいノードの上限（仕上げの分を含む）。</summary>
    private readonly int _totalCap;
    private readonly Func<bool>? _timeUp;
    private readonly record struct MergeKey(ulong State, bool Chosen, bool Random, int Uses,
        int Transfers, int Materials, int Mixes, string? LostIds, int Generated, int Filled);
    private readonly Dictionary<MergeKey, Node> _seen = new();
    private bool _expansionTruncated;
    private readonly List<Node> _all = new();
    private readonly ulong _seed;
    private readonly CpuAlchemy? _alchemy;
    private readonly int _turnRemaining;
    private readonly CpuSearchStatistics.PlanCounts? _counts;
    private int _nodes;
    private int _replayNodes;
    private bool _budgetHit;
    private bool _reserveItems;

    /// <summary>攻撃対象の仕上げの最中（この間に作ったノードに印を付ける）。</summary>
    private bool _polishing;

    /// <summary>攻撃対象の仕上げで、対象を入れ替えて確かめた通りの数。</summary>
    private int _polishTried;

    private CpuTurnSearch(
        BattleState root,
        bool isEnemy,
        string participantId,
        string actorId,
        IReadOnlyDictionary<string, int> priorities,
        bool cardsAllowed,
        DataCatalog catalog,
        CpuSearchLimits limits,
        int nodeBudget,
        Func<bool>? timeUp,
        ulong rootFingerprint,
        CpuEvaluationContext? comparison = null)
    {
        if (!isEnemy && comparison == null && CpuSearchStatistics.Current?.OnPlan != null)
            _counts = new(participantId, root.Turn);
        _catalog = catalog;
        _limits = limits;
        _turnRemaining = nodeBudget;
        if (!isEnemy && BattleParticipantAccess.TryGet(root, participantId, out var player))
        {
            var actor = root.Allies.First(a => a.InstanceId == actorId);
            _enemySummon = catalog.TryGetEnemy(actor.DefinitionId, out _);
            _guardian = actor.CharacterClass == CharacterClass.Guardian;
            _guardFinish = CpuCardPlayPolicy.FinishesWithGuard(player.CharacterId, catalog);
            int actionsLeft = Math.Min(BattleCpuPlanningCoordinator.MaxPlaysPerActor - player.CpuCardPlaysThisTurn,
                BattleCpuPlanningCoordinator.MaxTotalPlays - root.CpuTotalCardPlaysThisTurn);
            if (actionsLeft < limits.MaxDepth) _limits = limits with { MaxDepth = Math.Max(0, actionsLeft) };
            // 生成・抽選の後にもう一度、見えた瓶で考える余地を残す。
            if (BattleEngine.CanMix(root, player, catalog))
            {
                _alchemy = new CpuAlchemy(root, player, catalog);
                if (nodeBudget >= 192 && (player.ComboGauge > 0 || player.Backpack.Items.Any(i => i.Brewed)))
                    nodeBudget = Math.Max(128, nodeBudget / 3);
            }
        }
        _isEnemy = isEnemy;
        _participantId = participantId;
        _actorId = actorId;
        _priorities = priorities;
        _cardsAllowed = cardsAllowed;
        _alliesAtRoot = root.Allies;
        _totalCap = Math.Max(0, Math.Min(limits.MaxNodesPerPlan, nodeBudget));
        // 仕上げに使う分を、最初から取っておく（上限に当たらずに読み切れた探索では、どちらも使わない）:
        //   攻撃対象の入れ替え（1 通り = 1 ノード）。生きている相手が 2 体以上いる時だけ。
        //   貪欲法の続きを本物のノードにする分（1 手 = 1 ノード）。
        int polishReserve = isEnemy || _enemySummon || root.Enemies.Count(enemy => enemy.IsAlive) < 2
            ? 0
            : Math.Min(Math.Max(0, limits.MaxTargetVariants), _totalCap / 8);
        _diveCap = _totalCap - polishReserve;
        _nodeCap = _diveCap - (isEnemy ? 0 : Math.Min(MaxDiveSteps, _diveCap / 4));
        _timeUp = timeUp;
        _seed = CpuSearchRng.Mix(rootFingerprint, 0xC0FFEEUL);
        _context = comparison ?? CpuEvaluationContext.Create(
            root,
            isEnemy ? ActorSide.Enemy : ActorSide.Ally,
            actorId,
            participantId,
            catalog);
    }

    /// <summary>味方の参加者（主人公・召喚ユニット）の、このターンの残りの計画を作る。</summary>
    /// <param name="nodeBudget">このターンにまだ使えるノードの数。</param>
    /// <param name="timeUp">時間の上限を超えたら true を返す関数（無ければ時間では止めない）。</param>
    public static CpuTurnPlan PlanAlly(
        BattleState state,
        string participantId,
        DataCatalog catalog,
        CpuSearchLimits limits,
        int nodeBudget,
        Func<bool>? timeUp = null)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentException.ThrowIfNullOrWhiteSpace(participantId);
        ArgumentNullException.ThrowIfNull(catalog);
        ArgumentNullException.ThrowIfNull(limits);

        if (state.Phase != BattlePhase.PlayerInput
            || state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || !BattleParticipantAccess.TryGet(state, participantId, out var participant))
            return Empty();
        var actor = state.Allies.FirstOrDefault(candidate =>
            candidate.IsAlive && candidate.InstanceId == participant.ActorInstanceId);
        if (actor is null)
            return Empty();

        // カードを使えるのは、主人公と、決まった AI の型（low_cost_combo）のユニットだけ（貪欲法と同じ線引き）。
        IReadOnlyDictionary<string, int> priorities = new Dictionary<string, int>(StringComparer.Ordinal);
        bool cardsAllowed = true;
        if (!BattleCpuPlanningCoordinator.IsHeroActor(actor))
        {
            if (catalog.TryGetUnit(participant.CharacterId, out var unit)
                && unit.IsCardControlled
                && string.Equals(unit.AiProfileId, UnitAiProfileIds.LowCostCombo, StringComparison.Ordinal))
                priorities = CpuCardPlayPolicy.BuildPriorities(unit.EffectiveDeck);
            else
                cardsAllowed = false;
        }

        var search = new CpuTurnSearch(
            state, isEnemy: false, participantId, actor.InstanceId, priorities, cardsAllowed,
            catalog, limits, nodeBudget, timeUp, CpuStateFingerprint.Compute(state, participantId));
        return search.Run(state);
    }

    /// <summary>カード制御の敵の、このターンの計画（行動の予約）を作る。</summary>
    public static CpuTurnPlan PlanEnemy(
        BattleState state,
        string enemyActorInstanceId,
        EnemyDefinition definition,
        DataCatalog catalog,
        CpuSearchLimits limits,
        int nodeBudget,
        Func<bool>? timeUp = null)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentException.ThrowIfNullOrWhiteSpace(enemyActorInstanceId);
        ArgumentNullException.ThrowIfNull(definition);
        ArgumentNullException.ThrowIfNull(catalog);
        ArgumentNullException.ThrowIfNull(limits);

        if (state.Phase != BattlePhase.PlayerInput
            || state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || !definition.IsCardControlled
            || !string.Equals(definition.AiProfileId, UnitAiProfileIds.LowCostCombo, StringComparison.Ordinal)
            || !EnemyCardPlanner.TryGetParticipant(state, enemyActorInstanceId, out var participant))
            return Empty();
        var actor = state.Enemies.FirstOrDefault(candidate =>
            candidate.IsAlive && candidate.InstanceId == enemyActorInstanceId);
        if (actor is null)
            return Empty();

        var search = new CpuTurnSearch(
            state, isEnemy: true, participant.ParticipantId, enemyActorInstanceId,
            CpuCardPlayPolicy.BuildPriorities(definition.EffectiveDeck), cardsAllowed: true,
            catalog, limits, nodeBudget, timeUp,
            CpuStateFingerprint.Compute(state, participant.ParticipantId, enemyView: true));
        return search.Run(state);
    }

    /// <summary>
    /// 探索を使わずに、選択待ちへの答えを 1 つ決める（上限を超えて貪欲法で動いている時用）。
    /// 捨てる・除外するなら価値の低いカード、回収・刻印・強化なら価値の高いカードを選ぶ。
    /// </summary>
    public static ImmutableArray<string> HeuristicChoice(
        BattleState state, string participantId, DataCatalog catalog)
    {
        if (!BattleParticipantAccess.TryGet(state, participantId, out var participant)
            || participant.PendingCardPlay is not { } pending)
            return ImmutableArray<string>.Empty;
        var context = CpuEvaluationContext.Create(
            state, ActorSide.Ally, participant.ActorInstanceId, participantId, catalog);
        var options = BuildChoiceOptions(
            participant, pending, ImmutableHashSet<string>.Empty, context, maxOptions: 1);
        return options.Count > 0
            ? options[0]
            : pending.Choice.CandidateInstanceIds.Take(Math.Max(0, pending.Choice.Count)).ToImmutableArray();
    }

    private static CpuTurnPlan Empty() => new(
        ImmutableArray<CpuPlannedStep>.Empty, 0, 0, 0,
        Incomplete: false, MayContinue: false, SampleCount: 1, HadLegalAction: false);

    // ------------------------------------------------------------------
    // 探索
    // ------------------------------------------------------------------

    private sealed class Node
    {
        public required BattleState State;
        public Node? Parent;
        public CpuPlannedStep? Step;
        public int Depth;
        public ulong VisibleSeed;
        public ImmutableHashSet<string> Unknown = ImmutableHashSet<string>.Empty;

        /// <summary>道中で積んだ加点（使った手数・引くのが早い分）。</summary>
        public double Bonus;

        /// <summary>ここで終えた時の点。</summary>
        public double StopValue;

        /// <summary>消耗品を使った手順の比較用。計画開始時に生きていた味方の分だけ数える。</summary>
        public (int Down, long HpLost) AllyLoss;
        public CpuItemHistory History;
        public int MixesExpanded;
        public bool MoreMixes;
        public bool DeferredItems;
        public int Generated; // 直前の手で生成した試薬。抽選後の再計画の評価に使う。
        public int Filled; // この経路の奥義で補充できた本数。後続の比較にも残す。
        public int PreparationSlots;
        public double Wins;
        public double Defeats;
        public (double Down, double HpLost) ExpectedLoss;
        public GuardResult Guard;
        public (int Gauge, int Uses) GuardCost;

        /// <summary>候補を残す時の並べ替え用（ここで終えた点 + まだ使える手札の見込みと、貪欲法で使い切った点の大きい方）。</summary>
        public double RankValue;

        /// <summary>ここから貪欲法の続きで使い切った時の点（<see cref="Dive"/>。まだ計算していなければ −∞）。</summary>
        public double DiveValue = double.NegativeInfinity;
        public DiveStep? Continuation;

        /// <summary>1 手目がどれだったか（根の子の番号）。</summary>
        public int RootIndex = -1;

        /// <summary>各手で「貪欲法なら何番目に選ぶ候補か」を並べた物。同点の時は、これが小さい方（貪欲法に近い方）を選ぶ。</summary>
        public int[] RankPath = Array.Empty<int>();

        /// <summary>ここまでの手、またはここからの先読みが、効いている乱数を使った。</summary>
        public bool UsedRandom;

        /// <summary>ここからの先読みが、効いている乱数を使った。</summary>
        public bool PreviewUsedRandom;

        public bool Terminal;

        /// <summary>広げた結果の子（まだ広げていなければ null）。幅を広げて読み直す時に、作り直さずに使う。</summary>
        public List<Node>? Children;

        /// <summary>上限に当たらずに、全部の子を作れた。</summary>
        public bool ChildrenComplete;

        /// <summary>ここで終えた時の先読みの後の相手（今の予約分を解決した後の残り HP を、次の攻撃の対象を選ぶ順番に使う）。</summary>
        public ImmutableArray<CombatActor> PreviewedOpponents;

        /// <summary>単体を狙うカードについて、対象の候補を何番目まで子にしたか。</summary>
        public int TargetsExpanded;

        /// <summary>まだ子にしていない対象の候補がある（幅を広げた時に足す）。</summary>
        public bool MoreTargets;

        /// <summary>次に作る子の番号（貪欲法に近い順の並び・乱数の種に使う）。</summary>
        public int NextChildRank;

        /// <summary>まだ点を付けていない（攻撃対象の仕上げの途中のノード。点を付けるのは、手順の終わりの 1 つだけ）。</summary>
        public bool Unscored;

        /// <summary>攻撃対象の仕上げで作った。</summary>
        public bool FromPolish;

        /// <summary>
        /// この計画の中で、もう単体アタックの対象を決めた（続きの単体アタックは、同じ相手へ重ねるだけ）。
        /// 対象を変えると予約済みの分も付いてくるので、途中で変える手順は「最初からその相手を狙う」手順と同じ結果になる。
        /// 間に別の相手を選ぶ弱体などを挟んだ後は、選び直せるように外す。
        /// </summary>
        public bool AttackTargetChosen;
    }

    /// <summary>そのカードが、敵 1 体を選ぶか。選ぶなら、単体アタックがあるか。</summary>
    private enum EnemySelection
    {
        None,
        EffectOnly,
        Attack,
    }

    private static IReadOnlyList<CardEffect> EffectsOf(CardDefinition definition, bool upgraded) =>
        upgraded && definition.UpgradedEffects is not null ? definition.UpgradedEffects : definition.Effects;

    private static EnemySelection SelectionOf(IReadOnlyList<CardEffect> effects)
    {
        var selection = EnemySelection.None;
        foreach (var effect in effects)
        {
            if (effect.Scope != EffectScope.Single) continue;
            if (effect.Action == "attack") return EnemySelection.Attack;
            if (effect.Side == EffectSide.Enemy) selection = EnemySelection.EffectOnly;
        }
        return selection;
    }

    private EnemySelection SelectionOf(BattleState before, string cardDefinitionId, string cardInstanceId)
    {
        if (!_catalog.TryGetCard(cardDefinitionId, out var definition)) return EnemySelection.None;
        var participant = _context.FindParticipant(before);
        var card = participant is null ? null : FindCard(participant, cardInstanceId);
        return SelectionOf(EffectsOf(definition, card is { IsUpgraded: true }));
    }

    /// <summary>この手を使った後に、単体アタックの対象が決まっているか（<see cref="Node.AttackTargetChosen"/>）。</summary>
    private bool AttackTargetChosenAfter(Node before, CandidateAction action)
    {
        if (action.Kind == CpuPlannedStepKind.Backpack && action.TargetEnemyIndex != null) return false;
        if (_isEnemy || action.Kind != CpuPlannedStepKind.Card) return before.AttackTargetChosen;
        return SelectionOf(before.State, action.CardDefinitionId, action.CardInstanceId) switch
        {
            EnemySelection.Attack => true,
            EnemySelection.EffectOnly => false,
            _ => before.AttackTargetChosen,
        };
    }

    private readonly record struct CandidateAction(
        CpuPlannedStepKind Kind,
        int HandIndex,
        string CardInstanceId,
        string CardDefinitionId,
        int? TargetEnemyIndex,
        int? TargetAllyIndex,
        string? SkillId,
        CpuBackpackInput? Input = null);

    private CpuTurnPlan Run(BattleState rootState)
    {
        var plan = Search(rootState);
        if (_counts != null) CpuSearchStatistics.Current?.OnPlan?.Invoke(_counts);
        return plan;
    }

    private CpuTurnPlan Search(BattleState rootState)
    {
        var canonical = Canonicalize(rootState, new CpuSearchRng(CpuSearchRng.Mix(_seed, 0xD3C4UL)));
        var root = new Node
        {
            State = canonical,
            VisibleSeed = CpuStateFingerprint.Compute(canonical, _participantId, _isEnemy),
        };
        _seen[SeenKey(CpuStateFingerprint.Compute(canonical), root.Unknown, default, false, false)] = root;

        bool rootPending = !_isEnemy
            && _context.FindParticipant(canonical)?.PendingCardPlay is not null;
        if (!rootPending)
        {
            _nodes++;
            Score(root, sample: 0);
            if (_nodes + 2 <= _nodeCap) RankWithDive(root);
        }
        else
        {
            // 選択待ちのまま終えることはできないので、「何もしない」は候補にしない。
            root.StopValue = double.NegativeInfinity;
        }

        // 幅を広げながら読み直す: まず狭い幅で最後の手まで読み（手札が多くても 1 本は読み切る）、ノードが余っていれば
        // 幅を 3 倍にしてもう一度たどる。前の回に広げた所は覚えてあるので、作り直さない（数えるのは新しく作った分だけ）。
        // 単体を狙うカードの対象も同じ: 最初は一番良さそうな 1 体だけを子にし、広げるたびに 2 体 → 全部と増やす
        // （敵が多い時に、対象の組み合わせでノードを使い切らないように。まずカードの順番を読む）。
        // どの候補も捨てずに読み切れたら、そこで終わり（全部の順番・全部の対象を見た）。
        int width = Math.Max(1, _limits.BeamWidth);
        int targetPass = 0;
        int targets = TargetsPerPass[targetPass];
        bool cardsFirst = !_isEnemy && _context.CanSpendItems && _nodeCap >= 12;
        for (int pass = 0; pass < MaxWideningPasses; pass++)
        {
            bool pruned = false;
            var beam = new List<Node> { root };
            var visited = new HashSet<Node>(ReferenceEqualityComparer.Instance);
            for (int depth = 1; depth <= _limits.MaxDepth; depth++)
            {
                var children = new List<Node>();
                foreach (var node in beam)
                {
                    if (node.Terminal) continue;
                    // 根の通常手を先に読み、使用・合成を含む再拡幅に本体の約半分を残す。
                    if (pass == 0 && cardsFirst && depth > 1 && _nodes >= _nodeCap / 2)
                    {
                        pruned = true;
                        break;
                    }
                    int mixLimit = pass == 0 ? 4 : 8;
                    if (node.Children is null || node.DeferredItems || (node.MoreTargets && node.TargetsExpanded < targets)
                        || (node.MoreMixes && node.MixesExpanded < mixLimit))
                    {
                        if (BudgetExhausted()) break;
                        _reserveItems = pass == 0 && cardsFirst && depth > 1 && root.DeferredItems;
                        Expand(node, targets, mixLimit, pass == 0 && cardsFirst);
                        // 根で通常手がなく、使用・合成を既に読んだ時はその続きを同じ幅で追う。
                        if (pass == 0 && depth == 1 && !root.DeferredItems) cardsFirst = false;
                        if (_reserveItems && _budgetHit && _timeUp?.Invoke() != true)
                        {
                            // 初巡の続きが残り枠に達した。部分展開した枝は再利用し、根の使用・合成へ戻る。
                            _budgetHit = false;
                            _expansionTruncated = true;
                            pruned = true;
                        }
                        _reserveItems = false;
                    }
                    if (node.DeferredItems || node.MoreTargets || (node.MoreMixes && node.MixesExpanded < 8))
                        pruned = true;
                    foreach (var child in node.Children!)
                    {
                        // 安全な局面では、複数本の抽選後の手順は実際に素材が見えてから読む。
                        // 被弾の恐れがある時は、生成後に防げるかもここで比較する。
                        if ((child.Generated <= 1 || root.AllyLoss != default) && visited.Add(child))
                            children.Add(child);
                    }
                    if (_budgetHit) break;
                }
                if (_budgetHit || children.Count == 0 || depth == _limits.MaxDepth)
                    break;
                beam = SelectBeam(children, depth, width, out bool dropped);
                pruned |= dropped;
            }
            if (_budgetHit || !pruned)
                break;
            // 合成を先送りした場合、まず狭い幅で使用までの手順を読み切ってから広げる。
            if (pass == 0 && root.DeferredItems && _alchemy != null) continue;
            width *= WideningFactor;
            targets = TargetsPerPass[Math.Min(++targetPass, TargetsPerPass.Length - 1)];
        }

        if (_counts != null)
        {
            _counts.NotExpanded = _all.Append(root).Count(n => !n.Terminal
                && (!n.ChildrenComplete || n.DeferredItems || n.MoreTargets || n.MoreMixes));
        }
        int rootChildren = root.Children?.Count ?? 0;
        bool depthOneComplete = root.Children is not null && root.ChildrenComplete;
        if (depthOneComplete || !_budgetHit)
        {
            // 最良の続きの再構築を先に行い、消費なしの防御案も残す。
            MaterializeBestDive(root, rootPending);
            if (!rootPending && _context.CanSpendItems && _all.Any(n => n.History.Spent > 0)
                && !_all.Any(n => n.History.Spent == 0 && n.AllyLoss == default))
                MaterializeDive(root, allowBrewed: false);
            PolishTargets(root, rootPending);
        }
        bool hadLegalAction = rootChildren > 0;
        // 標本の読み直しでも上限に当たるので、探索そのものが途中で切れたかは、ここで控えておく。
        bool truncated = _budgetHit || _expansionTruncated;
        if (!depthOneComplete && _budgetHit)
        {
            return new CpuTurnPlan(
                ImmutableArray<CpuPlannedStep>.Empty, root.StopValue, root.StopValue, _nodes,
                Incomplete: true, MayContinue: false, SampleCount: 1, hadLegalAction, Truncated: true);
        }

        var best = SelectPlan(rootState, root, rootPending, out double stopValue, out int samples);
        if (best == null)
        {
            return new CpuTurnPlan(
                ImmutableArray<CpuPlannedStep>.Empty, root.StopValue, root.StopValue, _nodes,
                Incomplete: false, MayContinue: false, SampleCount: samples, hadLegalAction, truncated);
        }

        var steps = new List<CpuPlannedStep>();
        bool reassigned = false;
        for (var node = best; node.Parent is not null; node = node.Parent)
        {
            steps.Add(node.Step!);
            reassigned |= node.FromPolish;
        }
        steps.Reverse();
        if (_isEnemy || _enemySummon || _guardFinish)
            TrySpendBeforeOverflow(best, steps);
        return new CpuTurnPlan(
            steps.ToImmutableArray(),
            best.StopValue,
            stopValue,
            _nodes,
            Incomplete: false,
            // 「何もしない」が最善の時は、途中で打ち切っていても、そこで終える（読めた範囲で、使う方が良い手が無かった）。
            MayContinue: steps.Count > 0 && (truncated || best.Depth >= _limits.MaxDepth),
            SampleCount: samples,
            hadLegalAction,
            truncated,
            _polishTried,
            reassigned,
            _replayNodes);
    }

    private (int Down, long HpLost) AllyLoss(BattleState previewed)
    {
        if (_isEnemy || !(_context.CanSpendItems || _guardFinish)) return default;
        int down = 0;
        long lost = 0;
        foreach (var ally in _alliesAtRoot)
        {
            if (!ally.IsAlive) continue;
            int hp = 0;
            foreach (var after in previewed.Allies)
            {
                if (after.InstanceId != ally.InstanceId) continue;
                hp = Math.Max(0, after.CurrentHp);
                break;
            }
            if (hp == 0) down++;
            // 古傷を治した分で別の味方の被ダメージを相殺しない。
            lost += Math.Max(0, ally.CurrentHp - hp);
        }
        return (down, lost);
    }

    /// <summary>味方の子を 1 つ作る時に数えるノードの最大（点を付ける先読み 1 + 貪欲法の続きの先読み 最大 2）。</summary>
    private const int MaxNodesPerAllyChild = 3;

    /// <summary>次の子を作ると上限を超えるなら、ここで止める（作ってから超えていた、にならないように先に見る）。</summary>
    private bool BudgetExhausted()
    {
        if (_budgetHit) return true;
        int next = _isEnemy ? 1 : MaxNodesPerAllyChild;
        int cap = _reserveItems ? _nodeCap / 2 : _nodeCap;
        if (_nodes + next > cap || (_timeUp is not null && _timeUp()))
            _budgetHit = true;
        return _budgetHit;
    }

    private bool IsBetter(Node candidate, Node current)
    {
        if (_guardFinish)
        {
            int guard = CompareGuard(candidate, current);
            if (guard != 0) return guard > 0;
        }
        return candidate.StopValue > current.StopValue + Epsilon
            || (Math.Abs(candidate.StopValue - current.StopValue) <= Epsilon
                && ComparePath(candidate.RankPath, current.RankPath) < 0);
    }

    private static int ComparePath(int[] left, int[] right)
    {
        int length = Math.Min(left.Length, right.Length);
        for (int i = 0; i < length; i++)
        {
            int result = left[i].CompareTo(right[i]);
            if (result != 0) return result;
        }
        // 同じ始まりなら、長い方（多く使う方）を先にする。
        return right.Length.CompareTo(left.Length);
    }

    /// <summary>
    /// 次に広げる候補を選ぶ。1 手目ごとの最善は必ず残し（1 手目の選択肢を早く捨てない）、残りは点の高い順に埋める。
    /// </summary>
    /// <param name="dropped">まだ先がある候補を 1 つでも捨てた（= 読み切っていない）。</param>
    private static List<Node> SelectBeam(List<Node> children, int depth, int width, out bool dropped)
    {
        var ordered = children
            .Select((node, index) => (node, index))
            .OrderByDescending(entry => entry.node.RankValue)
            .ThenBy(entry => entry.index)
            .Select(entry => entry.node)
            .ToList();
        var kept = new HashSet<Node>(ReferenceEqualityComparer.Instance);
        var beam = new List<Node>();
        if (ordered.Any(n => n.History.Mixes > 0 || n.History.Spent > 0))
        {
            void Reserve(Node? n)
            {
                if (n != null && beam.Count < width && kept.Add(n)) beam.Add(n);
            }
            Reserve(ordered.Where(n => n.History.Spent == 0 && n.History.Mixes == 0)
                .OrderBy(n => n.AllyLoss).FirstOrDefault());
            // 連打枠では同じ薬をもう1本使える枝と、連打中の枝を優先する。
            Reserve(ordered.Where(n => n.History.Mixes == 0 && n.History.Spent > 0)
                .OrderByDescending(n => n.Step?.Input is { First.Card: null } input
                    && (n.Parent?.Step?.Input?.First.DefinitionId == input.First.DefinitionId
                        || (BattleParticipantAccess.TryGet(n.State, input.ParticipantId, out var p)
                            && p.Backpack.Items.Any(i => i.DefinitionId == input.First.DefinitionId
                                && i.Brewed == input.First.Brewed))))
                .FirstOrDefault());
            // 霊薬をすぐ飲む枝だけでなく、さらに合成して神薬に届く枝も残す。
            Reserve(ordered.FirstOrDefault(n => n.Step?.Kind == CpuPlannedStepKind.Mix && n.History.Spent == 0)
                ?? ordered.FirstOrDefault(n => n.History.Mixes > 0));
            Reserve(ordered.Where(n => n.PreparationSlots > 0)
                .OrderByDescending(n => n.PreparationSlots).FirstOrDefault());
            // 被弾がある時は、試薬で防御札を使い、確実に被害を抑えてから補充する手も残す。
            Reserve(ordered.Where(n => n.PreparationSlots > 0 && !n.UsedRandom)
                .OrderBy(n => n.AllyLoss).ThenByDescending(n => n.PreparationSlots).FirstOrDefault());
            Reserve(ordered.FirstOrDefault(n => n.History.Mixes > 0 && n.History.Carry == 0
                && n.Step?.Input is { Second: null, First.Brewed: true }));
            Reserve(ordered[0]);
            Reserve(ordered.Where(n => n.Filled > 0 && n.History.Carry == 0)
                .OrderByDescending(n => n.Filled).FirstOrDefault());
        }
        if (depth == 1)
        {
            foreach (var node in ordered)
            {
                if (beam.Count >= width) break;
                if (kept.Add(node)) beam.Add(node);
            }
        }
        else
        {
            int capacity = width + width / 2;
            var keptRoots = beam.Select(n => n.RootIndex).ToHashSet();
            foreach (var node in ordered)
            {
                if (beam.Count >= width) break;
                if (keptRoots.Add(node.RootIndex) && kept.Add(node))
                    beam.Add(node);
            }
            foreach (var node in ordered)
            {
                if (beam.Count >= capacity) break;
                if (kept.Add(node))
                    beam.Add(node);
            }
        }

        dropped = false;
        if (beam.Count < children.Count)
        {
            foreach (var node in children)
            {
                if (node.Terminal || kept.Contains(node)) continue;
                dropped = true;
                if (CpuSearchStatistics.Current is not { } stats) break;
                stats.RecordPruned(node.State, node.History.Mixes > 0);
            }
        }
        return beam;
    }

    /// <summary>
    /// ランダムな効果がある時に、別の乱数で読み直す候補の数の上限。
    /// 読み直しは 1 候補につき標本の数だけ先読みするので、1 回の計画はノードの上限 + この数 × 標本の数まで。
    /// </summary>
    internal const int MaxReplayCandidates = 8;

    /// <summary>幅を広げて読み直す回数の上限。</summary>
    private const int MaxWideningPasses = 8;

    /// <summary>読み直すたびに、残す候補の数を何倍にするか。</summary>
    private const int WideningFactor = 3;

    /// <summary>
    /// 単体を狙うカード 1 枚につき、子にする対象の候補の数（読み直しの回ごと。最後の値をその後も使う）。
    /// 幅・倍率・この並びは、最初の層の戦闘 600 局面ほどで「同じノード数で、読み切った時との差が一番小さい」組を選んだ（2026-12-13）。
    /// </summary>
    private static readonly int[] TargetsPerPass = { 1, 2, MaxEnemyTargets };

    /// <summary>単体を狙うカード 1 枚の、対象の候補の上限。</summary>
    private const int MaxEnemyTargets = 4;

    /// <summary>同じ状態かを見分ける鍵（状態の指紋 + まだ中身を知らないカードの集まり）。</summary>
    private static MergeKey SeenKey(ulong fingerprint, ImmutableHashSet<string> unknown,
        CpuItemHistory history, bool chosen, bool random, int generated = 0, int filled = 0)
    {
        ulong sum = 0;
        foreach (string id in unknown)
        {
            ulong one = 1469598103934665603UL;
            foreach (char c in id) one = (one ^ c) * 1099511628211UL;
            sum += one;
        }
        return new(unknown.IsEmpty ? fingerprint : CpuSearchRng.Mix(fingerprint, sum), chosen, random,
            history.Uses, history.Transfers, history.Materials, history.Mixes,
            history.Carry == 0 ? null : string.Join(',', history.Lost!), generated, filled);
    }

    /// <summary>
    /// ノードを広げる（子を作って node.Children に足す）。上限に当たったら、作れた分だけで止める。
    /// 単体を狙うカードは、対象の候補の targetLimit 番目までを子にする。前に広げた時より増えていれば、増えた分だけ足す。
    /// </summary>
    private void Expand(Node node, int targetLimit, int mixLimit, bool cardsFirst)
    {
        bool first = node.Children is null;
        node.Children ??= new List<Node>();
        var participant = _context.FindParticipant(node.State);
        if (participant is null)
        {
            node.ChildrenComplete = true;
            node.MoreTargets = false;
            return;
        }

        if (!_isEnemy && participant.PendingCardPlay is not null)
        {
            // 計画を始めた時に残っていた選択待ち（根だけ）。
            if (!first) return;
            var choiceAction = new CandidateAction(
                CpuPlannedStepKind.Choice, -1, string.Empty, string.Empty, null, null, null);
            ResolveChoices(
                node, choiceAction, node.State,
                CpuSearchRng.Mix(_seed, CpuSearchRng.Mix(node.VisibleSeed, 0xC401CEUL)), consumed: 0,
                ImmutableArray<ImmutableArray<string>>.Empty, ref node.NextChildRank, guard: 0);
            node.ChildrenComplete = !_budgetHit;
            return;
        }

        int fromTarget = first ? 0 : node.TargetsExpanded;
        if (!first && fromTarget >= targetLimit && !node.MoreMixes && !node.DeferredItems) return;
        bool moreTargets = false;
        bool deferred = node.DeferredItems;
        var actions = _isEnemy
            ? (first ? EnumerateEnemyActions(node) : new List<CandidateAction>())
            : EnumerateAllyActions(node, fromTarget, targetLimit, out moreTargets,
                includeItems: first || node.DeferredItems, cardsFirst: cardsFirst);
        // 通常手・選択分岐を先に読み切り、合成は残りの枠だけ使う。
        if (!node.DeferredItems && _alchemy != null && (node.MixesExpanded == 0 || node.MoreMixes)
            && BattleEngine.CanMix(node.State, participant, _catalog))
        {
            var pairs = _alchemy.Ranked(participant);
            if (node.MixesExpanded == 0) CpuSearchStatistics.Current?.RecordPairs(participant.Backpack, pairs.Length);
            foreach (var pair in pairs.Skip(node.MixesExpanded).Take(mixLimit - node.MixesExpanded))
            {
                actions.Add(new CandidateAction(CpuPlannedStepKind.Mix, -1, string.Empty,
                    pair.First.DefinitionId, null, null, null, CpuBackpackInput.Of(participant, pair.First, pair.Second)));
            }
            node.MoreMixes = pairs.Length > mixLimit;
            _expansionTruncated |= node.MoreMixes && mixLimit == 8;
        }
        // 先送りした根の使用と合成は、新しい対象より先に試す。
        if (deferred && node.Parent == null)
            actions = actions.OrderBy(a => a.Input == null).ToList();
        foreach (var action in actions)
        {
            if (action.Kind == CpuPlannedStepKind.Mix)
            {
                if (_nodes + MaxNodesPerAllyChild > _nodeCap)
                {
                    _expansionTruncated = node.MoreMixes = true;
                    break;
                }
                node.MixesExpanded++;
            }
            if (BudgetExhausted()) return;
            ulong actionSeed = CpuSearchRng.Mix(
                _seed, CpuSearchRng.Mix(node.VisibleSeed, ActionKey(action)));
            var rng = new CpuSearchRng(actionSeed);
            BattleState next;
            try
            {
                next = ApplyCandidate(node, action, rng);
            }
            catch (InvalidOperationException error)
            {
                _counts?.Reject(error.Message);
                // エンジンが受け付けない手（候補の作り方とエンジンの判定がずれた時）は、候補から外すだけ。
                continue;
            }
            ResolveChoices(
                node, action, next, CpuSearchRng.Mix(actionSeed, 0x77UL), rng.Consumed,
                ImmutableArray<ImmutableArray<string>>.Empty, ref node.NextChildRank, guard: 0);
        }
        if (_budgetHit) return;
        node.ChildrenComplete = true;
        node.TargetsExpanded = targetLimit;
        node.MoreTargets = moreTargets;
    }

    /// <summary>手ごとの乱数の種に混ぜる値（どのカードを・誰に。広げる順番や回に関係なく、同じ手なら同じ値）。</summary>
    private static ulong ActionKey(CandidateAction action)
    {
        ulong key = 1469598103934665603UL;
        foreach (char c in action.Kind == CpuPlannedStepKind.Skill ? action.SkillId! : action.CardInstanceId)
            key = (key ^ c) * 1099511628211UL;
        if (action.Input is { } input)
        {
            foreach (char c in input.ParticipantId) key = (key ^ c) * 1099511628211UL;
            foreach (var item in new[] { input.First, input.Second })
            {
                if (item == null) break;
                key = CpuSearchRng.Mix(key, (ulong)item.Id * 2 + (item.Brewed ? 1UL : 0UL));
                foreach (char c in item.DefinitionId) key = (key ^ c) * 1099511628211UL;
            }
        }
        key = CpuSearchRng.Mix(key, (ulong)(action.TargetEnemyIndex ?? -1) + 17UL);
        key = CpuSearchRng.Mix(key, (ulong)(action.TargetAllyIndex ?? -1) + 31UL);
        return CpuSearchRng.Mix(key, (ulong)action.Kind + 1UL);
    }

    // 貪欲法が同じノードから同じ手を試した場合だけ使う。乱数を進めた手と
    // 選択を伴う手は保存しない。別経路との合流判定やノード消費は従来通り。
    private BattleState ApplyCandidate(Node node, CandidateAction action, CpuSearchRng rng) =>
        node.Continuation is { } step && step.Action == action
            ? step.After
            : ApplyAction(node.State, action, rng);

    private BattleState ApplyAction(BattleState state, CandidateAction action, CpuSearchRng rng)
    {
        switch (action.Kind)
        {
            case CpuPlannedStepKind.Card when _isEnemy:
                return EnemyCardPlanner.ApplyCard(state, _actorId, action.HandIndex, rng, _catalog).State;
            case CpuPlannedStepKind.Card:
                return BattleEngine.PlayCard(
                    state, _participantId, action.HandIndex,
                    action.TargetEnemyIndex, action.TargetAllyIndex, rng, _catalog).Item1;
            case CpuPlannedStepKind.Mix:
            case CpuPlannedStepKind.Backpack:
                return BattleEngine.TryBackpackForSearch(state, _participantId, action.Input!,
                    action.TargetEnemyIndex, action.TargetAllyIndex, rng, _catalog);
            case CpuPlannedStepKind.Skill:
                return BattleEngine.UseCharacterSkill(
                    state, _participantId, action.SkillId!, _catalog, rng).Item1;
            default:
                return state;
        }
    }

    /// <summary>手を進めた後に選択待ちが出ていれば、答えの候補ごとに枝を分ける。出ていなければ子ノードを 1 つ作る。</summary>
    private void ResolveChoices(
        Node parent,
        CandidateAction action,
        BattleState state,
        ulong rngSeed,
        long consumed,
        ImmutableArray<ImmutableArray<string>> selections,
        ref int childRank,
        int guard)
    {
        var participant = _context.FindParticipant(state);
        if (!_isEnemy && participant?.PendingCardPlay is { } pending)
        {
            if (guard >= 4) return;
            var unknown = UnknownAfter(parent.State, parent.Unknown, state, selections, out _);
            var options = BuildChoiceOptions(participant, pending, unknown, _context, maxOptions: 4);
            for (int optionIndex = 0; optionIndex < options.Count; optionIndex++)
            {
                if (BudgetExhausted()) return;
                var option = options[optionIndex];
                // 選択肢ごとに別の乱数にする（前の選択肢がどれだけ乱数を使ったかで、次の選択肢の結果が変わらないように）。
                ulong optionSeed = CpuSearchRng.Mix(rngSeed, 0xC0UL + (ulong)optionIndex);
                var optionRng = new CpuSearchRng(optionSeed);
                BattleState after;
                try
                {
                    after = BattleEngine.ResolveCardChoice(
                        state, _participantId, option, optionRng, _catalog).Item1;
                }
                catch (InvalidOperationException error)
                {
                    _counts?.Reject(error.Message);
                    continue;
                }
                ResolveChoices(
                    parent, action, after, CpuSearchRng.Mix(optionSeed, 0x1000UL),
                    consumed + optionRng.Consumed, selections.Add(option), ref childRank, guard + 1);
            }
            return;
        }

        AddChild(parent, action, state, consumed > 0, selections, childRank++);
    }

    /// <returns>作った子（同じ状態のノードがもうあれば、それ）。この親の子として使えない時は null。</returns>
    /// <param name="dive">貪欲法の続きの点も付ける（仕上げで作るノードには要らない）。</param>
    /// <param name="score">ここで終えた時の点を付ける（付けないノードは、ノードの数に数えず、候補にもしない）。</param>
    private Node? AddChild(
        Node parent,
        CandidateAction action,
        BattleState state,
        bool usedRandom,
        ImmutableArray<ImmutableArray<string>> selections,
        int rank,
        bool dive = true,
        bool score = true)
    {
        // 抽選候補が1種類でも、本番の抽選結果を確認した根から選び直す。
        usedRandom |= action.Input is { Second: { } second } pair
            && Potions.Alchemy.Preview(pair.First, second, _catalog) is { Draw: true };
        if (score) _nodes++;
        ulong fingerprint = CpuStateFingerprint.Compute(state);
        var unknown = UnknownAfter(parent.State, parent.Unknown, state, selections, out int newlyDrawn);
        var participant = _context.FindParticipant(state);
        var rankPath = new int[parent.RankPath.Length + 1];
        Array.Copy(parent.RankPath, rankPath, parent.RankPath.Length);
        rankPath[^1] = rank;
        double bonus = parent.Bonus
            + (action.Input == null ? _context.Weights.ActionUsed : 0)
            + _context.Weights.DrawTiming * newlyDrawn * Math.Min(3, participant?.Energy ?? 0);
        bool isRootChild = parent.Parent is null;
        int rootIndex = isRootChild ? parent.Children!.Count : parent.RootIndex;
        var step = new CpuPlannedStep(
            action.Kind,
            action.CardInstanceId,
            action.CardDefinitionId,
            action.TargetEnemyIndex,
            action.TargetAllyIndex,
            action.SkillId,
            selections,
            fingerprint,
            RevealsHiddenInfo: newlyDrawn > 0 || usedRandom, Input: action.Input);

        var history = parent.History.After(action.Input, participant);
        bool chosen = AttackTargetChosenAfter(parent, action);
        // 同じ在庫でも、最後が生成ならその時点で見えた素材を使う再計画がある。
        int generated = GeneratedBy(parent.State, step, participant);
        var guardCost = parent.GuardCost;
        if (_guardFinish && step.SkillId != null)
        {
            guardCost.Gauge += _context.FindParticipant(parent.State)!.ComboGauge - participant!.ComboGauge;
            guardCost.Uses++;
        }
        int filled = _alchemy?.Fill is { } fill && action.SkillId == fill.Id ? generated : parent.Filled;
        var key = SeenKey(fingerprint, unknown, history, chosen, parent.UsedRandom || usedRandom, generated, filled);
        if (_seen.TryGetValue(key, out var existing) && existing.Depth <= parent.Depth + 1)
        {
            // 別の順番で同じ状態に着いた。ノードは 1 つだけにして、この親からもたどれるようにする。
            // まだ広げていなければ、道中の加点が多い方（同じなら貪欲法に近い順）の道へ付け替える。
            if (existing.Depth != parent.Depth + 1)
                return null;
            if (isRootChild)
                return parent.Children!.Contains(existing) ? existing : null;
            if (!parent.Children!.Contains(existing))
                parent.Children.Add(existing);
            bool betterPath = bonus > existing.Bonus + Epsilon
                || (Math.Abs(bonus - existing.Bonus) <= Epsilon
                    && ComparePath(rankPath, existing.RankPath) < 0);
            if (existing.Children is null && betterPath)
            {
                double delta = bonus - existing.Bonus;
                existing.Parent = parent;
                existing.Step = step;
                existing.GuardCost = guardCost;
                existing.Bonus = bonus;
                existing.RankPath = rankPath;
                existing.RootIndex = rootIndex;
                existing.StopValue += delta;
                existing.RankValue += delta;
                existing.DiveValue += delta;
                existing.UsedRandom = parent.UsedRandom || usedRandom || existing.PreviewUsedRandom;
            }
            return existing;
        }

        var cached = parent.Continuation;
        if (!ReferenceEquals(cached?.After, state)) cached = null;
        var child = new Node
        {
            State = state,
            Continuation = cached?.Next,
            Parent = parent,
            Depth = parent.Depth + 1,
            VisibleSeed = CpuStateFingerprint.Compute(state, _participantId, _isEnemy),
            Unknown = unknown,
            RootIndex = rootIndex,
            RankPath = rankPath,
            UsedRandom = parent.UsedRandom || usedRandom,
            Bonus = bonus,
            Step = step,
            GuardCost = guardCost,
            History = history,
            Generated = generated,
            Filled = filled,
            FromPolish = _polishing,
            AttackTargetChosen = chosen,
        };
        if (participant != null && history.Carry == 0 && (action.Input != null || history.Spent + history.Mixes is > 0 and <= 3)
            && child.Depth < _limits.MaxDepth && _alchemy?.CanPrepare(participant) == true)
            child.PreparationSlots = CpuAlchemy.Slots(participant.Backpack);
        _seen[key] = child;

        if (state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || state.Phase != BattlePhase.PlayerInput)
        {
            // その場で勝敗が付いた（自傷などで）。先読みは要らない。
            child.Terminal = true;
            child.AllyLoss = AllyLoss(state);
            child.Guard = new GuardResult(false, child.AllyLoss.HpLost);
            child.ExpectedLoss = child.AllyLoss;
            child.Wins = state.Outcome == State.BattleOutcome.Victory ? 1 : 0;
            child.Defeats = state.Outcome == State.BattleOutcome.Defeat ? 1 : 0;
            child.StopValue = CpuStateEvaluator.Evaluate(state, _context) + child.Bonus;
            child.RankValue = child.StopValue;
        }
        else if (score)
        {
            Score(child, sample: 0, cached);
            if (dive) RankWithDive(child);
        }
        else
        {
            child.Unscored = true;
            child.StopValue = double.NegativeInfinity;
            child.RankValue = double.NegativeInfinity;
        }
        parent.Children!.Add(child);
        if (!child.Unscored)
            _all.Add(child);
        return child;
    }

    private int GeneratedBy(BattleState before, CpuPlannedStep step, BattleParticipantState? after) =>
        _alchemy != null && step.SkillId != null && after != null && _context.FindParticipant(before) is { } owner
            ? after.Backpack.NextId - owner.Backpack.NextId : 0;

    // ------------------------------------------------------------------
    // 貪欲法の続き（どの枝が有望かの見積もり）
    // ------------------------------------------------------------------

    /// <summary>貪欲法の続きで読む手数の上限。</summary>
    private const int MaxDiveSteps = 12;

    // 1計画内の不変状態をたどる。指紋や点が同じだけの別状態には流用しない。
    private sealed class DiveStep(CandidateAction action, BattleState after)
    {
        public readonly CandidateAction Action = action;
        public readonly BattleState After = after;
        public DiveStep? Next;
        public (BattleState State, double Value, bool UsedRandom)? Preview;
    }

    /// <summary>
    /// 並べ替え用の点に「ここから貪欲法の続きで使い切った時の点」を入れる。味方だけ（敵は手札が少なく、全部の順番を読み切れる）。
    /// </summary>
    private void RankWithDive(Node node)
    {
        if (_isEnemy || node.Terminal) return;
        node.DiveValue = Dive(node);
        node.RankValue = Math.Max(node.RankValue, node.DiveValue);
    }

    /// <summary>
    /// このノードから、貪欲法の続き（コンボが続くカード → 安いカード → 手札の左。価値の無いカードは使わない。
    /// 使えるカードが無くなったら奥義 → 戦技を使い、また使えるカードを続ける）で使えなくなるまで使った時の点。
    /// 途中の状態は先読みせず、「カードだけ使い切った所」と「最後」の 2 回だけ先読みして、高い方を取る（ノード 1〜2 個分の計算で済む）。
    /// コンボをつなげて最後にフィニッシュ・奥義で大きく取る、といった「途中の点は低いが最後に伸びる」枝を、候補から落とさないために使う。
    /// 攻撃の対象は、最初の単体アタックで決めた 1 体のまま（<see cref="Node.AttackTargetChosen"/>）。
    /// 弱体などの対象は、今までの予約分と、この続きの中で使ったアタックの見積もりを引いた残り HP で選ぶ。
    /// 戦技・奥義を先に使う順番は、木の方の枝（戦技・奥義を使った後のノードからの続き）が受け持つ。
    /// </summary>
    private double Dive(Node start)
    {
        var probe = new Node
        {
            State = start.State,
            Step = start.Step,
            History = start.History,
            Unknown = start.Unknown,
            PreviewedOpponents = start.PreviewedOpponents,
            AttackTargetChosen = start.AttackTargetChosen,
        };
        double bonus = start.Bonus;
        var rng = new CpuSearchRng(CpuSearchRng.Mix(_seed, CpuSearchRng.Mix(start.VisibleSeed, 0xD17EUL)));
        int steps = 0;
        DiveStep? previous = null;
        bool skillUsed = false;
        double beforeSkills = double.NegativeInfinity;
        for (; steps < MaxDiveSteps && start.Depth + steps < _limits.MaxDepth; steps++)
        {
            if (!TryPickDiveAction(probe, out var action)) break;
            if (!skillUsed && action.Kind is CpuPlannedStepKind.Skill or CpuPlannedStepKind.Backpack)
            {
                // カードだけ使い切った所の点を控える（戦技・奥義を使わない方が良い時のため）。
                skillUsed = true;
                beforeSkills = steps == 0 ? start.StopValue : DiveEnd(probe, bonus, previous);
            }
            BattleState next;
            try
            {
                var cached = steps == 0 ? start.Continuation : previous?.Next;
                if (cached != null && cached.Action == action)
                {
                    next = cached.After;
                    previous = cached;
                }
                else
                {
                    // action は今の手札から列挙した直後なので、個体IDからの引き直しは不要。
                    next = ApplyAction(probe.State, action, rng);
                    if (_context.FindParticipant(next)?.PendingCardPlay != null)
                    {
                        next = ResolveStepChoices(next, [], rng);
                        previous = null;
                    }
                    else if (rng.Consumed == 0 && (steps == 0 || previous != null)
                        && !ReferenceEquals(next, probe.State))
                    {
                        var step = new DiveStep(action, next);
                        if (steps == 0) start.Continuation = step;
                        else previous!.Next = step;
                        previous = step;
                    }
                    else previous = null;
                }
            }
            catch (InvalidOperationException error)
            {
                _counts?.Reject(error.Message);
                break;
            }
            if (ReferenceEquals(next, probe.State)) break;

            var unknown = UnknownAfter(
                probe.State, probe.Unknown, next, ImmutableArray<ImmutableArray<string>>.Empty, out int newlyDrawn);
            var participant = _context.FindParticipant(next);
            bonus += (action.Input == null ? _context.Weights.ActionUsed : 0)
                + _context.Weights.DrawTiming * newlyDrawn * Math.Min(3, participant?.Energy ?? 0);
            if (next.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
                || next.Phase != BattlePhase.PlayerInput)
            {
                _nodes++;
                return CpuStateEvaluator.Evaluate(next, _context) + bonus;
            }
            probe = new Node
            {
                State = next,
                History = probe.History.After(action.Input, participant),
                Unknown = unknown,
                PreviewedOpponents = AfterDiveAttack(probe, action),
                AttackTargetChosen = AttackTargetChosenAfter(probe, action),
            };
        }
        // 何も使えない: ここで終えるのと同じ（先読みし直さない）。
        if (steps == 0) return start.StopValue;
        return Math.Max(beforeSkills, DiveEnd(probe, bonus, previous));
    }

    /// <summary>貪欲法の続きを、ここで終えた時の点（先読み 1 回 = ノード 1 つ分に数える）。</summary>
    private double DiveEnd(Node probe, double bonus, DiveStep? step)
    {
        _nodes++;
        double value = Preview(probe.State, sample: 0, strata: 1, out _, out _, cache: step);
        var participant = _context.FindParticipant(probe.State);
        value += CpuStateEvaluator.UnknownDrawValue(
            probe.Unknown.Count, participant?.Energy ?? 0, _context);
        return value + bonus;
    }

    /// <summary>
    /// 貪欲法の続きの次の 1 手: 価値のあるカードを貪欲法の順で。使えるカードが無ければ、奥義 → 戦技（使えるなら）。
    /// </summary>
    private bool TryPickDiveAction(Node probe, out CandidateAction action, bool allowBrewed = true)
    {
        action = default;
        var actions = EnumerateAllyActions(probe, fromTarget: 0, toTarget: 1, out _, includeItems: false);
        var participant = _context.FindParticipant(probe.State);
        foreach (var candidate in actions)
        {
            if (candidate.Kind != CpuPlannedStepKind.Card
                || participant is null
                || candidate.HandIndex < 0
                || candidate.HandIndex >= participant.Hand.Length
                || _context.WorthOf(participant.Hand[candidate.HandIndex]) <= 0)
                continue;
            action = candidate;
            return true;
        }

        // 既知の有効札にあと1だけ足りない場合。使用後は実際に払える札を列挙し直す。
        if (allowBrewed && _context.BrewEnergy && participant != null && _cardsAllowed
            && participant.Backpack.Items.Any(i => i.Brewed) && participant.Energy < int.MaxValue
            && CpuAlchemy.CanGainBrewEnergy(participant, _context.Catalog)
            && _context.FindActor(probe.State) is { } actor)
        {
            var projected = BattleParticipantAccess.ProjectToRoot(probe.State, _participantId);
            var payable = PlayableCards(probe, projected with { Energy = participant.Energy + 1 }, actor);
            if (payable.Any(c => c.PayableCost == participant.Energy + 1 && _context.WorthOf(c.Card) > 0))
            {
                var bottles = new List<CandidateAction>();
                AddBackpackActions(participant, projected, actor, projected.Allies.IndexOf(actor), bottles, safe: true);
                foreach (var bottle in bottles)
                {
                    if (bottle.Input?.First.Brewed != true) continue;
                    action = bottle;
                    return true;
                }
            }
        }
        // 防御調整を貪欲に使い切ると、途中で成立するジャストガードを見落とす。各回の判定は本探索に任せる。
        if (_guardFinish) return false;
        bool found = false;
        int bestOrder = int.MaxValue;
        foreach (var candidate in actions)
        {
            if (candidate.Kind != CpuPlannedStepKind.Skill) continue;
            int order = candidate.SkillId switch { "ultimate" => 0, "tactical" => 1, _ => 2 };
            if (order >= bestOrder) continue;
            bestOrder = order;
            action = candidate;
            found = true;
        }
        return found;
    }

    /// <summary>貪欲法の続きの中で使った単体アタックの分を、相手の残り HP の見積もりから引く（次の対象を選ぶため）。</summary>
    private ImmutableArray<CombatActor> AfterDiveAttack(Node probe, CandidateAction action)
    {
        var opponents = probe.PreviewedOpponents;
        if (opponents.IsDefault
            || action.Kind != CpuPlannedStepKind.Card
            || action.TargetEnemyIndex is not { } targetIndex
            || targetIndex < 0
            || targetIndex >= probe.State.Enemies.Length
            || !_catalog.TryGetCard(action.CardDefinitionId, out var definition))
            return opponents;
        var participant = _context.FindParticipant(probe.State);
        var actor = _context.FindActor(probe.State);
        if (participant is null || actor is null
            || action.HandIndex < 0 || action.HandIndex >= participant.Hand.Length)
            return opponents;
        var card = participant.Hand[action.HandIndex];
        var effects = card.IsUpgraded && definition.UpgradedEffects is not null
            ? definition.UpgradedEffects
            : definition.Effects;
        List<CardEffect>? singleAttacks = null;
        foreach (var effect in effects)
        {
            if (effect.Action == "attack" && effect.Scope == EffectScope.Single)
                (singleAttacks ??= new List<CardEffect>()).Add(effect);
        }
        if (singleAttacks is null) return opponents;

        string targetId = probe.State.Enemies[targetIndex].InstanceId;
        for (int i = 0; i < opponents.Length; i++)
        {
            if (opponents[i].InstanceId != targetId || !opponents[i].IsAlive) continue;
            // ブロックは、先に予約した攻撃が削っている前提で数えない。
            var bare = opponents[i] with { Block = BlockPool.Empty };
            return opponents.SetItem(i, CpuCardPlayPolicy.AfterSingleAttacks(actor, bare, singleAttacks));
        }
        return opponents;
    }

    /// <summary>
    /// 「貪欲法の続き」の点が、木の中のどの終わり方よりも高いノードがあれば、その続きを本物のノードにする
    /// （計画として返せるように。貪欲法そのままの手順より悪い計画を返さないための仕上げでもある）。
    /// </summary>
    private void MaterializeBestDive(Node root, bool rootPending)
    {
        if (_isEnemy) return;
        double bestStop = rootPending ? double.NegativeInfinity : root.StopValue;
        foreach (var node in _all)
            bestStop = Math.Max(bestStop, node.StopValue);

        Node? best = null;
        if (!rootPending && root.DiveValue > bestStop + Epsilon)
            best = root;
        foreach (var node in _all)
        {
            if (node.Terminal || node.DiveValue <= bestStop + Epsilon) continue;
            if (best is null || node.DiveValue > best.DiveValue + Epsilon)
                best = node;
        }
        if (best != null) MaterializeDive(best);
    }

    private void MaterializeDive(Node current, bool allowBrewed = true)
    {
        for (int i = 0; i < MaxDiveSteps && current.Depth < _limits.MaxDepth && !current.Terminal && _nodes < _diveCap; i++)
        {
            if (!TryPickDiveAction(current, out var action, allowBrewed)) break;
            var child = AddSingleChild(current, action);
            if (child is null) break;
            current = child;
        }
    }

    /// <summary>
    /// 1 つの手だけを子にする。選択待ちは、決めてある答え（plannedSelections。出た順）が使えればそれで、無ければ 1 つ目の候補で答える。
    /// 乱数の種は、ふつうに広げた時と同じ。
    /// </summary>
    private Node? AddSingleChild(
        Node node,
        CandidateAction action,
        ImmutableArray<ImmutableArray<string>> plannedSelections = default,
        bool score = true)
    {
        node.Children ??= new List<Node>();
        // 対象を替えると途中の生成結果も変わり得る。標本比較とは違い、元の個体だけを認める。
        if (action.Input is { } input && (_context.FindParticipant(node.State) is not { } owner || !input.Matches(owner)))
        {
            _counts?.Reject(_polishing ? "対象変更後の使用者・個体不一致" : "続きの使用者・個体不一致");
            return null;
        }
        ulong actionSeed = CpuSearchRng.Mix(
            _seed, CpuSearchRng.Mix(node.VisibleSeed, ActionKey(action)));
        var rng = new CpuSearchRng(actionSeed);
        BattleState next;
        try
        {
            next = ApplyCandidate(node, action, rng);
        }
        catch (InvalidOperationException error)
        {
            _counts?.Reject(error.Message);
            return null;
        }

        var selections = ImmutableArray<ImmutableArray<string>>.Empty;
        long consumed = rng.Consumed;
        ulong choiceSeed = CpuSearchRng.Mix(actionSeed, 0x77UL);
        for (int guard = 0; guard < 4; guard++)
        {
            var participant = _context.FindParticipant(next);
            if (_isEnemy || participant?.PendingCardPlay is not { } pending) break;
            ImmutableArray<string> selection = default;
            if (!plannedSelections.IsDefault
                && guard < plannedSelections.Length
                && IsValidSelection(pending, plannedSelections[guard]))
                selection = plannedSelections[guard];
            if (selection.IsDefault)
            {
                var unknown = UnknownAfter(node.State, node.Unknown, next, selections, out _);
                var options = BuildChoiceOptions(participant, pending, unknown, _context, maxOptions: 1);
                if (options.Count == 0) return null;
                selection = options[0];
            }
            ulong optionSeed = CpuSearchRng.Mix(choiceSeed, 0xC0UL);
            var optionRng = new CpuSearchRng(optionSeed);
            try
            {
                next = BattleEngine.ResolveCardChoice(
                    next, _participantId, selection, optionRng, _catalog).Item1;
            }
            catch (InvalidOperationException error)
            {
                _counts?.Reject(error.Message);
                return null;
            }
            consumed += optionRng.Consumed;
            selections = selections.Add(selection);
            choiceSeed = CpuSearchRng.Mix(optionSeed, 0x1000UL);
        }
        return AddChild(
            node, action, next, consumed > 0, selections, node.NextChildRank++, dive: false, score: score);
    }

    // ------------------------------------------------------------------
    // 攻撃対象の仕上げ
    // ------------------------------------------------------------------

    /// <summary>入れ替えて良くなった時に、その計画からもう一度入れ替えを試す回数の上限。</summary>
    private const int MaxPolishRounds = 3;

    /// <summary>対象の入れ替え 1 通り。Step が −1 なら、相手 1 体を狙う手を全部 TargetId へ移す。0 以上なら、その番号の手だけ。</summary>
    private readonly record struct TargetVariant(int Step, string TargetId);

    /// <summary>
    /// 攻撃対象の仕上げ: 探索が上限に当たって途中までしか読めなかった時に、今いちばん良い計画の攻撃対象を別の相手にした計画を確かめる。
    /// 単体アタックは 1 ターンに 1 体へまとめて当たる（途中で対象を変えても、予約済みの分が付いてくる）ので、手ごとには分けず、
    /// 計画ごと別の相手へ移す。良くなった計画は、ほかの候補と同じに扱う。
    /// 幅を広げる 2 回目（対象の 2 番目の候補を読む回）まで届かなかった探索は、最初のアタックを使う時点で一番良さそうな相手しか
    /// 見ていないので、このターンの攻撃を全部足せば倒せる相手を見落とすことがある。それを拾う。
    /// 読み切れた探索は、どの相手を狙う計画も見ているので、何もしない。
    /// </summary>
    private void PolishTargets(Node root, bool rootPending)
    {
        if (_isEnemy || !_budgetHit || _diveCap >= _totalCap) return;
        _polishing = true;
        try
        {
            for (int round = 0; round < MaxPolishRounds; round++)
            {
                Node? best = rootPending ? null : root;
                foreach (var node in _all)
                {
                    if (best is null || IsBetter(node, best))
                        best = node;
                }
                if (best is null || best.Parent is null || best.Terminal || best.PreviewedOpponents.IsDefault)
                    return;

                // path[0] = 根、path[i + 1] = i 番目の手の後。
                var path = new List<Node>();
                for (var node = best; node is not null; node = node.Parent)
                    path.Add(node);
                path.Reverse();

                bool improved = false;
                foreach (var variant in TargetVariants(path))
                {
                    if (_nodes >= _totalCap || (_timeUp is not null && _timeUp())) return;
                    var end = FollowVariant(path, variant);
                    if (end is not null && IsBetter(end, best))
                        improved = true;
                }
                if (!improved) return;
            }
        }
        finally
        {
            _polishing = false;
        }
    }

    /// <summary>
    /// 入れ替えの候補を、効きそうな順に並べる（相手の残り HP は、この計画を最後まで解決した後の値）:
    ///   1. 相手 1 体を狙う手を全部、まだ残る別の相手へ移す（残り HP の少ない相手から）
    ///   2. 同じく全部、この計画で倒れる別の相手へ移す（今の HP の多い相手から）。残光の再実行や、後から攻撃する味方は、
    ///      始める時に対象がいなければ別の相手へ当たる。どの相手から狙うかで、その分が届く相手が変わる
    ///   3. 弱体など、アタック以外で相手 1 体を選ぶ手だけを、まだ残る別の相手へ移す
    /// </summary>
    private List<TargetVariant> TargetVariants(List<Node> path)
    {
        var best = path[^1];
        var variants = new List<TargetVariant>();
        var targeted = new List<(int Step, string TargetId, bool Attacks)>();
        for (int i = 0; i + 1 < path.Count; i++)
        {
            var step = path[i + 1].Step!;
            var enemies = path[i].State.Enemies;
            if (step.Kind != CpuPlannedStepKind.Card
                || step.TargetEnemyIndex is not { } index
                || index < 0
                || index >= enemies.Length)
                continue;
            var selection = SelectionOf(path[i].State, step.CardDefinitionId, step.CardInstanceId);
            if (selection != EnemySelection.None)
                targeted.Add((i, enemies[index].InstanceId, selection == EnemySelection.Attack));
        }
        if (targeted.Count == 0) return variants;

        var remaining = new List<(string Id, int HpLeft, int Index)>();
        var falling = new List<(string Id, int Hp, int Index)>();
        var rootEnemies = path[0].State.Enemies;
        for (int index = 0; index < rootEnemies.Length; index++)
        {
            if (!rootEnemies[index].IsAlive) continue;
            int hpLeft = HpAfterQueuedAttacks(best, rootEnemies[index]);
            if (hpLeft > 0)
                remaining.Add((rootEnemies[index].InstanceId, hpLeft, index));
            else
                falling.Add((rootEnemies[index].InstanceId, rootEnemies[index].CurrentHp, index));
        }
        falling.Sort((left, right) =>
        {
            int order = right.Hp.CompareTo(left.Hp);
            return order != 0 ? order : left.Index.CompareTo(right.Index);
        });
        remaining.Sort((left, right) =>
        {
            int order = left.HpLeft.CompareTo(right.HpLeft);
            return order != 0 ? order : left.Index.CompareTo(right.Index);
        });

        foreach (var enemy in remaining)
        {
            if (targeted.Any(entry => entry.TargetId != enemy.Id))
                variants.Add(new TargetVariant(-1, enemy.Id));
        }
        foreach (var enemy in falling)
        {
            if (targeted.Any(entry => entry.TargetId != enemy.Id))
                variants.Add(new TargetVariant(-1, enemy.Id));
        }
        // 相手を狙う手が 1 つだけなら、上の「全部移す」と同じ。
        if (targeted.Count == 1) return variants;
        foreach (var (step, targetId, attacks) in targeted)
        {
            if (attacks) continue;
            foreach (var enemy in remaining)
            {
                if (enemy.Id != targetId)
                    variants.Add(new TargetVariant(step, enemy.Id));
            }
        }
        return variants;
    }

    /// <summary>
    /// 対象を入れ替えた手順を、根からたどって本物のノードにする（もう在るノードは使い回す）。
    /// 点を付けるのは手順の終わりだけ（途中のノードは、候補にもノードの数にも入れない）。
    /// </summary>
    /// <returns>手順の終わりのノード。途中の手が使えなくなったら null。</returns>
    private Node? FollowVariant(List<Node> path, TargetVariant variant)
    {
        int first = Math.Max(0, variant.Step);
        var node = path[first];
        for (int i = first; i + 1 < path.Count; i++)
        {
            var step = path[i + 1].Step!;
            int? target = step.TargetEnemyIndex;
            bool moves = variant.Step >= 0
                ? i == variant.Step
                : step.Kind == CpuPlannedStepKind.Card
                    && SelectionOf(path[i].State, step.CardDefinitionId, step.CardInstanceId) != EnemySelection.None;
            if (moves)
            {
                string wanted = variant.TargetId;
                target = null;
                var enemies = node.State.Enemies;
                for (int index = 0; index < enemies.Length; index++)
                {
                    if (enemies[index].IsAlive && enemies[index].InstanceId == wanted)
                    {
                        target = index;
                        break;
                    }
                }
                if (target is null) return null;
            }

            var next = StepChild(node, step, target);
            if (next is null) return null;
            node = next;
            // 途中で勝敗が付いたら、そこまでの手順が 1 つの計画になる。
            if (node.Terminal) return node;
        }

        if (node.Unscored)
        {
            _nodes++;
            _polishTried++;
            node.Unscored = false;
            Score(node, sample: 0);
            _all.Add(node);
        }
        return node;
    }

    /// <summary>node から「step と同じ手を、対象だけ targetEnemyIndex にして」進んだ子（無ければ作る。点は付けない）。</summary>
    private Node? StepChild(Node node, CpuPlannedStep step, int? targetEnemyIndex)
    {
        if (node.Terminal) return null;
        if (node.Children is not null)
        {
            foreach (var child in node.Children)
            {
                // 別の順番から着いたノード（親が違う）は、どの手で着いたかを覚えていないので、ここでは使わない
                // （下で同じ手を進めれば、同じ状態として見つかる）。
                if (!ReferenceEquals(child.Parent, node) || child.Step is not { } taken) continue;
                if (taken.Kind == step.Kind
                    && taken.Input == step.Input
                    && taken.CardInstanceId == step.CardInstanceId
                    && taken.SkillId == step.SkillId
                    && taken.TargetEnemyIndex == targetEnemyIndex
                    && taken.TargetAllyIndex == step.TargetAllyIndex
                    && SameSelections(taken.ChoiceSelections, step.ChoiceSelections))
                    return child;
            }
        }

        var participant = _context.FindParticipant(node.State);
        if (participant is null || participant.PendingCardPlay is not null) return null;
        CandidateAction action;
        if (step.Kind == CpuPlannedStepKind.Card)
        {
            int handIndex = -1;
            for (int i = 0; i < participant.Hand.Length; i++)
            {
                if (participant.Hand[i].InstanceId == step.CardInstanceId)
                {
                    handIndex = i;
                    break;
                }
            }
            if (handIndex < 0) return null;
            action = new CandidateAction(
                CpuPlannedStepKind.Card, handIndex, step.CardInstanceId, step.CardDefinitionId,
                targetEnemyIndex, step.TargetAllyIndex, null);
        }
        else if (step.Input is { } input)
        {
            action = new CandidateAction(step.Kind, -1, step.CardInstanceId, step.CardDefinitionId,
                targetEnemyIndex, step.TargetAllyIndex, null, input);
        }
        else if (step.Kind == CpuPlannedStepKind.Skill)
        {
            action = new CandidateAction(
                CpuPlannedStepKind.Skill, -1, string.Empty, string.Empty, null, null, step.SkillId);
        }
        else
        {
            return null;
        }
        return AddSingleChild(node, action, step.ChoiceSelections, score: false);
    }

    private static bool SameSelections(
        ImmutableArray<ImmutableArray<string>> left, ImmutableArray<ImmutableArray<string>> right)
    {
        if (left.IsDefault || right.IsDefault) return left.IsDefaultOrEmpty && right.IsDefaultOrEmpty;
        if (left.Length != right.Length) return false;
        for (int i = 0; i < left.Length; i++)
        {
            if (!left[i].SequenceEqual(right[i], StringComparer.Ordinal)) return false;
        }
        return true;
    }

    /// <summary>
    /// ここで終えた時の点を付ける: ターン終了の処理まで先読みして評価し、まだ中身を知らないカードの期待値と道中の加点を足す。
    /// </summary>
    private void Score(Node node, int sample, DiveStep? cache = null)
    {
        double value = Preview(node.State, sample, strata: 1, out bool previewUsedRandom, out var previewed,
            node, cache);
        node.PreviewedOpponents = _isEnemy ? previewed.Allies : previewed.Enemies;
        node.AllyLoss = AllyLoss(previewed);
        node.ExpectedLoss = node.AllyLoss;
        node.Wins = previewed.Outcome == State.BattleOutcome.Victory ? 1 : 0;
        node.Defeats = previewed.Outcome == State.BattleOutcome.Defeat ? 1 : 0;
        var participant = _context.FindParticipant(node.State);
        value += CpuStateEvaluator.UnknownDrawValue(node.Unknown.Count, participant?.Energy ?? 0, _context);
        value += node.Bonus;
        node.StopValue = value;
        node.RankValue = value + Potential(node, participant);
        node.PreviewUsedRandom = previewUsedRandom;
        node.UsedRandom |= previewUsedRandom;
    }

    private double Preview(
        BattleState state, int sample, int strata, out bool usedRandom, out BattleState previewed,
        Node? node = null, DiveStep? cache = null)
    {
        // 同じ標本の素点だけ。防御判定・調合は経路依存、確率手の再評価は別標本。
        if (_guardFinish || _alchemy != null || sample != 0 || strata != 1) cache = null;
        if (cache?.Preview is { } saved)
        {
            usedRandom = saved.UsedRandom;
            previewed = saved.State;
            return saved.Value;
        }
        // 先読みの乱数は、どのノードでも同じ種から始める（ノード同士を同じ運で比べる）。標本は最初の 1 回だけ層別にずらす。
        var rng = new CpuSearchRng(CpuSearchRng.Mix(_seed, 0x9E11UL), sample, strata);
        try
        {
            var ready = WithoutForeignChoices(state);
            if (_isEnemy) ready = WithoutAllyContingencies(ready);
            // この手で READY にする場合だけ補完する。途中で召喚した味方も候補になり、実行照合の状態は変えない。
            if (_guardian) ready = GuardianCombatRules.SelectForCpu(ready, _actorId);
            previewed = _guardFinish && node != null
                ? PreviewGuard(ready, rng, node)
                : BattleEngine.PreviewQueuedTurnUntilTurnStart(ready, rng, _catalog, ChooseDuringPreview);
        }
        catch (InvalidOperationException)
        {
            if (_counts != null) _counts.PreviewFailed++;
            if (_limits.ThrowOnSearchError) throw;
            cache = null;
            previewed = state;
        }
        usedRandom = rng.Consumed > 0;
        double score = CpuStateEvaluator.Evaluate(previewed, _context);
        if (cache != null) cache.Preview = (previewed, score, usedRandom);
        if (_alchemy != null && _context.FindParticipant(previewed) is { } owner)
            score += _alchemy.Future(previewed, owner, node?.Generated > 0,
                node is { History.Uses: > 0, Filled: 0 });
        return score;
    }

    private BattleState PreviewGuard(BattleState ready, CpuSearchRng rng, Node node)
    {
        bool just = false;
        long damage = 0;
        void Observe(IReadOnlyList<BattleEvent> events)
        {
            foreach (var e in events)
            {
                if (e.TargetInstanceId == _actorId && e.BlockImpact?.Kind == GuardKind.JustGuard)
                    just = true;
                if (e.ActualHpLoss is > 0 && _alliesAtRoot.Any(a => a.InstanceId == e.TargetInstanceId))
                    damage += e.ActualHpLoss.Value;
            }
        }
        var result = BattleEngine.PreviewQueuedTurnUntilTurnStart(ready, rng, _catalog, ChooseDuringPreview, Observe);
        // 回復で相殺された被弾も、解決前の札で失った HP も無傷にはしない。
        node.Guard = new GuardResult(just, Math.Max(damage, AllyLoss(result).HpLost));
        return result;
    }

    /// <summary>先読みの途中（残光の再実行・伏策）で出た選択待ちへの答え。探索はせず、価値の見積もりで 1 つ決める。</summary>
    private ImmutableArray<string> ChooseDuringPreview(BattleState state, BattleParticipantState participant)
    {
        if (participant.PendingCardPlay is not { } pending) return default;
        var options = BuildChoiceOptions(
            participant, pending, ImmutableHashSet<string>.Empty, _context, maxOptions: 1);
        return options.Count > 0 ? options[0] : default;
    }

    /// <summary>
    /// ほかの人の選択待ちが残っていると先読みを始められないので、複製の上でだけ外す（そのカードは手札に残したまま読む）。
    /// </summary>
    private static BattleState WithoutForeignChoices(BattleState state)
    {
        bool rootPending = state.PendingCardPlay is not null;
        bool participantPending = !state.Participants.IsDefaultOrEmpty
            && state.Participants.Any(participant => participant.PendingCardPlay is not null);
        if (!rootPending && !participantPending) return state;
        return state with
        {
            PendingCardPlay = null,
            Participants = state.Participants.IsDefaultOrEmpty
                ? state.Participants
                : state.Participants
                    .Select(participant => participant.PendingCardPlay is null
                        ? participant
                        : participant with { PendingCardPlay = null })
                    .ToImmutableArray(),
        };
    }

    // 敵の先読みだけ、味方全員と旧ソロ用の root から発動待ちを隠す。
    // 除外の実物と、本番の予約後に照合するノードの状態はそのままにする。
    private static BattleState WithoutAllyContingencies(BattleState state)
    {
        var participants = state.Participants;
        bool hasArmedParticipant = !participants.IsDefaultOrEmpty
            && participants.Any(p => !p.ArmedContingencies.IsDefaultOrEmpty);
        if (!hasArmedParticipant && state.ArmedContingencies.IsDefaultOrEmpty)
            return state;

        return state with
        {
            ArmedContingencies = [],
            Participants = !hasArmedParticipant ? participants : participants
                .Select(p => p.ArmedContingencies.IsDefaultOrEmpty ? p : p with { ArmedContingencies = [] })
                .ToImmutableArray(),
        };
    }

    /// <summary>まだ使える手札の見込み（残りのエナジーで使える、中身を知っているカードの価値）。候補を残す並べ替えにだけ使う。</summary>
    private double Potential(Node node, BattleParticipantState? participant)
    {
        if (participant is null || participant.Hand.IsDefaultOrEmpty || participant.Energy < 0)
            return 0;
        var actor = _context.FindActor(node.State);
        var playable = new List<(double Worth, int Cost)>();
        foreach (var card in participant.Hand)
        {
            if (node.Unknown.Contains(card.InstanceId)) continue;
            if (!_catalog.TryGetCard(card.CardDefinitionId, out var definition)) continue;
            if (CpuCardWorth.CostOf(card, definition, actor) is not { } cost || cost > participant.Energy)
                continue;
            double worth = _context.WorthOf(card);
            if (worth > 0) playable.Add((worth, cost));
        }
        if (playable.Count == 0) return 0;
        playable.Sort((left, right) =>
            (right.Worth / (right.Cost + 0.5)).CompareTo(left.Worth / (left.Cost + 0.5)));
        int energy = participant.Energy;
        double total = 0;
        foreach (var (worth, cost) in playable)
        {
            if (cost > energy) continue;
            energy -= cost;
            total += worth;
        }
        return total * 0.5;
    }

    /// <summary>
    /// 手を進めた後の「まだ中身を知らないカード」。山札・捨札から手札へ来たカードは、自分で選んで回収した物を除き、知らない物として扱う。
    /// </summary>
    private ImmutableHashSet<string> UnknownAfter(
        BattleState beforeState,
        ImmutableHashSet<string> beforeUnknown,
        BattleState state,
        ImmutableArray<ImmutableArray<string>> selections,
        out int newlyDrawn)
    {
        newlyDrawn = 0;
        var before = _context.FindParticipant(beforeState);
        var after = _context.FindParticipant(state);
        if (before is null || after is null)
            return beforeUnknown;

        var unknown = beforeUnknown;
        if (!unknown.IsEmpty)
        {
            // 手札を離れたカード（捨てられた・除外された）は外す。
            foreach (string id in unknown)
            {
                if (!ContainsCard(after.Hand, id))
                    unknown = unknown.Remove(id);
            }
        }

        foreach (var card in after.Hand)
        {
            string id = card.InstanceId;
            if (ContainsCard(before.Hand, id)) continue;
            if (!ContainsCard(before.DrawPile, id) && !ContainsCard(before.DiscardPile, id))
                continue; // 効果で作られたカード・除外から戻したカードは、何が来るか分かっている
            bool chosen = false;
            foreach (var selection in selections)
            {
                if (selection.Contains(id))
                {
                    chosen = true;
                    break;
                }
            }
            if (chosen) continue;
            unknown = unknown.Add(id);
            newlyDrawn++;
        }
        return unknown;
    }

    private static bool ContainsCard(ImmutableArray<BattleCardInstance> cards, string instanceId)
    {
        if (cards.IsDefaultOrEmpty) return false;
        foreach (var card in cards)
        {
            if (card.InstanceId == instanceId) return true;
        }
        return false;
    }

    // ------------------------------------------------------------------
    // ランダムな効果: 別の乱数で読み直す
    // ------------------------------------------------------------------

    /// <summary>
    /// 決めた手順を、別の乱数（山札の混ぜ方・ランダムな効果の出方が違う）でたどり直して点を付ける。
    /// 素材やカードが一致しなくなったら、その時点までで止める。
    /// </summary>
    private Sample Replay(BattleState rootState, Node target, int sample, int strata, int[]? firstChoices)
    {
        // 山札の混ぜ方は標本ごとに別（引く物が違う）。手順の中の乱数は、最初の 1 回を標本どうしで均等にずらす。
        ulong sampleSeed = CpuSearchRng.Mix(_seed, 0x5A3D1EUL + (ulong)sample * 104729UL);
        var state = Canonicalize(rootState, new CpuSearchRng(CpuSearchRng.Mix(sampleSeed, 0xD3C4UL)));
        var steps = new List<Node>();
        for (var node = target; node.Parent is not null; node = node.Parent)
            steps.Add(node);
        steps.Reverse();

        var replayNode = new Node { State = state };
        double bonus = 0;
        var rng = new CpuSearchRng(CpuSearchRng.Mix(_seed, 0x7E91AUL), sample, strata, firstChoices);
        Dictionary<int, (PackItem Expected, PackItem Actual)>? reagents = null;
        foreach (var planned in steps)
        {
            var step = planned.Step!;
            var before = replayNode;
            if (step.Input is { } pack)
            {
                var owner = _context.FindParticipant(before.State);
                if (owner == null) break;
                if (!pack.Matches(owner))
                {
                    // 読み直し専用。同じ生成手の同じ順の未変換試薬だけ、同じ味方へ直接使う。
                    if (step.Kind != CpuPlannedStepKind.Backpack || pack.Second != null
                        || step.TargetAllyIndex is not int ally || step.TargetEnemyIndex != null
                        || ally < 0 || ally >= before.State.Allies.Length || !before.State.Allies[ally].IsAlive
                        || ally >= planned.Parent!.State.Allies.Length
                        || before.State.Allies[ally].InstanceId != planned.Parent.State.Allies[ally].InstanceId
                        || reagents == null || !reagents.TryGetValue(pack.First.Id, out var pair)
                        || pair.Expected != pack.First || !(pack with { First = pair.Actual }).Matches(owner))
                    {
                        if (_counts != null) _counts.ReplayStopped++;
                        break;
                    }
                    step = step with { Input = CpuBackpackInput.Of(owner, pair.Actual),
                        CardDefinitionId = pair.Actual.DefinitionId };
                }
                reagents?.Remove(pack.First.Id);
                if (pack.Second != null) reagents?.Remove(pack.Second.Id);
            }
            BattleState next;
            try
            {
                next = ApplyStep(before.State, step, rng);
            }
            catch (InvalidOperationException)
            {
                if (_counts != null) _counts.ReplayStopped++;
                break;
            }
            if (ReferenceEquals(next, before.State))
            {
                if (_counts != null) _counts.ReplayStopped++;
                break;
            }

            var unknown = UnknownAfter(
                before.State, before.Unknown, next, step.ChoiceSelections, out int newlyDrawn);
            var participant = _context.FindParticipant(next);
            if (!_isEnemy && participant != null && step.SkillId is { } id
                && _catalog.TryGetCharacter(participant.CharacterId, out var character)
                && character.EffectiveSkills.Any(s => s.Id == id &&
                    s.Effects.Any(e => e.Action is "brewReagent" or "fillReagents"))
                && _context.FindParticipant(before.State) is { } prior
                && _context.FindParticipant(planned.Parent!.State) is { } expectedBefore
                && _context.FindParticipant(planned.State) is { } expectedAfter
                && prior.Backpack.NextId == expectedBefore.Backpack.NextId
                && participant.Backpack.NextId == expectedAfter.Backpack.NextId)
            {
                for (int i = prior.Backpack.NextId; i < participant.Backpack.NextId; i++)
                {
                    var original = expectedAfter.Backpack.Get(i);
                    var actual = participant.Backpack.Get(i);
                    if (original is { Brewed: true, Card: null, DefinitionId: Potions.Alchemy.Spark or Potions.Alchemy.Frost }
                        && actual.DefinitionId is Potions.Alchemy.Spark or Potions.Alchemy.Frost
                        && actual == (original with { DefinitionId = actual.DefinitionId }))
                        (reagents ??= new())[i] = (original, actual);
                }
            }
            bonus += (step.Input == null ? _context.Weights.ActionUsed : 0)
                + _context.Weights.DrawTiming * newlyDrawn * Math.Min(3, participant?.Energy ?? 0);
            replayNode = new Node
            {
                State = next, Unknown = unknown, History = before.History.After(step.Input, participant),
                Generated = GeneratedBy(before.State, step, participant),
                Filled = planned.Filled,
            };
            if (next.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
                || next.Phase != BattlePhase.PlayerInput)
                return Measure(next, CpuStateEvaluator.Evaluate(next, _context) + bonus, replayNode.History);
        }

        _nodes++;
        double value = Preview(replayNode.State, sample, strata, out _, out var previewed,
            replayNode);
        var finalParticipant = _context.FindParticipant(replayNode.State);
        value += CpuStateEvaluator.UnknownDrawValue(
            replayNode.Unknown.Count, finalParticipant?.Energy ?? 0, _context);
        return Measure(previewed, value + bonus, replayNode.History) with { Guard = replayNode.Guard };
    }

    /// <summary>計画の 1 手を、今の状態へ当てはめて進める（カードは個体の ID で手札から探す）。進められなければ元の状態を返す。</summary>
    private BattleState ApplyStep(BattleState state, CpuPlannedStep step, CpuSearchRng rng)
    {
        var participant = _context.FindParticipant(state);
        if (participant is null) return state;
        BattleState next = state;

        if (step.Kind == CpuPlannedStepKind.Card)
        {
            int handIndex = -1;
            for (int i = 0; i < participant.Hand.Length; i++)
            {
                if (participant.Hand[i].InstanceId == step.CardInstanceId)
                {
                    handIndex = i;
                    break;
                }
            }
            if (handIndex < 0) return state;
            next = ApplyAction(state, new CandidateAction(
                CpuPlannedStepKind.Card, handIndex, step.CardInstanceId, step.CardDefinitionId,
                step.TargetEnemyIndex, step.TargetAllyIndex, null), rng);
        }
        else if (step.Input is { } input)
        {
            next = ApplyAction(state, new CandidateAction(step.Kind, -1, step.CardInstanceId,
                step.CardDefinitionId, step.TargetEnemyIndex, step.TargetAllyIndex, null, input), rng);
        }
        else if (step.Kind == CpuPlannedStepKind.Skill)
        {
            next = ApplyAction(state, new CandidateAction(
                CpuPlannedStepKind.Skill, -1, string.Empty, string.Empty, null, null, step.SkillId), rng);
        }

        return _isEnemy ? next : ResolveStepChoices(next, step.ChoiceSelections, rng);
    }

    private BattleState ResolveStepChoices(
        BattleState next, ImmutableArray<ImmutableArray<string>> selections, CpuSearchRng rng)
    {
        int choiceIndex = 0;
        for (int guard = 0; guard < 6; guard++)
        {
            var current = _context.FindParticipant(next);
            if (current?.PendingCardPlay is not { } pending) break;
            ImmutableArray<string> selection = default;
            if (choiceIndex < selections.Length)
            {
                var planned = selections[choiceIndex];
                if (IsValidSelection(pending, planned))
                    selection = planned;
            }
            choiceIndex++;
            if (selection.IsDefault)
            {
                var options = BuildChoiceOptions(
                    current, pending, ImmutableHashSet<string>.Empty, _context, maxOptions: 1);
                if (options.Count == 0) break;
                selection = options[0];
            }
            next = BattleEngine.ResolveCardChoice(next, _participantId, selection, rng, _catalog).Item1;
        }
        return next;
    }

    internal static bool IsValidSelection(PendingCardPlay pending, ImmutableArray<string> selection)
    {
        if (selection.IsDefault || selection.Length != pending.Choice.Count) return false;
        foreach (string id in selection)
        {
            if (!pending.Choice.CandidateInstanceIds.Contains(id)) return false;
        }
        return selection.Distinct(StringComparer.Ordinal).Count() == selection.Length;
    }

    // ------------------------------------------------------------------
    // 山札の順番を使わないための下ごしらえ
    // ------------------------------------------------------------------

    /// <summary>
    /// 全員（味方・敵）の山札を「カード個体の ID 順に並べてから、探索用の乱数で混ぜた順」に置き換える。
    /// 本当の順番がどうであっても同じ並びになるので、探索は本当の順番を知りようがない。
    /// </summary>
    private static BattleState Canonicalize(BattleState state, CpuSearchRng rng)
    {
        var result = state;
        if (state.Participants.IsDefaultOrEmpty)
        {
            result = result with { DrawPile = Shuffled(result.DrawPile, rng) };
        }
        else
        {
            foreach (var participant in state.Participants)
            {
                if (participant.DrawPile.IsDefaultOrEmpty || participant.DrawPile.Length < 2) continue;
                result = BattleParticipantAccess.Replace(
                    result, participant with { DrawPile = Shuffled(participant.DrawPile, rng) });
            }
        }
        if (!result.EnemyParticipants.IsDefaultOrEmpty)
        {
            var enemies = result.EnemyParticipants;
            for (int i = 0; i < enemies.Length; i++)
            {
                if (enemies[i].DrawPile.IsDefaultOrEmpty || enemies[i].DrawPile.Length < 2) continue;
                enemies = enemies.SetItem(
                    i, enemies[i] with { DrawPile = Shuffled(enemies[i].DrawPile, rng) });
            }
            result = result with { EnemyParticipants = enemies };
        }
        return result;
    }

    private static ImmutableArray<BattleCardInstance> Shuffled(
        ImmutableArray<BattleCardInstance> pile, CpuSearchRng rng)
    {
        if (pile.IsDefaultOrEmpty || pile.Length < 2) return pile;
        var cards = pile.ToArray();
        Array.Sort(cards, (left, right) => string.CompareOrdinal(left.InstanceId, right.InstanceId));
        for (int i = cards.Length - 1; i > 0; i--)
        {
            int j = rng.NextInt(0, i + 1);
            (cards[i], cards[j]) = (cards[j], cards[i]);
        }
        return ImmutableArray.Create(cards);
    }

    // ------------------------------------------------------------------
    // 候補の手
    // ------------------------------------------------------------------

    private readonly record struct CardCandidate(
        int HandIndex,
        BattleCardInstance Card,
        CardDefinition Definition,
        int PayableCost,
        int ContinuationTier,
        int Priority);

    /// <summary>使えるカードを、貪欲法が選ぶ順（コンボが続く → 安い → ユニットの優先度 → 手札の左）に並べる。</summary>
    private List<CardCandidate> PlayableCards(Node node, BattleState projected, CombatActor actor)
    {
        var cards = new List<CardCandidate>();
        for (int handIndex = 0; handIndex < projected.Hand.Length; handIndex++)
        {
            var card = projected.Hand[handIndex];
            if (node.Unknown.Contains(card.InstanceId)) continue;
            if (!_catalog.TryGetCard(card.CardDefinitionId, out var definition)) continue;
            int usesPerTurn = definition.EffectiveUsesPerTurn(card.IsUpgraded);
            if (CardUsageTracker.HasReachedLimit(projected, definition.Id, usesPerTurn)) continue;
            if (BattleCardCostCalculator.GetPlayRestrictionReason(projected, actor, definition, card.InstanceId) is not null)
                continue;
            if (definition.ComboGaugeCost < 0 || projected.ComboGauge < definition.ComboGaugeCost)
                continue;
            var cost = BattleCardCostCalculator.EvaluateForHand(projected, card, definition, actor);
            if (cost.PayableCost is not { } payable || projected.Energy < payable) continue;
            int tier = cost.ComboContinues ? (cost.ComboReductionEligible ? 0 : 1) : 2;
            cards.Add(new CardCandidate(
                handIndex, card, definition, payable, tier,
                _priorities.GetValueOrDefault(definition.Id, 0)));
        }
        if (cards.Count < 2) return cards;
        cards.Sort((left, right) =>
        {
            int result = left.ContinuationTier.CompareTo(right.ContinuationTier);
            if (result != 0) return result;
            result = left.PayableCost.CompareTo(right.PayableCost);
            if (result != 0) return result;
            result = right.Priority.CompareTo(left.Priority);
            if (result != 0) return result;
            return left.HandIndex.CompareTo(right.HandIndex);
        });

        // 同名でもデッキ由来とバックパック由来では戦闘後の扱いが異なる（サモンの生存・喪失など）。
        var signatures = new HashSet<(string, bool)>();
        int kept = 0;
        for (int i = 0; i < cards.Count; i++)
        {
            var candidate = cards[i];
            if (signatures.Add((CardSignature(candidate.Card), candidate.Card.Consumable)))
                cards[kept++] = candidate;
        }
        cards.RemoveRange(kept, cards.Count - kept);
        return cards;
    }

    private static string CardSignature(BattleCardInstance card)
    {
        if (card.KeigyoUses == 0 && !card.IntrinsicExhaust && card.CostOverride is null && card.EffectiveCostModifiers.IsEmpty && card.EffectiveAugments.IsEmpty)
            return card.IsUpgraded ? card.CardDefinitionId + "+" : card.CardDefinitionId;
        var builder = new System.Text.StringBuilder(card.CardDefinitionId);
        if (card.KeigyoUses > 0) builder.Append("|keigyo:").Append(card.KeigyoUses);
        if (card.IntrinsicExhaust) builder.Append("|exhaust");
        builder.Append(card.IsUpgraded ? '+' : '-').Append(card.CostOverride).Append('|');
        foreach (var modifier in card.EffectiveCostModifiers)
            builder.Append(modifier.Amount).Append('@').Append((int)modifier.Duration).Append(',');
        builder.Append('|');
        foreach (var augment in card.EffectiveAugments)
            builder.Append(augment.Kind).Append(':').Append(augment.KeywordId).Append(':')
                .Append(augment.Count).Append(':').Append(augment.Effect?.Action).Append(':')
                .Append(augment.Effect?.Amount).Append(',');
        return builder.ToString();
    }

    // 薬は強化込みの定義・調合印ごとに代表を選び、次の手で残りを改めて列挙する。
    private void AddBackpackActions(BattleParticipantState owner, BattleState projected, CombatActor actor, int actorIndex,
        List<CandidateAction> actions, bool safe)
    {
        var seen = new HashSet<(string Definition, bool Brewed)>();
        IEnumerable<PackItem> items = _alchemy?.CanPrepare(owner) == true
            ? _alchemy.BySpace(projected.Backpack) : projected.Backpack.Items;
        foreach (var item in items)
        {
            if (BattleEngine.BackpackRestriction(projected, actor, item, _catalog) != null) continue;
            if (safe && !item.Brewed && !_context.Boss)
            {
                if (_counts != null) _counts.SafeSkipped++;
                continue;
            }
            var input = CpuBackpackInput.Of(owner, item);
            if (item.Card != null)
            {
                // 対象と支払いは、この後の通常の手札探索で決める。
                actions.Add(new CandidateAction(CpuPlannedStepKind.Backpack, -1,
                    $"pack:{_participantId}:{item.Id}", item.DefinitionId, null, null, null, input));
                continue;
            }
            if (!seen.Add((item.DefinitionId, item.Brewed))
                || !_catalog.TryGetPotion(item.DefinitionId, out var potion)) continue;
            var single = potion.Effects.Where(e => e.Scope == EffectScope.Single).ToArray();
            IEnumerable<int?> enemies = _enemySummon ? [CardTargetRules.LivingEnemyIndex(projected, null)]
                : single.Any(e => e.Side == EffectSide.Enemy || e.Action == "attack")
                ? Enumerable.Range(0, projected.Enemies.Length).Where(i => projected.Enemies[i].IsAlive)
                    .Select(i => (int?)i) : [null];
            IEnumerable<int?> allies = single.Any(e => e.Side == EffectSide.Ally && e.Action != "attack")
                ? AllyTargets(projected, actorIndex) : [null];
            foreach (var enemy in enemies)
            foreach (var ally in allies)
            {
                // 空きを作るためだけに持込の回復・防御を使わない。
                if (!item.Brewed && _context.Boss
                    && (potion.Effects.All(e => e.Action == "heal") && ally is int target
                        && projected.Allies[target].CurrentHp >= projected.Allies[target].MaxHp
                        || safe && potion.Effects.All(e => e.Action == "block"))) continue;
                actions.Add(new CandidateAction(CpuPlannedStepKind.Backpack, -1,
                    $"pack:{_participantId}:{item.Id}", item.DefinitionId, enemy, ally, null, input));
            }
        }
    }

    /// <summary>
    /// 使える手（戦技・奥義・カード）を、貪欲法が選ぶ順に並べる。単体を狙うカードは、対象の候補の
    /// fromTarget 番目から toTarget 番目の手前までを作る（対象を選ばない手は fromTarget が 0 の時だけ）。
    /// </summary>
    /// <param name="moreTargets">toTarget 番目より後ろにも、対象の候補がある。</param>
    private List<CandidateAction> EnumerateAllyActions(
        Node node, int fromTarget, int toTarget, out bool moreTargets, bool includeItems = true, bool cardsFirst = false)
    {
        moreTargets = false;
        var result = new List<CandidateAction>();
        var state = node.State;
        if (state.Phase != BattlePhase.PlayerInput
            || state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || !BattleParticipantAccess.TryGet(state, _participantId, out var participant))
            return result;
        int actorIndex = -1;
        for (int i = 0; i < state.Allies.Length; i++)
        {
            if (state.Allies[i].InstanceId == participant.ActorInstanceId)
            {
                actorIndex = i;
                break;
            }
        }
        if (actorIndex < 0 || !state.Allies[actorIndex].IsAlive) return result;
        var actor = state.Allies[actorIndex];
        var projected = BattleParticipantAccess.ProjectToRoot(state, _participantId);

        // 戦技・奥義（貪欲法と同じ順: 戦技 → 奥義 → ほか）。
        if (fromTarget == 0)
        {
            int tactical = 0, preferred = 0;
            foreach (var skill in CpuCardPlayPolicy.UsableSkills(projected, participant.CharacterId, actor, _catalog))
            {
                // 同じ優先度では定義順を維持する。
                int index = result.Count;
                if (skill.Id == "tactical") index = tactical++;
                if (skill.Id == "ultimate") index = preferred;
                if (skill.Id is "tactical" or "ultimate") preferred++;
                result.Insert(index, new CandidateAction(
                    CpuPlannedStepKind.Skill, -1, string.Empty, string.Empty, null, null, skill.Id));
            }
        }

        // 戦技を使い始めた枝では、もう札や品を挟まない。同じ手順のカード先行の枝で比較する。
        if (!_cardsAllowed || (_guardFinish && node.Step?.Kind == CpuPlannedStepKind.Skill)) return result;
        foreach (var candidate in PlayableCards(node, projected, actor))
        {
            var effects = EffectsOf(candidate.Definition, candidate.Card.IsUpgraded);
            var selection = SelectionOf(effects);
            bool selectsAlly = false;
            foreach (var effect in effects)
            {
                if (effect.Scope == EffectScope.Single && effect.Action != "attack" && effect.Side == EffectSide.Ally)
                    selectsAlly = true;
            }

            List<int?> enemyTargets;
            if (_enemySummon)
            {
                // 確定時と同じ既定対象。個別の aim は効果処理が解決する。
                if (fromTarget > 0) continue;
                enemyTargets = [CardTargetRules.LivingEnemyIndex(projected, null)];
            }
            else if (selection != EnemySelection.None)
            {
                // 単体アタックの対象は、この計画の最初の 1 枚で決める。続きのアタックで別の敵を選んでも、予約済みの分ごと
                // 動くだけで「最初からその敵を狙う」計画と同じになるので、枝を増やさない。
                var all = selection == EnemySelection.Attack
                    && node.AttackTargetChosen
                    && CpuCardPlayPolicy.CurrentLivingTarget(projected) is { } chosen
                        ? new List<int?> { chosen }
                        : DistinctEnemyTargets(node, projected, actor, effects);
                if (all.Count > toTarget) moreTargets = true;
                if (fromTarget >= all.Count) continue;
                enemyTargets = fromTarget == 0 && all.Count <= toTarget
                    ? all : all.GetRange(fromTarget, Math.Min(toTarget, all.Count) - fromTarget);
            }
            else
            {
                // 敵を選ばないカードは対象を渡さない（渡すと、予約済みの単体アタックがその敵へ動く）。
                if (fromTarget > 0) continue;
                enemyTargets = new List<int?> { null };
            }
            var allyTargets = selectsAlly
                ? AllyTargets(projected, actorIndex)
                : new List<int?> { actorIndex };

            int added = 0;
            foreach (var enemyTarget in enemyTargets)
            {
                foreach (var allyTarget in allyTargets)
                {
                    if (added >= 12) break;
                    result.Add(new CandidateAction(
                        CpuPlannedStepKind.Card,
                        candidate.HandIndex,
                        candidate.Card.InstanceId,
                        candidate.Definition.Id,
                        enemyTarget,
                        allyTarget,
                        null));
                    added++;
                }
            }
        }
        // 停滞中は技で空きを作る意味がない。同点なら札を先にし、有利な技先行は比較に残す。
        if (result.Count > 1 && result[0].Kind == CpuPlannedStepKind.Skill
            && actor.GetStatus(BattleStatusIds.Stagnation) > 0)
            result = result.OrderBy(a => a.Kind == CpuPlannedStepKind.Skill).ToList();
        // 使用は対象拡幅と独立に一度だけ。無傷時の扱いは個体ごとに判定する。
        if (!includeItems) return result;
        node.DeferredItems = cardsFirst && result.Count != 0 && !participant.Backpack.Items.IsEmpty;
        if (node.DeferredItems) return result;
        if (!participant.Backpack.Items.IsEmpty)
            AddBackpackActions(participant, projected, actor, actorIndex, result, node.AllyLoss == default);
        return result;
    }

    /// <summary>
    /// 単体を狙うカードの対象の候補（生きている敵）を、良さそうな順に並べる。
    /// 対象を選び直すと、自分の予約済みの単体アタックも付いてくる（手動と同じ）ので、順番は
    /// 「その相手を選んだら、予約済みの分とこのカードを合わせてどうなるか」で決める（ほかの攻撃は、このノードの先読みの結果に入っている）:
    ///   アタック: 合わせて倒し切れる相手（削れる HP の多い順 = 無駄が少ない）→ まだ残る相手（残り HP の少ない順）
    ///     → ほかの攻撃だけでもう倒れる相手
    ///   アタック以外（弱体など）: 予約済みの単体アタックがあれば今の対象（動かさない）→ 残る相手（残り HP の多い順 = 長く効く）
    ///     → もう倒れる相手
    /// </summary>
    private static List<int?> DistinctEnemyTargets(
        Node node, BattleState projected, CombatActor actor, IReadOnlyList<CardEffect> effects)
    {
        if (projected.Enemies.Length == 1) return [FirstLivingIndex(projected.Enemies)];
        var singleAttacks = new List<CardEffect>();
        foreach (var effect in effects)
        {
            if (effect.Action == "attack" && effect.Scope == EffectScope.Single)
                singleAttacks.Add(effect);
        }
        bool attacks = singleAttacks.Count > 0;
        bool hasQueued = !actor.AttackSingle.Hits.IsEmpty;
        int? current = hasQueued ? CpuCardPlayPolicy.CurrentLivingTarget(projected) : null;
        var queuedAndThis = singleAttacks;
        if (attacks && hasQueued)
        {
            queuedAndThis = actor.AttackSingle.HitAmounts
                .Select(amount => new CardEffect("attack", EffectScope.Single, EffectSide.Enemy, amount))
                .Concat(singleAttacks)
                .ToList();
        }

        // Order は小さいほど先。
        var living = new List<(int Index, int Group, int Order, int Slot)>();
        for (int index = 0; index < projected.Enemies.Length; index++)
        {
            var enemy = projected.Enemies[index];
            if (!enemy.IsAlive) continue;
            bool isCurrent = index == current;
            int hpLeft = HpAfterQueuedAttacks(node, enemy);
            if (!attacks)
            {
                living.Add((index, isCurrent ? 0 : hpLeft > 0 ? 1 : 2, -hpLeft, enemy.SlotIndex));
                continue;
            }
            if (hpLeft <= 0)
            {
                // 今の対象なら、自分の予約分で倒れる相手（このまま狙えば倒せる）。それ以外は、狙わなくても倒れる相手。
                living.Add((index, isCurrent ? 0 : 2, isCurrent ? -enemy.CurrentHp : 0, enemy.SlotIndex));
                continue;
            }
            var after = CpuCardPlayPolicy.AfterSingleAttacks(
                actor,
                // 今の対象のブロックは、予約分がもう削っている前提で数えない。
                isCurrent
                    ? enemy with { CurrentHp = hpLeft, Block = BlockPool.Empty }
                    : enemy with { CurrentHp = hpLeft },
                isCurrent ? singleAttacks : queuedAndThis);
            living.Add(after.IsAlive
                ? (index, 1, after.CurrentHp, enemy.SlotIndex)
                : (index, 0, isCurrent ? -enemy.CurrentHp : -hpLeft, enemy.SlotIndex));
        }
        living.Sort((left, right) =>
        {
            int result = left.Group.CompareTo(right.Group);
            if (result != 0) return result;
            result = left.Order.CompareTo(right.Order);
            if (result != 0) return result;
            // 同じなら、今の対象のまま動かさない。
            result = (right.Index == current).CompareTo(left.Index == current);
            if (result != 0) return result;
            result = left.Slot.CompareTo(right.Slot);
            return result != 0 ? result : left.Index.CompareTo(right.Index);
        });

        // 予告・帯電のほか、位置だけでも残光の再選択や場の効果が変わる。別個体はまとめない。
        var result2 = new List<int?>(Math.Min(living.Count, MaxEnemyTargets));
        foreach (var (index, _, _, _) in living)
        {
            result2.Add(index);
            if (result2.Count >= MaxEnemyTargets) break;
        }
        if (result2.Count == 0)
            result2.Add(FirstLivingIndex(projected.Enemies));
        return result2;
    }

    /// <summary>今までに予約した攻撃を解決した後の、その敵の残り HP（先読みの結果。倒れていれば 0）。</summary>
    private static int HpAfterQueuedAttacks(Node node, CombatActor enemy)
    {
        if (node.PreviewedOpponents.IsDefault) return enemy.CurrentHp;
        foreach (var previewed in node.PreviewedOpponents)
        {
            if (previewed.InstanceId == enemy.InstanceId)
                return previewed.IsAlive ? previewed.CurrentHp : 0;
        }
        return 0;
    }

    /// <summary>味方 1 体を選ぶ効果 1 つの、対象の候補の上限。</summary>
    private const int MaxAllyTargets = 5;

    /// <summary>
    /// 味方 1 体を選ぶ効果（回復・ブロック・バフ）の対象の候補（生きている味方。最大 <see cref="MaxAllyTargets"/> 体）。
    /// 自分 → いちばん前の枠の味方（敵の単体攻撃が当たる相手）→ 残りは助けが要る順（減っている HP の割合 × 重み。
    /// 主人公 1・召喚ユニットは <see cref="CpuEvaluationWeights.SummonWeight"/>。同じなら主人公 → 前の枠）。
    /// 探索はこの候補それぞれを実際に進めて比べるので、ここで決めるのは「誰を候補に入れるか」と、同点の時の順だけ。
    /// 枠の順に取ると、人数が多い時（主人公 4 人 + 召喚 4 体）に、後ろの枠の倒れそうな味方が候補から漏れる。
    /// </summary>
    private List<int?> AllyTargets(BattleState projected, int actorIndex)
    {
        var result = new List<int?> { actorIndex };
        var others = new List<(int Index, double Need, bool Hero, int Slot)>();
        int frontIndex = -1;
        int frontSlot = int.MaxValue;
        for (int index = 0; index < projected.Allies.Length; index++)
        {
            var ally = projected.Allies[index];
            if (!ally.IsAlive) continue;
            if (ally.SlotIndex < frontSlot)
            {
                frontSlot = ally.SlotIndex;
                frontIndex = index;
            }
            if (index == actorIndex) continue;
            bool hero = BattleCpuPlanningCoordinator.IsHeroActor(ally);
            double missing = 1.0 - Math.Clamp(ally.CurrentHp / (double)Math.Max(1, ally.MaxHp), 0.0, 1.0);
            others.Add((index, (hero ? 1.0 : _context.Weights.SummonWeight) * missing, hero, ally.SlotIndex));
        }
        if (frontIndex >= 0 && frontIndex != actorIndex)
            result.Add(frontIndex);
        others.Sort((left, right) =>
        {
            int order = right.Need.CompareTo(left.Need);
            if (order != 0) return order;
            order = right.Hero.CompareTo(left.Hero);
            return order != 0 ? order : left.Slot.CompareTo(right.Slot);
        });
        foreach (var other in others)
        {
            if (result.Count >= MaxAllyTargets) break;
            if (other.Index != frontIndex)
                result.Add(other.Index);
        }
        return result;
    }

    private static int? FirstLivingIndex(ImmutableArray<CombatActor> actors)
    {
        for (int i = 0; i < actors.Length; i++)
        {
            if (actors[i].IsAlive) return i;
        }
        return null;
    }

    private List<CandidateAction> EnumerateEnemyActions(Node node)
    {
        var result = new List<CandidateAction>();
        var state = node.State;
        if (state.Phase != BattlePhase.PlayerInput
            || state.Outcome != RoguelikeCardGame.Core.Battle.State.BattleOutcome.Pending
            || !EnemyCardPlanner.TryGetParticipant(state, _actorId, out var participant))
            return result;
        var actor = state.Enemies.FirstOrDefault(candidate =>
            candidate.IsAlive && candidate.InstanceId == _actorId);
        if (actor is null) return result;
        var projected = BattleParticipantAccess.ProjectDetachedToRoot(state, participant);
        foreach (var candidate in PlayableCards(node, projected, actor))
        {
            result.Add(new CandidateAction(
                CpuPlannedStepKind.Card,
                candidate.HandIndex,
                candidate.Card.InstanceId,
                candidate.Definition.Id,
                null,
                null,
                null));
        }
        return result;
    }

    // ------------------------------------------------------------------
    // 選択待ちへの答えの候補
    // ------------------------------------------------------------------

    /// <summary>
    /// 選択待ちへの答えの候補を、良さそうな順に最大 maxOptions 個作る。先頭から機械的に選ばず、
    /// 捨てる・除外するなら価値の低いカード（カースが先）、回収・刻印・強化・コスト軽減なら価値の高いカードを選ぶ。
    /// 探索はこの候補それぞれを実際に進めて比べる。
    /// </summary>
    private static List<ImmutableArray<string>> BuildChoiceOptions(
        BattleParticipantState participant,
        PendingCardPlay pending,
        ImmutableHashSet<string> unknown,
        CpuEvaluationContext context,
        int maxOptions)
    {
        var options = new List<ImmutableArray<string>>();
        int count = pending.Choice.Count;
        var candidateIds = pending.Choice.CandidateInstanceIds;
        if (count < 0 || candidateIds.IsDefault || candidateIds.Length < count)
            return options;
        if (count == 0)
        {
            options.Add(ImmutableArray<string>.Empty);
            return options;
        }

        bool preferLow = pending.Choice.Action is "discard" or "exhaustCard";
        var ranked = new List<(string Id, double Score, string Signature)>(candidateIds.Length);
        foreach (string id in candidateIds)
        {
            var card = FindCard(participant, id);
            double worth = card is null ? 0 : context.WorthOf(card);
            double score = preferLow ? -worth : worth;
            if (card is not null && pending.Choice.Action == "upgrade"
                && context.Catalog.TryGetCard(card.CardDefinitionId, out _))
            {
                double upgraded = context.WorthOf(card with { IsUpgraded = true });
                score = upgraded - worth;
            }
            // まだ中身を知らないカードは、選ぶ理由が無いので後ろへ回す。
            if (unknown.Contains(id)) score -= 1000;
            ranked.Add((id, score, card is null ? id : CardSignature(card)));
        }
        var ordered = ranked
            .Select((entry, index) => (entry, index))
            .OrderByDescending(item => item.entry.Score)
            .ThenBy(item => item.index)
            .Select(item => item.entry)
            .ToList();

        var first = ordered.Take(count).Select(entry => entry.Id).ToImmutableArray();
        options.Add(first);
        if (maxOptions <= 1) return options;

        // 2 つ目以降: 最後の 1 枚を、次に良い（中身の違う）カードへ入れ替えた物。
        var usedSignatures = new HashSet<string>(StringComparer.Ordinal) { ordered[count - 1].Signature };
        for (int next = count; next < ordered.Count && options.Count < maxOptions; next++)
        {
            if (!usedSignatures.Add(ordered[next].Signature)) continue;
            var option = ordered.Take(count - 1).Select(entry => entry.Id)
                .Append(ordered[next].Id)
                .ToImmutableArray();
            options.Add(option);
        }
        return options;
    }

    private static BattleCardInstance? FindCard(BattleParticipantState participant, string instanceId)
    {
        foreach (var pile in new[]
                 {
                     participant.Hand, participant.DiscardPile, participant.ExhaustPile, participant.DrawPile,
                 })
        {
            if (pile.IsDefaultOrEmpty) continue;
            foreach (var card in pile)
            {
                if (card.InstanceId == instanceId) return card;
            }
        }
        return null;
    }
}
