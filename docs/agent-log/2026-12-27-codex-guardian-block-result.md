# ガーディアン固有プールのブロック対象変更　2026-12-27

**32枚を自身から味方単体へ変更。** 本人専用5枚、ガーディアン内の共用27枚。通常・強化の両方で自身も選べる。対象を選べる分だけ実質的な強化になる。ブロック量、コスト、他効果の対象・数値・順序、キーワード、取得条件は据え置いた。

作業基点は `tmp/cti` の作業ファイル（調査時 HEAD `2f84400d`）。成果物はプロジェクトルートから `tmp/guardian-block-20261227/guardian-block.patch`。本体に未適用。関連テスト331件、変更札の実行192通り、スクラッチと本体での `git apply --check` がすべて成功した。

## 1. 調査範囲と集計

`src/Core/Data/Cards/*.json` 全474件を読み、13人の `Data/Characters/*.json`、初期デッキ、取得条件を突合した。ガーディアン91枚のうち有効版にブロック付与があるのは68枚。**変更32・自身例外10・既に味方対象11（単体4、全体7）・機械的例外15**。変更後は味方単体36、味方全体7、自身25。残る23枚は付与なし。

レアリティ別の欄はブロック付与枚数、括弧内は変更枚数。「総数」だけは付与のない札を含む。本人枠は固有初期・本人専用報酬・本人専用Legendを合わせたもの。固有初期札のレアリティはすべてコモン。強化版、同じ初期札の複数コピー、絵違いは重複集計していない。

| 所属 | 総数 | コモン | レア | エピック | レジェンダリー | 付与計 | 変更 | 自身例外 | 既に味方 | 機械的例外 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ミレイユ 本人枠 | 12 | 7（2） | 2（0） | 1（0） | 1（0） | 11 | 2 | 3 | 3 | 3 |
| シルヴィ 本人枠 | 12 | 5（1） | 2（1） | 1（0） | 1（0） | 9 | 2 | 3 | 0 | 4 |
| バルド 本人枠 | 12 | 4（0） | 0（0） | 1（1） | 0（0） | 5 | 1 | 3 | 0 | 1 |
| 共有 K | 21 | 6（5） | 6（4） | 4（2） | 0（0） | 16 | 11 | 0 | 2 | 3 |
| クラス汎用 W | 33 | 9（5） | 9（6） | 8（4） | 0（0） | 26 | 15 | 1 | 6 | 4 |
| クラス固定 Legend | 1 | 0（0） | 0（0） | 0（0） | 1（1） | 1 | 1 | 0 | 0 | 0 |
| 全ID | 91 | 31（13） | 19（11） | 15（7） | 3（1） | 68 | 32 | 10 | 11 | 15 |

各キャラが取得できるブロック札に共用枠も加えると次のとおり。初期札を通常報酬のコモンから分離した。共用枠は各行に含まれるので、行を合算しない。

| 取得キャラ | 初期 | 報酬コモン | 報酬レア | 報酬エピック | Legend | 合計 |
| --- | --- | --- | --- | --- | --- | --- |
| ミレイユ | 5（1） | 17（11） | 17（10） | 13（6） | 2（1） | 54（29） |
| シルヴィ | 3（0） | 17（11） | 17（11） | 13（6） | 2（1） | 52（29） |
| バルド | 3（0） | 16（10） | 15（10） | 13（7） | 1（1） | 48（28） |

## 2. どのプールを対象にしたか

- データの正本は Core のカードJSON。`Core.csproj` が埋め込み、`EmbeddedDataLoader.LoadCatalog` が読み込む。`tmp/cti` に `data-local/dev-overrides` はなく、プロジェクトルート側の cards・characters にもファイルなし。`card-effective.mjs show guardian_common_support_posture` でも有効版を照合した。
- `src/Core/Data/CardPoolMetadata.cs` の `CardPoolRules.IsClassRewardFor`、`IsLegendRewardFor`、`IsUniversalRewardFor` と初期デッキを、実際のカタログで変更前後とも13人全員に対して実行した。通常報酬は `RewardGenerator`、商人は `MerchantInventoryGenerator` がクラス判定を使う。初期札はデッキに入っている人を数えた。内部IDの接頭辞で所有者を決めていない。
- **本人専用36枚**は初期15、専用報酬18、専用Legend 3。いずれも `eligibleCharacterIds` に本人だけが入る。たとえば `GXVLS02` は番号がGXVでもミレイユ限定。
- **クラス共用55枚**は共有元のある K 21、クラス汎用 W 33、クラス固定Legend「不落の城塞」1。すべて `poolClass = Guardian` かつ `eligibleCharacterIds = []`。K・Wは `Reward`、固定Legendは `Legend`。取得者は全55枚ともミレイユ・シルヴィ・バルドだけで、他の10人は0枚。たとえば「青い結び目」はミレイユ由来でも3人が取得可能。ガーディアンだけに閉じた通常の取得枠なので、Wと固定Legendも含めた。商人での贈答など、受取人のプールを再判定しない移転はこの集計の外。
- Client の `src/Client/src/api/catalog.ts` は `/catalog/cards` を取得する。Server の `CatalogController.GetCards` と `BattleStateDtoMapper` が Core の定義・生成文を使用する。Client 側に更新すべき効果定義のミラーはない。取得区分・名前・ID・管理番号を変えていないため、管理番号表は変更なし。効果一覧と査定表を更新した。

## 3. 全カード一覧

