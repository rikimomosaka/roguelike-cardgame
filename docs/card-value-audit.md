# カードの数値査定（基準とのずれ）

> 生成: 2026-11-30（`node tools/card-value-audit.mjs > docs/card-value-audit.md`）
> 基準: [current-card-value-baseline.md](current-card-value-baseline.md)。開発用の上書きを合成した「今ゲームで使われている版」で査定。

## 見方

- **点数**: アタック換算（1 エナジー = アタック 7 = ブロック 6）。可変は標準キャラ（攻撃力 5・守備力 4）でちょうど基準になるよう、倍率×7 点で数える。
- **予算**: コスト×7（0 コストは 4）× レア度（コモン・基本 1.0／レア 1.25／エピック 1.5）。
- **ずれ**: 点数 ÷ 予算 − 1。±10% 以内は空欄、±25% 以内は △、それ以上は ▲。
- **要判断**: 査定表にない効果（バフ・位相・終撃・再演など）。点数に入れていないので、要判断がある行は「ずれ」がマイナスに出やすい。調整はユーザーの判断で。
- **強化率**: 強化後の点数÷予算 を通常の点数÷予算 で割った値（基準 ×1.25）。効果を足す強化は数値を上げない方針なので、要判断が増える強化は 1.0 付近でよい。
- パワーは別査定（ずれは出さない）。†はローカル上書きで調整済みのカード。

