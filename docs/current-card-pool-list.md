# カードプール一覧（管理番号順）

`node tools/card-codes.mjs` が組込データから作る。**手で直さない。** 管理番号の決まりは [current-card-code-spec.md](current-card-code-spec.md)。

## キャラクター別の報酬

通常報酬はクラス汎用・解放済み全員の共有・本人専用の合計。つかさはチュートリアル専用で共有・専用なし。非表示キャラの開発用ランは目標の対象外。ユニバーサルの通常報酬は別枠。
★はボス報酬の候補数。各キャラの行にはユニバーサル固定 1 種も含む。目標と差はコモン・レア・エピックだけで比べる。

| 対象 | コモン | レア | エピック | ★ | 通常各目標 | 差 |
|---|---:|---:|---:|---:|---:|---|
| 残光剣士セラ | 20 | 20 | 20 | 3 | 20 | 一致 |
| 癒光聖女セレス | 20 | 20 | 20 | 3 | 20 | 一致 |
| 吸魂妖魔リリス | 20 | 20 | 20 | 3 | 20 | 一致 |
| 調律師リラ | 20 | 20 | 20 | 3 | 20 | 一致 |
| 不屈闘体バルド | 20 | 20 | 20 | 3 | 20 | 一致 |
| 鉄衛騎士ミレイユ | 20 | 20 | 20 | 3 | 20 | 一致 |
| 軽業傭兵シルヴィ | 20 | 20 | 20 | 3 | 20 | 一致 |
| 断絶鎌魔カイン | 20 | 20 | 20 | 3 | 20 | 一致 |
| 転相拳士シオン | 20 | 20 | 20 | 3 | 20 | 一致 |
| 錬成術師アルル | 20 | 20 | 20 | 3 | 20 | 一致 |
| 連環道化テオ | 20 | 20 | 20 | 3 | 20 | 一致 |
| 作戦参謀ユノ | 20 | 20 | 20 | 3 | 20 | 一致 |
| 歌言つかさ | 18 | 18 | 18 | 2 | – | – |
| ユニバーサル | 10 | 10 | 10 | 1 | 10 | 一致 |

## 枠ごとの枚数

| 所属 | 枠 | 枚数 | 定数 | 差 |
|---|---|---|---|---|
| `S1D` | 残光剣士セラ 初期デッキ | 5 | 5 種 | 一致 |
| `S2D` | 転相拳士シオン 初期デッキ | 5 | 5 種 | 一致 |
| `S3D` | 断絶鎌魔カイン 初期デッキ | 5 | 5 種 | 一致 |
| `SXW` | ストライカー 汎用 | 33 | – | – |
| `S1K` | 残光剣士セラ 共有 | 9 | – | – |
| `S2K` | 転相拳士シオン 共有 | 6 | – | – |
| `S3K` | 断絶鎌魔カイン 共有 | 6 | – | – |
| `S1P` | 残光剣士セラ 専用 | 6 | – | – |
| `S2P` | 転相拳士シオン 専用 | 6 | – | – |
| `S3P` | 断絶鎌魔カイン 専用 | 6 | – | – |
| `SXV` | ストライカー 特別枠（Legend 等） | 4 | – | – |
| `G1D` | 鉄衛騎士ミレイユ 初期デッキ | 5 | 5 種 | 一致 |
| `G2D` | 軽業傭兵シルヴィ 初期デッキ | 5 | 5 種 | 一致 |
| `G3D` | 不屈闘体バルド 初期デッキ | 5 | 5 種 | 一致 |
| `GXW` | ガーディアン 汎用 | 33 | – | – |
| `G1K` | 鉄衛騎士ミレイユ 共有 | 9 | – | – |
| `G2K` | 軽業傭兵シルヴィ 共有 | 6 | – | – |
| `G3K` | 不屈闘体バルド 共有 | 6 | – | – |
| `G1P` | 鉄衛騎士ミレイユ 専用 | 6 | – | – |
| `G2P` | 軽業傭兵シルヴィ 専用 | 6 | – | – |
| `G3P` | 不屈闘体バルド 専用 | 6 | – | – |
| `GXV` | ガーディアン 特別枠（Legend 等） | 4 | – | – |
| `T1D` | 作戦参謀ユノ 初期デッキ | 5 | 5 種 | 一致 |
| `T2D` | 錬成術師アルル 初期デッキ | 5 | 5 種 | 一致 |
| `T3D` | 連環道化テオ 初期デッキ | 5 | 5 種 | 一致 |
| `TXW` | タクティシャン 汎用 | 33 | – | – |
| `T1K` | 作戦参謀ユノ 共有 | 9 | – | – |
| `T2K` | 錬成術師アルル 共有 | 6 | – | – |
| `T3K` | 連環道化テオ 共有 | 6 | – | – |
| `T1P` | 作戦参謀ユノ 専用 | 6 | – | – |
| `T2P` | 錬成術師アルル 専用 | 6 | – | – |
| `T3P` | 連環道化テオ 専用 | 6 | – | – |
| `TXV` | タクティシャン 特別枠（Legend 等） | 4 | – | – |
| `E1D` | 調律師リラ 初期デッキ | 5 | 5 種 | 一致 |
| `E2D` | 癒光聖女セレス 初期デッキ | 5 | 5 種 | 一致 |
| `E3D` | 吸魂妖魔リリス 初期デッキ | 5 | 5 種 | 一致 |
| `EXW` | エンハンサー 汎用 | 33 | – | – |
| `E1K` | 調律師リラ 共有 | 9 | – | – |
| `E2K` | 癒光聖女セレス 共有 | 6 | – | – |
| `E3K` | 吸魂妖魔リリス 共有 | 6 | – | – |
| `E1P` | 調律師リラ 専用 | 6 | – | – |
| `E2P` | 癒光聖女セレス 専用 | 6 | – | – |
| `E3P` | 吸魂妖魔リリス 専用 | 6 | – | – |
| `EXV` | エンハンサー 特別枠（Legend 等） | 4 | – | – |
| `UXD` | ユニバーサル 基本（全クラス共通） | 2 | 2 種 | 一致 |
| `UXW` | ユニバーサル 汎用 | 30 | – | – |
| `UXV` | ユニバーサル 特別枠（Legend 等） | 1 | – | – |
| `XXH` | カース | 9 | – | – |
| `M1B` | 階層 1 のボスの固有行動 | 19 | – | – |
| `M1F` | 階層 1 の強敵の固有行動 | 19 | – | – |
| `M1Z` | 階層 1 の雑魚・ユニットの固有行動 | 38 | – | – |
| `M2B` | 階層 2 のボスの固有行動 | 10 | – | – |
| `M2F` | 階層 2 の強敵の固有行動 | 7 | – | – |
| `M2Z` | 階層 2 の雑魚・ユニットの固有行動 | 22 | – | – |
| `M3B` | 階層 3 のボスの固有行動 | 3 | – | – |
| `M3F` | 階層 3 の強敵の固有行動 | 3 | – | – |
| `M3Z` | 階層 3 の雑魚・ユニットの固有行動 | 2 | – | – |
| `MXW` | 全ての敵が共通で使う行動 | 9 | – | – |
| `MXZ` | 雑魚・ユニットの固有行動 | 4 | – | – |

## `S1D` 残光剣士セラ 初期デッキ（5）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `S1DCA01` | 抜き打ち | 0 | `striker_basic_quickdraw` |
| `S1DCA02` | 袈裟斬り | 2 | `striker_basic_kesa_slash` |
| `S1DCA03` | 決着斬り | 3 | `striker_basic_finishing_slash` |
| `S1DCS01` | 見切り | 1 | `striker_basic_parry` |
| `S1DCS02` | 踏み込み | 2 | `striker_basic_step` |