「量」はブロックの通常値と強化値。量の欄の「+」は別々の付与を表す。併用効果は元の対象のまま。変更前後はブロックの付与先を示す。共用分だけを見直す場合は3.1の「クラス共用」27枚を参照。

### 3.1 変更　32枚

**本人専用　5枚**

| 内部ID | カード名 | 所属 | レアリティ | 付与先の変更前 → 変更後 | 量（通常 / ＋） | 併用効果など |
| --- | --- | --- | --- | --- | --- | --- |
| `guardian_basic_cover_line` | 護衛線 | ミレイユ 初期 | コモン | 自身 → 味方単体 | 9 / 13 | 自身に護衛 |
| `guardian_common_support_posture` | 援護姿勢 | ミレイユ 専用 | コモン | 自身 → 味方単体 | 3 / 5 | — |
| `guardian_sylvie_deflect` | 弾き上げ | シルヴィ 専用 | コモン | 自身 → 味方単体 | 2 / 3 | 本人のゲージ増加 |
| `guardian_sylvie_turning_moon` | 翻る月 | シルヴィ 専用 | レア | 自身 → 味方単体 | 4 / 5 | 本人がドロー、本人のゲージ増加 |
| `guardian_baldo_catch_lightning` | 雷つかみ | バルド 専用 | エピック | 自身 → 味方単体 | 10 / 14 | 自身に反射 |

**クラス共用　27枚**

| 内部ID | カード名 | 所属 | レアリティ | 付与先の変更前 → 変更後 | 量（通常 / ＋） | 併用効果など |
| --- | --- | --- | --- | --- | --- | --- |
| `guardian_mireille_ext_blue_knot` | 青い結び目 | 共有 K（ミレイユ由来） | コモン | 自身 → 味方単体 | 2 / 4 | 自身に護衛 |
| `guardian_mireille_ext_polish_shield` | 盾の手入れ | 共有 K（ミレイユ由来） | コモン | 自身 → 味方単体 | 5 / 7 | 自身に堅持 |
| `guardian_mireille_ext_watchtower` | 見張り台 | 共有 K（ミレイユ由来） | コモン | 自身 → 味方単体 | 4 / 6 | 自身に洞察 |
| `guardian_sylvie_ext_light_steps` | 軽い足音 | 共有 K（シルヴィ由来） | コモン | 自身 → 味方単体 | 1 / 2 | 本人のゲージ増加 |
| `guardian_baldo_ext_rewrap` | 巻き直し | 共有 K（バルド由来） | コモン | 自身 → 味方単体 | 5 / 7 | 本人のHP回復 |
| `guardian_mireille_ext_azure_route` | 蒼の行路 | 共有 K（ミレイユ由来） | レア | 自身 → 味方単体 | 6 / 8 | 自身に護衛、本人のゲージ増加 |
| `guardian_sylvie_ext_wind_scarf` | 風切り布 | 共有 K（シルヴィ由来） | レア | 自身 → 味方単体 | 2 / 3 | 本人がドロー |
| `guardian_sylvie_ext_mirror_moon` | 鏡の月 | 共有 K（シルヴィ由来） | レア | 自身 → 味方単体 | 10 / 13 | 自身に反射 |
| `guardian_baldo_ext_temper` | 焼き入れ | 共有 K（バルド由来） | レア | 自身 → 味方単体 | 6 / 6 | 自身に攻勢 |
| `guardian_sylvie_ext_silver_gale` | 白銀の旋風 | 共有 K（シルヴィ由来） | エピック | 自身 → 味方単体 | 6 / 6 | 敵全体に攻撃 |
| `guardian_sylvie_ext_lunar_leap` | 月の跳躍 | 共有 K（シルヴィ由来） | エピック | 自身 → 味方単体 | 5 / 7 | 本人がドロー、本人のゲージ増加 |
| `guardian_common_footing` | 足場 | クラス汎用 W | コモン | 自身 → 味方単体 | 2 / 3 | 自身に堅持 |
| `guardian_common_harden` | 硬化 | クラス汎用 W | コモン | 自身 → 味方単体 | 3 / 5 | 自身に堅陣 |
| `guardian_common_sand_dike` | 砂の堤 | クラス汎用 W | コモン | 自身 → 味方単体 | 3+2 / 4+3 | 2回とも同一対象 |
| `guardian_common_windbreak` | 耐風 | クラス汎用 W | コモン | 自身 → 味方単体 | 4 / 6 | 自身に耐性 |
| `guardian_common_stone_stack` | 石積み | クラス汎用 W | コモン | 自身 → 味方単体 | 9 / 12 | 自身に堅持 |
| `guardian_rare_groundwork` | 地固め | クラス汎用 W | レア | 自身 → 味方単体 | 6 / 9 | 自身に守勢 |
| `guardian_rare_counteroffensive` | 反攻 | クラス汎用 W | レア | 自身 → 味方単体 | 3 / 4 | 本人がドロー |
| `guardian_rare_endure` | 持ち堪え | クラス汎用 W | レア | 自身 → 味方単体 | 2 / 4 | 本人のエナジー増加 |
| `guardian_rare_shock_absorber` | 衝撃吸収 | クラス汎用 W | レア | 自身 → 味方単体 | 5 / 7 | 自身に堅陣、本人のゲージ増加 |
| `guardian_rare_foundation` | 揺るがぬ礎 | クラス汎用 W | レア | 自身 → 味方単体 | 12 / 15 | 自身に堅持 |
| `guardian_rare_layered_wall` | 重ね壁 | クラス汎用 W | レア | 自身 → 味方単体 | 6+7 / 8+9 | 2回とも同一対象。自身に堅陣 |
| `guardian_epic_split_sea` | 海割り | クラス汎用 W | エピック | 自身 → 味方単体 | 9 / 9 | 敵全体に攻撃 |
| `guardian_epic_guarding_zone` | 守護圏 | クラス汎用 W | エピック | 自身 → 味方単体 | 9 / 11 | — |
| `guardian_epic_ancient_ice` | 万年氷 | クラス汎用 W | エピック | 自身 → 味方単体 | 12 / 16 | 自身にバリア |
| `guardian_epic_heaven_gate` | 天の関 | クラス汎用 W | エピック | 自身 → 味方単体 | 12 / 15 | 自身に護衛、自身に堅持 |
| `guardian_legend_bastion` | 不落の城塞 | クラス固定 Legend | レジェンダリー | 自身 → 味方単体 | 30 / 40 | 自身に堅牢・耐性 |

