# 「調合する」効果とキーワード「調合品」実装報告

2026-12-27　基点は `tmp/cti`。成果物は [alchemy-engine.patch](../../../alchemy-engine-20261227/alchemy-engine.patch)。本体には適用していない。関連テストは Core 471件、Server 83件の計554件が成功した。スクラッチと本体の両方で `git apply --check` が成功した。

## 1. 効果と管理画面の契約

```json
{ "action": "brewItem", "scope": "self", "amount": 1, "cardRefId": "regeneration_potion" }
```

- `ContentAuthoringCatalog.EffectActions` に `brewItem` を追加。表示キー `actions:brewItem` は「指定した薬を調合」。キーワードIDは `brewed`、個体の印は `PackItem.Brewed` のまま。セーブ変更なし。
- 対象は `self`。個数 `amount` は1以上の固定整数。`amountSource` は指定しない。既存の `cardRefId` 欄を、この効果に限って薬の定義IDとして使う。カード取得元のたどり方と旧版の検証も区別した。`addCard` のカード参照検証は維持した。
- 選択候補は有効な `Potions` のうち `IsPotion` が真のものと `Medicines` の通常形態。組込では既存薬19種と専用薬10種の計29種。専用薬の試薬抽選の重み、図鑑での発見、名前に「ポーション」を含むか、瓶の形は条件にしない。管理画面の同じ候補に新設した薬も使える。
- `EmbeddedDataCatalogValidator` とカードの検査で対象、個数、参照ID、末尾 `+` などを確認。カタログを組んでから `DataCatalogIntegrityValidator` が実在と薬区分を照合する。空・未登録・薬以外（組込7種）・強化形態は検証エラー。実行時にも不正な薬は作らない。

## 2. 戦闘・収納・合成

通常のカードと同じ `EffectApplier` から `Alchemy.BrewItem` を呼ぶ。キャラのクラスに制限はない。協力戦の2人目で、戦闘開始時の特性・レリック、戦技、奥義が本人にだけ生成することを確認した。常時補正、戦闘外のレリック、イベントの直接取得に新しい処理は追加していない。

1. 指定品の `Shape` で `FindSpace` を使い、下の行から左優先で探す。`Receive(..., Receipt.Stored, brewed: true)` と `Move` で1つずつ自動収納する。再生ポーションは `#/#`。1マスとL字でも定義どおり。
2. 盤面外に品がある時、または入る場所がない時は生成しない。途中で入らなくなったら入った分だけを残す。残りは廃棄欄に置かず、個体番号も使わない。既存品の上書き、移動、消去はない。0個でも通常のカード使用は成立し、コストと他の効果は通常どおり処理する。
3. 使用時は既存の `BattleEngine.UsePotion` が個体の `Brewed` を見て `OnBrewedItemUsed` を発火する。アルルは使用1回ごとにエナジー+1。持込の同名薬は対象外。`BackpackState.EndBattle` が未使用の調合品も除去する。どちらも既存処理を利用した。
4. 薬2つを混ぜる操作は従来の `BattleEngine.CanMix` に従う。盤面設定の調合担当（標準はアルル）本人、生存、入力中、READY前、選択待ちなし、外に品なしが前提。別個体が必要。`Alchemy.Preview`、`Mix` と戦闘応答の `recipes` に両順を反映した。

| 材料 | 受理する順と結果 |
|---|---|
| 専用薬 ＋ 専用薬 | 組込の調合表は従来どおり。編集レシピは定義した順と優先順位に従う。暁光2本の抽選には従来どおり発見済み候補が必要 |
| 専用薬 ＋ 調合品の既存薬 | 両順可。専用薬をレシピの先頭にそろえ、普通の合成ではその位置に結果を残す。火花の試薬 ＋ 再生ポーションは宵星の霊薬。完成品も調合品 |
| 暁光の神薬 ＋ 調合品の縦2マスの既存薬 | 両順可。複製元を残し、暁光側だけが同じ薬の調合品になる。編集レシピの複製元も入力順に合わせてプレビューする |
| 専用薬 ＋ 持込の縦2マスの既存薬 | 従来どおり専用薬が先頭の時だけ可。持込薬は強化済みでも可。複製元の持込品は調合品にならない |
| 専用薬 ＋ 瓶形以外の既存薬 | 調合品なら普通の合成に両順で使える。形を保てない複製・抽選は不可。持込の瓶形以外は不可 |
| 既存薬同士 | 両方が調合品でも不可。専用薬を触媒として必須にした |
| 薬以外の消耗品、収納カード、同一個体、盤面外の品 | 不可 |

