# カードプール一覧（管理番号順）

`node tools/card-codes.mjs` が組込データから作る。**手で直さない。** 管理番号の決まりは [current-card-code-spec.md](current-card-code-spec.md)。

## キャラクター別の報酬

同じクラスの共有を全て含み、初期デッキ専用は除く。★は別抽選のレジェンダリー（各行の所属のみ）。各目標は通常報酬のレア度ごとに適用し、ユニバーサルは★も含む。

| 対象 | コモン | レア | エピック | ★ | 各目標 | 差 |
|---|---:|---:|---:|---:|---:|---|
| 残光剣士セラ | 20 | 20 | 20 | 2 | 20 | 一致 |
| 調律師リラ | 4 | 4 | 4 | 1 | 20 | コモン −16、レア −16、エピック −16 |
| 鉄衛騎士ミレイユ | 4 | 4 | 4 | 1 | 20 | コモン −16、レア −16、エピック −16 |
| 断絶鎌魔カイン | 20 | 20 | 20 | 2 | 20 | 一致 |
| 転相拳士シオン | 20 | 20 | 20 | 2 | 20 | 一致 |
| 作戦参謀ユノ | 4 | 4 | 4 | 1 | 20 | コモン −16、レア −16、エピック −16 |
| 歌言つかさ | 20 | 20 | 20 | 1 | 20 | 一致 |
| ユニバーサル | 10 | 10 | 10 | 10 | 10 | 一致 |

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
| `S0P` | 歌言つかさ 専用 | 6 | – | – |
| `S1P` | 残光剣士セラ 専用 | 6 | – | – |
| `S2P` | 転相拳士シオン 専用 | 6 | – | – |
| `S3P` | 断絶鎌魔カイン 専用 | 6 | – | – |
| `SXV` | ストライカー 特別枠（Legend 等） | 4 | – | – |
| `G1D` | 鉄衛騎士ミレイユ 初期デッキ | 3 | 5 種 | −2 種 |
| `GXW` | ガーディアン 汎用 | 9 | – | – |
| `G1P` | 鉄衛騎士ミレイユ 専用 | 3 | – | – |
| `GXV` | ガーディアン 特別枠（Legend 等） | 1 | – | – |
| `T1D` | 作戦参謀ユノ 初期デッキ | 3 | 5 種 | −2 種 |
| `TXW` | タクティシャン 汎用 | 9 | – | – |
| `T1P` | 作戦参謀ユノ 専用 | 3 | – | – |
| `TXV` | タクティシャン 特別枠（Legend 等） | 1 | – | – |
| `E1D` | 調律師リラ 初期デッキ | 3 | 5 種 | −2 種 |
| `EXW` | エンハンサー 汎用 | 9 | – | – |
| `E1P` | 調律師リラ 専用 | 3 | – | – |
| `EXV` | エンハンサー 特別枠（Legend 等） | 1 | – | – |
| `UXD` | ユニバーサル 基本（全クラス共通） | 2 | 2 種 | 一致 |
| `UXW` | ユニバーサル 汎用 | 30 | – | – |
| `UXV` | ユニバーサル 特別枠（Legend 等） | 10 | – | – |
| `XXH` | カース | 9 | – | – |
| `M1B` | 階層 1 のボスの固有行動 | 10 | – | – |
| `M1F` | 階層 1 の強敵の固有行動 | 11 | – | – |
| `M1Z` | 階層 1 の雑魚・ユニットの固有行動 | 20 | – | – |
| `M2B` | 階層 2 のボスの固有行動 | 3 | – | – |
| `M2F` | 階層 2 の強敵の固有行動 | 2 | – | – |
| `M2Z` | 階層 2 の雑魚・ユニットの固有行動 | 2 | – | – |
| `M3B` | 階層 3 のボスの固有行動 | 3 | – | – |
| `M3F` | 階層 3 の強敵の固有行動 | 3 | – | – |
| `M3Z` | 階層 3 の雑魚・ユニットの固有行動 | 2 | – | – |
| `MXW` | 全ての敵が共通で使う行動 | 8 | – | – |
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
| `SXWCA01` | 先駆け | 0 | `striker_common_step_in` |
| `SXWCA02` | 連牙 | 1 | `striker_common_chain_fang` |
| `SXWCA03` | 静の太刀 | 1 | `striker_phase_calm_blade` |
| `SXWCA04` | 返し刃 | 1 | `striker_phase_return_edge` |
| `SXWCS01` | 受け身 | 0 | `striker_common_ukemi` |
| `SXWCS02` | 流転の構え | 0 | `striker_phase_flowing_stance` |
| `SXWCS03` | 昇破 | 1 | `striker_common_rising_break` |
| `SXWCS04` | 研ぎ澄まし | 1 | `striker_phase_honing` |
| `SXWCS05` | 奔流の構え | 1 | `striker_phase_motion_form` |
| `SXWCS06` | 鎮めの一喝 | 1 | `striker_phase_quelling_shout` |
| `SXWCS07` | 備えの型 | 2 | `striker_common_guard_form` |
| `SXWRA01` | 回転斬り | 1 | `striker_rare_spinning_slash` |
| `SXWRA02` | 刻み上げ | 2 | `striker_rare_rising_flurry` |
| `SXWRA03` | 刃風 | 2 | `striker_sera_ext_blade_gale` |
| `SXWRA04` | 収束斬 | 3 | `striker_rare_converging_slash` |
| `SXWRA05` | 逆巻き | 1 | `striker_rare_riptide` |
| `SXWRA06` | 崩し割り | 2 | `striker_rare_fault_line` |
| `SXWRS01` | 気炎 | 1 | `striker_rare_sunder` |
| `SXWRS02` | 迎え撃ち | 2 | `striker_rare_meet_head_on` |
| `SXWRS03` | 水切り | 0 | `striker_rare_silk_step` |
| `SXWRS04` | 焼き締め | 1 | `striker_rare_tempering` |
| `SXWRP01` | 闘志 | 1 | `striker_rare_fighting_spirit` |
| `SXWEA01` | 一閃終幕 | 3 | `striker_epic_flash_finale` |
| `SXWEA02` | 双流交差 | 1 | `striker_epic_crosscurrent` |
| `SXWEA03` | 三連雷 | 2 | `striker_epic_storm_front` |
| `SXWEA04` | 暁光破 | 2 | `striker_epic_sunbreak` |
| `SXWEA05` | 落峰 | 3 | `striker_epic_falling_peak` |
| `SXWES01` | 不動の構え | 3 | `striker_epic_immovable` |
| `SXWES02` | 陣太鼓 | 1 | `striker_epic_pulse` |
| `SXWES03` | 風の門 | 1 | `striker_epic_wind_gate` |
| `SXWES04` | 鉄の契り | 2 | `striker_epic_iron_vow` |
| `SXWEP01` | 乱舞終式 | 2 | `striker_epic_dance_finale` |
| `SXWEP02` | 残光の舞 | 3 | `striker_sera_ext_afterglow_dance` |

