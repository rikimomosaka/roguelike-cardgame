# カードの数値査定（基準とのずれ）

> 生成: 2026-12-18（`node tools/card-value-audit.mjs > docs/card-value-audit.md`）
> 基準: [current-card-value-baseline.md](current-card-value-baseline.md)。開発用の上書きを合成した「今ゲームで使われている版」で査定。

## 見方

- **点数**: アタック換算（1 エナジー = アタック 7 = ブロック 6）。可変は標準キャラ（攻撃力 5・守備力 4）でちょうど基準になるよう、倍率×7 点で数える。
- **予算**: コスト×7（0 コストは 4）× レア度（コモン・基本 1.0／レア 1.25／エピック 1.5／レジェンダリー 1.75）。
- **ずれ**: 点数 ÷ 予算 − 1。±10% 以内は空欄、±25% 以内は △、それ以上は ▲。
- **数値効果**: 査定表（基準書 §6）で点数が決まっている効果。終撃・伏策・位相の反転は 0 点、喪失・代償・カースを山札や捨札へ加える効果はマイナス。
- **要判断**: 査定表にない効果（除外の枚数を参照する値・復活・堅陣・執行・節制・継続・「全て」に掛かる効果・毎ターン起きる効果など）。点数に入れていないので、要判断がある行は「ずれ」がマイナスに出やすい。調整はユーザーの判断で。
- **強化率**: 強化後の点数÷予算 を通常の点数÷予算 で割った値（基準 ×1.25）。効果を足す強化は数値を上げない方針。※は強化で要判断の効果が増えるカード（その効果を数えていないので、率は低く出る）。
- アーツは別査定（ずれは出さない）。†はローカル上書きで調整済みのカード。