AUTO は手札・スキルに `brewItem` があれば盤面が空でも生成後の使用を探索する。概算は1個3点、標準盤面の瓶3個分を上限にした。実際の収納数や手順は実処理で比べる。既存の `CpuAlchemy.Pairs` は専用薬を先にして同じ結果を1回だけ探索できる。生成後のブロックポーション使用、既存の調合探索、全コンテンツの探索スモークが成功した。探索の上限や本番の乱数は変更していない。

## 3. 自動翻訳

| 指定 | Core の完成文 |
|---|---|
| 通常、`regeneration_potion` ×1 | 「再生ポーション」を1つ調合する。 |
| 強化、同 ×2 | 「再生ポーション」を2つ調合する。 |
| 個数違い、同 ×3 | 「再生ポーション」を3つ調合する。 |
| 専用薬、`arle_spark` ×1 | 「火花の試薬」を1つ調合する。 |
| 試遊で追加した `trial_tonic` ×1 | 「試遊の薬」を1つ調合する。 |
| 未解決の `unknown_item` ×1 | 「unknown_item」を1つ調合する。 |

`CardTextFormatter` が名前と個数を日本語の文にする。手書き説明やクライアントの薬名マーカーは使わない。Server は管理画面候補・ランの有効カタログを Core の表示用コンテキストに渡す。単体翻訳などカタログを受け取らない経路では組込の定義から名前を引く。未解決ならID、空欄なら `?` を出す。未解決のまま検証は通らない。

## 4. 用語の確認

| 対象 | 対応と理由 |
|---|---|
| `CardKeywords.cs` | 基点に `brewed` の登録がなかったため、表示名「調合品」と消滅・合成の説明を追加 |
| `ContentAuthoringCatalog.cs` | `OnBrewedItemUsed` の表示を「自分が調合品を持つ消耗品を使用した時」に更新 |
| `CharacterAbilityTextFormatter.cs`、`PotionDefinition.cs` | キーワードIDの定数を共有。既存の特性・消耗品用の `[K:brewed]` はポップ表示との契約を維持。特性の「自身が『調合品』を持つ消耗品を使用した時」に対応する。新効果の翻訳にはマーカーを使わない |
| 現行仕様書 | バックパックの個体・発動・消滅と合成順、管理画面の発動条件・設定例、キャラ一覧の「旅の薬箱」、消耗品カタログのキーワードを更新。CPU仕様の印を「調合品の印」にそろえ、生成後の探索を追記 |
| 残した動詞・操作名 | `brewReagent` の「ランダムな『試薬』を1つ調合する」、`fillReagents` の「ランダムな『試薬』を可能な限り調合する」、両アクションの管理画面名、アルル紹介文の「調合し」は生成動作。試薬の抽選・満杯時の戦技制限・両効果の文言も維持 |
| 残した分類・操作・エラー | 管理画面の「調合」分類、調合欄・調合ボタン・「離して調合」、調合図・調合方法・「今は調合できません」「調合できない組み合わせです」はレシピや操作を指す。「再生の調合」はカード名 |

**Claude 担当の表示箇所**　指示書・Core の出力・現行仕様書から確認した引き継ぎ項目は、CardDesc の `brewed` 名と説明、Backpack の調合品バッジ、アルル特性に含まれるキーワード、チュートリアル・図鑑のキーワード表記、対応する E2E 期待値。調合ボタンや「離して調合」は操作名。カード編集での `cardRefId` の参照先は `brewItem` のときだけ消耗品・専用薬になる。指示に従い Client のソースは開いていないため、個々の実装行・差し替え状況・画面表示は未確認。

