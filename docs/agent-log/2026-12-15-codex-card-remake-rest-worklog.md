# 残りの固定イラストの比較と棚卸し

2026年12月15日　The Karmic Summoner　Astra

日本時間14時04分11秒ごろ開始。棚卸し、生成、加工、比較画像の照合、一覧の作成まで約21分。

**本案59点、共通絵の参考案8点、合計67点を試作した。** 新規採用は未決定。ゲームへの組み込みは行っていない。固定イラスト収録済み119種のうち、過去に一度も描き直していないカードは59種。人物差分だけを試作済みの8種については、今回の共通絵の案を別枠にした。

## 比較PNG

各行は左が配布中の現行、右が新案。カード全体の下に同じイラストの4倍と原寸を置いた。左の絵は比較のためそのまま載せている。画像名と行番号で1点ずつ指定できる。共通絵は右も参考にとどめる。

| 画像 | 件数 | 現行の合計 | 試作の合計 | 置換時の差（B） |
|---|---:|---:|---:|---:|
| [共有・セラ由来](2026-12-15-card-remake-rest/shared-sera.png) | 8 | 35,732 | 31,308 | -4,424 |
| [共有・シオン由来とカイン由来](2026-12-15-card-remake-rest/shared-shion-cain.png) | 10 | 46,034 | 38,951 | -7,083 |
| [ストライカー汎用](2026-12-15-card-remake-rest/striker.png) | 12 | 58,558 | 48,829 | -9,729 |
| [ユニバーサル・アタック](2026-12-15-card-remake-rest/universal-attack.png) | 6 | 29,316 | 23,793 | -5,523 |
| [ユニバーサル・スキル](2026-12-15-card-remake-rest/universal-skill.png) | 10 | 48,287 | 41,077 | -7,210 |
| [カース](2026-12-15-card-remake-rest/curse.png) | 8 | 40,631 | 31,390 | -9,241 |
| [レジェンダリー](2026-12-15-card-remake-rest/legend.png) | 5 | 42,052 | 37,726 | -4,326 |
| [共通絵の参考案](2026-12-15-card-remake-rest/common.png) | 8 | 35,316 | 32,447 | -2,869 |

**確認範囲**　枠素材と未強化時のデータを使った静的再構成。実際のゲーム画面のキャプチャーではなく、実画面は未確認。[Card.tsx](../../src/Client/src/components/Card.tsx)、[Card.css](../../src/Client/src/components/Card.css)、[CardDesc.tsx](../../src/Client/src/components/CardDesc.tsx) の表示に合わせ、種別、所属、レアリティ、コスト、名称、効果文を両側で揃えた。通常は所属枠内の種別マスクを使い、伝説は全面に絵を敷き、文字下の暗部、種別プレート、所属の装飾を重ねた。「黄金の夜明け」も上下端まで絵が続く。実機での文字詰め、バッジ、動く光沢、戦闘中の変動値や強化状態には差があり得る。

## 対象の決め方

- [有効版を確認したカード定義](../../src/Core/Data/Cards/)は233種。[配布中の通常絵](../../src/Client/public/assets/cards/art/)125ファイルと[全面絵](../../src/Client/public/assets/cards/art-full/)8ファイルに、同名の保存原本があることを確認した。基本攻防2種にはそれぞれ7人分の追加ファイルがあるため、固定絵は133ファイル、119種となる。未収録は114種。自動表示や後発の試作だけのものは未収録に含めた。
- 前回の[プール精査](../../art/source/_prototypes/2026-12-15-card-pool-audit/inventory.json)を基に、ID、管理番号、名称、クラス、対象キャラ、プールを全定義に照合。名前の接頭辞だけでは分類せず、例えば「闘気循環」は S1K のセラ由来共有として扱った。
- セラ、初期デッキ、キャラクター、プール精査、[比較の決定と札の描き直し](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/adoption.json)、カインの瘴気修正の各試作をファイル名で突合した。重複を除く92キー中、既存固定絵に対応する66ファイルを除外。残る26キーは未収録の初期・固有18種、敵2種の試作、つかさ専用6種。カード単位では固定絵あり119種のうち52種は対応済み、8種は人物差分だけ対応済み、59種が未着手。
- 「百裂打ち」「静の太刀」「刃風」は比較案採用、「燕返し」「奔流の構え」「鎮めの一喝」は現行維持。いずれも再制作しなかった。カイン本人の修正、既に試作した共有「贄斬り」も対象外。今回のカイン由来5点は持ち主を見せない共有絵。
- 共有18点は人物を描かず、光や天候、装具や技の余韻で区別した。汎用、クラス伝説、共通伝説には固有人物の意匠を入れていない。カースは呪いを受けた物の変化で違いを出した。