## ストライカー（44 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 寸勁 <br><small>striker_basic_inch_strike</small> | 初期・コモン（striker_shion専用） | アタック | 0 | 単体4、ワイルド | 6 / 4 | +50% ▲ |  | ×1.00 |
| 抜き打ち <br><small>striker_basic_quickdraw</small> | 初期・コモン（default専用） | アタック | 0 | 単体4、ワイルド | 6 / 4 | +50% ▲ |  | ×1.00 |
| 攻撃の基本 <br><small>striker_basic_attack</small> | 初期・コモン（default・striker_shion専用） | アタック | 1 | 単体 攻撃力×1 | 7 / 7 | +0% |  | ×1.50 |
| 静の型 <br><small>striker_basic_calm_form</small> | 初期・コモン（striker_shion専用） | スキル | 1 | ブロック4 | 4.7 / 7 | -33% ▲ | 位相を静に | ×1.50 |
| 防御の基本† <br><small>striker_basic_defense</small> | 初期・コモン（default・striker_shion専用） | スキル | 1 | ブロック 守備力×1 | 7 / 7 | +0% |  | ×1.50 |
| 動の型 <br><small>striker_basic_motion_form</small> | 初期・コモン（striker_shion専用） | アタック | 1 | 単体4 | 4 / 7 | -43% ▲ | 位相を動に | ×1.50 |
| 見切り <br><small>striker_basic_parry</small> | 初期・コモン（default専用） | スキル | 1 | ブロック4、1枚引く | 7.7 / 7 | +10% |  | ×1.30 |
| 崩拳 <br><small>striker_basic_crushing_fist</small> | 初期・コモン（striker_shion専用） | アタック | 2 | 単体9 | 9 / 14 | -36% ▲ |  | ×1.33 |
| 袈裟斬り <br><small>striker_basic_kesa_slash</small> | 初期・コモン（default専用） | アタック | 2 | 単体9 | 9 / 14 | -36% ▲ |  | ×1.33 |
| 踏み込み <br><small>striker_basic_step</small> | 初期・コモン（default専用） | スキル | 2 | ブロック4、エナジー+1 | 11.7 / 14 | -17% △ |  | ×1.30 |
| 決着斬り <br><small>striker_basic_finishing_slash</small> | 初期・コモン（default専用） | アタック | 3 | 単体7、乗勢4: 単体7 | 10.5 / 21 | -50% ▲ | 終撃 | ×1.43 |
| 双掌打 <br><small>striker_basic_twin_palm</small> | 初期・コモン（striker_shion専用） | アタック | 3 | 単体6×2 | 13.3 / 21 | -37% ▲ | 終撃 | ×1.33 |
| 攻めの呼吸† <br><small>striker_common_offensive_breath</small> | 報酬・コモン（default専用） | スキル | 0 | 1枚引く、喪失 | 1 / 4 | -75% ▲ |  | ×1.00 |
| 先駆け <br><small>striker_common_step_in</small> | 報酬・コモン | アタック | 0 | 単体3 | 3 / 4 | -25% △ |  | ×1.67 |
| 流転の構え <br><small>striker_phase_flowing_stance</small> | 報酬・コモン | スキル | 0 | — | 0 / 4 | -100% ▲ | 位相を反転 | — |
| 紅蓮抜刀 <br><small>striker_sera_crimson_draw</small> | 報酬・コモン（default専用） | アタック | 0 | 単体3、乗勢2: 1枚引く、ワイルド | 6.5 / 4 | +63% ▲ |  | ×1.31 |
| 鞘鳴り <br><small>striker_sera_ext_scabbard_ring</small> | 報酬・コモン | スキル | 0 | 1枚引く、ワイルド | 5 / 4 | +25% △ |  | ×1.70 |
| 連牙† <br><small>striker_common_chain_fang</small> | 報酬・コモン | アタック | 1 | 単体5×2 | 11.1 / 7 | +59% ▲ |  | ×1.20 |
| 昇破† <br><small>striker_common_rising_break</small> | 報酬・コモン | スキル | 1 | ブロック7 | 8.2 / 7 | +17% △ |  | ×1.43 |
| 烈火の踏み込み <br><small>striker_phase_blazing_step</small> | 報酬・コモン | アタック | 1 | 単体5 | 5 / 7 | -29% ▲ | 位相を動に | ×1.60 |
| 静の太刀 <br><small>striker_phase_calm_blade</small> | 報酬・コモン | アタック | 1 | 単体7 | 7 / 7 | +0% | 位相を静に | ×1.43 |
| 静水の構え <br><small>striker_phase_calm_form</small> | 報酬・コモン | スキル | 1 | ブロック5 | 5.8 / 7 | -17% △ | 位相を静に | ×1.60 |
| 研ぎ澄まし <br><small>striker_phase_honing</small> | 報酬・コモン | スキル | 1 | — | 0 / 7 | -100% ▲ | 手札のAttack1枚に双究 | — |
| 奔流の構え <br><small>striker_phase_motion_form</small> | 報酬・コモン | スキル | 1 | 1枚引く | 3 / 7 | -57% ▲ | 位相を動に | ×1.75 |
| 鎮めの一喝† <br><small>striker_phase_quelling_shout</small> | 報酬・コモン | スキル | 1 | 脱力1、ブロック2 | 4.3 / 7 | -38% ▲ |  | ×1.81 |
| 返し刃 <br><small>striker_phase_return_edge</small> | 報酬・コモン | アタック | 1 | 単体6 | 6 / 7 | -14% △ | 位相を反転 | ×1.50 |
| 残光閃 <br><small>striker_sera_ext_afterglow_flash</small> | 報酬・コモン | アタック | 1 | 単体5 | 5 / 7 | -29% ▲ | 乗勢3: 自身に残光1 | ×1.40 |
| 双気掌 <br><small>striker_shion_twin_qi_palm</small> | 報酬・コモン（striker_shion専用） | アタック | 1 | 単体4×2 | 8.9 / 7 | +27% ▲ | 位相を反転 | ×1.25 |
| 残心† <br><small>striker_rare_composure</small> | 報酬・レア（default専用） | アタック | 1 | 単体3×3 | 10.6 / 8.8 | +21% △ |  | ×1.33 |
| 断ち割り† <br><small>striker_rare_sunder</small> | 報酬・レア | スキル | 1 | ブロック11 | 12.8 / 8.8 | +47% ▲ |  | ×1.27 |
| 燕返し <br><small>striker_sera_ext_swallow_return</small> | 報酬・レア | アタック | 1 | 単体4×2、乗勢4: 単体4 | 10.9 / 8.8 | +24% △ |  | ×1.25 |
| 朧残光 <br><small>striker_sera_hazy_afterglow</small> | 報酬・レア（default専用） | スキル | 1 | 喪失 | -2 / 8.8 | -123% ▲ | 自身に残光2 | — |
| 静動一如 <br><small>striker_shion_still_motion</small> | 報酬・レア（striker_shion専用） | スキル | 1 | ブロック6 | 7 / 8.8 | -20% △ | 手札のAttack1枚に双究 | ×1.50 |
| 刻み上げ† <br><small>striker_rare_rising_flurry</small> | 報酬・レア | アタック | 2 | 単体15 | 15 / 17.5 | -14% △ |  | ×1.20 |
| 刃風 <br><small>striker_sera_ext_blade_gale</small> | 報酬・レア | アタック | 2 | 全体7 | 9.3 / 17.5 | -47% ▲ | 終撃 | ×1.43 |
| 収束斬 <br><small>striker_rare_converging_slash</small> | 報酬・レア | アタック | 3 | 単体16、乗勢4: 単体10 | 21 / 26.3 | -20% △ | 終撃 | ×1.26 |
| 闘気循環† <br><small>striker_epic_battle_breath</small> | 報酬・エピック | スキル | 0 | 3枚引く | 9 / 6 | +50% ▲ | 1枚除外 | ×1.00 |
| 乱舞終式† <br><small>striker_epic_dance_finale</small> | 報酬・エピック | パワー | 2 | — | 0 / 21 | （パワー） | 自身に筋力2 | — |
| 型写し† <br><small>striker_epic_form_copy</small> | 報酬・エピック（default専用） | アタック | 2 | ランダム7×3 | 27.5 / 21 | +31% ▲ |  | ×1.29 |
| 光芒一閃 <br><small>striker_sera_ext_radiant_flash</small> | 報酬・エピック | アタック | 2 | 単体14 | 14 / 21 | -33% ▲ | 乗勢5: 自身に残光1、終撃 | ×1.29 |
| 天地返し† <br><small>striker_shion_heaven_earth</small> | 報酬・エピック（striker_shion専用） | アタック | 2 | 全体10 | 13.3 / 21 | -37% ▲ | 位相を動に、キーワード superwild | ×2.00 |
| 一閃終幕† <br><small>striker_epic_flash_finale</small> | 報酬・エピック | アタック | 3 | 単体32 | 32 / 31.5 | +2% |  | ×1.13 |
| 残光乱れ咲き <br><small>striker_sera_afterglow_bloom</small> | 報酬・エピック（default専用） | アタック | 3 | 全体8、乗勢4: 全体8 | 16 / 31.5 | -49% ▲ | 終撃 | ×1.25 |
| 残光の舞 <br><small>striker_sera_ext_afterglow_dance</small> | 報酬・エピック | パワー | 3 | — | 0 / 31.5 | （パワー） | [OnTurnStart] 自身に残光1 | — |