## `S2D` 転相拳士シオン 初期デッキ（5）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `S2DCA01` | 寸勁 | 0 | `striker_basic_inch_strike` |
| `S2DCA02` | 動の型 | 1 | `striker_basic_motion_form` |
| `S2DCA03` | 崩拳 | 2 | `striker_basic_crushing_fist` |
| `S2DCA04` | 双掌打 | 3 | `striker_basic_twin_palm` |
| `S2DCS01` | 静の型 | 1 | `striker_basic_calm_form` |

## `S3D` 断絶鎌魔カイン 初期デッキ（5）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `S3DCA01` | 罪科の刃 | 1 | `striker_basic_blade_of_guilt` |
| `S3DCA02` | 断頭 | 2 | `striker_basic_beheading` |
| `S3DCA03` | 刈り払い | 2 | `striker_basic_reaping_sweep` |
| `S3DCS01` | 死出の構え | 1 | `striker_basic_deathly_stance` |
| `S3DCS02` | 怨嗟の帳 | 1 | `striker_basic_grudge_veil` |

## `SXW` ストライカー 汎用（33）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `SXWCA01` | 速突き | 0 | `striker_common_step_in` |
| `SXWCA02` | 連牙 | 1 | `striker_common_chain_fang` |
| `SXWCA03` | 静の太刀 | 1 | `striker_phase_calm_blade` |
| `SXWCA04` | 返し刃 | 1 | `striker_phase_return_edge` |
| `SXWCA05` | 隼の急襲 | 1 | `striker_common_falcon_dive` |
| `SXWCS01` | 流転の構え | 0 | `striker_phase_flowing_stance` |
| `SXWCS02` | 昇破 | 1 | `striker_common_rising_break` |
| `SXWCS03` | 研ぎ澄まし | 1 | `striker_phase_honing` |
| `SXWCS04` | 奔流の構え | 1 | `striker_phase_motion_form` |
| `SXWCS05` | 鎮めの一喝 | 1 | `striker_phase_quelling_shout` |
| `SXWCS06` | 朝露の活力 | 1 | `striker_common_morning_dew` |
| `SXWRA01` | 回転斬り | 1 | `striker_rare_spinning_slash` |
| `SXWRA02` | 刻み上げ | 2 | `striker_rare_rising_flurry` |
| `SXWRA03` | 刃風 | 2 | `striker_sera_ext_blade_gale` |
| `SXWRA04` | 収束斬 | 3 | `striker_rare_converging_slash` |
| `SXWRA05` | 崩し割り | 2 | `striker_rare_fault_line` |
| `SXWRA06` | 双瀑 | 2 | `striker_rare_twin_falls` |
| `SXWRS01` | 気炎 | 1 | `striker_rare_sunder` |
| `SXWRS02` | 迎え撃ち | 2 | `striker_rare_meet_head_on` |
| `SXWRS03` | 水切り | 0 | `striker_rare_silk_step` |
| `SXWRS04` | 返り風 | 1 | `striker_rare_returning_wind` |
| `SXWRP01` | 闘志 | 1 | `striker_rare_fighting_spirit` |
| `SXWEA01` | 一閃終幕 | 3 | `striker_epic_flash_finale` |
| `SXWEA02` | 双流交差 | 1 | `striker_epic_crosscurrent` |
| `SXWEA03` | 三連雷 | 2 | `striker_epic_storm_front` |
| `SXWEA04` | 暁光破 | 2 | `striker_epic_sunbreak` |
| `SXWEA05` | 氷嵐 | 3 | `striker_epic_hailstorm` |
| `SXWES01` | 不動の構え | 3 | `striker_epic_immovable` |
| `SXWES02` | 陣太鼓 | 1 | `striker_epic_pulse` |
| `SXWES03` | 風の門 | 1 | `striker_epic_wind_gate` |
| `SXWES04` | 進軍の角笛 | 2 | `striker_epic_war_horn` |
| `SXWEP01` | 乱舞終式 | 2 | `striker_epic_dance_finale` |
| `SXWEP02` | 残光の舞 | 3 | `striker_sera_ext_afterglow_dance` |

## `S1K` 残光剣士セラ 共有（9）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `S1KCA01` | 烈紅閃 | 1 | `striker_sera_ext_afterglow_flash` |
| `S1KCS01` | 鞘鳴り | 0 | `striker_sera_ext_scabbard_ring` |
| `S1KCS02` | 残像の型 | 1 | `striker_sera_ext_afterimage_form` |
| `S1KRA01` | 燕返し | 1 | `striker_sera_ext_swallow_return` |
| `S1KRS01` | 納刀 | 1 | `striker_sera_ext_sheathing` |
| `S1KRS02` | 月影の呼吸 | 1 | `striker_sera_ext_moonshadow_breath` |
| `S1KEA01` | 光芒一閃 | 2 | `striker_sera_ext_radiant_flash` |
| `S1KES01` | 闘気循環 | 0 | `striker_epic_battle_breath` |
| `S1KES02` | 残光連携 | 2 | `striker_sera_ext_afterglow_link` |

## `S2K` 転相拳士シオン 共有（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `S2KCA01` | 烈火の踏み込み | 1 | `striker_phase_blazing_step` |
| `S2KCS01` | 静水の構え | 1 | `striker_phase_calm_form` |
| `S2KRA01` | 怒涛 | 2 | `striker_phase_surge` |
| `S2KRS01` | 静動の理 | 1 | `striker_phase_principle` |
| `S2KEA01` | 百裂打ち | 3 | `striker_epic_hundred_blows` |
| `S2KES01` | 陰陽流転 | 1 | `striker_phase_yin_yang` |

## `S3K` 断絶鎌魔カイン 共有（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `S3KCA01` | 血刃 | 1 | `striker_cain_ext_blood_edge` |
| `S3KCS01` | 業の盾 | 1 | `striker_cain_ext_karma_guard` |
| `S3KRA01` | 贄斬り | 2 | `striker_cain_ext_offering_slash` |
| `S3KRS01` | 墓標 | 1 | `striker_cain_ext_gravestone` |
| `S3KEA01` | 葬送 | 2 | `striker_cain_ext_funeral_march` |
| `S3KES01` | 咎人の祈り | 1 | `striker_cain_ext_sinners_prayer` |

## `S1P` 残光剣士セラ 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `S1PCA01` | 紅蓮抜刀 | 0 | `striker_sera_crimson_draw` |
| `S1PCS01` | 攻めの呼吸 | 1 | `striker_common_offensive_breath` |
| `S1PRA01` | 残心 | 1 | `striker_rare_composure` |
| `S1PRS01` | 朧残光 | 1 | `striker_sera_hazy_afterglow` |
| `S1PEA01` | 乱れ咲き | 3 | `striker_sera_afterglow_bloom` |
| `S1PES01` | 型写し | 2 | `striker_epic_form_copy` |

## `S2P` 転相拳士シオン 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `S2PCA01` | 双気掌 | 1 | `striker_shion_twin_qi_palm` |
| `S2PCS01` | 転息 | 1 | `striker_shion_breath_shift` |
| `S2PRA01` | 旋風脚 | 1 | `striker_shion_whirlwind_kick` |
| `S2PRS01` | 静動一如 | 1 | `striker_shion_still_motion` |
| `S2PEA01` | 天地返し | 2 | `striker_shion_heaven_earth` |
| `S2PES01` | 明鏡止水 | 2 | `striker_shion_clear_mirror` |

## `S3P` 断絶鎌魔カイン 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `S3PCA01` | 首狩り | 1 | `striker_cain_headhunt` |
| `S3PCS01` | 呪詛の護り | 1 | `striker_cain_curse_ward` |
| `S3PRA01` | 連座 | 1 | `striker_cain_joint_guilt` |
| `S3PRS01` | 怨念の鎖 | 1 | `striker_cain_grudge_chains` |
| `S3PEA01` | 断罪 | 3 | `striker_cain_condemnation` |
| `S3PES01` | 冥府送り | 1 | `striker_cain_netherworld` |

