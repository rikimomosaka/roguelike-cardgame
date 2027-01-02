# 現行ゲージ・キャラクタースキル仕様

> 更新日: 2027-01-02
> 本文書は Phase 10 時点の旧設計書より優先する。

## 状態

| フィールド | 意味 |
|---|---|
| `ComboGauge` | キャラクタースキル用ゲージ。戦闘開始時0、範囲0～10、ターンを跨いで保持 |
| `UsedCharacterSkillIdsThisTurn` | 「ターン1回」属性を持ち、このターン中に使用済みのキャラクタースキルID集合 |

`ComboGauge`のゲーム上限は10。上限到達後の獲得分は切り捨てる。
Core のカード使用・キャラクタースキル入口では、`0 <= ComboGauge <= 10`、
`0 <= ComboCount <= MaxComboThisTurn`を不変条件として検証し、壊れたstateは補正せず拒否する。

## カード使用によるゲージ獲得

1. カード使用で更新後の`ComboCount`を求める。連続加算が`int.MaxValue`を超える場合はそこで飽和する。
2. `newMax = max(MaxComboThisTurn, newComboCount)`を求める。
3. `newMax - oldMax`が正の場合だけ、その実差分を`ComboGauge`へ加える。
4. `ComboGauge`は10で飽和し、`ComboGaugeChanged`の`Amount`には飽和後の実増加量を入れる。

通常進行では、そのターンの最大コンボ記録を1更新するたびにゲージを1得る。コンボが切れた後、同じターンの過去最大値まで戻しただけでは得られず、過去最大値を超えた分から再び得る。`MaxComboThisTurn`はターンごとに0へ戻るため、ゲージ獲得判定も次ターンに新しく始まる。一方、`ComboGauge`自体はリセットしない。

停滞中は最大コンボ更新・効果・終撃によるゲージ獲得が止まる。ゲージ消費と終撃のコンボリセットは通常どおり。

選択待ち効果を持つカードは、支払いとコンボ・ゲージ更新後に`PendingCardPlay`へ入る。このため選択待ち中のstateと返却イベントにはゲージ獲得を反映する。ただし選択を解決するまでキャラクタースキルは使えない。

## ジャストガードによるゲージ獲得

アタック1撃をぴったりのブロックで防ぐたび、防いだ本人がゲージを1得る。堅陣とは別に数え、現在コンボ・最大コンボは変えない。上限10と停滞を適用し、実増加時は `ComboGaugeChanged` の `source.kind` が `JustGuard` になる。かばう・護衛は各自に届いた残りのアタックで判定する。

## キャラクター別の戦技・奥義

使用者ごとの定義・回数・消費量は[キャラクター一覧](current-characters-and-class-cards.md)に従う。シルヴィの戦技はゲージ1で自身に1ブロック、回数制限なし。奥義はゲージ6で自身に見切6を付与し、ターン1回。下の固定値は旧プロトタイプの例。

### 戦技（旧プロトタイプ）

- API: `BattleEngine.UseTacticalSkill(BattleState)`
- 必要・消費ゲージ: 3
- 現プロトタイプでは「ターン1回」属性を持つ。成功時に`tactical`を`UsedCharacterSkillIdsThisTurn`へ記録し、同じターンの2回目はstateを変更せず拒否する。
- 使用済みID集合は通常のターン終了、直接のターン開始、戦闘決着で空へ戻り、新しい戦闘も空集合から始める。奥義はこの属性を持たず、同集合へ記録しない。
- 生存中のheroへ永続`strength +1`。`int.MaxValue`で飽和する。
- `omnistrike +1`。既存値へ加算し、`int.MaxValue`で飽和する。
- `omnistrike`は既存のターン終了カウントにより、このターンに蓄積した攻撃を全体化してから減少する。
- 新たに付いたstatusの`StatusSources`とstatusイベントには`CombatSourceKind.CharacterSkill`を記録する。
- 複数heroを持つ将来構成では、生存heroのうち`SlotIndex`が最小のものを使用者とする。