## ストライカー（97 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 寸勁 <br><small>striker_basic_inch_strike</small> | 初期・コモン（striker_shion専用） | アタック | 0 | 単体2、ワイルド | 4 / 4 | +0% |  | ×1.25 |
| 抜き打ち <br><small>striker_basic_quickdraw</small> | 初期・コモン（default専用） | アタック | 0 | 単体2、ワイルド | 4 / 4 | +0% |  | ×1.25 |
| 罪科の刃 <br><small>striker_basic_blade_of_guilt</small> | 初期・コモン（striker_cain専用） | アタック | 1 | 単体10、代償1 | 8 / 7 | +14% △ |  | ×1.38 |
| 静の型 <br><small>striker_basic_calm_form</small> | 初期・コモン（striker_shion専用） | スキル | 1 | ブロック4、位相を静に | 5.7 / 7 | -19% △ |  | ×1.41 |
| 死出の構え <br><small>striker_basic_deathly_stance</small> | 初期・コモン（striker_cain専用） | スキル | 1 | ブロック5、1枚引く | 8.8 / 7 | +26% ▲ |  | ×1.40 |
| 怨嗟の帳 <br><small>striker_basic_grudge_veil</small> | 初期・コモン（striker_cain専用） | スキル | 1 | ブロック8、カース「断絶」1枚を手札へ | 10.3 / 7 | +48% ▲ |  | ×1.34 |
| 動の型 <br><small>striker_basic_motion_form</small> | 初期・コモン（striker_shion専用） | アタック | 1 | 単体4、位相を動に | 6 / 7 | -14% △ |  | ×1.33 |
| 見切り <br><small>striker_basic_parry</small> | 初期・コモン（default専用） | スキル | 1 | ブロック4、1枚引く | 7.7 / 7 | +10% |  | ×1.30 |
| 断頭 <br><small>striker_basic_beheading</small> | 初期・コモン（striker_cain専用） | アタック | 2 | 単体12、終撃 | 12 / 14 | -14% △ | 単体（exhaustPileCount 参照） | ×1.33 |
| 崩拳 <br><small>striker_basic_crushing_fist</small> | 初期・コモン（striker_shion専用） | アタック | 2 | 単体13 | 13 / 14 | -7% |  | ×1.23 |
| 袈裟斬り <br><small>striker_basic_kesa_slash</small> | 初期・コモン（default専用） | アタック | 2 | 単体13 | 13 / 14 | -7% |  | ×1.23 |
| 刈り払い <br><small>striker_basic_reaping_sweep</small> | 初期・コモン（striker_cain専用） | アタック | 2 | 全体7、カース「断絶」1枚を捨札へ | 7.3 / 14 | -48% ▲ |  | ×1.55 |
| 踏み込み <br><small>striker_basic_step</small> | 初期・コモン（default専用） | スキル | 2 | ブロック6、エナジー+1 | 14 / 14 | +0% |  | ×1.25 |
| 決着斬り <br><small>striker_basic_finishing_slash</small> | 初期・コモン（default専用） | アタック | 3 | 単体12、乗勢4: 単体6、終撃 | 14.1 / 21 | -33% ▲ |  | ×1.26 |
| 双掌打 <br><small>striker_basic_twin_palm</small> | 初期・コモン（striker_shion専用） | アタック | 3 | 単体8×2、終撃 | 17.8 / 21 | -15% △ |  | ×1.37 |
| 攻めの呼吸 <br><small>striker_common_offensive_breath</small> | 報酬・コモン（default専用） | スキル | 0 | 手札のアタック1枚に双究を刻印、1枚引く | 6 / 4 | +50% ▲ |  | ×1.00 |
| 先駆け <br><small>striker_common_step_in</small> | 報酬・コモン | アタック | 0 | 単体4 | 4 / 4 | +0% |  | ×1.25 |
| 受け身 <br><small>striker_common_ukemi</small> | 報酬・コモン | スキル | 0 | ブロック2、ワイルド | 4.3 / 4 | +8% |  | ×1.77 |
| 流転の構え <br><small>striker_phase_flowing_stance</small> | 報酬・コモン | スキル | 0 | 位相を反転 | 0 / 4 | -100% ▲ |  | — |
| 紅蓮抜刀 <br><small>striker_sera_crimson_draw</small> | 報酬・コモン（default専用） | アタック | 0 | 単体2、乗勢3: 2枚引く | 5.5 / 4 | +38% ▲ |  | ×1.18 |
| 鞘鳴り <br><small>striker_sera_ext_scabbard_ring</small> | 報酬・コモン | スキル | 0 | ワイルド | 2 / 4 | -50% ▲ | 自身に節制1 | ×1.50 |
| 呪詛の護り <br><small>striker_cain_curse_ward</small> | 報酬・コモン（striker_cain専用） | スキル | 1 | ブロック9、代償1 | 8.5 / 7 | +21% △ |  | ×1.41 |
| 血刃 <br><small>striker_cain_ext_blood_edge</small> | 報酬・コモン | アタック | 1 | 単体9、カース「断絶」1枚を捨札へ | 7 / 7 | +0% |  | ×1.43 |
| 業の盾 <br><small>striker_cain_ext_karma_guard</small> | 報酬・コモン | スキル | 1 | ブロック9、カース「断絶」1枚を捨札へ | 8.5 / 7 | +21% △ |  | ×1.41 |
| 首狩り <br><small>striker_cain_headhunt</small> | 報酬・コモン（striker_cain専用） | アタック | 1 | 単体5 | 5 / 7 | -29% ▲ | 単体（exhaustPileCount 参照） | ×1.60 |
| 連牙 <br><small>striker_common_chain_fang</small> | 報酬・コモン | アタック | 1 | 単体3×2 | 6.7 / 7 | -5% |  | ×1.33 |
| 昇破 <br><small>striker_common_rising_break</small> | 報酬・コモン | スキル | 1 | ブロック6 | 7 / 7 | +0% |  | ×1.76 |
| 烈火の踏み込み <br><small>striker_phase_blazing_step</small> | 報酬・コモン | アタック | 1 | 単体5、位相を動に | 7 / 7 | +0% |  | ×1.43 |
| 静の太刀 <br><small>striker_phase_calm_blade</small> | 報酬・コモン | アタック | 1 | 単体7、位相を静に | 8 / 7 | +14% △ |  | ×1.38 |
| 静水の構え <br><small>striker_phase_calm_form</small> | 報酬・コモン | スキル | 1 | ブロック5、位相を静に | 6.8 / 7 | -2% |  | ×1.51 |
| 研ぎ澄まし <br><small>striker_phase_honing</small> | 報酬・コモン | スキル | 1 | 捨札のアタック2枚に双究を刻印 | 6 / 7 | -14% △ |  | ×0.00※ |
| 奔流の構え <br><small>striker_phase_motion_form</small> | 報酬・コモン | スキル | 1 | 1枚引く、位相を動に | 5 / 7 | -29% ▲ |  | ×2.40 |
| 鎮めの一喝 <br><small>striker_phase_quelling_shout</small> | 報酬・コモン | スキル | 1 | 萎縮1、ブロック4 | 6.7 / 7 | -5% |  | ×1.33 |
| 返し刃 <br><small>striker_phase_return_edge</small> | 報酬・コモン | アタック | 1 | 単体6、位相を反転 | 6 / 7 | -14% △ |  | ×1.50 |
| 烈紅閃† <br><small>striker_sera_ext_afterglow_flash</small> | 報酬・コモン | アタック | 1 | 単体5、乗勢3: 単体4 | 7 / 7 | +0% |  | ×1.26 |
| 残像の型 <br><small>striker_sera_ext_afterimage_form</small> | 報酬・コモン | スキル | 1 | ブロック3、乗勢3: 自身に残光1 | 7.5 / 7 | +7% |  | ×1.31 |
| 転息 <br><small>striker_shion_breath_shift</small> | 報酬・コモン（striker_shion専用） | スキル | 1 | ブロック5、位相を反転、1枚引く | 8.8 / 7 | +26% ▲ |  | ×1.26 |
| 双気掌 <br><small>striker_shion_twin_qi_palm</small> | 報酬・コモン（striker_shion専用） | アタック | 1 | 単体3×2、位相を反転、1枚引く | 9.7 / 7 | +38% ▲ |  | ×1.23 |
| カウントイン <br><small>striker_tsukasa_count_in</small> | 報酬・コモン（tutorial_tsukasa専用） | スキル | 1 | 1枚引く、自身に元気1 | 7 / 7 | +0% |  | ×1.23 |
| 一拍目 <br><small>striker_tsukasa_downbeat</small> | 報酬・コモン（tutorial_tsukasa専用） | アタック | 1 | 単体5、ワイルド | 7 / 7 | +0% |  | ×1.29 |
| 備えの型 <br><small>striker_common_guard_form</small> | 報酬・コモン | スキル | 2 | ブロック 守備力×1、自身に守勢1 | 17 / 14 | +21% △ |  | ×1.21 |
| 水切り <br><small>striker_rare_silk_step</small> | 報酬・レア | スキル | 0 | 自身に連環1、ワイルド | 5 / 5 | +0% |  | ×1.30 |
| 墓標† <br><small>striker_cain_ext_gravestone</small> | 報酬・レア | スキル | 1 | 2枚引く、代償1、喪失 | 4 / 8.8 | -54% ▲ |  | ×2.25 |
| 怨念の鎖 <br><small>striker_cain_grudge_chains</small> | 報酬・レア（striker_cain専用） | スキル | 1 | カース「断絶」2枚を手札へ、喪失 | 1 / 8.8 | -89% ▲ |  | ×8.00 |
| 連座 <br><small>striker_cain_joint_guilt</small> | 報酬・レア（striker_cain専用） | アタック | 1 | 単体6×2、代償1 | 11.3 / 8.8 | +30% ▲ |  | ×1.39 |
| 静動の理 <br><small>striker_phase_principle</small> | 報酬・レア | スキル | 1 | ブロック4、位相を反転、手札のアタック1枚に双究を刻印 | 7.7 / 8.8 | -12% △ |  | ×1.91 |
| 残心 <br><small>striker_rare_composure</small> | 報酬・レア（default専用） | アタック | 1 | 単体2×3、ブロック2 | 9.4 / 8.8 | +7% |  | ×1.25 |
| 闘志 <br><small>striker_rare_fighting_spirit</small> | 報酬・レア | アーツ | 1 | 自身に攻勢1 | 10 / 8.8 | （アーツ） |  | ×1.70 |
| 逆巻き <br><small>striker_rare_riptide</small> | 報酬・レア | アタック | 1 | 単体6、位相を反転、乗勢2: 1枚引く | 8.1 / 8.8 | -7% |  | ×1.25 |
| 回転斬り <br><small>striker_rare_spinning_slash</small> | 報酬・レア | アタック | 1 | 全体7 | 9.3 / 8.8 | +7% |  | ×1.29 |
| 気炎 <br><small>striker_rare_sunder</small> | 報酬・レア | スキル | 1 | 自身に元気1、ブロック3 | 7.5 / 8.8 | -14% △ |  | ×1.47 |
| 焼き締め <br><small>striker_rare_tempering</small> | 報酬・レア | スキル | 1 | ブロック5、手札の1枚に効果刻印（ブロック4） | 9.1 / 8.8 | +4% |  | ×1.26 |
| 月影の呼吸 <br><small>striker_sera_ext_moonshadow_breath</small> | 報酬・レア | スキル | 1 | 自身に残光1、1枚引く、喪失 | 10 / 8.8 | +14% △ |  | ×1.40 |
| 納刀 <br><small>striker_sera_ext_sheathing</small> | 報酬・レア | スキル | 1 | ブロック6、乗勢3: 1枚引く | 8.5 / 8.8 | -3% |  | ×1.27 |
| 燕返し <br><small>striker_sera_ext_swallow_return</small> | 報酬・レア | アタック | 1 | 単体3×2、乗勢4: 単体3 | 7.7 / 8.8 | -12% △ |  | ×1.33 |
| 朧残光 <br><small>striker_sera_hazy_afterglow</small> | 報酬・レア（default専用） | スキル | 1 | ブロック3、自身に残光1 | 11.5 / 8.8 | +31% ▲ |  | ×1.20 |
| 静動一如 <br><small>striker_shion_still_motion</small> | 報酬・レア（striker_shion専用） | スキル | 1 | 手札の1枚に効果刻印（位相を動に）、位相を静に、1枚引く | 5.4 / 8.8 | -38% ▲ |  | ×1.00 |
| 旋風脚 <br><small>striker_shion_whirlwind_kick</small> | 報酬・レア（striker_shion専用） | アタック | 1 | 全体6、位相を動に | 10 / 8.8 | +14% △ |  | ×1.27 |
| リフレイン <br><small>striker_tsukasa_refrain</small> | 報酬・レア（tutorial_tsukasa専用） | スキル | 1 | 捨札から選んで1枚回収、自身に連環1、乗勢3: 1枚引く | 8.5 / 8.8 | -3% |  | ×1.18 |
| 贄斬り <br><small>striker_cain_ext_offering_slash</small> | 報酬・レア | アタック | 2 | 単体12、代償1 | 10 / 17.5 | -43% ▲ | 単体（exhaustPileCount 参照） | ×1.40 |
| 怒涛 <br><small>striker_phase_surge</small> | 報酬・レア | アタック | 2 | 単体14、双究 | 17 / 17.5 | -3% |  | ×1.24 |
| 崩し割り <br><small>striker_rare_fault_line</small> | 報酬・レア | アタック | 2 | 単体13、手薄2 | 17 / 17.5 | -3% |  | ×1.24 |
| 迎え撃ち <br><small>striker_rare_meet_head_on</small> | 報酬・レア | スキル | 2 | 単体5、ブロック10 | 16.7 / 17.5 | -5% |  | ×1.27 |
| 刻み上げ <br><small>striker_rare_rising_flurry</small> | 報酬・レア | アタック | 2 | 単体8、自身に攻勢1、待機 | 21 / 17.5 | +20% △ |  | ×1.14 |
| 刃風 <br><small>striker_sera_ext_blade_gale</small> | 報酬・レア | アタック | 2 | 全体11、終撃 | 14.7 / 17.5 | -16% △ |  | ×1.27 |
| 裏拍旋回 <br><small>striker_tsukasa_syncope</small> | 報酬・レア（tutorial_tsukasa専用） | アタック | 2 | 単体6×2、乗勢3: エナジー+1 | 16.8 / 17.5 | -4% |  | ×1.26 |
| 収束斬 <br><small>striker_rare_converging_slash</small> | 報酬・レア | アタック | 3 | 単体16、乗勢3: 単体10、終撃 | 21 / 26.3 | -20% △ |  | ×1.26 |
| 闘気循環 <br><small>striker_epic_battle_breath</small> | 報酬・エピック | スキル | 0 | 3枚引く、手札をランダムに1枚除外 | 11 / 6 | +83% ▲ |  | ×1.18 |
| 咎人の祈り <br><small>striker_cain_ext_sinners_prayer</small> | 報酬・エピック | スキル | 1 | エナジー+1、2枚引く、カース「断絶」1枚を手札へ | 15 / 10.5 | +43% ▲ |  | ×1.33 |
| 冥府送り† <br><small>striker_cain_netherworld</small> | 報酬・エピック（striker_cain専用） | スキル | 1 | 手札を全て除外、3枚引く | 14 / 10.5 | +33% ▲ |  | ×1.36 |
| 双流交差 <br><small>striker_epic_crosscurrent</small> | 報酬・エピック | アタック | 1 | 単体4、ブロック3、双究 | 10.5 / 10.5 | +0% |  | ×1.32 |
| 陣太鼓 <br><small>striker_epic_pulse</small> | 報酬・エピック | スキル | 1 | 自身に元気1、乗勢3: 味方全体に連環1、1枚引く | 10 / 10.5 | -5% |  | ×1.30 |
| 風の門 <br><small>striker_epic_wind_gate</small> | 報酬・エピック | スキル | 1 | 捨札から選んで1枚回収、エナジー+1 | 11 / 10.5 | +5% |  | ×1.21 |
| 陰陽流転 <br><small>striker_phase_yin_yang</small> | 報酬・エピック | スキル | 1 | 位相を反転、エナジー+1、1枚引く | 10 / 10.5 | -5% |  | ×1.40 |
| 葬送 <br><small>striker_cain_ext_funeral_march</small> | 報酬・エピック | アタック | 2 | 全体11 | 14.7 / 21 | -30% ▲ | 全体（exhaustPileCount 参照） | ×1.27 |
| 乱舞終式 <br><small>striker_epic_dance_finale</small> | 報酬・エピック | アーツ | 2 | 味方全体に攻勢2 | 40 / 21 | （アーツ） |  | ×1.50 |
| 型写し <br><small>striker_epic_form_copy</small> | 報酬・エピック（default専用） | スキル | 2 | 2枚引く、再演 | 12 / 21 | -43% ▲ |  | ×1.42 |
| 鉄の契り <br><small>striker_epic_iron_vow</small> | 報酬・エピック | スキル | 2 | ブロック9、自身に攻勢1 | 20.5 / 21 | -2% |  | ×1.23 |
| 三連雷 <br><small>striker_epic_storm_front</small> | 報酬・エピック | アタック | 2 | ランダム4×3、乗勢3: 敵全体に萎縮2 | 19.7 / 21 | -6% |  | ×1.30 |
| 暁光破 <br><small>striker_epic_sunbreak</small> | 報酬・エピック | アタック | 2 | 全体12、位相を動に、乗勢3: 自身に元気1 | 20 / 21 | -5% |  | ×1.27 |
| 残光連携 <br><small>striker_sera_ext_afterglow_link</small> | 報酬・エピック | スキル | 2 | ブロック4、自身に残光2 | 20.7 / 21 | -2% |  | ×1.11 |
| 光芒一閃 <br><small>striker_sera_ext_radiant_flash</small> | 報酬・エピック | アタック | 2 | 単体17、乗勢3: 単体3 | 18.5 / 21 | -12% △ |  | ×1.25 |
| 明鏡止水 <br><small>striker_shion_clear_mirror</small> | 報酬・エピック（striker_shion専用） | スキル | 2 | ブロック14、位相を静に | 17.3 / 21 | -17% △ | 手札のアタック全てに双究を刻印 | ×1.27 |
| 天地返し <br><small>striker_shion_heaven_earth</small> | 報酬・エピック（striker_shion専用） | アタック | 2 | 全体10、位相を動に、スーパーワイルド | 18.3 / 21 | -13% △ |  | ×1.73 |
| 喝采の虹 <br><small>striker_tsukasa_ovation</small> | 報酬・エピック（tutorial_tsukasa専用） | スキル | 2 | 味方全体に元気1、2枚引く、乗勢2: エナジー+1 | 19.9 / 21 | -5% |  | ×1.25 |
| 断罪 <br><small>striker_cain_condemnation</small> | 報酬・エピック（striker_cain専用） | アタック | 3 | 単体24、終撃 | 24 / 31.5 | -24% △ | 単体（exhaustPileCount 参照） | ×1.29 |
| 落峰 <br><small>striker_epic_falling_peak</small> | 報酬・エピック | アタック | 3 | 単体24、乗勢4: エナジー+3 | 31.4 / 31.5 | 0% |  | ×1.22 |
| 一閃終幕 <br><small>striker_epic_flash_finale</small> | 報酬・エピック | アタック | 3 | 単体32、位相を動に、終撃 | 34 / 31.5 | +8% |  | ×1.12 |
| 百裂打ち <br><small>striker_epic_hundred_blows</small> | 報酬・エピック | アタック | 3 | 単体4×5 | 25 / 31.5 | -21% △ |  | ×1.50 |
| 不動の構え <br><small>striker_epic_immovable</small> | 報酬・エピック | スキル | 3 | ブロック27、自身に耐性1、待機 | 37.5 / 31.5 | +19% △ |  | ×1.22 |
| 乱れ咲き <br><small>striker_sera_afterglow_bloom</small> | 報酬・エピック（default専用） | アタック | 3 | 全体10、乗勢3: エナジー+3、1枚引く、終撃 | 26.8 / 31.5 | -15% △ |  | ×1.15 |
| 残光の舞 <br><small>striker_sera_ext_afterglow_dance</small> | 報酬・エピック | アーツ | 3 | — | 0 / 31.5 | （アーツ） | [OnTurnStart] 自身に残光1 | — |
| 流星ライブ <br><small>striker_tsukasa_starfall</small> | 報酬・エピック（tutorial_tsukasa専用） | アタック | 3 | 全体17、乗勢3: 全体11 | 30 / 31.5 | -5% |  | ×1.27 |
| 天下無双 <br><small>striker_legend_peerless</small> | 報酬・レジェンダリー | アタック | 2 | 全体20、自身に攻勢1、待機 | 39.7 / 24.5 | +62% ▲ |  | ×1.45 |
| 終焉の断頭台† <br><small>striker_cain_legend_final_guillotine</small> | 報酬・レジェンダリー（striker_cain専用） | アタック | 3 | 手札を全て除外、喪失、終撃 | 1 / 36.8 | -97% ▲ | 単体（exhaustPileCount 参照）、自身に執行2 | ×1.00※ |
| 緋天一閃 <br><small>striker_sera_legend_crimson_heaven</small> | 報酬・レジェンダリー（default専用） | アタック | 3 | 単体20、自身に残光1、終撃 | 28 / 36.8 | -24% △ |  | ×1.29 |
| 双龍天翔 <br><small>striker_shion_legend_two_heavens</small> | 報酬・レジェンダリー（striker_shion専用） | アタック | 3 | 単体22、位相を動に、自身にバリア1、終撃 | 29 / 36.8 | -21% △ |  | ×1.36 |