## ガーディアン（17 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 足固め <br><small>guardian_basic_foothold</small> | 初期・コモン（guardian_mireille専用） | スキル | 0 | ブロック3 | 3.5 / 4 | -12% △ |  | ×1.67 |
| 攻撃の基本 <br><small>guardian_basic_attack</small> | 初期・コモン（guardian_mireille専用） | アタック | 1 | 単体 攻撃力×1 | 7 / 7 | +0% |  | ×1.50 |
| 防御の基本† <br><small>guardian_basic_defense</small> | 初期・コモン（guardian_mireille専用） | スキル | 1 | ブロック 守備力×1 | 7 / 7 | +0% |  | ×1.50 |
| 守勢構え <br><small>guardian_basic_defensive_form</small> | 初期・コモン（guardian_mireille専用） | スキル | 2 | ブロック7、ワイルド | 10.2 / 14 | -27% ▲ | 自身に守勢1 | ×1.15 |
| 護衛線 <br><small>guardian_basic_cover_line</small> | 初期・コモン（guardian_mireille専用） | スキル | 3 | ブロック9 | 10.5 / 21 | -50% ▲ | 自身に護衛1 | ×1.44 |
| 援護姿勢† <br><small>guardian_common_support_posture</small> | 報酬・コモン（guardian_mireille専用） | スキル | 0 | ブロック3 | 3.5 / 4 | -12% △ |  | ×1.67 |
| 受けの型† <br><small>guardian_common_defensive_stance</small> | 報酬・コモン | スキル | 1 | ブロック3、ブロック3 | 7 / 7 | +0% |  | ×1.67 |
| 盾撃† <br><small>guardian_common_shield_bash</small> | 報酬・コモン | アタック | 1 | 単体5、ブロック4 | 9.7 / 7 | +38% ▲ | 1枚捨てる | ×1.22 |
| 受け流し† <br><small>guardian_common_parry</small> | 報酬・コモン | アタック | 2 | ランダム15 | 16.7 / 14 | +19% △ |  | ×1.33 |
| 反攻† <br><small>guardian_rare_counteroffensive</small> | 報酬・レア | スキル | 0 | ブロック5、1枚引く、喪失 | 6.8 / 5 | +37% ▲ |  | ×1.51 |
| かばい手 <br><small>guardian_rare_covering_hand</small> | 報酬・レア（guardian_mireille専用） | スキル | 1 | ブロック8 | 9.3 / 8.8 | +7% | 自身に護衛2 | ×1.38 |
| 持ち堪え† <br><small>guardian_rare_endure</small> | 報酬・レア | スキル | 1 | エナジー+1 | 7 / 8.8 | -20% △ |  | ×2.00 |
| 横陣† <br><small>guardian_rare_shield_line</small> | 報酬・レア | アタック | 1 | 単体9、1枚引く | 12 / 8.8 | +37% ▲ |  | ×1.25 |
| 城塞砕き† <br><small>guardian_epic_fortress_breaker</small> | 報酬・エピック | アタック | 1 | 単体10 | 10 / 10.5 | -5% |  | ×1.30 |
| 守護圏† <br><small>guardian_epic_guarding_zone</small> | 報酬・エピック | スキル | 1 | ブロック12 | 14 / 10.5 | +33% ▲ |  | ×1.25 |
| 要塞化† <br><small>guardian_epic_fortification</small> | 報酬・エピック | パワー | 2 | — | 0 / 21 | （パワー） | 自身に敏捷2 | — |
| 不落† <br><small>guardian_epic_unfallen</small> | 報酬・エピック（guardian_mireille専用） | スキル | 2 | エナジー+2 | 14 / 21 | -33% ▲ |  | ×1.00 |