[全233種の判定と過去の試作パス](../../art/source/_prototypes/2026-12-15-card-remake-rest/inventory.json) ／ [寸法・容量・原画と単体絵のSHA-256](../../art/source/_prototypes/2026-12-15-card-remake-rest/production.json) ／ [生成指示と参照順](../../art/source/_prototypes/2026-12-15-card-remake-rest/prompts.json) ／ [出所・権利・再出力手順](../../art/source/_prototypes/2026-12-15-card-remake-rest/rights.md)

## 本案59点

### [共有・セラ由来](2026-12-15-card-remake-rest/shared-sera.png)（8点）

| 行 | カード名 | ID | プール区分 | 差分（B） |
|---:|---|---|---|---:|
| 01 | 残光閃 | `striker_sera_ext_afterglow_flash` | ストライカー共有・セラ由来 | -1,876 |
| 02 | 鞘鳴り | `striker_sera_ext_scabbard_ring` | ストライカー共有・セラ由来 | -1,051 |
| 03 | 残像の型 | `striker_sera_ext_afterimage_form` | ストライカー共有・セラ由来 | -407 |
| 04 | 月影の呼吸 | `striker_sera_ext_moonshadow_breath` | ストライカー共有・セラ由来 | +27 |
| 05 | 納刀 | `striker_sera_ext_sheathing` | ストライカー共有・セラ由来 | +463 |
| 06 | 光芒一閃 | `striker_sera_ext_radiant_flash` | ストライカー共有・セラ由来 | +263 |
| 07 | 闘気循環 | `striker_epic_battle_breath` | ストライカー共有・セラ由来 | -1,247 |
| 08 | 残光連携 | `striker_sera_ext_afterglow_link` | ストライカー共有・セラ由来 | -596 |

### [共有・シオン由来とカイン由来](2026-12-15-card-remake-rest/shared-shion-cain.png)（10点）

| 行 | カード名 | ID | プール区分 | 差分（B） |
|---:|---|---|---|---:|
| 01 | 烈火の踏み込み | `striker_phase_blazing_step` | ストライカー共有・シオン由来 | -1,468 |
| 02 | 静水の構え | `striker_phase_calm_form` | ストライカー共有・シオン由来 | +627 |
| 03 | 怒涛 | `striker_phase_surge` | ストライカー共有・シオン由来 | -1,582 |
| 04 | 静動の理 | `striker_phase_principle` | ストライカー共有・シオン由来 | -978 |
| 05 | 陰陽流転 | `striker_phase_yin_yang` | ストライカー共有・シオン由来 | -448 |
| 06 | 血刃 | `striker_cain_ext_blood_edge` | ストライカー共有・カイン由来 | -453 |
| 07 | 業の盾 | `striker_cain_ext_karma_guard` | ストライカー共有・カイン由来 | -939 |
| 08 | 墓標 | `striker_cain_ext_gravestone` | ストライカー共有・カイン由来 | -862 |
| 09 | 咎人の祈り | `striker_cain_ext_sinners_prayer` | ストライカー共有・カイン由来 | -461 |
| 10 | 葬送 | `striker_cain_ext_funeral_march` | ストライカー共有・カイン由来 | -519 |

### [ストライカー汎用](2026-12-15-card-remake-rest/striker.png)（12点）