## ガーディアン（16 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 足固め <br><small>guardian_basic_foothold</small> | 初期・コモン（guardian_mireille専用） | スキル | 0 | ブロック3 | 3.5 / 4 | -12% △ |  | ×1.67 |
| 堅陣構え <br><small>guardian_basic_defensive_form</small> | 初期・コモン（guardian_mireille専用） | スキル | 2 | ブロック7、ワイルド | 10.2 / 14 | -27% ▲ | 自身に堅陣1 | ×1.44 |
| 護衛線 <br><small>guardian_basic_cover_line</small> | 初期・コモン（guardian_mireille専用） | スキル | 3 | ブロック9、自身に護衛1 | 12.5 / 21 | -40% ▲ |  | ×1.53 |
| 援護姿勢 <br><small>guardian_common_support_posture</small> | 報酬・コモン（guardian_mireille専用） | スキル | 0 | ブロック3 | 3.5 / 4 | -12% △ |  | ×1.67 |
| 受けの型 <br><small>guardian_common_defensive_stance</small> | 報酬・コモン | スキル | 1 | ブロック3、ブロック3 | 7 / 7 | +0% |  | ×1.67 |
| 盾撃 <br><small>guardian_common_shield_bash</small> | 報酬・コモン | アタック | 1 | 単体5、ブロック4、ランダムに1枚捨てる | 8.7 / 7 | +24% △ |  | ×1.31 |
| 受け流し <br><small>guardian_common_parry</small> | 報酬・コモン | アタック | 2 | ランダム13 | 14.4 / 14 | +3% |  | ×1.23 |
| 反攻 <br><small>guardian_rare_counteroffensive</small> | 報酬・レア | スキル | 0 | ブロック3、1枚引く、喪失 | 5.5 / 5 | +10% △ |  | ×1.21 |
| かばい手 <br><small>guardian_rare_covering_hand</small> | 報酬・レア（guardian_mireille専用） | スキル | 1 | 味方単体にブロック8、自身に護衛2 | 13.3 / 8.8 | +52% ▲ |  | ×1.26 |
| 持ち堪え <br><small>guardian_rare_endure</small> | 報酬・レア | スキル | 1 | エナジー+1、ブロック2 | 9.3 / 8.8 | +7% |  | ×1.25 |
| 横陣 <br><small>guardian_rare_shield_line</small> | 報酬・レア | アタック | 1 | 単体6、1枚引く | 9 / 8.8 | +3% |  | ×1.22 |
| 城塞砕き <br><small>guardian_epic_fortress_breaker</small> | 報酬・エピック | アタック | 1 | 単体10 | 10 / 10.5 | -5% |  | ×1.30 |
| 守護圏 <br><small>guardian_epic_guarding_zone</small> | 報酬・エピック | スキル | 1 | ブロック9 | 10.5 / 10.5 | +0% |  | ×1.22 |
| 要塞化 <br><small>guardian_epic_fortification</small> | 報酬・エピック | アーツ | 2 | 自身に守勢2 | 20 / 21 | （アーツ） |  | ×1.50 |
| 不落 <br><small>guardian_epic_unfallen</small> | 報酬・エピック（guardian_mireille専用） | スキル | 2 | エナジー+3 | 21 / 21 | +0% |  | ×0.81 |
| 不落の城塞 <br><small>guardian_legend_bastion</small> | 報酬・レジェンダリー | スキル | 2 | ブロック30、自身に堅牢15、自身に耐性1、待機 | 58.5 / 24.5 | +139% ▲ |  | ×1.30 |