## タクティシャン（17 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 攪乱射撃 <br><small>tactician_basic_disrupting_shot</small> | 初期・コモン（tactician_yuno専用） | アタック | 0 | 単体3 | 3 / 4 | -25% △ | disruption1 | ×2.00 |
| 攻撃の基本 <br><small>tactician_basic_attack</small> | 初期・コモン（tactician_yuno専用） | アタック | 1 | 単体 攻撃力×1 | 7 / 7 | +0% |  | ×1.50 |
| 防御の基本† <br><small>tactician_basic_defense</small> | 初期・コモン（tactician_yuno専用） | スキル | 1 | ブロック 守備力×1 | 7 / 7 | +0% |  | ×1.50 |
| 迎撃伏策 <br><small>tactician_basic_counterplan</small> | 初期・コモン（tactician_yuno専用） | スキル | 2 | ブロック8、ワイルド | 11.3 / 14 | -19% △ | 伏策 | ×1.13 |
| 反復計画 <br><small>tactician_basic_recursive_plan</small> | 初期・コモン（tactician_yuno専用） | スキル | 3 | — | 0 / 21 | -100% ▲ | 自身にinsight1・自身にcomboCarryover1、再演 | — |
| 先読み† <br><small>tactician_common_foresight</small> | 報酬・コモン | スキル | 1 | エナジー+1 | 7 / 7 | +0% |  | ×2.00 |
| 仕込み盾 <br><small>tactician_common_prepared_shield</small> | 報酬・コモン | スキル | 1 | ブロック8 | 9.3 / 7 | +33% ▲ | 伏策 | ×1.38 |
| 煙幕 <br><small>tactician_common_smokescreen</small> | 報酬・コモン | スキル | 1 | — | 2 / 7 | -71% ▲ | 脱力1・disruption1 | ×2.00 |
| 伏刃 <br><small>tactician_common_hidden_blade</small> | 報酬・コモン（tactician_yuno専用） | スキル | 2 | ランダム10 | 11.1 / 14 | -21% △ | 伏策 | ×1.40 |
| 夜明けの策 <br><small>tactician_rare_dawn_scheme</small> | 報酬・レア（tactician_yuno専用） | スキル | 1 | 2枚引く | 6 / 8.8 | -31% ▲ | 自身にcomboCarryover1、伏策 | ×1.50 |
| 合図† <br><small>tactician_rare_signal</small> | 報酬・レア | パワー | 1 | — | 0 / 8.8 | （パワー） | 自身に筋力1 | — |
| 連環の計† <br><small>tactician_rare_chain_plan</small> | 報酬・レア | スキル | 2 | ブロック12 | 14 / 17.5 | -20% △ |  | ×1.25 |
| 猛毒射撃 <br><small>tactician_rare_virulent_shot</small> | 報酬・レア | アタック | 3 | 単体8 | 8 / 26.3 | -70% ▲ | 毒4、virulentPoison1、virulentPoison1 | ×1.38 |
| 毒計終幕† <br><small>tactician_epic_venomous_finale</small> | 報酬・エピック | スキル | 1 | 2枚引く | 6 / 10.5 | -43% ▲ | 1枚除外 | ×1.50 |
| 時を束ねる <br><small>tactician_epic_bind_time</small> | 報酬・エピック | スキル | 2 | 喪失 | -2 / 21 | -110% ▲ | 自身にcomboCarryover2・自身にcontinuity1 | — |
| 重層防衛† <br><small>tactician_epic_layered_defense</small> | 報酬・エピック | アタック | 2 | 単体10、ブロック10 | 21.7 / 21 | +3% |  | ×1.30 |
| 計略回収 <br><small>tactician_epic_recover_scheme</small> | 報酬・エピック（tactician_yuno専用） | スキル | 3 | ブロック5、喪失 | 3.8 / 31.5 | -88% ▲ | 除外から回収 | ×1.91 |

