using System;
using System.Collections.Immutable;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Battle;

public static class BattlePlaceholder
{
    public static RunState Start(RunState state, EncounterPool pool, DataCatalog data, IRng rng)
    {
        if (state.ActiveBattle is not null)
            throw new InvalidOperationException("ActiveBattle already present");
        if (state.ActiveReward is not null)
            throw new InvalidOperationException("ActiveReward already present");

        var (queueBefore, selector) = SelectQueue(state, pool);
        if (state.FieldAt(state.CurrentNodeId, arriving: true) is { } field)
        {
            int match = Array.FindIndex(queueBefore.ToArray(), id => data.Encounters[id].FieldId == field);
            if (match > 0) queueBefore = queueBefore.RemoveAt(match).Insert(0, queueBefore[match]);
            state = state with
            {
                NodeFields = state.NodeFields.SetItem(state.CurrentNodeId, field),
                RecentFields = [.. state.RecentFields.TakeLast(1), field],
            };
        }
        var (encounterId, queueAfter) = EncounterQueue.Draw(queueBefore);
        var encounter = data.Encounters[encounterId];

        var enemies = ImmutableArray.CreateBuilder<PlaceholderEnemyInstance>(encounter.EnemyIds.Count);
        foreach (var eid in encounter.EnemyIds)
        {
            var def = data.Enemies[eid];
            int hp = def.Hp;
            enemies.Add(new PlaceholderEnemyInstance(eid, hp, hp, def.InitialMoveId));
        }
        var battle = new BattlePlaceholderState(encounterId, enemies.ToImmutable(), BattleOutcome.Pending, encounter.Pool.Tier);
        var next = selector(state, queueAfter) with { ActiveBattle = battle };
        return Bestiary.BestiaryTracker.NoteEnemiesEncountered(next, encounter.EnemyIds);
    }

    /// <summary>エンカウントを指定して戦闘を始める（イベントの「戦闘開始」など。山の順番は進めない）。</summary>
    public static RunState StartEncounter(RunState state, string encounterId, DataCatalog data)
    {
        if (state.ActiveBattle is not null)
            throw new InvalidOperationException("ActiveBattle already present");
        if (state.ActiveReward is not null)
            throw new InvalidOperationException("ActiveReward already present");
        var encounter = data.Encounters[encounterId];
        var enemies = ImmutableArray.CreateBuilder<PlaceholderEnemyInstance>(encounter.EnemyIds.Count);
        foreach (var eid in encounter.EnemyIds)
        {
            var def = data.Enemies[eid];
            enemies.Add(new PlaceholderEnemyInstance(eid, def.Hp, def.Hp, def.InitialMoveId));
        }
        var battle = new BattlePlaceholderState(encounterId, enemies.ToImmutable(), BattleOutcome.Pending, encounter.Pool.Tier);
        return Bestiary.BestiaryTracker.NoteEnemiesEncountered(state with { ActiveBattle = battle }, encounter.EnemyIds);
    }

    public static RunState Win(RunState state)
    {
        if (state.ActiveBattle is null)
            throw new InvalidOperationException("No ActiveBattle to win");
        return state with
        {
            ActiveBattle = state.ActiveBattle with { Outcome = BattleOutcome.Victory }
        };
    }

    private static (ImmutableArray<string> queue, Func<RunState, ImmutableArray<string>, RunState> updater)
        SelectQueue(RunState s, EncounterPool pool) => pool.Tier switch
        {
            EncounterGroup.Early => (s.EncounterQueueEarly, (st, q) => st with { EncounterQueueEarly = q }),
            EncounterGroup.Late => (s.EncounterQueueLate, (st, q) => st with { EncounterQueueLate = q }),
            EncounterGroup.Elite => (s.EncounterQueueElite, (st, q) => st with { EncounterQueueElite = q }),
            EncounterGroup.Boss => (s.EncounterQueueBoss, (st, q) => st with { EncounterQueueBoss = q }),
            _ => throw new ArgumentOutOfRangeException(nameof(pool))
        };
}