## `SXV` ストライカー 特別枠（Legend 等）（4）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `SXVLA01` | 天下無双 | 2 | `striker_legend_peerless` |
| `SXVLA02` | 緋天一閃 | 3 | `striker_sera_legend_crimson_heaven` |
| `SXVLA03` | 双龍天翔 | 3 | `striker_shion_legend_two_heavens` |
| `SXVLA04` | 終焉の断頭台 | 3 | `striker_cain_legend_final_guillotine` |

## `G1D` 鉄衛騎士ミレイユ 初期デッキ（5）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `G1DCA01` | 返し斬り | 1 | `guardian_basic_return_cut` |
| `G1DCS01` | 足固め | 0 | `guardian_basic_foothold` |
| `G1DCS02` | 堅陣構え | 2 | `guardian_basic_defensive_form` |
| `G1DCS03` | 護衛線 | 3 | `guardian_basic_cover_line` |
| `G1DCS04` | 踏み留まり | 1 | `guardian_basic_brace_bridge` |

## `G2D` 軽業傭兵シルヴィ 初期デッキ（5）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `G2DCA01` | 刃合わせ | 1 | `guardian_basic_blade_bind` |
| `G2DCA02` | 針の一突き | 1 | `guardian_basic_needle_point` |
| `G2DCA03` | 足払い | 2 | `guardian_basic_leg_sweep` |
| `G2DCS01` | すり抜け | 0 | `guardian_basic_slip_past` |
| `G2DCS02` | 身軽な一歩 | 1 | `guardian_basic_light_step` |

## `G3D` 不屈闘体バルド 初期デッキ（5）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `G3DCA01` | 肩当て | 1 | `guardian_basic_shoulder_ram` |
| `G3DCA02` | 叩き落とし | 2 | `guardian_basic_hammer_fist` |
| `G3DCS01` | 拳固め | 0 | `guardian_basic_set_fist` |
| `G3DCS02` | 強がり | 1 | `guardian_basic_brave_face` |
| `G3DCS03` | 大喝 | 1 | `guardian_basic_war_cry` |

## `GXW` ガーディアン 汎用（33）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `GXWCA01` | 盾撃 | 1 | `guardian_common_shield_bash` |
| `GXWCA02` | 受け流し | 2 | `guardian_common_parry` |
| `GXWCA03` | 継ぎ目 | 1 | `guardian_common_seam` |
| `GXWCS01` | 受けの型 | 1 | `guardian_common_defensive_stance` |
| `GXWCS02` | 足場 | 0 | `guardian_common_footing` |
| `GXWCS03` | 門止め | 1 | `guardian_common_gate_lock` |
| `GXWCS04` | 硬化 | 1 | `guardian_common_harden` |
| `GXWCS05` | 砂の堤 | 1 | `guardian_common_sand_dike` |
| `GXWCS06` | 雨宿り | 1 | `guardian_common_shelter` |
| `GXWCS07` | 耐風 | 1 | `guardian_common_windbreak` |
| `GXWCS08` | 石積み | 2 | `guardian_common_stone_stack` |
| `GXWRA01` | 横陣 | 1 | `guardian_rare_shield_line` |
| `GXWRA02` | 弾性 | 1 | `guardian_rare_elasticity` |
| `GXWRA03` | 鋼の鎖 | 1 | `guardian_rare_steel_chain` |
| `GXWRS01` | 反攻 | 0 | `guardian_rare_counteroffensive` |
| `GXWRS02` | 持ち堪え | 1 | `guardian_rare_endure` |
| `GXWRS03` | 防火線 | 1 | `guardian_rare_firebreak` |
| `GXWRS04` | 衝撃吸収 | 1 | `guardian_rare_shock_absorber` |
| `GXWRS05` | 揺るがぬ礎 | 2 | `guardian_rare_foundation` |
| `GXWRS06` | 重ね壁 | 2 | `guardian_rare_layered_wall` |
| `GXWRS07` | 雪囲い | 2 | `guardian_rare_snow_fence` |
| `GXWRP01` | 地固め | 2 | `guardian_rare_groundwork` |
| `GXWEA01` | 城塞砕き | 1 | `guardian_epic_fortress_breaker` |
| `GXWEA02` | 星の鉄床 | 2 | `guardian_epic_star_anvil` |
| `GXWEA03` | 海割り | 3 | `guardian_epic_split_sea` |
| `GXWES01` | 守護圏 | 1 | `guardian_epic_guarding_zone` |
| `GXWES02` | 万年氷 | 2 | `guardian_epic_ancient_ice` |
| `GXWES03` | 天蓋 | 2 | `guardian_epic_canopy` |
| `GXWES04` | 大樹の庇護 | 2 | `guardian_epic_great_tree` |
| `GXWES05` | 天の関 | 2 | `guardian_epic_heaven_gate` |
| `GXWES06` | 絶壁の都 | 3 | `guardian_epic_cliff_city` |
| `GXWEP01` | 要塞化 | 2 | `guardian_epic_fortification` |
| `GXWEP02` | 不動の峰 | 3 | `guardian_epic_still_peak` |

## `G1K` 鉄衛騎士ミレイユ 共有（9）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `G1KCS01` | 青い結び目 | 0 | `guardian_mireille_ext_blue_knot` |
| `G1KCS02` | 盾の手入れ | 1 | `guardian_mireille_ext_polish_shield` |
| `G1KCS03` | 見張り台 | 1 | `guardian_mireille_ext_watchtower` |
| `G1KRA01` | 剣の誓約 | 2 | `guardian_mireille_ext_sword_oath` |
| `G1KRS01` | 蒼の行路 | 1 | `guardian_mireille_ext_azure_route` |
| `G1KRS02` | 白羽の光 | 1 | `guardian_mireille_ext_feather_light` |
| `G1KEA01` | 雷光の剣 | 2 | `guardian_mireille_ext_lightning_sword` |
| `G1KES01` | 青天の翼 | 2 | `guardian_mireille_ext_azure_wings` |
| `G1KEP01` | 風の城塞 | 3 | `guardian_mireille_ext_wind_citadel` |

## `G2K` 軽業傭兵シルヴィ 共有（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `G2KCA01` | 弾む小盾 | 1 | `guardian_sylvie_ext_bouncing_buckler` |
| `G2KCS01` | 軽い足音 | 0 | `guardian_sylvie_ext_light_steps` |
| `G2KRS01` | 風切り布 | 0 | `guardian_sylvie_ext_wind_scarf` |
| `G2KRS02` | 鏡の月 | 2 | `guardian_sylvie_ext_mirror_moon` |
| `G2KEA01` | 白銀の旋風 | 2 | `guardian_sylvie_ext_silver_gale` |
| `G2KES01` | 月の跳躍 | 1 | `guardian_sylvie_ext_lunar_leap` |

## `G3K` 不屈闘体バルド 共有（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `G3KCA01` | 重み | 2 | `guardian_baldo_ext_weight` |
| `G3KCS01` | 巻き直し | 1 | `guardian_baldo_ext_rewrap` |
| `G3KRA01` | 岩を穿つ | 2 | `guardian_baldo_ext_pierce_rock` |
| `G3KRP01` | 焼き入れ | 2 | `guardian_baldo_ext_temper` |
| `G3KEA01` | 金角の轟き | 3 | `guardian_baldo_ext_golden_horns` |
| `G3KES01` | 紅蓮の帯 | 2 | `guardian_baldo_ext_crimson_sash` |