| 行 | カード名 | ID | プール区分 | 差分（B） |
|---:|---|---|---|---:|
| 01 | 先駆け | `striker_common_step_in` | クラス汎用・ストライカー | +1,284 |
| 02 | 連牙 | `striker_common_chain_fang` | クラス汎用・ストライカー | -744 |
| 03 | 受け身 | `striker_common_ukemi` | クラス汎用・ストライカー | -2 |
| 04 | 昇破 | `striker_common_rising_break` | クラス汎用・ストライカー | -1,094 |
| 05 | 回転斬り | `striker_rare_spinning_slash` | クラス汎用・ストライカー | -871 |
| 06 | 刻み上げ | `striker_rare_rising_flurry` | クラス汎用・ストライカー | -633 |
| 07 | 収束斬 | `striker_rare_converging_slash` | クラス汎用・ストライカー | -1,768 |
| 08 | 迎え撃ち | `striker_rare_meet_head_on` | クラス汎用・ストライカー | -2,043 |
| 09 | 気炎 | `striker_rare_sunder` | クラス汎用・ストライカー | -404 |
| 10 | 一閃終幕 | `striker_epic_flash_finale` | クラス汎用・ストライカー | -558 |
| 11 | 不動の構え | `striker_epic_immovable` | クラス汎用・ストライカー | -1,428 |
| 12 | 乱舞終式 | `striker_epic_dance_finale` | クラス汎用・ストライカー | -1,468 |

### [ユニバーサル・アタック](2026-12-15-card-remake-rest/universal-attack.png)（6点）

| 行 | カード名 | ID | プール区分 | 差分（B） |
|---:|---|---|---|---:|
| 01 | 力任せ | `universal_common_full_force` | ユニバーサル・全クラス | -1,277 |
| 02 | なぎ払い | `universal_rare_sweeping_cut` | ユニバーサル・全クラス | -456 |
| 03 | 露払い | `universal_rare_sweep` | ユニバーサル・全クラス | -167 |
| 04 | 三段突き | `universal_rare_triple_thrust` | ユニバーサル・全クラス | -2,627 |
| 05 | 渾身の一撃 | `universal_epic_all_in` | ユニバーサル・全クラス | -381 |
| 06 | 旋風斬 | `universal_epic_whirlwind` | ユニバーサル・全クラス | -615 |

### [ユニバーサル・スキル](2026-12-15-card-remake-rest/universal-skill.png)（10点）

| 行 | カード名 | ID | プール区分 | 差分（B） |
|---:|---|---|---|---:|
| 01 | 構え直し | `universal_common_rebrace` | ユニバーサル・全クラス | -568 |
| 02 | 装備点検 | `universal_rare_equipment_check` | ユニバーサル・全クラス | -22 |
| 03 | 予備動作 | `universal_rare_preparatory_motion` | ユニバーサル・全クラス | -500 |
| 04 | 備え | `universal_rare_readiness` | ユニバーサル・全クラス | -470 |
| 05 | 鉄壁 | `universal_rare_iron_wall` | ユニバーサル・全クラス | -1,057 |
| 06 | 一息 | `universal_epic_second_wind` | ユニバーサル・全クラス | +1,857 |
| 07 | 再構成 | `universal_epic_reconstruction` | ユニバーサル・全クラス | -1,804 |
| 08 | 自由連結 | `universal_epic_free_link` | ユニバーサル・全クラス | -2,218 |
| 09 | 要塞の構え | `universal_epic_fortress_stance` | ユニバーサル・全クラス | -659 |
| 10 | 総力防御 | `universal_epic_total_defense` | ユニバーサル・全クラス | -1,769 |

### [カース](2026-12-15-card-remake-rest/curse.png)（8点）