## タクティシャン（16 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 攪乱射撃 <br><small>tactician_basic_disrupting_shot</small> | 初期・コモン（tactician_yuno専用） | アタック | 0 | 単体3、攪乱1 | 6 / 4 | +50% ▲ |  | ×1.50 |
| 迎撃伏策 <br><small>tactician_basic_counterplan</small> | 初期・コモン（tactician_yuno専用） | スキル | 2 | ブロック8、ワイルド、伏策 | 11.3 / 14 | -19% △ |  | ×1.40 |
| 反復計画 <br><small>tactician_basic_recursive_plan</small> | 初期・コモン（tactician_yuno専用） | スキル | 3 | 自身に洞察1、自身に連環1、再演 | 10 / 21 | -52% ▲ |  | ×1.20 |
| 先読み <br><small>tactician_common_foresight</small> | 報酬・コモン | スキル | 1 | エナジー+1 | 7 / 7 | +0% |  | ×2.00 |
| 仕込み盾 <br><small>tactician_common_prepared_shield</small> | 報酬・コモン | スキル | 1 | ブロック8、伏策 | 9.3 / 7 | +33% ▲ |  | ×1.38 |
| 煙幕 <br><small>tactician_common_smokescreen</small> | 報酬・コモン | スキル | 1 | 萎縮1、攪乱1 | 5 / 7 | -29% ▲ |  | ×1.40 |
| 伏刃 <br><small>tactician_common_hidden_blade</small> | 報酬・コモン（tactician_yuno専用） | スキル | 2 | ランダム10、伏策 | 11.1 / 14 | -21% △ |  | ×1.40 |
| 夜明けの策 <br><small>tactician_rare_dawn_scheme</small> | 報酬・レア（tactician_yuno専用） | スキル | 1 | 2枚引く、自身に連環1、伏策 | 10 / 8.8 | +14% △ |  | ×1.50 |
| 合図 <br><small>tactician_rare_signal</small> | 報酬・レア | アーツ | 1 | 自身に攻勢1 | 10 / 8.8 | （アーツ） |  | ×2.00 |
| 連環の計 <br><small>tactician_rare_chain_plan</small> | 報酬・レア | スキル | 2 | 味方全体にブロック12 | 14 / 17.5 | -20% △ |  | ×1.25 |
| 猛毒射撃 <br><small>tactician_rare_virulent_shot</small> | 報酬・レア | アタック | 3 | 単体8、毒4、猛毒1、猛毒1 | 20 / 26.3 | -24% △ |  | ×1.30 |
| 毒計終幕 <br><small>tactician_epic_venomous_finale</small> | 報酬・エピック | スキル | 1 | 2枚引く、手札を選んで1枚除外 | 8 / 10.5 | -24% △ |  | ×1.63 |
| 時を束ねる <br><small>tactician_epic_bind_time</small> | 報酬・エピック | スキル | 2 | 自身に連環2、喪失 | 5 / 21 | -76% ▲ | 自身に継続1 | ×1.00※ |
| 重層防衛 <br><small>tactician_epic_layered_defense</small> | 報酬・エピック | アタック | 2 | 単体10、ブロック10 | 21.7 / 21 | +3% |  | ×1.30 |
| 計略回収 <br><small>tactician_epic_recover_scheme</small> | 報酬・エピック（tactician_yuno専用） | スキル | 3 | 除外から選んで1枚回収、ブロック5、喪失 | 11.8 / 31.5 | -62% ▲ |  | ×1.30 |
| 神算鬼謀 <br><small>tactician_legend_stratagem</small> | 報酬・レジェンダリー | スキル | 0 | 3枚引く、エナジー+3、喪失、スーパーワイルド | 35 / 7 | +400% ▲ |  | ×1.03 |