### 3.2 自身例外　10枚

**本人専用　9枚**

| 内部ID | カード名 | 所属 | レアリティ | 付与先の変更前 → 変更後 | 量（通常 / ＋） | 併用効果など |
| --- | --- | --- | --- | --- | --- | --- |
| `guardian_basic_foothold` | 足固め | ミレイユ 初期 | コモン | 自身 → 自身 | 3 / 5 | 本人の構え・動作（§4） |
| `guardian_basic_defensive_form` | 堅陣構え | ミレイユ 初期 | コモン | 自身 → 自身 | 7 / 10 | 本人の構え・動作（§4） |
| `guardian_basic_brace_bridge` | 踏み留まり | ミレイユ 初期 | コモン | 自身 → 自身 | 4 / 6 | 本人の構え・動作（§4） |
| `guardian_basic_slip_past` | すり抜け | シルヴィ 初期 | コモン | 自身 → 自身 | 1 / 2 | 本人の構え・動作（§4） |
| `guardian_basic_light_step` | 身軽な一歩 | シルヴィ 初期 | コモン | 自身 → 自身 | 3 / 5 | 本人の構え・動作（§4） |
| `guardian_sylvie_moon_walk` | 月光の綱渡り | シルヴィ 専用 | エピック | 自身 → 自身 | 5 / 7 | 本人の構え・動作（§4） |
| `guardian_basic_set_fist` | 拳固め | バルド 初期 | コモン | 自身 → 自身 | 2 / 3 | 本人の構え・動作（§4） |
| `guardian_basic_brave_face` | 強がり | バルド 初期 | コモン | 自身 → 自身 | 4 / 6 | 本人の構え・動作（§4） |
| `guardian_baldo_towering_stance` | 仁王立ち | バルド 専用 | コモン | 自身 → 自身 | 10 / 13 | 本人の構え・動作（§4） |

**クラス共用　1枚**

| 内部ID | カード名 | 所属 | レアリティ | 付与先の変更前 → 変更後 | 量（通常 / ＋） | 併用効果など |
| --- | --- | --- | --- | --- | --- | --- |
| `guardian_common_defensive_stance` | 受けの型 | クラス汎用 W | コモン | 自身 → 自身 | 3+3 / 5+5 | 本人の構え・動作（§4） |

### 3.3 既に味方対象　11枚

**本人専用　3枚**

| 内部ID | カード名 | 所属 | レアリティ | 付与先の変更前 → 変更後 | 量（通常 / ＋） | 併用効果など |
| --- | --- | --- | --- | --- | --- | --- |
| `guardian_rare_covering_hand` | かばい手 | ミレイユ 専用 | レア | 味方単体 → 味方単体 | 8 / 11 | 自身に護衛 |
| `guardian_mireille_white_wing` | 白翼の陣 | ミレイユ 専用 | レア | 味方全体 → 味方全体 | 7 / 9 | 自身に堅陣 |
| `guardian_mireille_legend_sky_oath` | 蒼天の誓い | ミレイユ 専用Legend | レジェンダリー | 味方全体 → 味方全体 | 18 / 24 | 自身に護衛、自身に堅持、自身に堅陣 |

**クラス共用　8枚**

| 内部ID | カード名 | 所属 | レアリティ | 付与先の変更前 → 変更後 | 量（通常 / ＋） | 併用効果など |
| --- | --- | --- | --- | --- | --- | --- |
| `guardian_mireille_ext_feather_light` | 白羽の光 | 共有 K（ミレイユ由来） | レア | 味方単体 → 味方単体 | 6 / 8 | 同じ味方に耐性 |
| `guardian_mireille_ext_azure_wings` | 青天の翼 | 共有 K（ミレイユ由来） | エピック | 味方全体 → 味方全体 | 8 / 10 | 味方全体に耐性 |
| `guardian_common_shelter` | 雨宿り | クラス汎用 W | コモン | 味方単体 → 味方単体 | 5 / 7 | 本人のゲージ増加 |
| `guardian_rare_firebreak` | 防火線 | クラス汎用 W | レア | 味方全体 → 味方全体 | 3 / 5 | 本人のゲージ増加 |
| `guardian_rare_snow_fence` | 雪囲い | クラス汎用 W | レア | 味方単体 → 味方単体 | 10 / 13 | 同じ味方に耐性 |
| `guardian_epic_canopy` | 天蓋 | クラス汎用 W | エピック | 味方全体 → 味方全体 | 8 / 10 | 自身に堅陣 |
| `guardian_epic_great_tree` | 大樹の庇護 | クラス汎用 W | エピック | 味方全体 → 味方全体 | 7 / 9 | 味方全体に再生 |
| `guardian_epic_cliff_city` | 絶壁の都 | クラス汎用 W | エピック | 味方全体 → 味方全体 | 12 / 15 | 自身に護衛、本人のゲージ増加 |