| 行 | カード名 | ID | プール区分 | 差分（B） |
|---:|---|---|---|---:|
| 01 | 烙印 | `curse_brand` | カース | -601 |
| 02 | 後悔 | `curse_regret` | カース | -782 |
| 03 | 重荷 | `curse_burden` | カース | -1,655 |
| 04 | 強欲 | `curse_avarice` | カース | -1,368 |
| 05 | 眩暈 | `curse_vertigo` | カース | -1,157 |
| 06 | 鈍痛 | `curse_ache` | カース | -1,468 |
| 07 | 忘却 | `curse_oblivion` | カース | -1,766 |
| 08 | 断絶 | `curse_severance` | カース | -444 |

### [レジェンダリー](2026-12-15-card-remake-rest/legend.png)（5点）

| 行 | カード名 | ID | プール区分 | 差分（B） |
|---:|---|---|---|---:|
| 01 | 天下無双 | `striker_legend_peerless` | クラス伝説・ストライカー | +425 |
| 02 | 不落の城塞 | `guardian_legend_bastion` | クラス伝説・ガーディアン | -1,107 |
| 03 | 神算鬼謀 | `tactician_legend_stratagem` | クラス伝説・タクティシャン | +621 |
| 04 | 天上の讃歌 | `enhancer_legend_hymn` | クラス伝説・エンハンサー | -1,756 |
| 05 | 黄金の夜明け | `universal_legend_golden_dawn` | 共通伝説・全クラス | -2,509 |

## 参考案8点

共通絵のファイル単位では未制作だが、カードID単位ではすでに人物差分がある。漏れを防ぐため、次の8点も比較できるようにした。**現行維持が前提で、59点の採用候補とは分ける。**

- 01、02の基本攻防は、人物指定のない現行絵がセラ用と同一。共通絵の別構図だけをセラで試作し、人物指定なしの共通枠で比較した。実際にキャラクターが指定されている場合の絵とクラス枠は7人分とも現状の規則を維持する。
- 03〜08のつかさ初期6種は、つかさのランだけ先に制作したつかさ専用絵を使い、他キャラのランでは現行の共通絵を維持する。右側の無人の絵は参考用。専用絵の再制作や反転は行っていない。

### [共通絵の参考案](2026-12-15-card-remake-rest/common.png)（8点）

| 行 | カード名 | ID | プール区分 | 差分（B） |
|---:|---|---|---|---:|
| 01 | 攻撃の基本 | `universal_basic_attack` | 基本攻防・共通絵 | +1,435 |
| 02 | 防御の基本 | `universal_basic_defense` | 基本攻防・共通絵 | +2,739 |
| 03 | 小突き | `universal_common_jab` | ユニバーサル・つかさ初期の共通絵 | -440 |
| 04 | 重い一撃 | `universal_common_heavy_strike` | ユニバーサル・つかさ初期の共通絵 | -631 |
| 05 | 身構え | `universal_common_brace` | ユニバーサル・つかさ初期の共通絵 | -1,371 |
| 06 | 即応 | `universal_common_immediate_response` | ユニバーサル・つかさ初期の共通絵 | -1,353 |
| 07 | 牽制 | `universal_rare_deterrence` | ユニバーサル・つかさ初期の共通絵 | -1,983 |
| 08 | 突破口 | `universal_epic_breakthrough` | ユニバーサル・つかさ初期の共通絵 | -1,265 |

## 固定絵未収録114種

すべて今回の対象外。プレイヤー向けはクラス汎用27種（ガーディアン、タクティシャン、エンハンサー各9種）、初期9種、固有9種、召喚1種。ほかにユニット行動4種、敵行動64種がある。後発の初期・固有18種と敵行動の「臨戦態勢」「怨嗟」に試作があっても、元からの固定絵には数えない。

### クラス汎用（27種）