## `G1P` 鉄衛騎士ミレイユ 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `G1PCA01` | 盾の一押し | 1 | `guardian_mireille_shield_shove` |
| `G1PCS01` | 援護姿勢 | 0 | `guardian_common_support_posture` |
| `G1PRS01` | かばい手 | 1 | `guardian_rare_covering_hand` |
| `G1PRS02` | 白翼の陣 | 2 | `guardian_mireille_white_wing` |
| `G1PEA01` | 星降る城門 | 3 | `guardian_mireille_star_gate` |
| `G1PES01` | 不落 | 2 | `guardian_epic_unfallen` |

## `G2P` 軽業傭兵シルヴィ 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `G2PCA01` | 月燕返し | 1 | `guardian_sylvie_swallow_turn` |
| `G2PCS01` | 弾き上げ | 0 | `guardian_sylvie_deflect` |
| `G2PRA01` | 月の水切り | 1 | `guardian_sylvie_skipping_stone` |
| `G2PRS01` | 翻る月 | 1 | `guardian_sylvie_turning_moon` |
| `G2PEA01` | 千の切っ先 | 2 | `guardian_sylvie_thousand_points` |
| `G2PES01` | 月光の綱渡り | 1 | `guardian_sylvie_moon_walk` |

## `G3P` 不屈闘体バルド 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `G3PCA01` | 頭突き | 1 | `guardian_baldo_headbutt` |
| `G3PCS01` | 仁王立ち | 2 | `guardian_baldo_towering_stance` |
| `G3PRA01` | 地響き | 2 | `guardian_baldo_tremor` |
| `G3PRS01` | 鉄の呼吸 | 1 | `guardian_baldo_iron_breath` |
| `G3PEA01` | 猛牛の突進 | 2 | `guardian_baldo_bull_charge` |
| `G3PES01` | 雷つかみ | 2 | `guardian_baldo_catch_lightning` |

## `GXV` ガーディアン 特別枠（Legend 等）（4）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `GXVLA01` | 月下の返し | 2 | `guardian_sylvie_legend_moon_counter` |
| `GXVLA02` | 山砕き | 3 | `guardian_baldo_legend_mountain_breaker` |
| `GXVLS01` | 不落の城塞 | 2 | `guardian_legend_bastion` |
| `GXVLS02` | 蒼天の誓い | 3 | `guardian_mireille_legend_sky_oath` |

## `T1D` 作戦参謀ユノ 初期デッキ（5）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `T1DCA01` | 攪乱射撃 | 0 | `tactician_basic_disrupting_shot` |
| `T1DCA02` | 横撃ち | 1 | `tactician_basic_flank_shot` |
| `T1DCS01` | 迎撃伏策 | 2 | `tactician_basic_counterplan` |
| `T1DCS02` | 反復計画 | 3 | `tactician_basic_recursive_plan` |
| `T1DCS03` | 風読み | 1 | `tactician_basic_read_wind` |

## `T2D` 錬成術師アルル 初期デッキ（5）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `T2DCA01` | 火入れ | 1 | `tactician_basic_kindle` |
| `T2DCA02` | ひと振り | 2 | `tactician_basic_quick_shake` |
| `T2DCS01` | 目利き | 0 | `tactician_basic_appraisal` |
| `T2DCS02` | 採取 | 1 | `tactician_basic_gather_herbs` |
| `T2DCS03` | 煙に巻く | 1 | `tactician_basic_smoke_trick` |

## `T3D` 連環道化テオ 初期デッキ（5）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `T3DCA01` | 輪くぐり | 1 | `tactician_basic_ring_dive` |
| `T3DCA02` | 早業 | 1 | `tactician_basic_sleight_of_hand` |
| `T3DCS01` | 鈴鳴らし | 0 | `tactician_basic_jingle` |
| `T3DCS02` | 幕間 | 1 | `tactician_basic_interlude` |
| `T3DCS03` | 逆立ち | 2 | `tactician_basic_handstand` |

## `TXW` タクティシャン 汎用（33）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `TXWCA01` | 分岐 | 1 | `tactician_common_fork` |
| `TXWCA02` | 待ち針 | 1 | `tactician_common_pin_trap` |
| `TXWCS01` | 先読み | 1 | `tactician_common_foresight` |
| `TXWCS02` | 仕込み盾 | 1 | `tactician_common_prepared_shield` |
| `TXWCS03` | 煙幕 | 1 | `tactician_common_smokescreen` |
| `TXWCS04` | 目印 | 0 | `tactician_common_marker` |
| `TXWCS05` | 抜け道 | 0 | `tactician_common_shortcut` |
| `TXWCS06` | 観測 | 1 | `tactician_common_observe` |
| `TXWCS07` | 順繰り | 1 | `tactician_common_relay` |
| `TXWCS08` | 脚止め | 1 | `tactician_common_tripwire` |
| `TXWCS09` | 風向き | 1 | `tactician_common_wind_shift` |
| `TXWRA01` | 猛毒射撃 | 3 | `tactician_rare_virulent_shot` |
| `TXWRA02` | 急所 | 1 | `tactician_rare_vital_point` |
| `TXWRA03` | 夜襲の刻 | 2 | `tactician_rare_night_raid` |
| `TXWRA04` | 双方向 | 2 | `tactician_rare_two_way` |
| `TXWRS01` | 連環の計 | 2 | `tactician_rare_chain_plan` |
| `TXWRS02` | 地下水路 | 1 | `tactician_rare_aqueduct` |
| `TXWRS03` | 囮 | 1 | `tactician_rare_decoy` |
| `TXWRS04` | 誘導 | 1 | `tactician_rare_guide` |
| `TXWRS05` | 組み替え | 1 | `tactician_rare_rearrange` |
| `TXWRS06` | 足取り | 1 | `tactician_rare_tracks` |
| `TXWRP01` | 合図 | 1 | `tactician_rare_signal` |
| `TXWEA01` | 重層防衛 | 2 | `tactician_epic_layered_defense` |
| `TXWEA02` | 決めの一手 | 2 | `tactician_epic_decisive_move` |
| `TXWEA03` | 遠雷の合図 | 2 | `tactician_epic_distant_thunder` |
| `TXWEA04` | 雷の回路 | 3 | `tactician_epic_storm_circuit` |
| `TXWES01` | 毒計終幕 | 1 | `tactician_epic_venomous_finale` |
| `TXWES02` | 時を束ねる | 2 | `tactician_epic_bind_time` |
| `TXWES03` | 封鎖 | 2 | `tactician_epic_blockade` |
| `TXWES04` | 未来の扉 | 2 | `tactician_epic_future_door` |
| `TXWES05` | 大転換 | 2 | `tactician_epic_reversal` |
| `TXWES06` | 星読みの夜 | 2 | `tactician_epic_star_reading` |
| `TXWES07` | 天秤の逆転 | 2 | `tactician_epic_tip_scales` |

## `T1K` 作戦参謀ユノ 共有（9）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `T1KCA01` | 狙い処 | 0 | `tactician_yuno_ext_aim_point` |
| `T1KCA02` | 予備の矢 | 1 | `tactician_yuno_ext_spare_arrow` |
| `T1KCS01` | 罠の糸 | 1 | `tactician_yuno_ext_trap_wire` |
| `T1KRA01` | 夜の照準 | 1 | `tactician_yuno_ext_night_sight` |
| `T1KRS01` | 追い風の矢 | 1 | `tactician_yuno_ext_arrow_wind` |
| `T1KRS02` | 二重の罠 | 2 | `tactician_yuno_ext_double_trap` |
| `T1KEA01` | 流星の矢 | 2 | `tactician_yuno_ext_meteor_arrow` |
| `T1KEA02` | 万里の射線 | 3 | `tactician_yuno_ext_long_sight` |
| `T1KES01` | 森の眼 | 1 | `tactician_yuno_ext_forest_eye` |