### 3.4 機械的例外（マスター判断待ち）　15枚

**本人専用　8枚**

| 内部ID | カード名 | 所属 | レアリティ | 付与先の変更前 → 変更後 | 量（通常 / ＋） | 併用効果など |
| --- | --- | --- | --- | --- | --- | --- |
| `guardian_basic_return_cut` | 返し斬り | ミレイユ 初期 | コモン | 自身 → 自身 | 2 / 2 | 敵単体に攻撃 |
| `guardian_mireille_shield_shove` | 盾の一押し | ミレイユ 専用 | コモン | 自身 → 自身 | 3 / 5 | 敵単体に攻撃 |
| `guardian_mireille_star_gate` | 星降る城門 | ミレイユ 専用 | エピック | 自身 → 自身 | 16 / 20 | 敵単体に攻撃。自身のブロック参照 |
| `guardian_basic_blade_bind` | 刃合わせ | シルヴィ 初期 | コモン | 自身 → 自身 | 3 / 3 | 敵単体に攻撃 |
| `guardian_sylvie_swallow_turn` | 月燕返し | シルヴィ 専用 | コモン | 自身 → 自身 | 2 / 2 | 敵単体に攻撃 |
| `guardian_sylvie_skipping_stone` | 月の水切り | シルヴィ 専用 | レア | 自身 → 自身 | 2 / 2 | 敵単体に攻撃 |
| `guardian_sylvie_legend_moon_counter` | 月下の返し | シルヴィ 専用Legend | レジェンダリー | 自身 → 自身 | 10 / 14 | 敵単体に攻撃 |
| `guardian_basic_shoulder_ram` | 肩当て | バルド 初期 | コモン | 自身 → 自身 | 2 / 2 | 敵単体に攻撃 |

**クラス共用　7枚**

| 内部ID | カード名 | 所属 | レアリティ | 付与先の変更前 → 変更後 | 量（通常 / ＋） | 併用効果など |
| --- | --- | --- | --- | --- | --- | --- |
| `guardian_sylvie_ext_bouncing_buckler` | 弾む小盾 | 共有 K（シルヴィ由来） | コモン | 自身 → 自身 | 2 / 3 | 敵単体に攻撃 |
| `guardian_mireille_ext_sword_oath` | 剣の誓約 | 共有 K（ミレイユ由来） | レア | 自身 → 自身 | 6 / 6 | 敵単体に攻撃 |
| `guardian_mireille_ext_lightning_sword` | 雷光の剣 | 共有 K（ミレイユ由来） | エピック | 自身 → 自身 | 8 / 10 | 敵単体に攻撃。自身のブロック参照 |
| `guardian_common_shield_bash` | 盾撃 | クラス汎用 W | コモン | 自身 → 自身 | 4 / 5 | 敵単体に攻撃 |
| `guardian_common_gate_lock` | 門止め | クラス汎用 W | コモン | 自身 → 自身 | 4 / 6 | 敵単体に萎縮 |
| `guardian_rare_elasticity` | 弾性 | クラス汎用 W | レア | 自身 → 自身 | 3 / 5 | 敵単体に攻撃 |
| `guardian_epic_star_anvil` | 星の鉄床 | クラス汎用 W | エピック | 自身 → 自身 | 8 / 10 | 敵単体に攻撃。自身のブロック参照 |

### 3.5 照合用・有効版にブロック付与なし　23枚

**本人専用　11枚**

| 内部ID | カード名 | 所属 | レアリティ | 付与先の変更前 → 変更後 | 量（通常 / ＋） | 併用効果など |
| --- | --- | --- | --- | --- | --- | --- |
| `guardian_epic_unfallen` | 不落 | ミレイユ 専用 | エピック | 付与なし → 付与なし | — | — |
| `guardian_basic_needle_point` | 針の一突き | シルヴィ 初期 | コモン | 付与なし → 付与なし | — | — |
| `guardian_basic_leg_sweep` | 足払い | シルヴィ 初期 | コモン | 付与なし → 付与なし | — | — |
| `guardian_sylvie_thousand_points` | 千の切っ先 | シルヴィ 専用 | エピック | 付与なし → 付与なし | — | — |
| `guardian_basic_hammer_fist` | 叩き落とし | バルド 初期 | コモン | 付与なし → 付与なし | — | — |
| `guardian_basic_war_cry` | 大喝 | バルド 初期 | コモン | 付与なし → 付与なし | — | — |
| `guardian_baldo_headbutt` | 頭突き | バルド 専用 | コモン | 付与なし → 付与なし | — | — |
| `guardian_baldo_tremor` | 地響き | バルド 専用 | レア | 付与なし → 付与なし | — | — |
| `guardian_baldo_iron_breath` | 鉄の呼吸 | バルド 専用 | レア | 付与なし → 付与なし | — | — |
| `guardian_baldo_bull_charge` | 猛牛の突進 | バルド 専用 | エピック | 付与なし → 付与なし | — | — |
| `guardian_baldo_legend_mountain_breaker` | 山砕き | バルド 専用Legend | レジェンダリー | 付与なし → 付与なし | — | — |