## 5. 「再生の調合」の試遊

- `docs/examples/tactician_trial_regeneration.json`。ID は `tactician_trial_regeneration`、タクティシャン、コモン、スキル、コスト1、通常1個・強化2個。手書き説明なし。画像を指定せず管理画面の試遊APIで使用できた。素材の新規生成・切り取りなし。
- 管理画面で「空から作る」から新規カードを作り、「登場・絵」で上記IDに合わせて同名の JSON を取り込む。「通常登場」を外したまま指定試遊でこのカードを選んで開始する。アルルに火花の試薬を持たせると逆順の合成も試せる。
- 試遊専用の扱いは `WorkItem.Publish = false` の下書き。取込時に公開指定が外れ、`AdminWorkspace.Combine` は通常候補から除く。`AdminTrial` は指定した札を優先して手札に入れる。組込カードの追加はなく、下書きも `poolKinds: []`。本体の管理画面台帳や既存の下書きは編集していない。通常の報酬・商人・イベント・図鑑には出ない。
- `AuthoringCandidate.Counts` は取込前後の全キーで一致。通常12人は各20／20／20／3、ユニバーサルは10／10／10／1、教材のつかさは18／18／18／2。順にコモン・レア・エピック・レジェンダリー。組込474枚、管理番号変更0件、再生成した一覧のハッシュも一致。

## 6. パッチと検証

- 成果物はプロジェクトルート基準で `tmp/alchemy-engine-20261227/alchemy-engine.patch`。基点ルートからの `a/...` と `b/...` 形式。変更28件、新規2件。SHA-256 は `D2C1A5FF0AF75905859060A43889061999889D48D12053BAE1CDB873AFE58FB4`。
- 変更前のファイルを同ツリー内 `_baseline/` に相対配置で保管。`files.txt` に一覧、`progress.md` に進捗を記録。`current-card-pool-list.md` は生成前の原本も保管し、再生成後に一致したのでパッチ外。
- `_baseline/` から作った `_tmp/scratch-bec0fcac` に対する `git apply --check --whitespace=error-all` は成功。さらにスクラッチにだけ本体と同じ `core.autocrlf=false` で適用し、全30ファイルが作業版とバイト一致。Windows 既定設定で別途試したスクラッチも LF 正規化後に一致。
- `tmp/cti` で `git apply --check` と `--whitespace=error-all` 付きの検査が成功。適用なし。競合なし。並行作業先、既存データ、指定ポートには変更なし。ステージ・コミット・push なし。過去の報告書は未変更。

### ファイル一覧

`A` は新規、`M` は変更。パッチ外の本報告書と作業用ファイルは含まない。

```text
M docs/current-backpack-spec.md
M docs/current-characters-and-class-cards.md
M docs/current-content-workbench-spec.md
M docs/current-cpu-card-play-policy.md
M docs/current-relic-potion-event-catalog.md
A docs/examples/tactician_trial_regeneration.json
M src/Core/Battle/Engine/Cpu/CpuCardWorth.cs
M src/Core/Battle/Engine/Cpu/CpuStateEvaluator.cs
M src/Core/Battle/Engine/EffectApplier.cs
M src/Core/Cards/CardActorContext.cs
M src/Core/Cards/CardEffect.cs
M src/Core/Cards/CardKeywords.cs
M src/Core/Cards/CardTextFormatter.cs
M src/Core/Data/AuthoringActors.cs
M src/Core/Data/AuthoringCandidate.cs
M src/Core/Data/CardContentPolicyValidator.cs
M src/Core/Data/CharacterAbilityTextFormatter.cs
M src/Core/Data/ContentAuthoringCatalog.cs
M src/Core/Data/DataCatalogIntegrityValidator.cs
M src/Core/Data/EmbeddedDataCatalogValidator.cs
M src/Core/Data/EmbeddedDataLoader.cs
M src/Core/Potions/Alchemy.cs
M src/Core/Potions/PotionDefinition.cs
M src/Server/Controllers/BestiaryController.cs
M src/Server/Controllers/CatalogController.cs
M src/Server/Dtos/RunSnapshotDto.cs
M src/Server/Services/BattleActionJournalComposer.cs
M src/Server/Services/BattleStateDtoMapper.cs
A tests/Core.Tests/Battle/Engine/BrewItemTests.cs
M tests/Server.Tests/Controllers/AdminInventoryTests.cs
```