## `T2K` 錬成術師アルル 共有（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `T2KCA01` | 試し割り | 1 | `tactician_arle_ext_test_break` |
| `T2KCS01` | 泡の色 | 0 | `tactician_arle_ext_bubble_hue` |
| `T2KRA01` | 反応熱 | 1 | `tactician_arle_ext_reaction_heat` |
| `T2KRS01` | 分離 | 1 | `tactician_arle_ext_separation` |
| `T2KES01` | 極光の雫 | 2 | `tactician_arle_ext_aurora_drop` |
| `T2KES02` | 結晶樹 | 2 | `tactician_arle_ext_crystal_tree` |

## `T3K` 連環道化テオ 共有（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `T3KCA01` | 知恵の輪 | 1 | `tactician_theo_ext_puzzle_ring` |
| `T3KCS01` | 鈴の合図 | 1 | `tactician_theo_ext_bell_signal` |
| `T3KRA01` | 火花の輪 | 1 | `tactician_theo_ext_spark_ring` |
| `T3KRS01` | 喝采 | 2 | `tactician_theo_ext_applause` |
| `T3KEA01` | 夜空の舞台 | 2 | `tactician_theo_ext_night_stage` |
| `T3KES01` | 無限の輪 | 2 | `tactician_theo_ext_endless_ring` |

## `T1P` 作戦参謀ユノ 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `T1PCA01` | 目星 | 1 | `tactician_yuno_mark_target` |
| `T1PCS01` | 伏刃 | 2 | `tactician_common_hidden_blade` |
| `T1PRA01` | 跳弾 | 2 | `tactician_yuno_ricochet` |
| `T1PRS01` | 夜明けの策 | 1 | `tactician_rare_dawn_scheme` |
| `T1PEA01` | 一斉射 | 3 | `tactician_yuno_volley` |
| `T1PES01` | 計略回収 | 3 | `tactician_epic_recover_scheme` |

## `T2P` 錬成術師アルル 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `T2PCA01` | 鉱石粉砕 | 1 | `tactician_arle_pulverize` |
| `T2PCS01` | 滴定 | 1 | `tactician_arle_titration` |
| `T2PRA01` | 沸騰 | 2 | `tactician_arle_boiling_point` |
| `T2PRS01` | 凍る雫 | 1 | `tactician_arle_frozen_drop` |
| `T2PEA01` | 大爆発 | 3 | `tactician_arle_great_blast` |
| `T2PES01` | 星の蒸留 | 2 | `tactician_arle_stellar_distillation` |

## `T3P` 連環道化テオ 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `T3PCS01` | 指回し | 0 | `tactician_theo_spinning_finger` |
| `T3PCS02` | とんぼ返り | 1 | `tactician_theo_flip` |
| `T3PRA01` | 火の輪 | 2 | `tactician_theo_fire_ring` |
| `T3PRS01` | すり替え | 1 | `tactician_theo_switcheroo` |
| `T3PEA01` | 終幕の礼 | 2 | `tactician_theo_curtain_call` |
| `T3PES01` | 星渡り | 1 | `tactician_theo_star_crossing` |

## `TXV` タクティシャン 特別枠（Legend 等）（4）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `TXVLA01` | 空中大回転 | 2 | `tactician_theo_legend_grand_orbit` |
| `TXVLA02` | 天を射る | 2 | `tactician_yuno_legend_pierce_heaven` |
| `TXVLS01` | 神算鬼謀 | 0 | `tactician_legend_stratagem` |
| `TXVLS02` | 極彩の一滴 | 2 | `tactician_arle_legend_prism_drop` |

## `E1D` 調律師リラ 初期デッキ（5）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `E1DCA01` | 朝の一音 | 1 | `enhancer_basic_morning_note` |
| `E1DCA02` | 花の舞 | 2 | `enhancer_basic_petal_dance` |
| `E1DCS01` | 予備調律 | 0 | `enhancer_basic_preparation` |
| `E1DCS02` | 余韻の賛歌 | 3 | `enhancer_basic_afterglow_hymn` |
| `E1DCP01` | 自己調律 | 2 | `enhancer_basic_self_attunement` |

## `E2D` 癒光聖女セレス 初期デッキ（5）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `E2DCA01` | 灯火 | 1 | `enhancer_basic_lamplight` |
| `E2DCA02` | 朝露払い | 2 | `enhancer_basic_clear_path` |
| `E2DCS01` | 道しるべ | 0 | `enhancer_basic_guiding_light` |
| `E2DCS02` | 花の祈り | 1 | `enhancer_basic_flower_prayer` |
| `E2DCS03` | 陽だまり | 1 | `enhancer_basic_sunshine` |

## `E3D` 吸魂妖魔リリス 初期デッキ（5）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `E3DCA01` | 誘い火 | 0 | `enhancer_basic_lure_flame` |
| `E3DCA02` | 爪先の火 | 1 | `enhancer_basic_spark_kick` |
| `E3DCA03` | 尾の一振り | 2 | `enhancer_basic_tail_sweep` |
| `E3DCS01` | 宵待ち | 1 | `enhancer_basic_dusk_vigil` |
| `E3DCS02` | 夜の帳 | 1 | `enhancer_basic_night_veil` |

## `EXW` エンハンサー 汎用（33）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `EXWCS01` | 余韻の護り | 1 | `enhancer_common_afterglow_guard` |
| `EXWCS02` | 応急処置 | 1 | `enhancer_common_first_aid` |
| `EXWCS03` | 活力注入 | 1 | `enhancer_common_vitality_infusion` |
| `EXWCS04` | 澄んだ音 | 0 | `enhancer_common_clear_tone` |
| `EXWCS05` | 深呼吸 | 0 | `enhancer_common_deep_breath` |
| `EXWCS06` | 恵みの風 | 1 | `enhancer_common_fresh_wind` |
| `EXWCS07` | 潤い | 1 | `enhancer_common_moisture` |
| `EXWCS08` | 休息 | 1 | `enhancer_common_repose` |
| `EXWCS09` | 芽吹き | 1 | `enhancer_common_sprout` |
| `EXWCS10` | ぬくもり | 1 | `enhancer_common_warmth` |
| `EXWCS11` | 滋養 | 2 | `enhancer_common_nourishment` |
| `EXWRA01` | 燃え移り | 1 | `enhancer_rare_spread_flame` |
| `EXWRS01` | 再生処置 | 1 | `enhancer_rare_regeneration_treatment` |
| `EXWRS02` | 残響結界 | 2 | `enhancer_rare_afterglow_barrier` |
| `EXWRS03` | 励起波 | 2 | `enhancer_rare_excitation_wave` |
| `EXWRS04` | 接ぎ木 | 1 | `enhancer_rare_graft` |
| `EXWRS05` | 渡り蝶 | 1 | `enhancer_rare_migrating_wings` |
| `EXWRS06` | 豊穣 | 2 | `enhancer_rare_harvest` |
| `EXWRS07` | 命の水 | 2 | `enhancer_rare_living_water` |
| `EXWRS08` | 清めの泉 | 2 | `enhancer_rare_pure_spring` |
| `EXWRS09` | 目覚めの風 | 2 | `enhancer_rare_waking_wind` |
| `EXWRP01` | 重奏 | 2 | `enhancer_rare_duet` |
| `EXWES01` | 不滅の余韻 | 2 | `enhancer_epic_immortal_afterglow` |
| `EXWES02` | 命綱 | 2 | `enhancer_epic_lifeline` |
| `EXWES03` | 永遠の春 | 2 | `enhancer_epic_eternal_spring` |
| `EXWES04` | 満ち潮 | 2 | `enhancer_epic_high_tide` |
| `EXWES05` | 奇跡の繭 | 2 | `enhancer_epic_miracle_cocoon` |
| `EXWES06` | 太陽の種 | 2 | `enhancer_epic_sun_seed` |
| `EXWES07` | 恵みの雨 | 3 | `enhancer_epic_blessed_rain` |
| `EXWES08` | 大地の鼓動 | 3 | `enhancer_epic_heartbeat` |
| `EXWES09` | 天地の息吹 | 3 | `enhancer_epic_world_breath` |
| `EXWEP01` | 共鳴槽 | 3 | `enhancer_epic_resonance_chamber` |
| `EXWEP02` | 星の継承 | 2 | `enhancer_epic_star_legacy` |