**クラス共用　12枚**

| 内部ID | カード名 | 所属 | レアリティ | 付与先の変更前 → 変更後 | 量（通常 / ＋） | 併用効果など |
| --- | --- | --- | --- | --- | --- | --- |
| `guardian_baldo_ext_weight` | 重み | 共有 K（バルド由来） | コモン | 付与なし → 付与なし | — | — |
| `guardian_baldo_ext_pierce_rock` | 岩を穿つ | 共有 K（バルド由来） | レア | 付与なし → 付与なし | — | — |
| `guardian_mireille_ext_wind_citadel` | 風の城塞 | 共有 K（ミレイユ由来） | エピック | 付与なし → 付与なし | — | — |
| `guardian_baldo_ext_golden_horns` | 金角の轟き | 共有 K（バルド由来） | エピック | 付与なし → 付与なし | — | — |
| `guardian_baldo_ext_crimson_sash` | 紅蓮の帯 | 共有 K（バルド由来） | エピック | 付与なし → 付与なし | — | — |
| `guardian_common_parry` | 受け流し | クラス汎用 W | コモン | 付与なし → 付与なし | — | — |
| `guardian_common_seam` | 継ぎ目 | クラス汎用 W | コモン | 付与なし → 付与なし | — | — |
| `guardian_rare_shield_line` | 横陣 | クラス汎用 W | レア | 付与なし → 付与なし | — | — |
| `guardian_rare_steel_chain` | 鋼の鎖 | クラス汎用 W | レア | 付与なし → 付与なし | — | — |
| `guardian_epic_fortress_breaker` | 城塞砕き | クラス汎用 W | エピック | 付与なし → 付与なし | — | — |
| `guardian_epic_fortification` | 要塞化 | クラス汎用 W | エピック | 付与なし → 付与なし | — | — |
| `guardian_epic_still_peak` | 不動の峰 | クラス汎用 W | エピック | 付与なし → 付与なし | — | — |

## 4. 絵と名前による判断

ブロック付与68枚すべての配布用画像を個別に開き、名前と効果を照合した。`src/Client/public/assets/cards/art/<ID>.png` 65枚、レジェンダリーは `art-full/<ID>.png` 3枚。欠落なし。絵は閲覧用の原寸コピーで、元素材の切り取り・加工・差し替えなし。

### 自身のまま残した10枚

| 内部ID | カード名 | 判断の根拠 |
| --- | --- | --- |
| `guardian_basic_foothold` | 足固め | ミレイユが前足を踏み込み、靴の下だけに光の円が出る。本人の足を固定する動き。 |
| `guardian_basic_defensive_form` | 堅陣構え | 胸の前で両手を合わせ、本人を中心に青い防壁を張る構え。堅陣も本人に付く。 |
| `guardian_basic_brace_bridge` | 踏み留まり | 崩れた足場で剣を地面に突き立て、本人が身を支えて堪える。 |
| `guardian_basic_slip_past` | すり抜け | シルヴィ自身が低く身をかがめ、上下の縄の間を抜ける回避動作。 |
| `guardian_basic_light_step` | 身軽な一歩 | 水しぶきを上げて本人が身をかわす一歩。軽い足運びそのもの。 |
| `guardian_sylvie_moon_walk` | 月光の綱渡り | 月を背にシルヴィ本人が細い綱の上で均衡を取る軽業。 |
| `guardian_basic_set_fist` | 拳固め | バルドが自分の拳に布を巻き、歯で端を引いて締める。 |
| `guardian_basic_brave_face` | 強がり | 本人が拳で自分の胸を示して笑い、傷を堪える。再生も本人に付く。 |
| `guardian_baldo_towering_stance` | 仁王立ち | 腕を組んだバルド自身が正面に立ちはだかり、本人が護衛を引き受ける構え。 |
| `guardian_common_defensive_stance` | 受けの型 | 名前が受け手自身の型を表し、絵も強風に耐え根を張る一本松。自身が二度受ける構えとして維持。 |

### 境界例　味方単体に変更した16枚