## エンハンサー（16 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 予備調律 <br><small>enhancer_basic_preparation</small> | 初期・コモン（enhancer_lyra専用） | スキル | 0 | ブロック2、自身に洞察1 | 4.3 / 4 | +8% |  | ×1.54 |
| 自己調律 <br><small>enhancer_basic_self_attunement</small> | 初期・コモン（enhancer_lyra専用） | アーツ | 2 | 自身に元気1、自身に攻勢1 | 14 / 14 | （アーツ） |  | ×1.71 |
| 余韻の賛歌 <br><small>enhancer_basic_afterglow_hymn</small> | 初期・コモン（enhancer_lyra専用） | スキル | 3 | 自身に余韻1、ワイルド | 5 / 21 | -76% ▲ |  | ×1.20 |
| 調律 <br><small>enhancer_common_tuning</small> | 報酬・コモン（enhancer_lyra専用） | スキル | 0 | ブロック3、自身に共鳴1 | 7.5 / 4 | +88% ▲ |  | ×1.31 |
| 余韻の護り <br><small>enhancer_common_afterglow_guard</small> | 報酬・コモン | スキル | 1 | ブロック5、自身に余韻1 | 8.8 / 7 | +26% ▲ |  | ×1.40 |
| 応急処置 <br><small>enhancer_common_first_aid</small> | 報酬・コモン | スキル | 1 | HP4回復、喪失 | 3 / 7 | -57% ▲ |  | ×1.67 |
| 活力注入 <br><small>enhancer_common_vitality_infusion</small> | 報酬・コモン | スキル | 1 | ブロック4、味方単体に元気1 | 8.7 / 7 | +24% △ |  | ×1.87 |
| 再生処置 <br><small>enhancer_rare_regeneration_treatment</small> | 報酬・レア | スキル | 1 | 味方単体に再生3、喪失 | 11 / 8.8 | +26% ▲ |  | ×1.36 |
| 共振 <br><small>enhancer_rare_resonation</small> | 報酬・レア（enhancer_lyra専用） | スキル | 1 | 自身に共鳴1、自身に元気1 | 8 / 8.8 | -9% |  | ×1.50 |
| 残響結界 <br><small>enhancer_rare_afterglow_barrier</small> | 報酬・レア | スキル | 2 | ブロック9、味方全体に余韻1 | 16.5 / 17.5 | -6% |  | ×1.28 |
| 励起波 <br><small>enhancer_rare_excitation_wave</small> | 報酬・レア | スキル | 2 | 味方全体のHP3回復、喪失 | 5 / 17.5 | -71% ▲ |  | ×1.80 |
| 大共鳴 <br><small>enhancer_epic_grand_resonance</small> | 報酬・エピック（enhancer_lyra専用） | スキル | 2 | 自身に共鳴2、自身に元気1、喪失 | 11 / 21 | -48% ▲ |  | ×1.85 |
| 不滅の余韻 <br><small>enhancer_epic_immortal_afterglow</small> | 報酬・エピック | スキル | 2 | 味方全体に元気1、味方全体に余韻1、喪失 | 13 / 21 | -38% ▲ |  | ×1.77 |
| 命綱 <br><small>enhancer_epic_lifeline</small> | 報酬・エピック | スキル | 2 | 喪失 | -1 / 21 | -105% ▲ | 味方単体に復活1 | — |
| 共鳴槽 <br><small>enhancer_epic_resonance_chamber</small> | 報酬・エピック | アーツ | 3 | — | 0 / 31.5 | （アーツ） | [OnTurnStart] ブロック4、[OnTurnStart] 自身に共鳴1 | — |
| 天上の讃歌 <br><small>enhancer_legend_hymn</small> | 報酬・レジェンダリー | アーツ | 1 | 自身に攻勢2、自身に守勢2 | 40 / 12.3 | （アーツ） |  | ×1.50 |