## `E1K` 調律師リラ 共有（9）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `E1KCA01` | 調べの跡 | 1 | `enhancer_lyra_ext_melody_trace` |
| `E1KCS01` | 爪弾き | 0 | `enhancer_lyra_ext_pluck` |
| `E1KCS02` | 星飾り | 1 | `enhancer_lyra_ext_star_charm` |
| `E1KRS01` | 藤の風 | 1 | `enhancer_lyra_ext_violet_breeze` |
| `E1KRS02` | 共鳴の弦 | 2 | `enhancer_lyra_ext_echo_string` |
| `E1KRS03` | 夜想曲 | 2 | `enhancer_lyra_ext_nocturne` |
| `E1KES01` | 夜をほどく | 2 | `enhancer_lyra_ext_unravel_night` |
| `E1KES02` | 天の楽章 | 3 | `enhancer_lyra_ext_celestial_score` |
| `E1KEP01` | 星の竪琴 | 2 | `enhancer_lyra_ext_star_harp` |

## `E2K` 癒光聖女セレス 共有（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `E2KCS01` | 露の冠 | 1 | `enhancer_ceres_ext_dew_crown` |
| `E2KCS02` | 小さな灯 | 1 | `enhancer_ceres_ext_small_lamp` |
| `E2KRS01` | 朝露の雫 | 1 | `enhancer_ceres_ext_dew_drop` |
| `E2KRS02` | 白花の灯籠 | 2 | `enhancer_ceres_ext_lily_lantern` |
| `E2KES01` | 光の花道 | 2 | `enhancer_ceres_ext_light_path` |
| `E2KES02` | 太陽の揺り籠 | 3 | `enhancer_ceres_ext_solar_cradle` |

## `E3K` 吸魂妖魔リリス 共有（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `E3KCA01` | 魂の火種 | 0 | `enhancer_lilith_ext_soul_spark` |
| `E3KCS01` | 月の耳飾り | 1 | `enhancer_lilith_ext_moon_earring` |
| `E3KRA01` | 三日月の影 | 1 | `enhancer_lilith_ext_crescent_shadow` |
| `E3KRA02` | 宵の宝玉 | 2 | `enhancer_lilith_ext_dusk_jewel` |
| `E3KEA01` | 蝕の宝石 | 2 | `enhancer_lilith_ext_eclipse_gem` |
| `E3KEA02` | 魂の嵐 | 3 | `enhancer_lilith_ext_soul_storm` |

## `E1P` 調律師リラ 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `E1PCS01` | 調律 | 0 | `enhancer_common_tuning` |
| `E1PCS02` | 弦の囁き | 1 | `enhancer_lyra_whispering_strings` |
| `E1PRS01` | 共振 | 1 | `enhancer_rare_resonation` |
| `E1PRS02` | 波紋の歌 | 2 | `enhancer_lyra_ripple_song` |
| `E1PES01` | 大共鳴 | 2 | `enhancer_epic_grand_resonance` |
| `E1PES02` | 天空の合奏 | 3 | `enhancer_lyra_sky_ensemble` |

## `E2P` 癒光聖女セレス 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `E2PCS01` | 白い息 | 0 | `enhancer_ceres_white_breath` |
| `E2PCS02` | 木漏れの庭 | 1 | `enhancer_ceres_sunlit_garden` |
| `E2PRS01` | 花明かり | 1 | `enhancer_ceres_flower_light` |
| `E2PRS02` | 光の織り手 | 2 | `enhancer_ceres_light_weaver` |
| `E2PEA01` | 明けの明星 | 2 | `enhancer_ceres_morning_star` |
| `E2PES01` | 春の奇跡 | 3 | `enhancer_ceres_spring_miracle` |

## `E3P` 吸魂妖魔リリス 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `E3PCA01` | 指遊び | 1 | `enhancer_lilith_finger_flame` |
| `E3PCS01` | 眼差し | 1 | `enhancer_lilith_gaze` |
| `E3PRA01` | 蝙蝠の群れ | 2 | `enhancer_lilith_bat_swarm` |
| `E3PRS01` | 魂の鏡 | 1 | `enhancer_lilith_soul_mirror` |
| `E3PEA01` | 深紅の月 | 2 | `enhancer_lilith_blood_moon` |
| `E3PEA02` | 魂の奔流 | 3 | `enhancer_lilith_soul_torrent` |

## `EXV` エンハンサー 特別枠（Legend 等）（4）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `EXVLA01` | 宵闇の渦 | 3 | `enhancer_lilith_legend_dusk_vortex` |
| `EXVLS01` | 銀河の奏で | 2 | `enhancer_lyra_legend_galaxy_song` |
| `EXVLS02` | 黎明の灯 | 3 | `enhancer_ceres_legend_dawn_lamp` |
| `EXVLP01` | 天上の讃歌 | 1 | `enhancer_legend_hymn` |

## `UXD` ユニバーサル 基本（全クラス共通）（2）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `UXDCA01` | 攻撃の基本 | 1 | `universal_basic_attack` |
| `UXDCS01` | 防御の基本 | 1 | `universal_basic_defense` |

## `UXW` ユニバーサル 汎用（30）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `UXWCA01` | 小突き | 0 | `universal_common_jab` |
| `UXWCA02` | 気合い打ち | 1 | `universal_common_precise_strike` |
| `UXWCA03` | 重い一撃 | 2 | `universal_common_heavy_strike` |
| `UXWCA04` | 力任せ | 3 | `universal_common_full_force` |
| `UXWCS01` | 身構え | 0 | `universal_common_brace` |
| `UXWCS02` | 即応 | 0 | `universal_common_immediate_response` |
| `UXWCS03` | 構え直し | 1 | `universal_common_rebrace` |
| `UXWCS04` | 踏ん張り | 2 | `universal_common_hold_ground` |
| `UXWCS05` | 惑わしの胞子 | 1 | `universal_common_foxfire` |
| `UXWCS06` | 磨き上げ | 1 | `universal_common_polish` |
| `UXWRA01` | 牽制 | 1 | `universal_rare_deterrence` |
| `UXWRA02` | なぎ払い | 1 | `universal_rare_sweeping_cut` |
| `UXWRA03` | 露払い | 2 | `universal_rare_sweep` |
| `UXWRA04` | 三段突き | 2 | `universal_rare_triple_thrust` |
| `UXWRS01` | 装備点検 | 1 | `universal_rare_equipment_check` |
| `UXWRS02` | 予備動作 | 1 | `universal_rare_preparatory_motion` |
| `UXWRS03` | 備え | 1 | `universal_rare_readiness` |
| `UXWRS04` | 鉄壁 | 3 | `universal_rare_iron_wall` |
| `UXWRS05` | 螺旋焼印 | 1 | `universal_rare_firebrand` |
| `UXWRS06` | 追い風 | 1 | `universal_rare_tailwind` |
| `UXWEA01` | 突破口 | 2 | `universal_epic_breakthrough` |
| `UXWEA02` | 旋風斬 | 2 | `universal_epic_whirlwind` |
| `UXWEA03` | 渾身の一撃 | 3 | `universal_epic_all_in` |
| `UXWES01` | 再構成 | 0 | `universal_epic_reconstruction` |
| `UXWES02` | 自由連結 | 1 | `universal_epic_free_link` |
| `UXWES03` | 一息 | 1 | `universal_epic_second_wind` |
| `UXWES04` | 要塞の構え | 2 | `universal_epic_fortress_stance` |
| `UXWES05` | 総力防御 | 3 | `universal_epic_total_defense` |
| `UXWES06` | 月の泉 | 1 | `universal_epic_moonwell` |
| `UXWES07` | 破音の鐘 | 2 | `universal_epic_glass_bell` |

