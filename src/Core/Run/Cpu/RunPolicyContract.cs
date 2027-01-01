using System.Collections.Immutable;

namespace RoguelikeCardGame.Core.Run.Cpu;

/// <summary>
/// ラン判断（ランCPU）と歩き手（シミュレーション基盤）の共通契約。
/// 2027-01-01 の監査2件（docs/agent-log/2027-01-01-*-balance-audit-result.md）で
/// 合意した形。判断は状態を変えず、見えている情報だけから合法な手を1つ選ぶ。
/// 候補（合法手）は歩き手が作り、適用も歩き手が既存の入口で行う。
/// </summary>
public interface IRunPolicy
{
    /// <summary>方針の名前と版。記録（manifest / decisions）に残す。</summary>
    string Id { get; }

    RunDecision Choose(
        VisibleRun view,
        DecisionPoint point,
        IReadOnlyList<LegalMove> options,
        IChoiceRandom policyRandom);
}

/// <summary>判断用の乱数。本番の乱数（敵・報酬の抽選）とは分離する。</summary>
public interface IChoiceRandom
{
    int NextInt(int exclusiveMax);
    double NextDouble();
}

/// <summary>選んだ手と理由、全候補の見込み（後からの答え合わせに使う）。</summary>
public sealed record RunDecision(
    string MoveId,
    string ReasonCode,
    ImmutableArray<MoveForecast> Forecasts);

/// <summary>候補ごとの見込み。点はアタック換算にそろえる。</summary>
public sealed record MoveForecast(
    string MoveId,
    double DeckWork,
    double HpChange,
    int GoldChange,
    double ClearThisAct,
    double ClearNextAct,
    double Uncertainty);

/// <summary>
/// 決定の場面。Kind は安定した文字列（例: "route", "act-start-relic",
/// "card-reward", "reward-item", "rest", "merchant", "event", "event-cards",
/// "storage"）。Sequence はラン内の通し番号。
/// </summary>
public sealed record DecisionPoint(
    string Kind,
    int Sequence,
    int Act,
    string? NodeId);

/// <summary>
/// 今できる合法な手。歩き手が作り、判断は Id を1つ返す。
/// Kind は安定した文字列（例: "take-card", "skip", "buy-card", "remove-card",
/// "heal", "upgrade", "leave", "route", "event-choice"）。
/// </summary>
public sealed record LegalMove(
    string Id,
    string Kind,
    string Label,
    string? CardId = null,
    string? CardInstanceKey = null,
    string? ItemId = null,
    int? Price = null);

/// <summary>デッキ内の札1枚（同名でも個体を区別できる計測用キー付き）。</summary>
public sealed record VisibleCard(
    string InstanceKey,
    string CardId,
    bool Upgraded);

/// <summary>
/// プレイヤーに見えている情報だけの写し。種・遭遇の列・未公開の「？」・
/// 未提示の報酬や店の中身は含めない。MapSummary は見えている地図の要約
/// （歩き手が決めた安定した文字列形式。形式は報告書に明記すること）。
/// </summary>
public sealed record VisibleRun(
    string CharacterId,
    int Act,
    int Row,
    int Hp,
    int MaxHp,
    int Gold,
    ImmutableArray<VisibleCard> Deck,
    ImmutableArray<string> RelicIds,
    ImmutableArray<string> ItemIds,
    string MapSummary);