## `S1K` 残光剣士セラ 共有（9）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `S1KCA01` | 残光閃 | 1 | `striker_sera_ext_afterglow_flash` |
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

## `S0P` 歌言つかさ 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `S0PCA01` | 一拍目 | 1 | `striker_tsukasa_downbeat` |
| `S0PCS01` | カウントイン | 1 | `striker_tsukasa_count_in` |
| `S0PRA01` | 裏拍旋回 | 2 | `striker_tsukasa_syncope` |
| `S0PRS01` | リフレイン | 1 | `striker_tsukasa_refrain` |
| `S0PEA01` | 流星ライブ | 3 | `striker_tsukasa_starfall` |
| `S0PES01` | 喝采の虹 | 2 | `striker_tsukasa_ovation` |

## `S1P` 残光剣士セラ 専用（6）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `S1PCA01` | 紅蓮抜刀 | 0 | `striker_sera_crimson_draw` |
| `S1PCS01` | 攻めの呼吸 | 0 | `striker_common_offensive_breath` |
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

## `G1D` 鉄衛騎士ミレイユ 初期デッキ（3）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `G1DCS01` | 足固め | 0 | `guardian_basic_foothold` |
| `G1DCS02` | 堅陣構え | 2 | `guardian_basic_defensive_form` |
| `G1DCS03` | 護衛線 | 3 | `guardian_basic_cover_line` |

## `GXW` ガーディアン 汎用（9）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `GXWCA01` | 盾撃 | 1 | `guardian_common_shield_bash` |
| `GXWCA02` | 受け流し | 2 | `guardian_common_parry` |
| `GXWCS01` | 受けの型 | 1 | `guardian_common_defensive_stance` |
| `GXWRA01` | 横陣 | 1 | `guardian_rare_shield_line` |
| `GXWRS01` | 反攻 | 0 | `guardian_rare_counteroffensive` |
| `GXWRS02` | 持ち堪え | 1 | `guardian_rare_endure` |
| `GXWEA01` | 城塞砕き | 1 | `guardian_epic_fortress_breaker` |
| `GXWES01` | 守護圏 | 1 | `guardian_epic_guarding_zone` |
| `GXWEP01` | 要塞化 | 2 | `guardian_epic_fortification` |

