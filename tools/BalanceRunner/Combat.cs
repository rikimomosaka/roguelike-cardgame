using RoguelikeCardGame.Core;
using System.Diagnostics;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Battle.Engine;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.State;
using RoguelikeCardGame.Core.Potions;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;
using BattleOutcome = RoguelikeCardGame.Core.Battle.State.BattleOutcome;

namespace BalanceRunner;

internal sealed record ItemAction(int Turn, string Kind, PackItem First, PackItem? Second, PackItem[] Products);
internal sealed record BattleRow(int Order, int Act, int NodeId, string EncounterId, string[] EnemyIds,
    string Tier, int Turns, string Result, int HpBefore, int HpAfter, HpFlow Hp, bool Fell,
    List<ItemAction> Items, string[] UsedPotions, List<string> Cards, List<string> Skills,
    double AutoMs, double ElapsedMs,
    // 敵の「体数×ターン」と、そのうち計画の後に手札を残していた分（攻撃を見送る膠着を見つける手掛かり）。
    int EnemyTurns, int EnemyHeldTurns,
    List<int> SkillTurns, long AllyPlans, long EnemyPlans,
    long LookaheadAttempts, long Lookaheads, long ChangedPlans);

internal sealed partial class Walker
{
    private string? Fight()
    {
        var before = State;
        var enc = data.Encounters[State.ActiveBattle!.EncounterId];
        bool boss = enc.Pool.Tier == EncounterGroup.Boss;
        bool first = !Log.Battles.Any(b => b.Act == State.CurrentAct);
        if (first) Log.Mark("first-before", State);
        if (boss) Log.Mark("boss-before", State);

        var timer = Stopwatch.StartNew();
        var stats = new CpuSearchStatistics();
        using var measurement = CpuSearchStatistics.Collect(stats);
        var auto = new Stopwatch();
        var rng = Stream(RunRngPurpose.Battle);
        var (battle, opening) = BattleEngine.Start(State, enc.Id, rng, data);
        var hero = battle.Allies.Single(a => a.DefinitionId == "hero").InstanceId;
        var items = new List<ItemAction>();
        var cards = new List<string>();
        var skills = new List<string>();
        var skillTurns = new List<int>();
        int damage = 0, healing = 0, turns = 0, enemyTurns = 0, enemyHeldTurns = 0;
        void Observe(IEnumerable<BattleEvent> events)
        {
            foreach (var e in events.Where(e => e.TargetInstanceId == hero))
            {
                if (e.Kind is BattleEventKind.DealDamage or BattleEventKind.PoisonTick)
                    damage += e.ActualHpLoss ?? 0;
                if (e.Kind == BattleEventKind.Heal) healing += e.Amount ?? 0;
            }
        }
        Observe(opening);
        foreach (var p in battle.Participants.Where(p => p.CharacterId == data.Alchemist))
            battle = BattleParticipantAccess.Replace(battle, p with { AlchemyPool = Alchemy.DrawPool(data, data.Potions.Keys) });

        while (battle.Outcome == BattleOutcome.Pending && turns < TurnLimit)
        {
            // 敵の計画はターンの初めに済んでいる。
            foreach (var enemy in battle.EnemyParticipants)
            {
                if (!battle.Enemies.Any(e => e.InstanceId == enemy.ActorInstanceId && e.IsAlive)) continue;
                enemyTurns++;
                if (enemy.Hand.Length > 0) enemyHeldTurns++;
            }
            auto.Start();
            var next = BattleEngine.AutoPlayTurn(battle, BattleParticipantAccess.DefaultPrimaryParticipantId, rng, data);
            auto.Stop();
            if (next.State.Outcome == BattleOutcome.Pending && next.State.Turn <= battle.Turn)
                throw new NoProgressException($"Turn stalled: {enc.Id} {battle.Turn}");
            turns++;
            Observe(next.Events);
            foreach (var action in next.CpuActions.Where(a => a.ActorInstanceId == hero))
            {
                if (action.SkillId != null)
                {
                    skills.Add(action.SkillId);
                    skillTurns.Add(action.Turn);
                }
                if (action.CardDefinitionId.Length > 0) cards.Add(action.CardDefinitionId);
                if (action.BackpackInput is not { } input) continue;
                PackItem[] products = action.StateBefore is { } a && action.StateAfter is { } b
                    ? b.Backpack.Items.Where(x => !a.Backpack.Items.Any(y => y.Id == x.Id &&
                        y.DefinitionId == x.DefinitionId && y.Brewed == x.Brewed)).ToArray() : [];
                items.Add(new(action.Turn, input.Second == null ? "use" : "mix", input.First, input.Second, products));
            }
            battle = next.State;
        }

        bool capped = battle.Outcome == BattleOutcome.Pending;
        if (!capped) (State, _) = BattleEngine.Finalize(battle, State);
        timer.Stop();
        var actor = battle.Allies.Single(a => a.InstanceId == hero);
        int hpAfter = capped ? actor.CurrentHp : State.CurrentHp;
        // Heal は実回復だけ。満タンで発生しない回復を 0 と誤認しない。
        var hp = new HpFlow(damage, healing, null, Other: hpAfter - before.CurrentHp + damage - healing);
        // 未決では Finalize できない。最後の観測値を記録し、報酬・戦闘終了効果は通さない。
        if (capped) State = State with { CurrentHp = hpAfter, Backpack = battle.Backpack };
        var step = Log.Record(before, State, "battle", battle: hp);
        string result = capped ? "capped" : battle.Outcome == BattleOutcome.Victory ? "victory" : "defeat";
        Log.Battles.Add(new(step.Order, State.CurrentAct, State.CurrentNodeId, enc.Id, [.. enc.EnemyIds],
            enc.Pool.Tier.ToString(), turns, result, before.CurrentHp, hpAfter, hp, actor.CurrentHp <= 0,
            items, [.. battle.Backpack.UsedPotions], cards, skills, auto.Elapsed.TotalMilliseconds, timer.Elapsed.TotalMilliseconds,
            enemyTurns, enemyHeldTurns,
            skillTurns, stats.AllyPlans, stats.EnemyPlans, stats.LookaheadAttempts, stats.Lookaheads, stats.ChangedPlans));
        if (capped) return result;
        if (first) Log.Mark("first-after", State);
        if (boss) Log.Mark("boss-after", State);
        if (result != "victory") return result;

        Settle();
        var reward = Stream(RunRngPurpose.BattleReward);
        Change("generate-reward", boss
            ? BossRewardFlow.Resolve(State, data, reward, enc.EnemyIds)
            : PartyNodeFlow.GenerateBattleRewards(State, enc.Pool, data.RewardTables[$"act{State.CurrentAct}"],
                data, reward, enc.EnemyIds));
        return null;
    }
}
