using RoguelikeCardGame.Core.Random;

namespace RoguelikeCardGame.Core.Battle.Engine;

/// <summary>
/// CPU の探索の中だけで使う乱数（SplitMix64）。本番の乱数とは別の物で、種は「CPU から見えている物」だけから作る
/// （<see cref="CpuStateFingerprint"/>）。だから探索は本番の乱数の続きを知らず、ランダムな効果の結果を先に見られない。
/// 使った回数を数えて、「この計画はランダムな効果に頼ったか」を探索が知れるようにしている。
///
/// 標本（stratum / strata）を渡すと、最初の「結果が分かれる乱数」だけを標本どうしで均等にずらす（層別）。
/// 例えば 4 標本で 50% の効果なら、必ず 2 回当たり 2 回外れる。少ない標本でも、ランダムな効果の点が期待値に近くなる。
/// 2 回目以降の乱数は、標本ごとに別々の列になる。
/// </summary>
internal sealed class CpuSearchRng : IRng
{
    private ulong _state;
    private readonly int _stratum;
    private readonly int _strata;
    private bool _firstDrawn;
    private readonly int[]? _firstChoices;

    public CpuSearchRng(ulong seed, int stratum = 0, int strata = 1, int[]? firstChoices = null)
    {
        _state = seed;
        _firstChoices = firstChoices;
        _strata = System.Math.Max(1, strata);
        _stratum = System.Math.Clamp(stratum, 0, _strata - 1);
    }

    /// <summary>結果が分かれる乱数を引いた回数（候補が 1 つしか無い時の呼び出しは数えない）。</summary>
    public long Consumed { get; private set; }

    private ulong Next()
    {
        ulong z = _state += 0x9E3779B97F4A7C15UL;
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
        return z ^ (z >> 31);
    }

    /// <summary>[0, 1) の一様な値。最初の 1 回だけ、標本の番号に応じてずらす。</summary>
    private double NextUnit()
    {
        double unit = (Next() >> 11) * (1.0 / (1UL << 53));
        if (_firstDrawn) return unit;
        _firstDrawn = true;
        if (_strata <= 1) return unit;
        unit += (double)_stratum / _strata;
        if (unit >= 1.0) unit -= 1.0;
        // 2 回目以降は、標本ごとに別の列にする。
        _state = Mix(_state, (ulong)_stratum + 0x51ED27UL);
        return unit;
    }

    public int NextInt(int minInclusive, int maxExclusive)
    {
        if (maxExclusive <= minInclusive) return minInclusive;
        long range = (long)maxExclusive - minInclusive;
        if (range <= 1) return minInclusive;
        Consumed++;
        // 最初の確率手を全列挙する場合も、実際の効果適用と同じ順に乱数を進める。
        long offset = (long)(NextUnit() * range);
        if (_firstChoices != null && Consumed <= _firstChoices.Length)
            offset = _firstChoices[Consumed - 1];
        if (offset >= range) offset = range - 1;
        return (int)(minInclusive + offset);
    }

    public double NextDouble()
    {
        Consumed++;
        return NextUnit();
    }

    /// <summary>種を混ぜて別の種を作る（同じ状態から、標本ごと・ノードごとに別の乱数列を出すため）。</summary>
    public static ulong Mix(ulong seed, ulong salt)
    {
        ulong z = seed ^ (salt + 0x9E3779B97F4A7C15UL + (seed << 6) + (seed >> 2));
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
        return z ^ (z >> 31);
    }
}