## `G1P` 鉄衛騎士ミレイユ 専用（3）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `G1PCS01` | 援護姿勢 | 0 | `guardian_common_support_posture` |
| `G1PRS01` | かばい手 | 1 | `guardian_rare_covering_hand` |
| `G1PES01` | 不落 | 2 | `guardian_epic_unfallen` |

## `GXV` ガーディアン 特別枠（Legend 等）（1）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `GXVLS01` | 不落の城塞 | 2 | `guardian_legend_bastion` |

## `T1D` 作戦参謀ユノ 初期デッキ（3）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `T1DCA01` | 攪乱射撃 | 0 | `tactician_basic_disrupting_shot` |
| `T1DCS01` | 迎撃伏策 | 2 | `tactician_basic_counterplan` |
| `T1DCS02` | 反復計画 | 3 | `tactician_basic_recursive_plan` |

## `TXW` タクティシャン 汎用（9）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `TXWCS01` | 先読み | 1 | `tactician_common_foresight` |
| `TXWCS02` | 仕込み盾 | 1 | `tactician_common_prepared_shield` |
| `TXWCS03` | 煙幕 | 1 | `tactician_common_smokescreen` |
| `TXWRA01` | 猛毒射撃 | 3 | `tactician_rare_virulent_shot` |
| `TXWRS01` | 連環の計 | 2 | `tactician_rare_chain_plan` |
| `TXWRP01` | 合図 | 1 | `tactician_rare_signal` |
| `TXWEA01` | 重層防衛 | 2 | `tactician_epic_layered_defense` |
| `TXWES01` | 毒計終幕 | 1 | `tactician_epic_venomous_finale` |
| `TXWES02` | 時を束ねる | 2 | `tactician_epic_bind_time` |

## `T1P` 作戦参謀ユノ 専用（3）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `T1PCS01` | 伏刃 | 2 | `tactician_common_hidden_blade` |
| `T1PRS01` | 夜明けの策 | 1 | `tactician_rare_dawn_scheme` |
| `T1PES01` | 計略回収 | 3 | `tactician_epic_recover_scheme` |

## `TXV` タクティシャン 特別枠（Legend 等）（1）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `TXVLS01` | 神算鬼謀 | 0 | `tactician_legend_stratagem` |

## `E1D` 調律師リラ 初期デッキ（3）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `E1DCS01` | 予備調律 | 0 | `enhancer_basic_preparation` |
| `E1DCS02` | 余韻の賛歌 | 3 | `enhancer_basic_afterglow_hymn` |
| `E1DCP01` | 自己調律 | 2 | `enhancer_basic_self_attunement` |

## `EXW` エンハンサー 汎用（9）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `EXWCS01` | 余韻の護り | 1 | `enhancer_common_afterglow_guard` |
| `EXWCS02` | 応急処置 | 1 | `enhancer_common_first_aid` |
| `EXWCS03` | 活力注入 | 1 | `enhancer_common_vitality_infusion` |
| `EXWRS01` | 再生処置 | 1 | `enhancer_rare_regeneration_treatment` |
| `EXWRS02` | 残響結界 | 2 | `enhancer_rare_afterglow_barrier` |
| `EXWRS03` | 励起波 | 2 | `enhancer_rare_excitation_wave` |
| `EXWES01` | 不滅の余韻 | 2 | `enhancer_epic_immortal_afterglow` |
| `EXWES02` | 命綱 | 2 | `enhancer_epic_lifeline` |
| `EXWEP01` | 共鳴槽 | 3 | `enhancer_epic_resonance_chamber` |

## `E1P` 調律師リラ 専用（3）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `E1PCS01` | 調律 | 0 | `enhancer_common_tuning` |
| `E1PRS01` | 共振 | 1 | `enhancer_rare_resonation` |
| `E1PES01` | 大共鳴 | 2 | `enhancer_epic_grand_resonance` |

## `EXV` エンハンサー 特別枠（Legend 等）（1）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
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
| `UXWCS05` | 眠り胞子 | 1 | `universal_common_foxfire` |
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

## `UXV` ユニバーサル 特別枠（Legend 等）（10）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `UXVLA01` | 黒日蝕 | 3 | `universal_legend_black_sun` |
| `UXVLS01` | 黄金の夜明け | 1 | `universal_legend_golden_dawn` |
| `UXVLS02` | 星辰の巡り | 2 | `universal_legend_orrery` |
| `UXVLS03` | 星を打つ炉 | 1 | `universal_legend_star_forge` |
| `UXVLS04` | 逆さ砂時計 | 1 | `universal_legend_timekeeper` |
| `UXVLS05` | 永久氷晶 | 2 | `universal_legend_eternal_ice` |
| `UXVLS06` | 審判の天秤 | 2 | `universal_legend_judgement` |
| `UXVLS07` | 不死鳥の羽化 | 2 | `universal_legend_phoenix` |
| `UXVLS08` | 双龍の祝福 | 2 | `universal_legend_twin_dragons` |
| `UXVLS09` | 世界樹の庇護 | 2 | `universal_legend_world_tree` |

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