## エンハンサー（17 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 予備調律 <br><small>enhancer_basic_preparation</small> | 初期・コモン（enhancer_lyra専用） | スキル | 0 | ブロック2 | 2.3 / 4 | -42% ▲ | 自身にinsight1 | ×2.00 |
| 攻撃の基本 <br><small>enhancer_basic_attack</small> | 初期・コモン（enhancer_lyra専用） | アタック | 1 | 単体 攻撃力×1 | 7 / 7 | +0% |  | ×1.50 |
| 防御の基本† <br><small>enhancer_basic_defense</small> | 初期・コモン（enhancer_lyra専用） | スキル | 1 | ブロック 守備力×1 | 7 / 7 | +0% |  | ×1.50 |
| 自己調律 <br><small>enhancer_basic_self_attunement</small> | 初期・コモン（enhancer_lyra専用） | パワー | 2 | — | 0 / 14 | （パワー） | 自身に元気1・自身に筋力1 | — |
| 余韻の賛歌 <br><small>enhancer_basic_afterglow_hymn</small> | 初期・コモン（enhancer_lyra専用） | スキル | 3 | ワイルド | 2 / 21 | -90% ▲ | 自身にafterglow1 | ×0.00 |
| 調律 <br><small>enhancer_common_tuning</small> | 報酬・コモン（enhancer_lyra専用） | スキル | 0 | ブロック3 | 3.5 / 4 | -12% △ | 自身にresonance1 | ×1.67 |
| 余韻の護り <br><small>enhancer_common_afterglow_guard</small> | 報酬・コモン | スキル | 1 | ブロック5 | 5.8 / 7 | -17% △ | 自身にafterglow1 | ×1.60 |
| 応急処置 <br><small>enhancer_common_first_aid</small> | 報酬・コモン | スキル | 1 | 喪失 | -2 / 7 | -129% ▲ | HP4回復 | — |
| 活力注入 <br><small>enhancer_common_vitality_infusion</small> | 報酬・コモン | スキル | 1 | ブロック4 | 4.7 / 7 | -33% ▲ | 自身に元気1 | ×1.75 |
| 再生処置 <br><small>enhancer_rare_regeneration_treatment</small> | 報酬・レア | スキル | 1 | 喪失 | -2 / 8.8 | -123% ▲ | 自身にregeneration3 | — |
| 共振 <br><small>enhancer_rare_resonation</small> | 報酬・レア（enhancer_lyra専用） | スキル | 1 | — | 0 / 8.8 | -100% ▲ | 自身にresonance1、自身に元気1 | — |
| 残響結界 <br><small>enhancer_rare_afterglow_barrier</small> | 報酬・レア | スキル | 2 | ブロック9 | 10.5 / 17.5 | -40% ▲ | 自身にafterglow1 | ×1.44 |
| 励起波 <br><small>enhancer_rare_excitation_wave</small> | 報酬・レア | スキル | 2 | 喪失 | -2 / 17.5 | -111% ▲ | HP3回復 | — |
| 大共鳴 <br><small>enhancer_epic_grand_resonance</small> | 報酬・エピック（enhancer_lyra専用） | スキル | 2 | 喪失 | -2 / 21 | -110% ▲ | 自身にresonance2、自身に元気1 | — |
| 不滅の余韻 <br><small>enhancer_epic_immortal_afterglow</small> | 報酬・エピック | スキル | 2 | 喪失 | -2 / 21 | -110% ▲ | 自身に元気1・自身にafterglow1 | — |
| 命綱 <br><small>enhancer_epic_lifeline</small> | 報酬・エピック | スキル | 2 | 喪失 | -2 / 21 | -110% ▲ | 自身にrevive1 | — |
| 共鳴槽 <br><small>enhancer_epic_resonance_chamber</small> | 報酬・エピック | パワー | 3 | — | 4.7 / 31.5 | （パワー） | [OnTurnStart] ブロック4、[OnTurnStart] 自身にresonance1 | ×1.75 |