| 内部ID | カード名 | 判断の根拠 |
| --- | --- | --- |
| `guardian_basic_cover_line` | 護衛線 | 盾を構える本人の前方へ光の盾が列をなす。護衛線は味方を守れるため、護衛のみ本人に残す。 |
| `guardian_common_support_posture` | 援護姿勢 | 盾を持った姿だが「援護」と外へ広がる光は他者を守る意味にも取れる。 |
| `guardian_sylvie_deflect` | 弾き上げ | 小盾で飛来物を弾く絵。味方への攻撃を弾いても自然。 |
| `guardian_sylvie_turning_moon` | 翻る月 | シルヴィの身のこなしにも見えるが、光る小盾と弧を描く斬線で味方を守れる。 |
| `guardian_baldo_catch_lightning` | 雷つかみ | 手で雷を受け止めるが、味方を狙う雷も遮れる。反射は本人に残す。 |
| `guardian_mireille_ext_polish_shield` | 盾の手入れ | 盾だけを描き、持ち主を特定していない。手入れする盾を本人用に限定しない。 |
| `guardian_sylvie_ext_light_steps` | 軽い足音 | 足運びを連想するが絵は地面に置かれた緑の布。本人が回避する描写はない。 |
| `guardian_sylvie_ext_lunar_leap` | 月の跳躍 | 名前は跳躍だが、絵は水面を跳ねる小盾。味方の前へ飛ぶ盾とも取れる。 |
| `guardian_sylvie_ext_mirror_moon` | 鏡の月 | 月を映す盾は他者にも向けられる。反射は本人に残す。 |
| `guardian_baldo_ext_rewrap` | 巻き直し | 台に置かれた包帯で、誰の手に巻くかは限定されない。回復は本人のまま。 |
| `guardian_baldo_ext_temper` | 焼き入れ | 炉で熱した腕輪に着用者の描写はなく、他者の防具にもなる。攻勢は本人のまま。 |
| `guardian_common_harden` | 硬化 | 名前は身体の硬化にも読めるが、絵は冷えて固まる溶岩。防壁にも使えるため堅陣だけ本人に残す。 |
| `guardian_rare_counteroffensive` | 反攻 | 反攻は本人の反撃とも読めるが、絵は巻き返す波で、本人の構えに限定されない。 |
| `guardian_rare_endure` | 持ち堪え | 本人の耐久とも読めるが、絵は谷に架かる橋が耐える姿。誰でも橋の守りを受けられる。 |
| `guardian_epic_ancient_ice` | 万年氷 | 氷で身を包む可能性もあるが、絵は炎を囲む氷で本人を限定しない。バリアは本人に残す。 |
| `guardian_legend_bastion` | 不落の城塞 | 城全体を包む光の覆いで、本人の鎧ではない。堅牢・耐性は本人に残す。 |

### 敵対象を伴う場合

通常・強化とも全474件で同一の効果列に「敵単体を選ぶ効果」と「味方単体を選ぶ効果」が併存する例は0件。旧版にも例なし。`PlayCard` は敵と味方の両インデックスを受け取れ、CPUも両方の候補を組み合わせられる。手動では敵と味方を別々に事前選択できる一方、カードを落とすときに指定する `targetId` は1個で、2体を順に選ぶ実カードの前例はない。

このため **3.4の15枚が機械的例外（マスター判断待ち）**。敵単体アタック14枚と、敵単体に萎縮を付ける「門止め」1枚を自身付与のまま残した。「星降る城門」「雷光の剣」「星の鉄床」は攻撃量が自身のブロックに依存するため、将来変更する際は参照先も要確認。二重選択は新設していない。

「白銀の旋風」「海割り」は敵全体への攻撃で、敵を1体指定する必要がない。ブロックだけを味方単体へ変更。V2の `Hand.tsx` と `BattleView.tsx` ではアタックのドラッグ先が敵に限られるため、**この2枚は先に味方をクリックまたはタップしてから使う**。既存の味方選択をカードが参照する。画面の操作方法は変更していない。

## 5. 対象選択・ソロ・共闘

- 前例は「かばい手」`guardian_rare_covering_hand`（味方単体へブロック、自身へ護衛）、「雨宿り」`guardian_common_shelter`（味方単体へブロック、自身のゲージ増加）。有効版の `action = block` にだけ `scope = single` と `side = ally` を設定した。「援護姿勢」v2の従来の `self` に付随していた `side = enemy` も `ally` に置き換えた。
- `BattleView` からの味方選択は `director.ts` の `target`・`aim`、`BattleController.SetTarget` を経由する。Core では参加者の選択を `BattleParticipantAccess.ProjectToRoot` で取り出し、`BattleEngine.SetTarget` が範囲内かつ生存中の味方を選べるようにする。本人・別の席の主人公・生存中の召喚が対象。カードと同時に味方を渡す場合も `SelectAllyTarget` を使う。
- `CardTargetRules.BeginAllyCard` で開始時に敵対象を確定し、味方はその席の `TargetAllyIndex` を参照。`EffectApplier.ResolveTargets`・`ApplyBlock` が対象を `InstanceId` で再取得してブロックを加算し、同じ個体に書き戻す。手動の「砂の堤」「重ね壁」の2回の付与も同じ味方に入る。
- ソロは `BattleEngine.Start` の味方初期値0、パーティは `BattlePartySetup` の各人の初期値が本人。1人なら選択操作なしで使える。共闘では別の席も自身も選択可能。「かばう」には制限があるが、ブロックの付与先に他のガーディアンも指定できる。Core で人間操作の席を作り実行した。Server・Client の受け渡しはコード確認で、実際のルーム通信・ブラウザー操作は未実施。

## 6. AUTO・かばう・ジャストガード

**CPUの変更なし。** `CpuTurnSearch.EnumerateAllyActions` が単体の味方効果を検出し、`AllyTargets` が自身、敵単体攻撃の当たる生存最小スロット、残りはHP減少率と主人公・召喚の重みから最大5体まで候補にする。各候補と「使わない」手をターン終了まで進め、HP・戦闘不能・持ち越し・ゲージなどを評価する。シルヴィは `PreviewGuard` と `CompareGuard` で実際のジャストガードと被害も比較する。探索時間切れなどで使う既存の貪欲法 `CpuCardPlayPolicy` は味方指定が本人固定。通常探索と同じ判断を保証するものではなく、今回の対象変更でも合法な本人選択を維持した。

`BattleEngine.AutoPlayTurn` に「守護圏」を渡して次を確認した。