| カード名 | ID | 所属・使用者 |
|---|---|---|
| 余韻の護り | `enhancer_common_afterglow_guard` | エンハンサー |
| 応急処置 | `enhancer_common_first_aid` | エンハンサー |
| 活力注入 | `enhancer_common_vitality_infusion` | エンハンサー |
| 共鳴槽 | `enhancer_epic_resonance_chamber` | エンハンサー |
| 不滅の余韻 | `enhancer_epic_immortal_afterglow` | エンハンサー |
| 命綱 | `enhancer_epic_lifeline` | エンハンサー |
| 再生処置 | `enhancer_rare_regeneration_treatment` | エンハンサー |
| 残響結界 | `enhancer_rare_afterglow_barrier` | エンハンサー |
| 励起波 | `enhancer_rare_excitation_wave` | エンハンサー |
| 盾撃 | `guardian_common_shield_bash` | ガーディアン |
| 受け流し | `guardian_common_parry` | ガーディアン |
| 受けの型 | `guardian_common_defensive_stance` | ガーディアン |
| 城塞砕き | `guardian_epic_fortress_breaker` | ガーディアン |
| 要塞化 | `guardian_epic_fortification` | ガーディアン |
| 守護圏 | `guardian_epic_guarding_zone` | ガーディアン |
| 横陣 | `guardian_rare_shield_line` | ガーディアン |
| 反攻 | `guardian_rare_counteroffensive` | ガーディアン |
| 持ち堪え | `guardian_rare_endure` | ガーディアン |
| 先読み | `tactician_common_foresight` | タクティシャン |
| 仕込み盾 | `tactician_common_prepared_shield` | タクティシャン |
| 煙幕 | `tactician_common_smokescreen` | タクティシャン |
| 重層防衛 | `tactician_epic_layered_defense` | タクティシャン |
| 毒計終幕 | `tactician_epic_venomous_finale` | タクティシャン |
| 時を束ねる | `tactician_epic_bind_time` | タクティシャン |
| 猛毒射撃 | `tactician_rare_virulent_shot` | タクティシャン |
| 合図 | `tactician_rare_signal` | タクティシャン |
| 連環の計 | `tactician_rare_chain_plan` | タクティシャン |

### 初期デッキ（9種）

| カード名 | ID | 所属・使用者 |
|---|---|---|
| 自己調律 | `enhancer_basic_self_attunement` | リラ |
| 予備調律 | `enhancer_basic_preparation` | リラ |
| 余韻の賛歌 | `enhancer_basic_afterglow_hymn` | リラ |
| 足固め | `guardian_basic_foothold` | ミレイユ |
| 堅陣構え | `guardian_basic_defensive_form` | ミレイユ |
| 護衛線 | `guardian_basic_cover_line` | ミレイユ |
| 攪乱射撃 | `tactician_basic_disrupting_shot` | ユノ |
| 迎撃伏策 | `tactician_basic_counterplan` | ユノ |
| 反復計画 | `tactician_basic_recursive_plan` | ユノ |

### 固有（9種）

| カード名 | ID | 所属・使用者 |
|---|---|---|
| 調律 | `enhancer_common_tuning` | リラ |
| 大共鳴 | `enhancer_epic_grand_resonance` | リラ |
| 共振 | `enhancer_rare_resonation` | リラ |
| 援護姿勢 | `guardian_common_support_posture` | ミレイユ |
| 不落 | `guardian_epic_unfallen` | ミレイユ |
| かばい手 | `guardian_rare_covering_hand` | ミレイユ |
| 伏刃 | `tactician_common_hidden_blade` | ユノ |
| 計略回収 | `tactician_epic_recover_scheme` | ユノ |
| 夜明けの策 | `tactician_rare_dawn_scheme` | ユノ |

### 召喚（1種）

| カード名 | ID | 所属・使用者 |
|---|---|---|
| ウィスプ | `starter_summon_3` | ユニバーサル・特殊 |

### ユニット行動（4種）

| カード名 | ID | 所属・使用者 |
|---|---|---|
| 鬼火 | `wisp_will_o_wisp` | ウィスプ |
| 火花 | `wisp_spark` | ウィスプ |
| 散火 | `wisp_scatterflame` | ウィスプ |
| 燐盾 | `wisp_aegis` | ウィスプ |

### 敵行動（64種）