## `UXV` ユニバーサル 特別枠（Legend 等）（1）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `UXVLS01` | 黄金の夜明け | 1 | `universal_legend_golden_dawn` |

## `XXH` カース（9）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `XXHXH01` | 烙印 | – | `curse_brand` |
| `XXHXH02` | 後悔 | – | `curse_regret` |
| `XXHXH03` | 重荷 | 2 | `curse_burden` |
| `XXHXH04` | 強欲 | 0 | `curse_avarice` |
| `XXHXH05` | 恐怖 | 0 | `curse_dread` |
| `XXHXH06` | 眩暈 | 0 | `curse_vertigo` |
| `XXHXH07` | 鈍痛 | 1 | `curse_ache` |
| `XXHXH08` | 忘却 | 1 | `curse_oblivion` |
| `XXHXH09` | 断絶 | 1 | `curse_severance` |

## `M1B` 階層 1 のボスの固有行動（19）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M1BXA01` | 猛撃 | 1 | `enemy_guardian_golem_fierce_bash` |
| `M1BXA02` | 双撃 | 1 | `enemy_guardian_golem_twin_slam` |
| `M1BXA03` | 分裂 | 1 | `enemy_six_ghost_divider` |
| `M1BXA04` | 業火 | 1 | `enemy_six_ghost_inferno` |
| `M1BXA05` | 叩き潰し | 1 | `enemy_slime_king_slam` |
| `M1BXA06` | 未返の帳 | 1 | `enemy_lost_registrar_ledger` |
| `M1BXA07` | 朱の落款 | 1 | `enemy_lost_registrar_seal` |
| `M1BXA08` | 願の実落とし | 1 | `enemy_root_gate_fall` |
| `M1BXA09` | 門叩き | 1 | `enemy_root_gate_knock` |
| `M1BXA10` | 赦しの三声 | 1 | `enemy_vow_lion_absolve` |
| `M1BXA11` | 裁きの一牙 | 1 | `enemy_vow_lion_judge` |
| `M1BXS01` | 防御形態 | 1 | `enemy_guardian_golem_defensive_mode` |
| `M1BXS02` | 鼓舞 | 1 | `enemy_six_ghost_embolden` |
| `M1BXS03` | 分裂 | 1 | `enemy_slime_king_divide` |
| `M1BXS04` | 咆哮 | 1 | `enemy_slime_king_roar` |
| `M1BXS05` | 怨嗟 | 1 | `enemy_six_ghost_grudge` |
| `M1BXS06` | 名消しの筆 | 1 | `enemy_lost_registrar_erase` |
| `M1BXS07` | 根締め | 1 | `enemy_root_gate_root` |
| `M1BXS08` | 守りの誓い | 1 | `enemy_vow_lion_oath` |

## `M1F` 階層 1 の強敵の固有行動（19）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M1FXA01` | 突進 | 1 | `enemy_hobgoblin_rush` |
| `M1FXA02` | 鉄拳 | 1 | `enemy_iron_golem_a_iron_fist` |
| `M1FXA03` | 鉄槌 | 1 | `enemy_iron_golem_b_hammer_swing` |
| `M1FXA04` | 要塞化 | 1 | `enemy_iron_golem_c_fortify` |
| `M1FXA05` | 地鳴らし | 1 | `enemy_iron_golem_c_ground_pound` |
| `M1FXA06` | 火炎の息 | 1 | `enemy_sleeping_dragon_fire_breath` |
| `M1FXA07` | 尾の一撃 | 1 | `enemy_sleeping_dragon_tail_swipe` |
| `M1FXA08` | 盾の縁 | 1 | `enemy_day_fox_rim` |
| `M1FXA09` | 撥ね弦 | 1 | `enemy_harp_hart_note` |
| `M1FXA10` | 筆圧 | 1 | `enemy_ink_porter_quill` |
| `M1FXA11` | 月の欠け牙 | 1 | `enemy_night_wolf_fang` |
| `M1FXS01` | 咆哮 | 1 | `enemy_hobgoblin_bellow` |
| `M1FXS02` | 装甲 | 1 | `enemy_iron_golem_a_plating` |
| `M1FXS03` | 過熱 | 1 | `enemy_iron_golem_b_overheat` |
| `M1FXS04` | まどろみ | 1 | `enemy_sleeping_dragon_slumber` |
| `M1FXS05` | 日覆い | 1 | `enemy_day_fox_sun` |
| `M1FXS06` | 角弦調べ | 1 | `enemy_harp_hart_tune` |
| `M1FXS07` | 余白の疼き | 1 | `enemy_ink_porter_margin` |
| `M1FXS08` | 旗上げ | 1 | `enemy_night_wolf_banner` |

## `M1Z` 階層 1 の雑魚・ユニットの固有行動（38）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M1ZXA01` | 背刺し | 1 | `enemy_bandit_backstab` |
| `M1ZXA02` | 跳ね回り | 1 | `enemy_big_slime_bounce` |
| `M1ZXA03` | 急降下 | 1 | `enemy_cave_bat_b_dive` |
| `M1ZXA04` | 闇の一撃 | 1 | `enemy_dark_cultist_dark_strike` |
| `M1ZXA05` | 投げナイフ | 1 | `enemy_goblin_c_throw_knife` |
| `M1ZXA06` | 棍棒打ち | 1 | `enemy_ogre_club_smash` |
| `M1ZXA07` | 火炎体当たり | 1 | `enemy_slime_spike_s_flame_tackle` |
| `M1ZXA08` | 露の泡 | 1 | `enemy_dew_toad_bubble` |
| `M1ZXA09` | 鍵折り | 1 | `enemy_key_pilgrim_lock` |
| `M1ZXA10` | 熾火突き | 1 | `enemy_kiln_boar_cinder` |
| `M1ZXA11` | 飛び灯 | 1 | `enemy_lantern_carp_embers` |
| `M1ZXA12` | 寝返り蹴り | 1 | `enemy_moon_dormouse_startle` |
| `M1ZXA13` | 二枚花 | 1 | `enemy_orchid_reaper_reap` |
| `M1ZXA14` | 針の雨 | 1 | `enemy_pin_kingfisher_needles` |
| `M1ZXA15` | 鏡の割れ目 | 1 | `enemy_split_heron_cleave` |
| `M1ZXA16` | 逆しま風 | 1 | `enemy_vane_chick_gust` |
| `M1ZXA17` | ひと刻み | 1 | `enemy_votive_hare_beat` |
| `M1ZXS01` | 雄叫び | 1 | `enemy_blue_orc_war_cry` |
| `M1ZXS02` | 金切り声 | 1 | `enemy_cave_bat_a_screech` |
| `M1ZXS03` | 詠唱 | 1 | `enemy_dark_cultist_incantation` |
| `M1ZXS04` | 遠吠え | 1 | `enemy_dire_wolf_howl` |
| `M1ZXS05` | 挑発 | 1 | `enemy_goblin_a_taunt` |
| `M1ZXS06` | 隠れる | 1 | `enemy_goblin_b_hide` |
| `M1ZXS07` | 咆哮 | 1 | `enemy_jaw_worm_bellow` |
| `M1ZXS08` | 丸まる | 1 | `enemy_louse_red_curl` |
| `M1ZXS09` | 胞子雲 | 1 | `enemy_mushroom_a_spore_cloud` |
| `M1ZXS10` | 胞子の衣 | 1 | `enemy_mushroom_b_sporecoat` |
| `M1ZXS11` | 激昂 | 1 | `enemy_red_orc_rage` |
| `M1ZXS12` | 舐める | 1 | `enemy_slime_acid_s_lick` |
| `M1ZXS13` | すり取り | 1 | `enemy_bandit_pickpocket` |
| `M1ZXS14` | 早足拍子 | 1 | `enemy_acorn_drummer_march` |
| `M1ZXS15` | 晶の脱ぎ殻 | 1 | `enemy_amethyst_stag_molt` |
| `M1ZXS16` | 棘の裾 | 1 | `enemy_briar_dancer_thorn` |
| `M1ZXS17` | 福の回し飲み | 1 | `enemy_ladle_tanuki_serve` |
| `M1ZXS18` | 石臼まわし | 1 | `enemy_mill_tortoise_grind` |
| `M1ZXS19` | 年輪戻し | 1 | `enemy_sap_gardener_water` |
| `M1ZXS20` | 関銭取り | 1 | `enemy_tithe_hook_tithe` |
| `M1ZXS21` | 目くら印 | 1 | `enemy_wax_moth_stamp` |