| 状況 | 結果 |
| --- | --- |
| 全体7、シルヴィHP4、ブロック0 | ミレイユがシルヴィを守る |
| 同じ全体7、シルヴィに既に12ブロック | 足りないミレイユ自身を守る |
| 敵単体7、先頭の防御0、シルヴィは別の味方をかばう | 先頭に付与し、元のかばう先は維持 |
| 同条件で先頭に既に12ブロック、他の利益なし | 使わずに終了 |

追加試験では先頭がバルドのとき、十分なブロックがあっても使用する例があった。バルドは余剰分を再生に変える。バルドと堅持のあるミレイユを外しても、最初の1枚で最大コンボが更新されてゲージが増える場合は使用した。同じ3人で既達の最大コンボを1にしてゲージの利益を除くと温存した。「余るなら常に禁止」という独自の制限は加えていない。

- **かばう**　手動では `GuardianCombatRules.FollowSelection` が選択中の生きた非ガーディアンを記録。本人または別のガーディアンを選ぶと「かばう」対象はなくなる。CPUの一時的な札の対象はかばう先にせず、READY時に `SelectForCpu` が有効な選択を維持する。「護衛線＋」では選んだ別の席に13ブロック、使用者だけに護衛2が付き、かばう先もその席だった。
- **ジャストガード**　`GuardianCombatRules.ApplyEnemyAttack` 内の `BlockHit` が、本人、護衛、かばうのそれぞれに届いた正のアタックと実効ブロックを比較。付与者に関係なく一致した受け手に `AwardJustGuard` と `FireForActor(OnJustGuard)` が発動する。かばうは本人のブロック・護衛・手薄・バリア処理後にHPへ届く分を引き受ける。
- **シルヴィ**　ミレイユの「砂の堤」で3と2を受け、5、4の連撃を受けるケースを追加。最初の一致でシルヴィにゲージ+1と攻勢1、`PreserveBlockThisTurn` により最初の一撃から消費0。2撃後も5ブロックが残りHP減少なし。付与者にジャストガード分のゲージ加算なし。

## 7. 効果文の比較

`CardTextFormatter.Format` を変更前後の実カタログで実行した。既存の `Single + Ally` 表現を使用。カードの手書き説明、生成器の変更ともになし。以下は返却された数値・状態トークンを読みやすい表示に展開した例。

| カード | 変更前 | 変更後 |
| --- | --- | --- |
| 援護姿勢 | 自身に3ブロック。 | 味方単体に3ブロック。 |
| 護衛線＋ | 自身に13ブロック。<br>自身に護衛2を付与。 | 味方単体に13ブロック。<br>自身に護衛2を付与。 |
| 砂の堤 | 自身に3ブロック。<br>自身に2ブロック。 | 味方単体に3ブロック。<br>味方単体に2ブロック。 |
| 重ね壁＋ | 自身に8ブロック。<br>自身に9ブロック。<br>自身に堅陣1を付与。 | 味方単体に8ブロック。<br>味方単体に9ブロック。<br>自身に堅陣1を付与。 |
| 海割り | 敵全体に15アタック。<br>自身に9ブロック。 | 敵全体に15アタック。<br>味方単体に9ブロック。 |
| 焼き入れ＋ | 自身に攻勢2を付与。<br>自身に6ブロック。 | 自身に攻勢2を付与。<br>味方単体に6ブロック。 |

## 8. 確認結果と再現方法

作業場所は `tmp/guardian-block-20261227`。以下の確認用スクリプトやログはパッチ外に残した。

- **絞り込みテスト**　.NET SDK 10.0.405。変更前に既存4件で起動を確認。先に追加した15件は旧データで12件失敗・3件合格。その後AUTO単体攻撃の2条件を加え、新規計17件。最終の `dotnet test tests/Core.Tests --no-restore --filter (Get-Content -Raw test-filter.txt)` で **331合格、失敗0、スキップ0**（`related.log`）。`GuardianTrialTests`、`GuardianCombatRulesTests`、`ClassTraitTests` のかばう関連、`BattleEngineSetTargetTests`、`CardTargetUnityTests`、`CpuJustGuardTests`、味方選択・防御評価、`CpuSearchContentSmokeTests.Every_card_of_the_game_can_be_in_a_hand_the_search_plans`、`CardTextFormatterTests`、取得条件・組込カタログの関連テストを含む。
- **対象カード実行**　`dotnet run --project probe --no-restore -- after.json changed-ids.txt` で、32枚 × 通常・強化 ×「1人で初期選択のまま」「2席目から1席目」「2席目から自身」の192通りが合格。付与イベントの使用者・対象・各量、受け手の合計と回数、他者への混入なし、敵選択の維持を照合。戦闘全体のシミュレーションは行っていない。
- **データと文面**　`inventory.mjs` で変更前を列挙した `inventory.json`、`before.json` と変更後の `after.json` を `node verify.mjs` で比較。全474件中、変更外442件は本体とバイト一致。変更32枚は有効版の通常34・強化34効果の `scope`・`side` だけを変えた期待値とJSON全体が一致。ガーディアンの旧版10定義もすべて保持した。生成文91枚×2の182件は変更64件がブロック対象語だけ置換、残る118件は不変。13人分の取得者集合も不変。
- **査定**　Node v26.15.0。変更前後に `node tools/card-value-audit.mjs` を直接実行し、UTF-8・LFで保存。変更前出力と既存表の差は生成日だけ。変更後の差は対象札43行（重複掲載含む）の「味方単体に」の追記だけで点数不変。Nodeから別のNodeを起動して査定出力を取ろうとした際だけ `Error: spawnSync C:\Program Files\nodejs\node.exe EPERM`（`errno: -4048`、`code: 'EPERM'`、引数 `tools/card-value-audit.mjs`）が出た。直接起動で成功しており、関連テストの起動不可はなし。
- **未実施**　全件テスト、重い計測、長いシミュレーション、E2E、稼働中サーバーでの試遊は実施していない。Server・Clientの変更なし。並行作業の演出ファイル、素材原本、ローカル調整、ポート5114・5173・4173には変更なし。