| カード名 | ID | 所属・使用者 |
|---|---|---|
| 猛撃 | `enemy_guardian_golem_fierce_bash` | ガーディアン・ゴーレム |
| 双撃 | `enemy_guardian_golem_twin_slam` | ガーディアン・ゴーレム |
| 分裂 | `enemy_six_ghost_divider` | シックスゴースト |
| 業火 | `enemy_six_ghost_inferno` | シックスゴースト |
| 叩き潰し | `enemy_slime_king_slam` | キング・スライム |
| 防御形態 | `enemy_guardian_golem_defensive_mode` | ガーディアン・ゴーレム |
| 鼓舞 | `enemy_six_ghost_embolden` | シックスゴースト |
| 分裂 | `enemy_slime_king_divide` | キング・スライム |
| 咆哮 | `enemy_slime_king_roar` | キング・スライム |
| 怨嗟 | `enemy_six_ghost_grudge` | シックスゴースト・開幕 |
| 突進 | `enemy_hobgoblin_rush` | ホブゴブリン |
| 鉄拳 | `enemy_iron_golem_a_iron_fist` | アイアン・ゴーレム A |
| 鉄槌 | `enemy_iron_golem_b_hammer_swing` | アイアン・ゴーレム B |
| 要塞化 | `enemy_iron_golem_c_fortify` | アイアン・ゴーレム C |
| 地鳴らし | `enemy_iron_golem_c_ground_pound` | アイアン・ゴーレム C |
| 火炎の息 | `enemy_sleeping_dragon_fire_breath` | 眠れる竜 |
| 尾の一撃 | `enemy_sleeping_dragon_tail_swipe` | 眠れる竜 |
| 咆哮 | `enemy_hobgoblin_bellow` | ホブゴブリン |
| 装甲 | `enemy_iron_golem_a_plating` | アイアン・ゴーレム A |
| 過熱 | `enemy_iron_golem_b_overheat` | アイアン・ゴーレム B |
| まどろみ | `enemy_sleeping_dragon_slumber` | 眠れる竜・開幕 |
| 背刺し | `enemy_bandit_backstab` | バンディット |
| 跳ね回り | `enemy_big_slime_bounce` | ビッグ・スライム |
| 急降下 | `enemy_cave_bat_b_dive` | ケーブ・バット B |
| 闇の一撃 | `enemy_dark_cultist_dark_strike` | ダーク・カルティスト |
| 投げナイフ | `enemy_goblin_c_throw_knife` | ゴブリン C |
| 棍棒打ち | `enemy_ogre_club_smash` | オーガ |
| 火炎体当たり | `enemy_slime_spike_s_flame_tackle` | スパイク・スライム |
| 雄叫び | `enemy_blue_orc_war_cry` | ブルー・オーク |
| 金切り声 | `enemy_cave_bat_a_screech` | ケーブ・バット A |
| 詠唱 | `enemy_dark_cultist_incantation` | ダーク・カルティスト・開幕 |
| 遠吠え | `enemy_dire_wolf_howl` | ダイア・ウルフ |
| 挑発 | `enemy_goblin_a_taunt` | ゴブリン A |
| 隠れる | `enemy_goblin_b_hide` | ゴブリン B |
| 咆哮 | `enemy_jaw_worm_bellow` | ジョウ・ワーム |
| 丸まる | `enemy_louse_red_curl` | レッド・ラウス |
| 胞子雲 | `enemy_mushroom_a_spore_cloud` | マッシュルーム A |
| 胞子の衣 | `enemy_mushroom_b_sporecoat` | マッシュルーム B |
| 激昂 | `enemy_red_orc_rage` | レッド・オーク |
| 舐める | `enemy_slime_acid_s_lick` | アシッド・スライム |
| すり取り | `enemy_bandit_pickpocket` | バンディット・開幕 |
| 突撃 | `enemy_act2_boss_charge` | 機兵隊長 |
| 一斉射撃 | `enemy_act2_boss_volley` | 機兵隊長 |
| 要塞化 | `enemy_act2_boss_fortify` | 機兵隊長 |
| 重撃 | `enemy_act2_elite_heavy` | 重装機兵 |
| 構え | `enemy_act2_elite_stance` | 重装機兵 |
| 叩きつけ | `enemy_act2_brute_smash` | 剛拳 |
| 斬撃 | `enemy_act2_grunt_slash` | 鋼兵 |
| 嵐撃 | `enemy_act3_boss_storm` | 終焉の王 |
| 憤怒 | `enemy_act3_boss_wrath` | 終焉の王 |
| 防壁 | `enemy_act3_boss_bulwark` | 終焉の王 |
| 処刑 | `enemy_act3_elite_execute` | 深淵の執行者 |
| 城壁 | `enemy_act3_elite_rampart` | 深淵の執行者 |
| 宣告 | `enemy_act3_elite_verdict` | 深淵の執行者・開幕 |
| 粉砕 | `enemy_act3_brute_crush` | 闇鎧騎士 |
| 刺突 | `enemy_act3_grunt_pierce` | 闇兵 |
| 通常攻撃 | `enemy_common_attack` | 共通34体 |
| 連続攻撃 | `enemy_common_double_attack` | 共通6体 |
| 強攻撃 | `enemy_common_heavy_attack` | 共通10体 |
| 臨戦態勢 | `enemy_common_prepare` | 共通13体 |
| 通常防御 | `enemy_common_defend` | 共通34体 |
| 強防御 | `enemy_common_heavy_defend` | 共通8体 |
| 攻勢強化 | `enemy_common_strengthen` | 共通5体 |
| 萎縮付与 | `enemy_common_weaken` | 共通5体 |