## ユニバーサル（42 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 攻撃の基本 <br><small>universal_basic_attack</small> | 初期・コモン | アタック | 1 | 単体 攻撃力×1 | 7 / 7 | +0% |  | ×1.30 |
| 防御の基本 <br><small>universal_basic_defense</small> | 初期・コモン | スキル | 1 | ブロック 守備力×1 | 7 / 7 | +0% |  | ×1.30 |
| 身構え <br><small>universal_common_brace</small> | 報酬・コモン | スキル | 0 | ブロック3 | 3.5 / 4 | -12% △ |  | ×1.33 |
| 即応 <br><small>universal_common_immediate_response</small> | 報酬・コモン | スキル | 0 | ブロック2、ワイルド | 4.3 / 4 | +8% |  | ×1.27 |
| 小突き <br><small>universal_common_jab</small> | 報酬・コモン | アタック | 0 | 単体4 | 4 / 4 | +0% |  | ×1.25 |
| 眠り胞子 <br><small>universal_common_foxfire</small> | 報酬・コモン | スキル | 1 | 萎縮2、攪乱1 | 7 / 7 | +0% |  | ×1.29 |
| 磨き上げ <br><small>universal_common_polish</small> | 報酬・コモン | スキル | 1 | ブロック3、手札1枚を強化 | 6.5 / 7 | -7% |  | ×1.36 |
| 気合い打ち <br><small>universal_common_precise_strike</small> | 報酬・コモン | アタック | 1 | 単体3、自身に元気1 | 7 / 7 | +0% |  | ×1.29 |
| 構え直し <br><small>universal_common_rebrace</small> | 報酬・コモン | スキル | 1 | ブロック4、自身に堅持1 | 7.7 / 7 | +10% |  | ×1.30 |
| 重い一撃 <br><small>universal_common_heavy_strike</small> | 報酬・コモン | アタック | 2 | 単体14 | 14 / 14 | +0% |  | ×1.29 |
| 踏ん張り <br><small>universal_common_hold_ground</small> | 報酬・コモン | スキル | 2 | ブロック 守備力×2 | 14 / 14 | +0% |  | ×1.25 |
| 力任せ <br><small>universal_common_full_force</small> | 報酬・コモン | アタック | 3 | 単体 攻撃力×3 | 21 / 21 | +0% |  | ×1.33 |
| 牽制 <br><small>universal_rare_deterrence</small> | 報酬・レア | アタック | 1 | 単体6、萎縮1 | 8 / 8.8 | -9% |  | ×1.63 |
| 装備点検 <br><small>universal_rare_equipment_check</small> | 報酬・レア | スキル | 1 | 手札1枚のコスト-1、ブロック3 | 8.5 / 8.8 | -3% |  | ×1.41 |
| 螺旋焼印 <br><small>universal_rare_firebrand</small> | 報酬・レア | スキル | 1 | ブロック5、手札の1枚にワイルドを刻印 | 8.8 / 8.8 | +1% |  | ×1.26 |
| 予備動作 <br><small>universal_rare_preparatory_motion</small> | 報酬・レア | スキル | 1 | 2枚引く、ブロック3 | 10.5 / 8.8 | +20% △ |  | ×1.33 |
| 備え <br><small>universal_rare_readiness</small> | 報酬・レア | スキル | 1 | ブロック5、1枚引く | 8.8 / 8.8 | +1% |  | ×1.26 |
| なぎ払い <br><small>universal_rare_sweeping_cut</small> | 報酬・レア | アタック | 1 | 全体6 | 8 / 8.8 | -9% |  | ×1.33 |
| 追い風 <br><small>universal_rare_tailwind</small> | 報酬・レア | スキル | 1 | 1枚引く、手札1枚のコスト-1 | 8 / 8.8 | -9% |  | ×1.50 |
| 露払い <br><small>universal_rare_sweep</small> | 報酬・レア | アタック | 2 | 全体13 | 17.3 / 17.5 | -1% |  | ×1.23 |
| 三段突き <br><small>universal_rare_triple_thrust</small> | 報酬・レア | アタック | 2 | 単体5×3 | 17.6 / 17.5 | +1% |  | ×1.20 |
| 鉄壁 <br><small>universal_rare_iron_wall</small> | 報酬・レア | スキル | 3 | ブロック16、自身に堅牢6 | 25.7 / 26.3 | -2% |  | ×1.27 |
| 再構成 <br><small>universal_epic_reconstruction</small> | 報酬・エピック | スキル | 0 | 捨札から選んで1枚回収、喪失 | 3 / 6 | -50% ▲ |  | ×1.33 |
| 自由連結 <br><small>universal_epic_free_link</small> | 報酬・エピック | スキル | 1 | 1枚引く、スーパーワイルド | 6 / 10.5 | -43% ▲ |  | ×1.67 |
| 月の泉 <br><small>universal_epic_moonwell</small> | 報酬・エピック | スキル | 1 | 除外から選んで1枚回収、自身に耐性1 | 10 / 10.5 | -5% |  | ×1.30 |
| 一息 <br><small>universal_epic_second_wind</small> | 報酬・エピック | スキル | 1 | エナジー+2、喪失 | 13 / 10.5 | +24% △ |  | ×1.23 |
| 突破口 <br><small>universal_epic_breakthrough</small> | 報酬・エピック | アタック | 2 | 単体15、手薄3 | 21 / 21 | +0% |  | ×1.29 |
| 要塞の構え <br><small>universal_epic_fortress_stance</small> | 報酬・エピック | スキル | 2 | ブロック 守備力×3 | 21 / 21 | +0% |  | ×1.33 |
| 破音の鐘 <br><small>universal_epic_glass_bell</small> | 報酬・エピック | スキル | 2 | 敵全体に手薄2、敵全体に萎縮2、敵全体に攪乱1 | 22 / 21 | +5% |  | ×1.18 |
| 旋風斬 <br><small>universal_epic_whirlwind</small> | 報酬・エピック | アタック | 2 | 全体15 | 20 / 21 | -5% |  | ×1.27 |
| 渾身の一撃 <br><small>universal_epic_all_in</small> | 報酬・エピック | アタック | 3 | 単体 攻撃力×4.5 | 31.5 / 31.5 | +0% |  | ×1.33 |
| 総力防御 <br><small>universal_epic_total_defense</small> | 報酬・エピック | スキル | 3 | ブロック18、自身に耐性1、喪失 | 23 / 31.5 | -27% ▲ |  | ×1.30 |
| 黄金の夜明け <br><small>universal_legend_golden_dawn</small> | 報酬・レジェンダリー | スキル | 1 | 自身にバリア1、待機、喪失 | 7 / 12.3 | -43% ▲ | 手札を全て強化 | — |
| 星を打つ炉 <br><small>universal_legend_star_forge</small> | 報酬・レジェンダリー | スキル | 1 | 手札2枚を強化、自身に元気1、待機 | 13 / 12.3 | +6% |  | ×1.23 |
| 逆さ砂時計 <br><small>universal_legend_timekeeper</small> | 報酬・レジェンダリー | スキル | 1 | 除外から選んで1枚回収、エナジー+1、喪失 | 13 / 12.3 | +6% |  | ×1.23 |
| 永久氷晶 <br><small>universal_legend_eternal_ice</small> | 報酬・レジェンダリー | スキル | 2 | ブロック14、自身に堅持1、敵全体に萎縮1、待機 | 26.3 / 24.5 | +7% |  | ×1.22 |
| 審判の天秤 <br><small>universal_legend_judgement</small> | 報酬・レジェンダリー | スキル | 2 | 敵全体に攪乱2、味方全体にバリア1、待機、喪失 | 24 / 24.5 | -2% |  | ×1.25 |
| 星辰の巡り <br><small>universal_legend_orrery</small> | 報酬・レジェンダリー | スキル | 2 | 3枚引く、手札2枚のコスト-1、待機、喪失 | 24 / 24.5 | -2% |  | ×1.21 |
| 不死鳥の羽化 <br><small>universal_legend_phoenix</small> | 報酬・レジェンダリー | スキル | 2 | 味方全体に再生2、味方全体に耐性1、待機、喪失 | 24 / 24.5 | -2% |  | ×1.25 |
| 双龍の祝福 <br><small>universal_legend_twin_dragons</small> | 報酬・レジェンダリー | スキル | 2 | 自身に攻勢1、自身に守勢1、自身に元気1、待機、喪失 | 26 / 24.5 | +6% |  | ×1.19 |
| 世界樹の庇護 <br><small>universal_legend_world_tree</small> | 報酬・レジェンダリー | スキル | 2 | 味方全体にバリア1、味方全体に堅牢5、待機、喪失 | 23.7 / 24.5 | -3% |  | ×1.30 |
| 黒日蝕 <br><small>universal_legend_black_sun</small> | 報酬・レジェンダリー | アタック | 3 | 全体22、敵全体に手薄2、待機 | 40.3 / 36.8 | +10% |  | ×1.20 |