## `M2B` 階層 2 のボスの固有行動（10）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M2BXA01` | 突撃 | 1 | `enemy_act2_boss_charge` |
| `M2BXA02` | 一斉射撃 | 1 | `enemy_act2_boss_volley` |
| `M2BXA03` | 視線独占 | 1 | `enemy_kyoshoku_c20_rouge` |
| `M2BXA04` | 幻影 | 1 | `enemy_kyoshoku_c20_screen` |
| `M2BXA05` | 経路変更 | 1 | `enemy_kyoshoku_c21_route` |
| `M2BXA06` | 電池 | 1 | `enemy_kyoshoku_c22_cell` |
| `M2BXA07` | 電弧 | 1 | `enemy_kyoshoku_c22_spark` |
| `M2BXS01` | 要塞化 | 1 | `enemy_act2_boss_fortify` |
| `M2BXS02` | 始動 | 1 | `enemy_kyoshoku_c22_boot` |
| `M2BXS03` | 発電 | 1 | `enemy_kyoshoku_c22_plant` |

## `M2F` 階層 2 の強敵の固有行動（7）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M2FXA01` | 重撃 | 1 | `enemy_act2_elite_heavy` |
| `M2FXA02` | 急発進 | 1 | `enemy_kyoshoku_c16_drive` |
| `M2FXA03` | 増幅 | 1 | `enemy_kyoshoku_c17_amp` |
| `M2FXA04` | 音圧 | 1 | `enemy_kyoshoku_c17_wave` |
| `M2FXA05` | 制圧 | 1 | `enemy_kyoshoku_c18_secure` |
| `M2FXA06` | 汚泥 | 1 | `enemy_kyoshoku_c19_sludge` |
| `M2FXS01` | 構え | 1 | `enemy_act2_elite_stance` |

## `M2Z` 階層 2 の雑魚・ユニットの固有行動（22）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M2ZXA01` | 叩きつけ | 1 | `enemy_act2_brute_smash` |
| `M2ZXA02` | 斬撃 | 1 | `enemy_act2_grunt_slash` |
| `M2ZXA03` | 追尾光 | 1 | `enemy_kyoshoku_c01_lock` |
| `M2ZXA04` | 缶弾 | 1 | `enemy_kyoshoku_c02_can` |
| `M2ZXA05` | 黄 | 1 | `enemy_kyoshoku_c03_yellow` |
| `M2ZXA06` | 電牙 | 1 | `enemy_kyoshoku_c04_bite` |
| `M2ZXA07` | 追跡 | 1 | `enemy_kyoshoku_c04_hunt` |
| `M2ZXA08` | 漏電 | 1 | `enemy_kyoshoku_c05_bolt` |
| `M2ZXA09` | 通行止め | 1 | `enemy_kyoshoku_c08_close` |
| `M2ZXA10` | 三連着信 | 1 | `enemy_kyoshoku_c09_ring` |
| `M2ZXA11` | 死角狙い | 1 | `enemy_kyoshoku_c10_eye` |
| `M2ZXA12` | 検札 | 1 | `enemy_kyoshoku_c11_ticket` |
| `M2ZXA13` | 誘蛾灯 | 1 | `enemy_kyoshoku_c12_flame` |
| `M2ZXA14` | コイン弾 | 1 | `enemy_kyoshoku_c14_coin` |
| `M2ZXA15` | リール回転 | 1 | `enemy_kyoshoku_c14_spin` |
| `M2ZXA16` | 盾剥がし | 1 | `enemy_kyoshoku_c15_crush` |
| `M2ZXS01` | 青 | 1 | `enemy_kyoshoku_c03_blue` |
| `M2ZXS02` | 投影 | 1 | `enemy_kyoshoku_c06_holo` |
| `M2ZXS03` | 応援 | 1 | `enemy_kyoshoku_c06_idol` |
| `M2ZXS04` | 洗浄 | 1 | `enemy_kyoshoku_c07_clean` |
| `M2ZXS05` | 遮断板 | 1 | `enemy_kyoshoku_c08_gate` |
| `M2ZXS06` | 買い取り | 1 | `enemy_kyoshoku_c13_trade` |

## `M3B` 階層 3 のボスの固有行動（3）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M3BXA01` | 嵐撃 | 1 | `enemy_act3_boss_storm` |
| `M3BXA02` | 憤怒 | 1 | `enemy_act3_boss_wrath` |
| `M3BXS01` | 防壁 | 1 | `enemy_act3_boss_bulwark` |

## `M3F` 階層 3 の強敵の固有行動（3）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M3FXA01` | 処刑 | 1 | `enemy_act3_elite_execute` |
| `M3FXS01` | 城壁 | 1 | `enemy_act3_elite_rampart` |
| `M3FXS02` | 宣告 | 1 | `enemy_act3_elite_verdict` |

## `M3Z` 階層 3 の雑魚・ユニットの固有行動（2）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M3ZXA01` | 粉砕 | 1 | `enemy_act3_brute_crush` |
| `M3ZXA02` | 刺突 | 1 | `enemy_act3_grunt_pierce` |

## `MXW` 全ての敵が共通で使う行動（9）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `MXWXA01` | 通常攻撃 | 1 | `enemy_common_attack` |
| `MXWXA02` | 連続攻撃 | 1 | `enemy_common_double_attack` |
| `MXWXA03` | 強攻撃 | 1 | `enemy_common_heavy_attack` |
| `MXWXA04` | 黄・味方 | 1 | `enemy_kyoshoku_c03_yellow_ally` |
| `MXWXS01` | 臨戦態勢 | 0 | `enemy_common_prepare` |
| `MXWXS02` | 通常防御 | 1 | `enemy_common_defend` |
| `MXWXS03` | 強防御 | 1 | `enemy_common_heavy_defend` |
| `MXWXS04` | 攻勢強化 | 1 | `enemy_common_strengthen` |
| `MXWXS05` | 萎縮付与 | 1 | `enemy_common_weaken` |

## `MXZ` 雑魚・ユニットの固有行動（4）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `MXZXA01` | 鬼火 | 0 | `wisp_will_o_wisp` |
| `MXZXA02` | 火花 | 1 | `wisp_spark` |
| `MXZXA03` | 散火 | 2 | `wisp_scatterflame` |
| `MXZXS01` | 燐盾 | 1 | `wisp_aegis` |
