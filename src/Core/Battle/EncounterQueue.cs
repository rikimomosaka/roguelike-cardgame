using System.Collections.Generic;
using System.Collections.Immutable;
using System.Linq;
using RoguelikeCardGame.Core.Battle.Definitions;
using RoguelikeCardGame.Core.Data;
using RoguelikeCardGame.Core.Random;
using RoguelikeCardGame.Core.Run;

namespace RoguelikeCardGame.Core.Battle;

/// <summary>
/// プール単位の encounter 非重複キュー。Run 開始時にシャッフルして格納し、
/// Draw で先頭を取りつつ末尾に push することで「一巡するまで同じ encounter が再出現しない」。
/// </summary>
public static class EncounterQueue
{
    public static ImmutableArray<string> Initialize(EncounterPool pool, DataCatalog data, IRng rng,
        FirstActPattern? pattern = null, bool city = false)
    {
        pattern ??= FirstActPattern.Default;
        var ids = data.Encounters.Values.Where(e => e.Pool == pool && e.InRotation(pattern)
            && (pool.Act != 2 || (e.FieldId != null) == city)).Select(e => e.Id).ToList();
        // Fisher-Yates
        for (int i = ids.Count - 1; i > 0; i--)
        {
            int j = rng.NextInt(0, i + 1);
            (ids[i], ids[j]) = (ids[j], ids[i]);
        }
        return ids.ToImmutableArray();
    }

    public static (string encounterId, ImmutableArray<string> newQueue) Draw(ImmutableArray<string> queue)
    {
        if (queue.IsEmpty) throw new System.InvalidOperationException("encounter queue is empty");
        var head = queue[0];
        var rest = queue.RemoveAt(0).Add(head);
        return (head, rest);
    }
}