## `M1B` 階層 1 のボスの固有行動（10）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M1BXA01` | 猛撃 | 1 | `enemy_guardian_golem_fierce_bash` |
| `M1BXA02` | 双撃 | 1 | `enemy_guardian_golem_twin_slam` |
| `M1BXA03` | 分裂 | 1 | `enemy_six_ghost_divider` |
| `M1BXA04` | 業火 | 1 | `enemy_six_ghost_inferno` |
| `M1BXA05` | 叩き潰し | 1 | `enemy_slime_king_slam` |
| `M1BXS01` | 防御形態 | 1 | `enemy_guardian_golem_defensive_mode` |
| `M1BXS02` | 鼓舞 | 1 | `enemy_six_ghost_embolden` |
| `M1BXS03` | 分裂 | 1 | `enemy_slime_king_divide` |
| `M1BXS04` | 咆哮 | 1 | `enemy_slime_king_roar` |
| `M1BXS05` | 怨嗟 | 1 | `enemy_six_ghost_grudge` |

## `M1F` 階層 1 の強敵の固有行動（11）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M1FXA01` | 突進 | 1 | `enemy_hobgoblin_rush` |
| `M1FXA02` | 鉄拳 | 1 | `enemy_iron_golem_a_iron_fist` |
| `M1FXA03` | 鉄槌 | 1 | `enemy_iron_golem_b_hammer_swing` |
| `M1FXA04` | 要塞化 | 1 | `enemy_iron_golem_c_fortify` |
| `M1FXA05` | 地鳴らし | 1 | `enemy_iron_golem_c_ground_pound` |
| `M1FXA06` | 火炎の息 | 1 | `enemy_sleeping_dragon_fire_breath` |
| `M1FXA07` | 尾の一撃 | 1 | `enemy_sleeping_dragon_tail_swipe` |
| `M1FXS01` | 咆哮 | 1 | `enemy_hobgoblin_bellow` |
| `M1FXS02` | 装甲 | 1 | `enemy_iron_golem_a_plating` |
| `M1FXS03` | 過熱 | 1 | `enemy_iron_golem_b_overheat` |
| `M1FXS04` | まどろみ | 1 | `enemy_sleeping_dragon_slumber` |

## `M1Z` 階層 1 の雑魚・ユニットの固有行動（20）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M1ZXA01` | 背刺し | 1 | `enemy_bandit_backstab` |
| `M1ZXA02` | 跳ね回り | 1 | `enemy_big_slime_bounce` |
| `M1ZXA03` | 急降下 | 1 | `enemy_cave_bat_b_dive` |
| `M1ZXA04` | 闇の一撃 | 1 | `enemy_dark_cultist_dark_strike` |
| `M1ZXA05` | 投げナイフ | 1 | `enemy_goblin_c_throw_knife` |
| `M1ZXA06` | 棍棒打ち | 1 | `enemy_ogre_club_smash` |
| `M1ZXA07` | 火炎体当たり | 1 | `enemy_slime_spike_s_flame_tackle` |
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

## `M2B` 階層 2 のボスの固有行動（3）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M2BXA01` | 突撃 | 1 | `enemy_act2_boss_charge` |
| `M2BXA02` | 一斉射撃 | 1 | `enemy_act2_boss_volley` |
| `M2BXS01` | 要塞化 | 1 | `enemy_act2_boss_fortify` |

## `M2F` 階層 2 の強敵の固有行動（2）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M2FXA01` | 重撃 | 1 | `enemy_act2_elite_heavy` |
| `M2FXS01` | 構え | 1 | `enemy_act2_elite_stance` |

## `M2Z` 階層 2 の雑魚・ユニットの固有行動（2）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `M2ZXA01` | 叩きつけ | 1 | `enemy_act2_brute_smash` |
| `M2ZXA02` | 斬撃 | 1 | `enemy_act2_grunt_slash` |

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

## `MXW` 全ての敵が共通で使う行動（8）

| 管理番号 | 名前 | コスト | 内部の ID |
|---|---|---|---|
| `MXWXA01` | 通常攻撃 | 1 | `enemy_common_attack` |
| `MXWXA02` | 連続攻撃 | 1 | `enemy_common_double_attack` |
| `MXWXA03` | 強攻撃 | 1 | `enemy_common_heavy_attack` |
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