## ユニバーサル（12 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 即応 <br><small>universal_common_immediate_response</small> | 報酬・コモン | スキル | 0 | ブロック3、ワイルド | 5.5 / 4 | +38% ▲ |  | ×1.42 |
| 正確な一撃 <br><small>universal_common_precise_strike</small> | 報酬・コモン | アタック | 1 | 単体8 | 8 / 7 | +14% △ |  | ×1.38 |
| 構え直し <br><small>universal_common_rebrace</small> | 報酬・コモン | スキル | 1 | ブロック7 | 8.2 / 7 | +17% △ |  | ×1.43 |
| 重い一撃 <br><small>universal_common_heavy_strike</small> | 報酬・コモン | アタック | 2 | 単体14 | 14 / 14 | +0% |  | ×1.29 |
| 牽制 <br><small>universal_rare_deterrence</small> | 報酬・レア | アタック | 1 | 単体6、脱力1 | 8 / 8.8 | -9% |  | ×1.63 |
| 装備点検 <br><small>universal_rare_equipment_check</small> | 報酬・レア | スキル | 1 | ブロック3 | 3.5 / 8.8 | -60% ▲ | コスト変更-1 | ×2.00 |
| 予備動作 <br><small>universal_rare_preparatory_motion</small> | 報酬・レア | スキル | 1 | 2枚引く、ブロック3 | 9.5 / 8.8 | +9% |  | ×1.37 |
| 露払い <br><small>universal_rare_sweep</small> | 報酬・レア | アタック | 2 | 全体7 | 9.3 / 17.5 | -47% ▲ |  | ×1.43 |
| 自由連結 <br><small>universal_epic_free_link</small> | 報酬・エピック | スキル | 1 | ブロック6 | 7 / 10.5 | -33% ▲ | キーワード superwild | ×1.67 |
| 突破口 <br><small>universal_epic_breakthrough</small> | 報酬・エピック | アタック | 2 | 単体12、脆弱2 | 16 / 21 | -24% △ |  | ×1.38 |
| 再構成 <br><small>universal_epic_reconstruction</small> | 報酬・エピック | スキル | 2 | 喪失 | -2 / 21 | -110% ▲ | 捨札から回収 | — |
| 総力防御 <br><small>universal_epic_total_defense</small> | 報酬・エピック | スキル | 3 | ブロック18、喪失 | 19 / 31.5 | -40% ▲ | 自身にresistance1 | ×1.37 |