## 大きくずれているカード（±25% 超）

査定の対象は 187 枚（うちアーツ 8 枚は別査定）。要判断の効果が残るカードは 14 枚。

### 要判断の効果なし（40 枚）

全部の効果に点数が付いているので、基準とそのまま比べられるカード。調整候補。

| カード | クラス | レア度 | コスト | 数値効果 | 点数 / 予算 | ずれ |
|---|---|---|---|---|---|---|
| 神算鬼謀 | タクティシャン | レジェンダリー | 0 | 3枚引く、エナジー+3、喪失、スーパーワイルド | 35 / 7 | +400% |
| 不落の城塞 | ガーディアン | レジェンダリー | 2 | ブロック30、自身に堅牢15、自身に耐性1、待機 | 58.5 / 24.5 | +139% |
| 調律 | エンハンサー | コモン | 0 | ブロック3、自身に共鳴1 | 7.5 / 4 | +88% |
| 闘気循環 | ストライカー | エピック | 0 | 3枚引く、手札をランダムに1枚除外 | 11 / 6 | +83% |
| 天下無双 | ストライカー | レジェンダリー | 2 | 全体20、自身に攻勢1、待機 | 39.7 / 24.5 | +62% |
| かばい手 | ガーディアン | レア | 1 | 味方単体にブロック8、自身に護衛2 | 13.3 / 8.8 | +52% |
| 攻めの呼吸 | ストライカー | コモン | 0 | 手札のアタック1枚に双究を刻印、1枚引く | 6 / 4 | +50% |
| 攪乱射撃 | タクティシャン | コモン | 0 | 単体3、攪乱1 | 6 / 4 | +50% |
| 怨嗟の帳 | ストライカー | コモン | 1 | ブロック8、カース「断絶」1枚を手札へ | 10.3 / 7 | +48% |
| 咎人の祈り | ストライカー | エピック | 1 | エナジー+1、2枚引く、カース「断絶」1枚を手札へ | 15 / 10.5 | +43% |
| 双気掌 | ストライカー | コモン | 1 | 単体3×2、位相を反転、1枚引く | 9.7 / 7 | +38% |
| 紅蓮抜刀 | ストライカー | コモン | 0 | 単体2、乗勢3: 2枚引く | 5.5 / 4 | +38% |
| 仕込み盾 | タクティシャン | コモン | 1 | ブロック8、伏策 | 9.3 / 7 | +33% |
| 冥府送り | ストライカー | エピック | 1 | 手札を全て除外、3枚引く | 14 / 10.5 | +33% |
| 朧残光 | ストライカー | レア | 1 | ブロック3、自身に残光1 | 11.5 / 8.8 | +31% |
| 連座 | ストライカー | レア | 1 | 単体6×2、代償1 | 11.3 / 8.8 | +30% |
| 余韻の護り | エンハンサー | コモン | 1 | ブロック5、自身に余韻1 | 8.8 / 7 | +26% |
| 死出の構え | ストライカー | コモン | 1 | ブロック5、1枚引く | 8.8 / 7 | +26% |
| 転息 | ストライカー | コモン | 1 | ブロック5、位相を反転、1枚引く | 8.8 / 7 | +26% |
| 再生処置 | エンハンサー | レア | 1 | 味方単体に再生3、喪失 | 11 / 8.8 | +26% |
| 総力防御 | ユニバーサル | エピック | 3 | ブロック18、自身に耐性1、喪失 | 23 / 31.5 | -27% |
| 奔流の構え | ストライカー | コモン | 1 | 1枚引く、位相を動に | 5 / 7 | -29% |
| 煙幕 | タクティシャン | コモン | 1 | 萎縮1、攪乱1 | 5 / 7 | -29% |
| 決着斬り | ストライカー | コモン | 3 | 単体12、乗勢4: 単体6、終撃 | 14.1 / 21 | -33% |
| 不滅の余韻 | エンハンサー | エピック | 2 | 味方全体に元気1、味方全体に余韻1、喪失 | 13 / 21 | -38% |
| 静動一如 | ストライカー | レア | 1 | 手札の1枚に効果刻印（位相を動に）、位相を静に、1枚引く | 5.4 / 8.8 | -38% |
| 護衛線 | ガーディアン | コモン | 3 | ブロック9、自身に護衛1 | 12.5 / 21 | -40% |
| 型写し | ストライカー | エピック | 2 | 2枚引く、再演 | 12 / 21 | -43% |
| 自由連結 | ユニバーサル | エピック | 1 | 1枚引く、スーパーワイルド | 6 / 10.5 | -43% |
| 大共鳴 | エンハンサー | エピック | 2 | 自身に共鳴2、自身に元気1、喪失 | 11 / 21 | -48% |
| 刈り払い | ストライカー | コモン | 2 | 全体7、カース「断絶」1枚を捨札へ | 7.3 / 14 | -48% |
| 再構成 | ユニバーサル | エピック | 0 | 捨札から選んで1枚回収、喪失 | 3 / 6 | -50% |
| 反復計画 | タクティシャン | コモン | 3 | 自身に洞察1、自身に連環1、再演 | 10 / 21 | -52% |
| 墓標 | ストライカー | レア | 1 | 2枚引く、代償1、喪失 | 4 / 8.8 | -54% |
| 応急処置 | エンハンサー | コモン | 1 | HP4回復、喪失 | 3 / 7 | -57% |
| 計略回収 | タクティシャン | エピック | 3 | 除外から選んで1枚回収、ブロック5、喪失 | 11.8 / 31.5 | -62% |
| 励起波 | エンハンサー | レア | 2 | 味方全体のHP3回復、喪失 | 5 / 17.5 | -71% |
| 余韻の賛歌 | エンハンサー | コモン | 3 | 自身に余韻1、ワイルド | 5 / 21 | -76% |
| 怨念の鎖 | ストライカー | レア | 1 | カース「断絶」2枚を手札へ、喪失 | 1 / 8.8 | -89% |
| 流転の構え | ストライカー | コモン | 0 | 位相を反転 | 0 / 4 | -100% |

