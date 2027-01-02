using System.Collections.Immutable;
using System.Text.Json.Serialization;
using RoguelikeCardGame.Core.Battle.Events;
using RoguelikeCardGame.Core.Battle.Statuses;

namespace RoguelikeCardGame.Core.Battle.State;

/// <summary>
/// バトル中の戦闘者状態。
/// 親 spec §3-2 参照。
/// 10.2.B で Statuses / GetStatus 追加。
/// 10.2.D で RemainingLifetimeTurns / AssociatedSummonHeldInstanceId 追加（召喚 system）。
/// 親 spec §3-2 の `AssociatedSummonHeldIndex: int?` は 10.2.D で `AssociatedSummonHeldInstanceId: string?` に訂正
/// （memory feedback ルール「InstanceId 検索」準拠、SummonHeld 配列 index ずれ問題回避）。
/// </summary>
public sealed record CombatActor(
    string InstanceId,
    string DefinitionId,
    ActorSide Side,
    int SlotIndex,
    int CurrentHp,
    int MaxHp,
    BlockPool Block,
    AttackPool AttackSingle,
    AttackPool AttackRandom,
    AttackPool AttackAll,
    ImmutableDictionary<string, int> Statuses,
    string? CurrentMoveId,
    int? RemainingLifetimeTurns,                   // 10.2.D
    string? AssociatedSummonHeldInstanceId)        // 10.2.D
{
    public int StrengthOnOtherDeath { get; init; }
    public int HealHeroesOnDeath { get; init; }
    /// <summary>
    /// Logical player ownership for heroes and summons. Legacy battle snapshots omit
    /// these fields; resolvers retain a solo-safe fallback for those snapshots.
    /// Enemy actors normally leave both values null.
    /// </summary>
    public int EnteredTurn { get; init; } = 1;
    public bool MarkTriggered { get; init; }
    public bool LightningImmune { get; init; }
    public int Charge { get; init; }
    public int? OwnerPlayerSlot { get; init; }
    public string? OwnerActorInstanceId { get; init; }

    /// <summary>
    /// 主人公（プレイアブルキャラクター）の actor が、どのキャラクターか。パーティでは主人公が複数いるので actor ごとに持つ。
    /// 召喚・敵は null（古い保存の主人公も null。その時は <see cref="BattleState.CharacterId"/> を使う）。
    /// </summary>
    public string? CharacterId { get; init; }
    public Data.CharacterClass? CharacterClass { get; init; }

    /// <summary>通常の味方選択から決まるかばう先。READYから敵アタック終了まで個体IDで固定。</summary>
    public string? GuardTargetInstanceId { get; init; }

    // 旧戦闘の二つの補充枠は読み込み時に合算し、次回からは Statuses だけに保存する。
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public int NextAttackBlockLimit { get => 0; init => Statuses = MergeLegacyMikiri(value); }
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public int BlockReserve { get => 0; init => Statuses = MergeLegacyMikiri(value); }

    private ImmutableDictionary<string, int> MergeLegacyMikiri(int value) => value <= 0 ? Statuses :
        Statuses.SetItem(BattleStatusIds.Mikiri, (int)Math.Min(int.MaxValue, (long)GetStatus(BattleStatusIds.Mikiri) + value));

    /// <summary>本人がこの戦闘で成立させた回数。ゲージ獲得の可否とは独立。</summary>
    public int JustGuardCount { get; init; }
    public bool PreserveBlockThisTurn { get; init; }

    /// <summary>
    /// Last positive applier for each status. This init-only optional property keeps
    /// old constructors and saves compatible; absent legacy data is an empty map.
    /// </summary>
    public ImmutableDictionary<string, CombatSource> StatusSources { get; init; } =
        ImmutableDictionary<string, CombatSource>.Empty;

    /// <summary>
    /// バフ「執行」で今上げている攻勢（Statuses["strength"] に含まれている分）。執行が切れた時にこの分を戻す。
    /// Engine/ExecutionRules が合わせる。
    /// </summary>
    public int ExecutionStrengthBonus { get; init; }

    /// <summary>
    /// Status icon display order. A status is appended when it is first applied,
    /// so newly gained statuses are rendered to the right of existing ones.
    /// Legacy snapshots may omit this field; projections append any missing ids.
    /// </summary>
    public ImmutableArray<string> StatusDisplayOrder { get; init; } =
        ImmutableArray<string>.Empty;

    /// <summary>
    /// カード制御の敵が今ターン予約した戦場効果（使用順）。行動予告はここから投影し、
    /// 敵の行動実行時に適用して空にする。味方・旧 Move 敵は常に空。
    /// </summary>
    public ImmutableArray<PlannedCardEffect> PlannedEffects { get; init; } =
        ImmutableArray<PlannedCardEffect>.Empty;

    /// <summary>
    /// 基礎攻撃力（定義の初期値。永続補正は今後加算）。攻勢とは別の能力値で、
    /// AmountSource "selfAttack" が参照する。攻勢・萎縮等は従来どおりヒット解決時に加わる。
    /// </summary>
    public int AttackPower { get; init; }

    /// <summary>基礎守備力。AmountSource "selfDefense" が参照する。守勢は従来どおり加わる。</summary>
    public int DefensePower { get; init; }

    /// <summary>
    /// 特性の常時の効果（2026-12-09〜）。戦闘開始時にキャラクター定義の特性（passives）から写す。
    /// 判定は <see cref="RoguelikeCardGame.Core.Data.TraitPassives"/>。
    /// </summary>
    public ImmutableArray<RoguelikeCardGame.Core.Cards.CardEffect> TraitPassives { get; init; } =
        ImmutableArray<RoguelikeCardGame.Core.Cards.CardEffect>.Empty;

    /// <summary>
    /// 古いセーブ用（2026-12-09 より前の戦闘の途中）: 現在コンボが 0 の時の手札コスト軽減。新しい戦闘では使わない（TraitPassives に入る）。
    /// </summary>
    public int ZeroComboCostReduction { get; init; }

    /// <summary>位相（静・動）。バフ・デバフとは別。旧データは None。</summary>
    public ActorPhase Phase { get; init; } = ActorPhase.None;

    /// <summary>
    /// 使用時の判定で「この位相は消える」と決まり、カードの効果処理が終わるのを待っている。
    /// 効果処理中に位相を得た（同じ位相を得直した場合も含む）ら取り消される。
    /// </summary>
    public bool PhaseExitPending { get; init; }

    public bool IsAlive => CurrentHp > 0;

    /// <summary>未保持なら 0 を返す。Statuses は 0 以下の amount を持たない不変条件。</summary>
    public int GetStatus(string id) => Statuses.TryGetValue(id, out var v) ? v : 0;

    /// <summary>実際に攻撃を防ぐブロック量（守勢と、位相の倍率 = 静 1.5 倍・動 0.5 倍を入れた値）。</summary>
    public static int Cracked(int amount, int count) =>
        (int)((long)amount * (10 - Math.Clamp(count, 0, 5)) / 10);

    public BlockPool GainBlock(int amount, bool temporary = false)
    {
        int dex = GetStatus("dexterity");
        int crack = GetStatus("crack");
        if (crack == 0) return temporary ? Block.AddTemporary(amount, dex, Phase) : Block.Add(amount);
        int gain = Cracked(BlockPool.ScaleForPhase(Math.Max(0, amount + dex), Phase), crack);
        return Block with { Fixed = Block.Fixed + gain, Expiring = Block.Expiring + (temporary ? gain : 0) };
    }

    public CombatActor CrackBlock(int added) => added <= 0 ? this : this with
    {
        Block = BlockPool.Settled(Cracked(EffectiveBlock(), added)) with { Expiring = Cracked(Block.Expiring, added) },
    };

    public int EffectiveBlock() => Block.Display(GetStatus("dexterity"), Phase);

    /// <summary>位相の倍率を入れないブロック量（画面で「位相が無ければ」の値として見せる）。</summary>
    public int BlockWithoutPhase() => Block.Display(GetStatus("dexterity"));

    public CombatSource? GetStatusSource(string id) =>
        Statuses.ContainsKey(id) && StatusSources.TryGetValue(id, out var source)
            ? source
            : null;
}