## 大きくずれているカード（要判断の効果なし・±25% 超）

要判断の効果が無いので、数値だけで基準と比べられるカード。調整候補。

| カード | クラス | レア度 | コスト | 数値効果 | ずれ |
|---|---|---|---|---|---|
| 紅蓮抜刀 | ストライカー | コモン | 0 | 単体3、乗勢2: 1枚引く、ワイルド | +63% |
| 連牙 | ストライカー | コモン | 1 | 単体5×2 | +59% |
| 寸勁 | ストライカー | コモン | 0 | 単体4、ワイルド | +50% |
| 抜き打ち | ストライカー | コモン | 0 | 単体4、ワイルド | +50% |
| 断ち割り | ストライカー | レア | 1 | ブロック11 | +47% |
| 即応 | ユニバーサル | コモン | 0 | ブロック3、ワイルド | +38% |
| 横陣 | ガーディアン | レア | 1 | 単体9、1枚引く | +37% |
| 反攻 | ガーディアン | レア | 0 | ブロック5、1枚引く、喪失 | +37% |
| 守護圏 | ガーディアン | エピック | 1 | ブロック12 | +33% |
| 型写し | ストライカー | エピック | 2 | ランダム7×3 | +31% |
| 不落 | ガーディアン | エピック | 2 | エナジー+2 | -33% |
| 崩拳 | ストライカー | コモン | 2 | 単体9 | -36% |
| 袈裟斬り | ストライカー | コモン | 2 | 単体9 | -36% |
| 鎮めの一喝 | ストライカー | コモン | 1 | 脱力1、ブロック2 | -38% |
| 露払い | ユニバーサル | レア | 2 | 全体7 | -47% |
| 攻めの呼吸 | ストライカー | コモン | 0 | 1枚引く、喪失 | -75% |

## コスト帯の傾向（アタック・ブロックのカード数）

「アタック」はダメージを与える効果を持つカード、「ブロック」はブロックを得る効果を持つカード（両方持つカードは両方に数える）。初期デッキ用（Basic）と報酬（Reward）を合わせて数える。

### アタック

| クラス | 0 コスト | 1 コスト | 2 コスト | 3 コスト | 4 以上 |
|---|---|---|---|---|---|
| ストライカー | 4 | 10 | 7 | 5 | 0 |
| ガーディアン | 0 | 4 | 1 | 0 | 0 |
| タクティシャン | 1 | 1 | 2 | 1 | 0 |
| エンハンサー | 0 | 1 | 0 | 0 | 0 |
| ユニバーサル | 0 | 2 | 3 | 0 | 0 |

### ブロック

| クラス | 0 コスト | 1 コスト | 2 コスト | 3 コスト | 4 以上 |
|---|---|---|---|---|---|
| ストライカー | 0 | 8 | 1 | 0 | 0 |
| ガーディアン | 3 | 5 | 1 | 1 | 0 |
| タクティシャン | 0 | 2 | 3 | 1 | 0 |
| エンハンサー | 2 | 3 | 1 | 0 | 0 |
| ユニバーサル | 1 | 4 | 0 | 1 | 0 |