## 制作と確認

- OpenAI の組み込み画像生成で各カードを個別に設計した。人物なしの65点は文章のみ。セラの参考2点は採用済みドットと既存立ち絵を参照した。戦闘アニメの流用・左右反転なし。新規原画を全点目視し、カード、紙札、金属札、札状の光を描いていないことを確認した。原画のファイルはすべて生成出力と一致した。
- 配置と縮小率を個別に調整し、面積平均、光と輪郭の補正、減色を行った。通常62点は106×80px、伝説5点は全面112×157px。全67点とも不透明64色。原画、単体PNGそれぞれ67点すべてでハッシュの重複なし。
- 現行絵は配布PNGと照合した。表示用データの名称、コスト、レアリティ、種別、管理番号を定義の有効版と照合し、未強化の本文は既存出力 `tmp/treward-cards.json` の記述を用いた。比較PNG 8枚を読み戻し、左右134枚の単体の原寸・4倍（20,865,120画素）と枠付きの不透明部分（37,942,196画素）が素材と再構成結果に一致した。欠落文字なし。
- 実行環境でNode.jsが起動できなかったため、ドット化にはV8で同じ処理を使用し、Node向け再出力スクリプトの処理本体と照合した。実画面確認、開発サーバー起動、テスト、シミュレーションは行っていない。

## 配布容量

全てPNG本体のバイト合計。実際の配布変更は **0 B**。採用時に単体絵だけを同名で置換する仮定で、原本、比較画像、台帳は配布対象に含めない。

| 範囲 | 現行 | 試作 | 差分 |
|---|---:|---:|---:|
| 本案59点 | 300,610 B | 253,074 B | −47,536 B |
| 参考8点（現行維持） | 35,316 B | 32,447 B | −2,869 B |
| 全67点の単純合計 | 335,926 B | 285,521 B | −50,405 B |

新規原画の保管量は134,264,867 B、比較PNG 8枚は6,182,281 B。採否を一部だけ指定する場合は、本案の表の該当行の差分で計算できる。

## 引き渡し

本体の `.git` が読み取り専用のため、前回のカイン修正 `e04ed58ab234e984e0710f4506e16cc4c99914e8` を親として、試作一式と確認用PNG、この記録だけを `tmp/card-remake-rest-20261215.bundle` に収録。ブランチは `card-remake-rest-20261215`。pushなし。旧作・既存原本・配布ファイルを保持し、ゲームロジック、カード定義、バランス、CPU、通信、サーバー、クライアントには変更を加えていない。