### 要判断の効果あり（9 枚・参考）

点数に入っていない効果があるので、ずれは「数えられた分だけ」の値。マイナスは、要判断の効果がその分の値を持つ、という読み方をする。

| カード | クラス | レア度 | コスト | 数値効果 | 要判断の効果 | 点数 / 予算 | ずれ |
|---|---|---|---|---|---|---|---|
| 堅陣構え | ガーディアン | コモン | 2 | ブロック7、ワイルド | 自身に堅陣1 | 10.2 / 14 | -27% |
| 首狩り | ストライカー | コモン | 1 | 単体5 | 単体（exhaustPileCount 参照） | 5 / 7 | -29% |
| 葬送 | ストライカー | エピック | 2 | 全体11 | 全体（exhaustPileCount 参照） | 14.7 / 21 | -30% |
| 贄斬り | ストライカー | レア | 2 | 単体12、代償1 | 単体（exhaustPileCount 参照） | 10 / 17.5 | -43% |
| 黄金の夜明け | ユニバーサル | レジェンダリー | 1 | 自身にバリア1、待機、喪失 | 手札を全て強化 | 7 / 12.3 | -43% |
| 鞘鳴り | ストライカー | コモン | 0 | ワイルド | 自身に節制1 | 2 / 4 | -50% |
| 時を束ねる | タクティシャン | エピック | 2 | 自身に連環2、喪失 | 自身に継続1 | 5 / 21 | -76% |
| 終焉の断頭台 | ストライカー | レジェンダリー | 3 | 手札を全て除外、喪失、終撃 | 単体（exhaustPileCount 参照）、自身に執行2 | 1 / 36.8 | -97% |
| 命綱 | エンハンサー | エピック | 2 | 喪失 | 味方単体に復活1 | -1 / 21 | -105% |

## コスト帯の傾向（アタック・ブロックのカード数）

「アタック」はダメージを与える効果を持つカード、「ブロック」はブロックを得る効果を持つカード（両方持つカードは両方に数える）。初期デッキ用（Basic）と報酬（Reward）を合わせて数える。

### アタック

| クラス | 0 コスト | 1 コスト | 2 コスト | 3 コスト | 4 以上 |
|---|---|---|---|---|---|
| ストライカー | 4 | 18 | 17 | 12 | 0 |
| ガーディアン | 0 | 3 | 1 | 0 | 0 |
| タクティシャン | 1 | 0 | 2 | 1 | 0 |
| エンハンサー | 0 | 0 | 0 | 0 | 0 |
| ユニバーサル | 1 | 4 | 5 | 3 | 0 |

### ブロック

| クラス | 0 コスト | 1 コスト | 2 コスト | 3 コスト | 4 以上 |
|---|---|---|---|---|---|
| ストライカー | 1 | 18 | 6 | 1 | 0 |
| ガーディアン | 3 | 5 | 2 | 1 | 0 |
| タクティシャン | 0 | 1 | 3 | 1 | 0 |
| エンハンサー | 2 | 2 | 1 | 0 | 0 |
| ユニバーサル | 2 | 7 | 3 | 2 | 0 |