## 7. 実行した確認

Node v26.15.0、.NET SDK 10.0.405。分離したツリーで、ローカル上書きなしで確認した。

| 確認 | 結果 |
|---|---|
| `node tools/card-codes.mjs`、`node tools/card-codes.mjs --check` | 生成・検査成功。組込474枚、カード更新0件 |
| `dotnet test tests/Core.Tests` 関連フィルター | 471件成功。新規 `BrewItemTests` 21件、調合表110通りを含む `AlchemyTests` 13件、`CpuAlchemyTests` 66件、`CpuSearchContentSmokeTests` 4件、ほか収納・翻訳・管理・検証・報酬・プール等 |
| `dotnet test tests/Server.Tests` 関連フィルター | 83件成功。新規2件を含む管理画面の取込・試遊、調合API、カタログ、図鑑、商人、報酬、開発用コンテンツ |
| パッチ検査 | 両方とも成功。スクラッチで実適用も成功 |

最終実行は両方とも `--no-restore -m:1 -p:UseSharedCompilation=false -p:NuGetAudit=false`。下記の各語に `FullyQualifiedName~` を付け、同じ行の語を `|` で結合した。ログは作業ツリー内 `_tmp/core-verified.log`、`_tmp/server-verified.log`。

```text
Core    BrewItemTests|AlchemyTests|CpuSearchContentSmokeTests|BackpackTests|CardPool|CardCodeTests|CardKeywordsTests|CardTextFormatter|CharacterAbilityTextFormatter|ContentAuthoringCatalog|DataCatalogIntegrityValidator|EmbeddedDataCatalogValidator|AuthoringInventoryTests|ExpandedRewardCardCatalogTests|RewardGeneratorTests
Server  AdminInventoryTests|AdminInventoryStageTests|AlchemyApiTests|CatalogControllerTests|BestiaryControllerTests|MerchantControllerTests|RewardEndpointsTests|DevContentControllerTests
```

初回の Server 並列実行はログが空のまま進まなかったため、その実行だけを中断した。単一ノードで再実行でき、テスト起動不可は残っていない。パッチ生成補助の Node から Git を起動すると `spawnSync git EPERM` となったので、PowerShell から Git を直接実行した。テスト自体は Node と .NET を起動できた。

未実施は全件テスト、長時間の対戦シミュレーション、画面・Client・E2E、稼働サーバーを使った試遊。試遊例は組込の効果・枚数を変更せず、Client を読む査定ツールは実行していない。

## 8. 暫定判断

1. 参照欄は契約どおり `cardRefId` を流用した。個数は固定整数。強化形態は指定できず、薬IDを解決できないプレビューではIDまたは `?` を表示する。
2. 入る分だけを収納する。満杯でも通常のカード使用を巻き戻さない。既存の試薬専用スキルの制限はそのまま。
3. 「調合品は他の薬と調合して…」の範囲は、既存レシピを使える専用薬入りの組に限定した。既存薬だけの結果は未定義。制約は `Alchemy.PreviewOrdered` の先頭専用薬判定と `Reverse` に集約。混ぜる操作の権限は盤面設定に従う。瓶形以外では場所と形が矛盾する複製・抽選を拒否する。
4. AUTO の評価は1個3点、概算のみ最大3個。消耗品の使用手順や合成の可否は実際の盤面で判定する。
5. 試遊例の名前・レア度・コスト・強化時の個数は仮。既存の未公開下書きとして取り込む形にした。通常カタログへの自動登録や画像追加はしていない。