### 奥義（旧プロトタイプ）

- API: `BattleEngine.UseUltimateSkill(BattleState, DataCatalog)`
- 必要・消費ゲージ: 10
- 発動時点の`Hand`だけを対象に、各カードのコンボ軽減前の現在コストと同量の負の`UntilTurnEnd` modifierを追加する。
- 発動直後の対象カードは0コストになる。後から手札コスト増加statusを受けた場合は0より大きくなり得る。
- 発動後に手札へ加わった別Instanceは対象外。同じターンに再発動した場合は新しいmodifierを追加する。
- 対象カードを使用すると、他の個別コスト変更と同じくmodifierは失われる。
- 元コストが`null`のプレイ不可カードは変更しない。
- 手札が空なら誤操作防止のため発動を拒否する。

`UntilTurnEnd` modifierは通常のターン終了、直接のターン開始、戦闘決着時に全領域から消去する。`ComboGauge`はこれらの処理で保持し、次の戦闘開始時だけ0へ戻す。詳細は`docs/current-card-cost-spec.md`を参照。

## 使用できる状態

両スキルは以下をすべて満たす場合だけ使用できる。

- `Outcome=Pending`
- `Phase=PlayerInput`
- `PendingCardPlay=null`
- 生存heroが存在する
- 必要ゲージ以上かつ、stateのゲージが上限10以下
- 手札を要求する技は手札が1枚以上。使用回数や技ごとの条件も満たすこと

敵行動中、戦闘決着後、選択待ち中、ゲージ不足ではstateを変更せず例外で拒否する。

## 参加者ごとの管理

手動・AUTO・味方召喚は `Participants`、カード制御の敵は `EnemyParticipants` の本人に加算する。召喚主や他プレイヤーへの転送はしない。参加者のない旧ソロ状態では主人公だけがルートのゲージを使う。

## 敵の戦技・奥義

カード制御の敵は各ターン開始時、本人の通常カードを計画し終えた時点で技を各1回だけ判定する。今引いたカードで増えた分も含む。ゲージ型は必要量（1〜10）以上ならその場で同量を支払い、周期型は登場から初回を数え、使用ターンから周期が過ぎれば再使用できる。休眠・封印・条件不足なら次の機会まで持ち越す。

同時に使える時は奥義の必要量を先に確保し、残りで戦技を判定する。奥義単独にも足りなければ支払える戦技は使う。両方を予約する順は戦技、奥義。周期型はゲージを取り合わない。計画後に増減してもそのターンの予約や支払いを変えない。敵の行動直前に溜まった分は次の計画で判定する。倒されたり攻撃予約を失ったりしても返金しない。

ゲージがあふれる時は、[CPUの共通探索](current-cpu-card-play-policy.md#52-ゲージの価値)で同じ組の技を通常札より前に予約する手順も比較する。実行時は選んだ位置で支払いと予約を行い、末尾で再使用しない。味方に呼んだ敵にも同じ比較を行う。

敵の計画記録には `UseCharacterSkill`（技 ID・技名・必要量）、ゲージを消費した時だけ `ComboGaugeChanged`（負数・`remaining=N`）を残す。戦場での実行は[敵の予約規則](current-enemy-card-ai-spec.md#5-実行)に従う。

## 味方のイベント

- スキル成功時は`UseCharacterSkill`、続いてゲージ消費を表す`ComboGaugeChanged`を返す。
- `UseCharacterSkill.Amount`は消費量の正数、`Note`は`tactical`または`ultimate`。
- ゲージ消費イベントの`Amount`は消費量の負数、`Note`は`remaining=N`。
- 戦技でstatusが実際に変化した場合は、その後に既存の`ApplyStatus`または`RemoveStatus`を返す。
- 奥義でカードへmodifierを付けた場合は、対象Instanceごとに`ModifyCardCost`を返す。
- カード由来のゲージ獲得イベントは`PlayCard`の直後、カード効果イベントより前に置く。`Amount`は実増加量、`Note`は`remaining=N`。