## 9. パッチと変更ファイル

- `tmp/guardian-block-20261227/guardian-block.patch`（UTF-8・LF、36ファイル、追加343行・削除145行）。SHA-256 は `91426caa63ece0f73e636872efc8bd7c7d9204188c0e1c03b434fac101e566b0`。
- `_baseline/` は変更前36ファイルを本体と同じ相対パスで保存。`git diff --no-index` のパスを本体基準の `a/...`・`b/...` に統一。下記の一覧とパッチのパスを照合した。
- **スクラッチ**　`_baseline/` から複製した `scratch/` と `scratch2/` で `git apply --check --verbose --whitespace=error` が全36件成功、終了コード0。実適用もスクラッチ内だけで検証。初回はWindowsの自動改行変換でCRLFとなり、LF正規化で一致。本体と同じ `core.autocrlf=false` の `scratch2/` では全36件が作業ファイルとバイト一致。
- **本体**　`tmp/cti` 内で `git apply --check --verbose --whitespace=error ../guardian-block-20261227/guardian-block.patch` が全36件成功、終了コード0。適用、ステージ、コミット、pushは行っていない。進捗は作業ツリーの `progress.md`、検証ログは `scratch2-check.log` と `cti-check.log`。

```text
docs/card-value-audit.md
docs/current-characters-and-class-cards.md
src/Core/Data/Cards/guardian_baldo_catch_lightning.json
src/Core/Data/Cards/guardian_baldo_ext_rewrap.json
src/Core/Data/Cards/guardian_baldo_ext_temper.json
src/Core/Data/Cards/guardian_basic_cover_line.json
src/Core/Data/Cards/guardian_common_footing.json
src/Core/Data/Cards/guardian_common_harden.json
src/Core/Data/Cards/guardian_common_sand_dike.json
src/Core/Data/Cards/guardian_common_stone_stack.json
src/Core/Data/Cards/guardian_common_support_posture.json
src/Core/Data/Cards/guardian_common_windbreak.json
src/Core/Data/Cards/guardian_epic_ancient_ice.json
src/Core/Data/Cards/guardian_epic_guarding_zone.json
src/Core/Data/Cards/guardian_epic_heaven_gate.json
src/Core/Data/Cards/guardian_epic_split_sea.json
src/Core/Data/Cards/guardian_legend_bastion.json
src/Core/Data/Cards/guardian_mireille_ext_azure_route.json
src/Core/Data/Cards/guardian_mireille_ext_blue_knot.json
src/Core/Data/Cards/guardian_mireille_ext_polish_shield.json
src/Core/Data/Cards/guardian_mireille_ext_watchtower.json
src/Core/Data/Cards/guardian_rare_counteroffensive.json
src/Core/Data/Cards/guardian_rare_endure.json
src/Core/Data/Cards/guardian_rare_foundation.json
src/Core/Data/Cards/guardian_rare_groundwork.json
src/Core/Data/Cards/guardian_rare_layered_wall.json
src/Core/Data/Cards/guardian_rare_shock_absorber.json
src/Core/Data/Cards/guardian_sylvie_deflect.json
src/Core/Data/Cards/guardian_sylvie_ext_light_steps.json
src/Core/Data/Cards/guardian_sylvie_ext_lunar_leap.json
src/Core/Data/Cards/guardian_sylvie_ext_mirror_moon.json
src/Core/Data/Cards/guardian_sylvie_ext_silver_gale.json
src/Core/Data/Cards/guardian_sylvie_ext_wind_scarf.json
src/Core/Data/Cards/guardian_sylvie_turning_moon.json
tests/Core.Tests/Battle/Engine/GuardianTrialTests.cs
tests/Core.Tests/Data/ExpandedRewardCardCatalogTests.cs
```

## 10. 暫定判断・マスター判断待ち・付記

1. **暫定判断**　通常の取得可否を基準に、本人の固有初期と専用Legendに加え、K・W・固定Legendも対象に含めた。共有元の名前が入るIDも本人限定とは限らない。クラス共用の変更はK 11枚、W 15枚、固定Legend 1枚。
2. **暫定判断**　本人の構え・動作が明確な10枚を自身付与のまま残し、境界16枚は味方単体にした。根拠は§4。複合効果はブロックだけを移し、既に味方対象の11枚は併用効果ごと維持。敵全体を攻撃する2枚は敵選択不要として変更した。
3. **マスター判断待ち**　§3.4の敵単体も選ぶ15枚を将来どう扱うか。今回は自身付与を維持。両方の事前選択を前例とみなして変更するか、専用の選択手順を設けるかは未決定。
4. **付記**　`universal_basic_defense`「防御の基本」は守備力参照の自身付与を維持。タクティシャンの `tactician_rare_chain_plan`「連環の計」の味方全体付与、ミレイユの戦技、シルヴィの戦技・奥義・特性、バルドの特性、消耗品、レリック、敵効果は対象外。「不落」「城塞砕き」「要塞化」は旧版にブロックがあるが有効版にはないため対象外。
