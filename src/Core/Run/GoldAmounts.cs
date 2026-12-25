using System;
using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Run;

internal static class GoldAmounts
{
    private const int Unit = 10;

    public static int Round(long gold) => checked((int)((gold + Unit / 2) / Unit * Unit));

    // 旧縮尺と同じ数の候補から等確率で引く。
    public static int RollReward(int min, int max, IRng rng)
    {
        int steps = (max - min) / Unit;
        return Round(min + (steps > 0 ? rng.NextInt(0, steps + 1) * Unit : 0));
    }

    // 補正済み価格の±20%以内にある10G刻みの値から、両端を含めて選ぶ。
    public static int RollPrice(int basis, IRng rng)
    {
        int low = Math.Max(1, (int)Math.Ceiling(basis * 0.8m / Unit));
        int high = (int)(basis * 1.2m / Unit);
        return high <= low ? low * Unit : rng.NextInt(low, high + 1) * Unit;
    }

    // 割合支払いは従来どおり切り上げ。HPの計算とは分ける。
    public static int PercentPayment(int balance, int percent) =>
        (int)Math.Ceiling((decimal)balance * percent / (100 * Unit)) * Unit;
}
