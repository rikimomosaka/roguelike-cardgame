# 敵の戦技・奥義　エンジン実装報告（2026-12-29）

基点 `893a60b4`、作業ブランチ `enemy-skill-codex-20261229`。Codex は Core・Server DTO・敵データ・仕様とテスト、Claude は画面表示を担当する。統合、push、サーバー再起動、公開版の更新は行わない。

## 作業記録

- 着手時にブランチと基点を照合。未追跡の依頼指示書はコミット対象外。この作業ツリーに `data-local/dev-overrides/` はない。項目ごとに関係範囲を確認し、最後に .NET 全件を実行する。

### 項目1　定義と検証

- 任意の `tacticalSkill` と `ultimateSkill` を追加。名前、排他的な条件、初回、空配列、選択・召喚・予約できない効果を検査する。既存の敵 JSON と同様、未知のキーは無視する。旧 Move は従来どおり読み、技との併用は弾く。
- **暫定判断**　技はカードを増やさず `CardEffect[]` を直接持たせた。カード共通のパーサー・参照検証・効果文（多段の集約を含む）が使え、コストや入手先、管理番号を作る必要がない。計画と実行を分けるため、手札操作など即時処理だけの効果は許可しない。味方化では敵の技を継承しない。
- 管理画面は JSON を保持する既存経路のまま。管理画面の適用後に両技が残ることをテストした。対象確認は Core 57件、Server 7件合格。
- Git の通常の index は作業ツリー外で書き込み不可。権限申請も失敗したため、以降のコミットはこの作業ツリー内の `.artifacts/skill-history.git` で同名ブランチを基点から進める。元の作業ツリーには編集結果をそのまま残す。

### 項目2　計画・実行・履歴

- **暫定判断**　共通探索によるカード計画の末尾で判定する。今使ったカードによる増加を含めて「溜まり次第」を満たし、カード選択を変えない。計画後に増えても次の計画まで待つ。奥義が払える時は先にその分を確保し、残りで戦技を判定。奥義単独にも足りない時は使える戦技を使う。実データは両ゲージ型を避ける。
- 1技につき各ターン1回、カード→戦技→奥義の順で予約。周期は初回 + 周期の整数倍。非攻撃→攻撃、対象、ブロック、反射、かばう、ジャストガードは既存の敵解決。計画時の封印・休眠は使用不可、計画後の死亡は不発、休眠は既存規則で攻撃だけを破棄。いずれも再判定・返金なし。味方 CPU の評価は当ターンの予約を読めるため変更なし。
- `CharacterSkill` を発生源にし、敵の再生には `useCharacterSkill` と技名・前後の資源・予定を記録。計画時は `UseCharacterSkill` と消費時のみ負の `ComboGaugeChanged`（`remaining=N`）。ライブは最初の効果で使用を1回告知し、再課金しない。カード固有の攪乱・位相判定は適用しない。
- ラン保存 v12 は遭遇の情報を保存し、戦闘途中のリソースは `BattleSessionStore` のメモリ上にある。新しい保存項目や移行は不要。予約は既存の `PlannedEffects`、ゲージは `EnemyParticipants`、周期は共有の `Turn` から求める。
- Core の敵計画・休眠など47件、Server の再生・管理画面25件、技名と前後の資源を確認する再生テスト追加後に Server の再生・参加者24件合格。各回は対象が一部重複。

### 項目3　画面担当 Claude への DTO 申し送り

戦闘は `BattleStateDto.enemies[]`（`CombatActorDto`）、図鑑は `GET /api/v1/catalog/enemies` の ID ごとの `EnemyCatalogEntryDto`。既存の型・意味は変更していない。Client 側は並行作業に合わせ未変更。Server の戦闘 DTO・図鑑・ルーム再生など45件合格。

|場所 / フィールド|JSON 型|意味・null 条件|
|---|---|---|
|戦闘 `gauge`, `gaugeMax`|number または null|カード制御の敵の計画後の残量、上限10。参加者生成前は0。味方・旧 Move は null|
|戦闘・図鑑 `tacticalSkill`, `ultimateSkill`|object または null|戦技と奥義。未設定・味方は null。以下はそれぞれの中のフィールド|
|`name`, `description`|string|名前、効果データから生成した書式付き文面。条件文は別|
|`triggerKind`, `triggerText`|string|`"gauge"` または `"turnCycle"` と「ゲージ4で使用」「3ターンごとに使用」などの生成文|
|`gaugeCost`|number または null|必要量＝消費量。周期型は null|
|`periodTurns`, `firstTurn`|number または null|周期、初回の絶対ターン（省略時は周期）。ゲージ型は null|
|`planned`|boolean または null|生存しており当ターンに技の戦場効果を予約中。図鑑は null。発動予定の強調にはこれを使う|
|`ready`|boolean または null|ゲージ型は生存・使用制限なし・現在値で支払える。支払い直後は false でも予約あり。周期型は planned と同じ。図鑑は null|
|`nextTurn`, `turnsRemaining`|number または null|周期型の絶対ターンと残りターン。予約中は現在ターンと0、封印等で飛んだ時は次の周期。ゲージ型・図鑑は null|
|`effects`|object[]|定義順、1撃1件。各要素の `action` と `scope` は string、`side` は string または null（自身）。`amount` は number。参照量なら `amountSource`（string）、倍率指定なら `amountScalePercent`（number）、各々指定なしは null。`statusChanges` は `{name: string, amount: number}[]`、状態変化以外は空|
|戦闘 `intent`|既存オブジェクトまたは null|補正後の合計。技を含むので二重加算しない。攻撃は `attackSingle` / `attackRandom` / `attackAll` と各 `…Hits`、ほか `block` / `hasBuff` / `hasDebuff` / `hasHeal`|
|イベント `skillName`|string または null|敵の `UseCharacterSkill` で技名、ほか null。`note` は `tactical` / `ultimate`。再生では `ability.displayName`・`ability.description`、`source.actionDisplayName` も使用可|

**味方の確認**　既存の `participants[]` から `actorInstanceId` で対応を取り、`drawPile.length`、`discardPile.length`、`discardPile`（カード配列）、`comboGauge`（数値）が取れる。山札は枚数だけで足りる。山順の追加公開なし。ライブの `enemyParticipants` は既存の枚数などの概要のみ。
