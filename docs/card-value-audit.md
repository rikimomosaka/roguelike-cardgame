# カードの数値査定（基準とのずれ）

> 生成: 2027-01-02（`node tools/card-value-audit.mjs > docs/card-value-audit.md`）
> 基準: [current-card-value-baseline.md](current-card-value-baseline.md)。開発用の上書きを合成した「今ゲームで使われている版」で査定。

## 見方

- **点数**: アタック換算（1 エナジー = アタック 7 = ブロック 6）。可変は標準キャラ（攻撃力 5・守備力 4）でちょうど基準になるよう、倍率×7 点で数える。
- **予算**: コスト×7（0 コストは 4）× レア度（コモン・基本 1.0／レア 1.25／エピック 1.5／レジェンダリー 1.75）。
- **ずれ**: 点数 ÷ 予算 − 1。±10% 以内は空欄、±25% 以内は △、それ以上は ▲。
- **数値効果**: 査定表（基準書 §6）で点数が決まっている効果。終撃・伏策・位相の反転は 0 点、喪失・代償・カースを山札や捨札へ加える効果はマイナス。
- **要判断**: 査定表にない効果（除外の枚数を参照する値・復活・堅陣・執行・節制・継続・「全て」に掛かる効果・毎ターン起きる効果など）。点数に入れていないので、要判断がある行は「ずれ」がマイナスに出やすい。調整はユーザーの判断で。
- **強化率**: 強化後の点数÷予算 を通常の点数÷予算 で割った値（基準 ×1.25）。効果を足す強化は数値を上げない方針。※は強化で要判断の効果が増えるカード（その効果を数えていないので、率は低く出る）。
- アーツは別査定（ずれは出さない）。†はローカル上書きで調整済みのカード。

## ストライカー（91 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 怨嗟の帳 <br><small>striker_basic_grudge_veil</small> | 初期・コモン（striker_cain専用） | スキル | 0 | ブロック2、カース「断絶」1枚を手札へ | 3.3 / 4 | -17% △ |  | ×1.35 |
| 寸勁 <br><small>striker_basic_inch_strike</small> | 初期・コモン（striker_shion専用） | アタック | 0 | 単体2、ワイルド | 4 / 4 | +0% |  | ×1.25 |
| 抜き打ち <br><small>striker_basic_quickdraw</small> | 初期・コモン（default専用） | アタック | 0 | 単体2、ワイルド | 4 / 4 | +0% |  | ×1.25 |
| 罪科の刃 <br><small>striker_basic_blade_of_guilt</small> | 初期・コモン（striker_cain専用） | アタック | 1 | 単体10、代償1 | 8 / 7 | +14% △ |  | ×1.38 |
| 静の型 <br><small>striker_basic_calm_form</small> | 初期・コモン（striker_shion専用） | スキル | 1 | ブロック4、位相を静に | 5.7 / 7 | -19% △ |  | ×1.41 |
| 死出の構え <br><small>striker_basic_deathly_stance</small> | 初期・コモン（striker_cain専用） | スキル | 1 | ブロック5、1枚引く | 8.8 / 7 | +26% ▲ |  | ×1.40 |
| 動の型 <br><small>striker_basic_motion_form</small> | 初期・コモン（striker_shion専用） | アタック | 1 | 単体4、位相を動に | 6 / 7 | -14% △ |  | ×1.33 |
| 見切り <br><small>striker_basic_parry</small> | 初期・コモン（default専用） | スキル | 1 | ブロック4、1枚引く | 7.7 / 7 | +10% |  | ×1.30 |
| 崩拳 <br><small>striker_basic_crushing_fist</small> | 初期・コモン（striker_shion専用） | アタック | 2 | 単体13 | 13 / 14 | -7% |  | ×1.23 |
| 袈裟斬り <br><small>striker_basic_kesa_slash</small> | 初期・コモン（default専用） | アタック | 2 | 単体15 | 15 / 14 | +7% |  | ×1.27 |
| 刈り払い <br><small>striker_basic_reaping_sweep</small> | 初期・コモン（striker_cain専用） | アタック | 2 | 全体7、カース「断絶」1枚を捨札へ | 7.3 / 14 | -48% ▲ |  | ×1.55 |
| 踏み込み <br><small>striker_basic_step</small> | 初期・コモン（default専用） | スキル | 2 | ブロック6、エナジー+1 | 14 / 14 | +0% |  | ×1.25 |
| 断頭 <br><small>striker_basic_beheading</small> | 初期・コモン（striker_cain専用） | アタック | 3 | 単体16、終撃 | 16 / 21 | -24% △ | 単体（exhaustPileCount 参照） | ×1.25 |
| 決着斬り <br><small>striker_basic_finishing_slash</small> | 初期・コモン（default専用） | アタック | 3 | 単体15、乗勢4: 単体6、終撃 | 17.1 / 21 | -19% △ |  | ×1.22 |
| 双掌打 <br><small>striker_basic_twin_palm</small> | 初期・コモン（striker_shion専用） | アタック | 3 | 単体8×2、終撃 | 17.8 / 21 | -15% △ |  | ×1.37 |
| 速突き <br><small>striker_common_step_in</small> | 報酬・コモン | アタック | 0 | 単体4 | 4 / 4 | +0% |  | ×1.25 |
| 流転の構え <br><small>striker_phase_flowing_stance</small> | 報酬・コモン | スキル | 0 | 位相を反転 | 0 / 4 | -100% ▲ |  | — |
| 紅蓮抜刀 <br><small>striker_sera_crimson_draw</small> | 報酬・コモン（default専用） | アタック | 0 | 単体2、乗勢3: 2枚引く | 5.5 / 4 | +38% ▲ |  | ×1.18 |
| 鞘鳴り <br><small>striker_sera_ext_scabbard_ring</small> | 報酬・コモン | スキル | 0 | ワイルド | 2 / 4 | -50% ▲ | 自身に節制1 | ×1.50 |
| 呪詛の護り <br><small>striker_cain_curse_ward</small> | 報酬・コモン（striker_cain専用） | スキル | 1 | ブロック9、代償1 | 8.5 / 7 | +21% △ |  | ×1.41 |
| 血刃 <br><small>striker_cain_ext_blood_edge</small> | 報酬・コモン | アタック | 1 | 単体9、カース「断絶」1枚を捨札へ | 7 / 7 | +0% |  | ×1.43 |
| 業の盾 <br><small>striker_cain_ext_karma_guard</small> | 報酬・コモン | スキル | 1 | ブロック9、カース「断絶」1枚を捨札へ | 8.5 / 7 | +21% △ |  | ×1.41 |
| 首狩り <br><small>striker_cain_headhunt</small> | 報酬・コモン（striker_cain専用） | アタック | 1 | 単体5 | 5 / 7 | -29% ▲ | 単体（exhaustPileCount 参照） | ×1.60 |
| 連牙 <br><small>striker_common_chain_fang</small> | 報酬・コモン | アタック | 1 | 単体3×2 | 6.7 / 7 | -5% |  | ×1.33 |
| 隼の急襲 <br><small>striker_common_falcon_dive</small> | 報酬・コモン | アタック | 1 | 単体5、ワイルド | 7 / 7 | +0% |  | ×1.29 |
| 朝露の活力 <br><small>striker_common_morning_dew</small> | 報酬・コモン | スキル | 1 | 1枚引く | 3 / 7 | -57% ▲ | 調合 arle_spark×1 | ×1.54 |
| 攻めの呼吸 <br><small>striker_common_offensive_breath</small> | 報酬・コモン（default専用） | スキル | 1 | 1枚引く、乗勢3: 自身に残光1 | 7 / 7 | +0% |  | ×1.23 |
| 昇破 <br><small>striker_common_rising_break</small> | 報酬・コモン | スキル | 1 | ブロック6 | 7 / 7 | +0% |  | ×1.76 |
| 烈火の踏み込み <br><small>striker_phase_blazing_step</small> | 報酬・コモン | アタック | 1 | 単体5、位相を動に | 7 / 7 | +0% |  | ×1.43 |
| 静の太刀 <br><small>striker_phase_calm_blade</small> | 報酬・コモン | アタック | 1 | 単体7、位相を静に | 8 / 7 | +14% △ |  | ×1.38 |
| 静水の構え <br><small>striker_phase_calm_form</small> | 報酬・コモン | スキル | 1 | ブロック5、位相を静に | 6.8 / 7 | -2% |  | ×1.51 |
| 研ぎ澄まし <br><small>striker_phase_honing</small> | 報酬・コモン | スキル | 1 | 捨札のアタック2枚に双究を刻印 | 6 / 7 | -14% △ |  | ×0.00※ |
| 奔流の構え <br><small>striker_phase_motion_form</small> | 報酬・コモン | スキル | 1 | 1枚引く、位相を動に | 5 / 7 | -29% ▲ |  | ×2.40 |
| 鎮めの一喝 <br><small>striker_phase_quelling_shout</small> | 報酬・コモン | スキル | 1 | 萎縮1、味方単体にブロック4 | 6.7 / 7 | -5% |  | ×1.33 |
| 返し刃 <br><small>striker_phase_return_edge</small> | 報酬・コモン | アタック | 1 | 単体6、位相を反転 | 6 / 7 | -14% △ |  | ×1.50 |
| 烈紅閃 <br><small>striker_sera_ext_afterglow_flash</small> | 報酬・コモン | アタック | 1 | 単体5、乗勢3: 単体4 | 7 / 7 | +0% |  | ×1.26 |
| 残像の型 <br><small>striker_sera_ext_afterimage_form</small> | 報酬・コモン | スキル | 1 | ブロック3、乗勢3: 自身に残光1 | 7.5 / 7 | +7% |  | ×1.31 |
| 転息 <br><small>striker_shion_breath_shift</small> | 報酬・コモン（striker_shion専用） | スキル | 1 | ブロック5、位相を反転、1枚引く | 8.8 / 7 | +26% ▲ |  | ×1.26 |
| 双気掌 <br><small>striker_shion_twin_qi_palm</small> | 報酬・コモン（striker_shion専用） | アタック | 1 | 単体3×2、位相を反転、1枚引く | 9.7 / 7 | +38% ▲ |  | ×1.23 |
| 水切り <br><small>striker_rare_silk_step</small> | 報酬・レア | スキル | 0 | 1枚引く、ワイルド | 5 / 5 | +0% |  | ×1.20 |
| 墓標 <br><small>striker_cain_ext_gravestone</small> | 報酬・レア | スキル | 1 | 2枚引く、代償1、喪失 | 4 / 8.8 | -54% ▲ |  | ×2.25 |
| 怨念の鎖 <br><small>striker_cain_grudge_chains</small> | 報酬・レア（striker_cain専用） | スキル | 1 | カース「断絶」2枚を手札へ、喪失 | 1 / 8.8 | -89% ▲ |  | ×8.00 |
| 連座 <br><small>striker_cain_joint_guilt</small> | 報酬・レア（striker_cain専用） | アタック | 1 | 単体6×2、代償1 | 11.3 / 8.8 | +30% ▲ |  | ×1.39 |
| 静動の理 <br><small>striker_phase_principle</small> | 報酬・レア | スキル | 1 | ブロック4、位相を反転、手札のアタック1枚に双究を刻印 | 7.7 / 8.8 | -12% △ |  | ×1.91 |
| 残心 <br><small>striker_rare_composure</small> | 報酬・レア（default専用） | アタック | 1 | 単体2×3、味方単体にブロック2 | 9.4 / 8.8 | +7% |  | ×1.25 |
| 闘志 <br><small>striker_rare_fighting_spirit</small> | 報酬・レア | アーツ | 1 | 自身に攻勢1 | 10 / 8.8 | （アーツ） |  | ×1.70 |
| 返り風 <br><small>striker_rare_returning_wind</small> | 報酬・レア | スキル | 1 | 捨札から選んで1枚回収、乗勢3: 1枚引く、スーパーワイルド | 8.5 / 8.8 | -3% |  | ×1.18 |
| 回転斬り <br><small>striker_rare_spinning_slash</small> | 報酬・レア | アタック | 1 | 全体7 | 9.3 / 8.8 | +7% |  | ×1.29 |
| 気炎 <br><small>striker_rare_sunder</small> | 報酬・レア | スキル | 1 | 自身に元気1、ブロック3 | 7.5 / 8.8 | -14% △ |  | ×1.47 |
| 月影の呼吸 <br><small>striker_sera_ext_moonshadow_breath</small> | 報酬・レア | スキル | 1 | 自身に残光1、1枚引く、喪失 | 10 / 8.8 | +14% △ |  | ×1.40 |
| 納刀 <br><small>striker_sera_ext_sheathing</small> | 報酬・レア | スキル | 1 | ブロック6、乗勢3: 1枚引く | 8.5 / 8.8 | -3% |  | ×1.27 |
| 燕返し <br><small>striker_sera_ext_swallow_return</small> | 報酬・レア | アタック | 1 | 単体3×2、乗勢4: 単体3 | 7.7 / 8.8 | -12% △ |  | ×1.33 |
| 朧残光 <br><small>striker_sera_hazy_afterglow</small> | 報酬・レア（default専用） | スキル | 1 | ブロック3、自身に残光1 | 11.5 / 8.8 | +31% ▲ |  | ×1.20 |
| 静動一如 <br><small>striker_shion_still_motion</small> | 報酬・レア（striker_shion専用） | スキル | 1 | 手札の1枚に効果刻印（位相を動に）、位相を静に、1枚引く | 5.4 / 8.8 | -38% ▲ |  | ×1.00 |
| 旋風脚 <br><small>striker_shion_whirlwind_kick</small> | 報酬・レア（striker_shion専用） | アタック | 1 | 全体6、位相を動に | 10 / 8.8 | +14% △ |  | ×1.27 |
| 贄斬り <br><small>striker_cain_ext_offering_slash</small> | 報酬・レア | アタック | 2 | 単体12、代償1 | 10 / 17.5 | -43% ▲ | 単体（exhaustPileCount 参照） | ×1.40 |
| 怒涛 <br><small>striker_phase_surge</small> | 報酬・レア | アタック | 2 | 単体14、双究 | 17 / 17.5 | -3% |  | ×1.24 |
| 崩し割り <br><small>striker_rare_fault_line</small> | 報酬・レア | アタック | 2 | 単体13、手薄1、萎縮1 | 17 / 17.5 | -3% |  | ×1.24 |
| 迎え撃ち <br><small>striker_rare_meet_head_on</small> | 報酬・レア | スキル | 2 | 単体5、味方単体にブロック10 | 16.7 / 17.5 | -5% |  | ×1.27 |
| 刻み上げ <br><small>striker_rare_rising_flurry</small> | 報酬・レア | アタック | 2 | 単体8、自身に攻勢1、待機 | 21 / 17.5 | +20% △ |  | ×1.14 |
| 双瀑 <br><small>striker_rare_twin_falls</small> | 報酬・レア | アタック | 2 | 単体6×2、乗勢3: エナジー+1 | 16.8 / 17.5 | -4% |  | ×1.26 |
| 刃風 <br><small>striker_sera_ext_blade_gale</small> | 報酬・レア | アタック | 2 | 全体11、終撃 | 14.7 / 17.5 | -16% △ |  | ×1.27 |
| 収束斬 <br><small>striker_rare_converging_slash</small> | 報酬・レア | アタック | 3 | 単体16、乗勢3: 単体10、終撃 | 21 / 26.3 | -20% △ |  | ×1.26 |
| 闘気循環 <br><small>striker_epic_battle_breath</small> | 報酬・エピック | スキル | 0 | 3枚引く、手札をランダムに1枚除外 | 11 / 6 | +83% ▲ |  | ×1.18 |
| 咎人の祈り <br><small>striker_cain_ext_sinners_prayer</small> | 報酬・エピック | スキル | 1 | エナジー+1、2枚引く、カース「断絶」1枚を手札へ | 15 / 10.5 | +43% ▲ |  | ×1.33 |
| 冥府送り <br><small>striker_cain_netherworld</small> | 報酬・エピック（striker_cain専用） | スキル | 1 | 手札を全て除外、3枚引く | 14 / 10.5 | +33% ▲ |  | ×1.36 |
| 双流交差 <br><small>striker_epic_crosscurrent</small> | 報酬・エピック | アタック | 1 | 単体5、味方単体にブロック4、双究 | 12.7 / 10.5 | +21% △ |  | ×1.09 |
| 陣太鼓 <br><small>striker_epic_pulse</small> | 報酬・エピック | スキル | 1 | 自身に元気1、乗勢3: 味方全体に耐性1、1枚引く | 10 / 10.5 | -5% |  | ×1.30 |
| 風の門 <br><small>striker_epic_wind_gate</small> | 報酬・エピック | スキル | 1 | 捨札から選んで1枚回収、乗勢2: エナジー+1、ブロック2 | 11.2 / 10.5 | +7% |  | ×1.21 |
| 陰陽流転 <br><small>striker_phase_yin_yang</small> | 報酬・エピック | スキル | 1 | 位相を反転、エナジー+1、1枚引く | 10 / 10.5 | -5% |  | ×1.40 |
| 葬送 <br><small>striker_cain_ext_funeral_march</small> | 報酬・エピック | アタック | 2 | 全体11 | 14.7 / 21 | -30% ▲ | 全体（exhaustPileCount 参照） | ×1.27 |
| 乱舞終式 <br><small>striker_epic_dance_finale</small> | 報酬・エピック | アーツ | 2 | 味方全体に攻勢2 | 40 / 21 | （アーツ） |  | ×1.50 |
| 型写し <br><small>striker_epic_form_copy</small> | 報酬・エピック（default専用） | スキル | 2 | 2枚引く、再演 | 12 / 21 | -43% ▲ |  | ×1.42 |
| 三連雷 <br><small>striker_epic_storm_front</small> | 報酬・エピック | アタック | 2 | ランダム4×3、乗勢3: 敵全体に萎縮2 | 19.7 / 21 | -6% |  | ×1.30 |
| 暁光破 <br><small>striker_epic_sunbreak</small> | 報酬・エピック | アタック | 2 | 全体12、位相を動に、乗勢3: 自身に元気1 | 20 / 21 | -5% |  | ×1.27 |
| 進軍の角笛 <br><small>striker_epic_war_horn</small> | 報酬・エピック | スキル | 2 | 味方全体に元気1、2枚引く、乗勢2: エナジー+1 | 19.9 / 21 | -5% |  | ×1.25 |
| 残光連携 <br><small>striker_sera_ext_afterglow_link</small> | 報酬・エピック | スキル | 2 | ブロック4、自身に残光2 | 20.7 / 21 | -2% |  | ×1.11 |
| 光芒一閃 <br><small>striker_sera_ext_radiant_flash</small> | 報酬・エピック | アタック | 2 | 単体17、乗勢3: 単体3 | 18.5 / 21 | -12% △ |  | ×1.25 |
| 明鏡止水 <br><small>striker_shion_clear_mirror</small> | 報酬・エピック（striker_shion専用） | スキル | 2 | ブロック14、位相を静に | 17.3 / 21 | -17% △ | 手札のアタック全てに双究を刻印 | ×1.27 |
| 天地返し <br><small>striker_shion_heaven_earth</small> | 報酬・エピック（striker_shion専用） | アタック | 2 | 全体10、位相を動に、スーパーワイルド | 18.3 / 21 | -13% △ |  | ×1.73 |
| 断罪 <br><small>striker_cain_condemnation</small> | 報酬・エピック（striker_cain専用） | アタック | 3 | 単体24、終撃 | 24 / 31.5 | -24% △ | 単体（exhaustPileCount 参照） | ×1.29 |
| 一閃終幕 <br><small>striker_epic_flash_finale</small> | 報酬・エピック | アタック | 3 | 単体32、位相を動に、終撃 | 34 / 31.5 | +8% |  | ×1.12 |
| 氷嵐 <br><small>striker_epic_hailstorm</small> | 報酬・エピック | アタック | 3 | 全体17、乗勢3: 全体11 | 30 / 31.5 | -5% |  | ×1.27 |
| 百裂打ち <br><small>striker_epic_hundred_blows</small> | 報酬・エピック | アタック | 3 | 単体4×5 | 25 / 31.5 | -21% △ |  | ×1.50 |
| 不動の構え <br><small>striker_epic_immovable</small> | 報酬・エピック | スキル | 3 | ブロック27、自身に耐性1、待機 | 37.5 / 31.5 | +19% △ |  | ×1.22 |
| 乱れ咲き <br><small>striker_sera_afterglow_bloom</small> | 報酬・エピック（default専用） | アタック | 3 | 全体10、乗勢3: エナジー+3、1枚引く、終撃 | 26.8 / 31.5 | -15% △ |  | ×1.15 |
| 残光の舞 <br><small>striker_sera_ext_afterglow_dance</small> | 報酬・エピック | アーツ | 3 | — | 0 / 31.5 | （アーツ） | [OnTurnStart] 自身に残光1 | — |
| 天下無双 <br><small>striker_legend_peerless</small> | 報酬・レジェンダリー | アタック | 2 | 全体20、自身に攻勢1、待機 | 39.7 / 24.5 | +62% ▲ |  | ×1.45 |
| 終焉の断頭台 <br><small>striker_cain_legend_final_guillotine</small> | 報酬・レジェンダリー（striker_cain専用） | アタック | 3 | 手札を全て除外、喪失、終撃 | 1 / 36.8 | -97% ▲ | 単体（exhaustPileCount 参照）、自身に執行2 | ×1.00※ |
| 緋天一閃 <br><small>striker_sera_legend_crimson_heaven</small> | 報酬・レジェンダリー（default専用） | アタック | 3 | 単体20、自身に残光1、終撃 | 28 / 36.8 | -24% △ |  | ×1.29 |
| 双龍天翔 <br><small>striker_shion_legend_two_heavens</small> | 報酬・レジェンダリー（striker_shion専用） | アタック | 3 | 単体22、位相を動に、自身にバリア1、終撃 | 29 / 36.8 | -21% △ |  | ×1.36 |

## ガーディアン（91 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 足固め <br><small>guardian_basic_foothold</small> | 初期・コモン（guardian_mireille専用） | スキル | 0 | ブロック3 | 3.5 / 4 | -12% △ |  | ×1.67 |
| 拳固め <br><small>guardian_basic_set_fist</small> | 初期・コモン（guardian_baldo専用） | スキル | 0 | ブロック2、自身に洞察1 | 4.3 / 4 | +8% |  | ×1.27 |
| すり抜け <br><small>guardian_basic_slip_past</small> | 初期・コモン（guardian_sylvie専用） | スキル | 0 | ブロック1、1枚引く | 4.2 / 4 | +4% |  | ×1.28 |
| 踏み留まり <br><small>guardian_basic_brace_bridge</small> | 初期・コモン（guardian_mireille専用） | スキル | 1 | ブロック3、自身に堅持1 | 6.5 / 7 | -7% |  | ×1.36 |
| 身軽な一歩 <br><small>guardian_basic_light_step</small> | 初期・コモン（guardian_sylvie専用） | スキル | 1 | ブロック2、ワイルド | 4.3 / 7 | -38% ▲ | ゲージ+1 | ×2.04 |
| 針の一突き <br><small>guardian_basic_needle_point</small> | 初期・コモン（guardian_sylvie専用） | アタック | 1 | 単体3、手薄1 | 5 / 7 | -29% ▲ |  | ×1.40 |
| 返し斬り <br><small>guardian_basic_return_cut</small> | 初期・コモン（guardian_mireille専用） | アタック | 1 | 単体3、味方単体にブロック2、条件付き 単体3 | 8.3 / 7 | +19% △ |  | ×1.24 |
| 肩当て <br><small>guardian_basic_shoulder_ram</small> | 初期・コモン（guardian_baldo専用） | アタック | 1 | 単体3、味方単体にブロック1 | 4.2 / 7 | -40% ▲ |  | ×1.48 |
| 大喝 <br><small>guardian_basic_war_cry</small> | 初期・コモン（guardian_baldo専用） | スキル | 1 | 萎縮1、ワイルド | 4 / 7 | -43% ▲ | ゲージ+1 | ×1.25※ |
| 強がり <br><small>guardian_basic_brave_face</small> | 初期・コモン（guardian_baldo専用） | スキル | 2 | ブロック6、自身に再生1、喪失 | 10 / 14 | -29% ▲ |  | ×1.35 |
| 堅陣構え <br><small>guardian_basic_defensive_form</small> | 初期・コモン（guardian_mireille専用） | スキル | 2 | ブロック7、ワイルド | 10.2 / 14 | -27% ▲ | 自身に堅陣1 | ×1.44 |
| 足払い <br><small>guardian_basic_leg_sweep</small> | 初期・コモン（guardian_sylvie専用） | アタック | 2 | 単体7、萎縮1 | 9 / 14 | -36% ▲ |  | ×1.33 |
| 刃合わせ <br><small>guardian_basic_blade_bind</small> | 初期・コモン（guardian_sylvie専用） | アタック | 3 | 単体11 | 11 / 21 | -48% ▲ | 次のアタックへの備え3 | ×1.27※ |
| 護衛線 <br><small>guardian_basic_cover_line</small> | 初期・コモン（guardian_mireille専用） | スキル | 3 | 味方単体にブロック12、自身に護衛1 | 16 / 21 | -24% △ |  | ×1.29 |
| 叩き落とし <br><small>guardian_basic_hammer_fist</small> | 初期・コモン（guardian_baldo専用） | アタック | 3 | 単体13、手薄1 | 15 / 21 | -29% ▲ |  | ×1.27 |
| 足場 <br><small>guardian_common_footing</small> | 報酬・コモン | スキル | 0 | 味方単体にブロック1、自身に堅持1 | 4.2 / 4 | +4% |  | ×1.28 |
| 援護姿勢 <br><small>guardian_common_support_posture</small> | 報酬・コモン（guardian_mireille専用） | スキル | 0 | 味方単体にブロック2、条件付き 味方単体にブロック2 | 4.7 / 4 | +17% △ |  | ×1.25 |
| 青い結び目 <br><small>guardian_mireille_ext_blue_knot</small> | 報酬・コモン | スキル | 0 | 味方単体にブロック1、自身に耐性1 | 4.2 / 4 | +4% |  | ×1.28 |
| 弾き上げ <br><small>guardian_sylvie_deflect</small> | 報酬・コモン（guardian_sylvie専用） | スキル | 0 | 味方単体にブロック2 | 2.3 / 4 | -42% ▲ | ゲージ+1 | ×1.50 |
| 軽い足音 <br><small>guardian_sylvie_ext_light_steps</small> | 報酬・コモン | スキル | 0 | — | 0 / 4 | -100% ▲ | 次のアタックへの備え3 | — |
| 巻き直し <br><small>guardian_baldo_ext_rewrap</small> | 報酬・コモン | スキル | 1 | 味方単体にブロック5、HP2回復、喪失 | 6.8 / 7 | -2% |  | ×1.34 |
| 頭突き <br><small>guardian_baldo_headbutt</small> | 報酬・コモン（guardian_baldo専用） | アタック | 1 | 単体4、条件付き 単体4 | 8 / 7 | +14% △ |  | ×1.25 |
| 受けの型 <br><small>guardian_common_defensive_stance</small> | 報酬・コモン | スキル | 1 | ブロック3、ブロック3 | 7 / 7 | +0% |  | ×1.33 |
| 門止め <br><small>guardian_common_gate_lock</small> | 報酬・コモン | スキル | 1 | 味方単体にブロック3、萎縮1 | 5.5 / 7 | -21% △ |  | ×1.42 |
| 硬化 <br><small>guardian_common_harden</small> | 報酬・コモン | スキル | 1 | 味方単体にブロック3 | 3.5 / 7 | -50% ▲ | 自身に堅陣1 | ×1.67 |
| 砂の堤 <br><small>guardian_common_sand_dike</small> | 報酬・コモン | スキル | 1 | ブロック3、自身に堅牢3 | 7 / 7 | +0% |  | ×1.33 |
| 継ぎ目 <br><small>guardian_common_seam</small> | 報酬・コモン | アタック | 1 | 単体4、手薄1 | 6 / 7 | -14% △ |  | ×1.33 |
| 雨宿り <br><small>guardian_common_shelter</small> | 報酬・コモン | スキル | 1 | 味方単体にブロック3 | 3.5 / 7 | -50% ▲ | 調合 arle_frost×1 | ×1.67 |
| 盾撃 <br><small>guardian_common_shield_bash</small> | 報酬・コモン | アタック | 1 | 単体4、味方単体にブロック3、ランダムに1枚捨てる | 6.5 / 7 | -7% |  | ×1.41 |
| 耐風 <br><small>guardian_common_windbreak</small> | 報酬・コモン | スキル | 1 | 味方単体にブロック3、自身に耐性1 | 6.5 / 7 | -7% |  | ×1.36 |
| 盾の手入れ <br><small>guardian_mireille_ext_polish_shield</small> | 報酬・コモン | スキル | 1 | 味方単体にブロック3、手札1枚を強化 | 6.5 / 7 | -7% |  | ×1.36 |
| 見張り台 <br><small>guardian_mireille_ext_watchtower</small> | 報酬・コモン | スキル | 1 | 味方単体にブロック4、自身に洞察1 | 6.7 / 7 | -5% |  | ×1.35 |
| 盾の一押し <br><small>guardian_mireille_shield_shove</small> | 報酬・コモン（guardian_mireille専用） | アタック | 1 | 味方単体にブロック3 | 3.5 / 7 | -50% ▲ | 単体（自身のブロック×0.3） | ×1.00※ |
| 弾む小盾 <br><small>guardian_sylvie_ext_bouncing_buckler</small> | 報酬・コモン | アタック | 1 | 単体4 | 4 / 7 | -43% ▲ | 次のアタックへの備え3 | ×1.25※ |
| 月燕返し <br><small>guardian_sylvie_swallow_turn</small> | 報酬・コモン（guardian_sylvie専用） | アタック | 1 | 単体3、単体2、味方単体にブロック1 | 6.2 / 7 | -12% △ |  | ×1.32 |
| 重み <br><small>guardian_baldo_ext_weight</small> | 報酬・コモン | アタック | 2 | 単体10 | 10 / 14 | -29% ▲ | 自身に堅陣1 | ×1.30 |
| 仁王立ち <br><small>guardian_baldo_towering_stance</small> | 報酬・コモン（guardian_baldo専用） | スキル | 2 | ブロック9、自身に護衛1 | 12.5 / 14 | -11% △ |  | ×1.28 |
| 受け流し <br><small>guardian_common_parry</small> | 報酬・コモン | アタック | 2 | ランダム9、味方単体にブロック3 | 13.5 / 14 | -4% |  | ×1.25 |
| 石積み <br><small>guardian_common_stone_stack</small> | 報酬・コモン | スキル | 2 | 味方単体にブロック8、自身に堅持1 | 12.3 / 14 | -12% △ |  | ×1.28 |
| 反攻 <br><small>guardian_rare_counteroffensive</small> | 報酬・レア | スキル | 0 | 味方単体にブロック3、1枚引く、喪失 | 5.5 / 5 | +10% △ |  | ×1.21 |
| 風切り布 <br><small>guardian_sylvie_ext_wind_scarf</small> | 報酬・レア | スキル | 0 | 味方単体にブロック2、1枚引く | 5.3 / 5 | +7% |  | ×1.22 |
| 鉄の呼吸 <br><small>guardian_baldo_iron_breath</small> | 報酬・レア（guardian_baldo専用） | スキル | 1 | 自身に再生2、喪失 | 7 / 8.8 | -20% △ | ゲージ+1 | ×1.00※ |
| 蒼の行路 <br><small>guardian_mireille_ext_azure_route</small> | 報酬・レア | スキル | 1 | 味方単体にブロック5、自身に護衛1 | 7.8 / 8.8 | -10% △ | ゲージ+1 | ×1.30 |
| 白羽の光 <br><small>guardian_mireille_ext_feather_light</small> | 報酬・レア | スキル | 1 | 味方単体にブロック5、味方単体に耐性1 | 8.8 / 8.8 | +1% |  | ×1.26 |
| かばい手 <br><small>guardian_rare_covering_hand</small> | 報酬・レア（guardian_mireille専用） | スキル | 1 | 味方単体にブロック5、自身に護衛1 | 7.8 / 8.8 | -10% △ | 自身に堅陣1 | ×1.30 |
| 弾性 <br><small>guardian_rare_elasticity</small> | 報酬・レア | アタック | 1 | 単体5、味方単体にブロック3 | 8.5 / 8.8 | -3% |  | ×1.39 |
| 持ち堪え <br><small>guardian_rare_endure</small> | 報酬・レア | スキル | 1 | エナジー+1、味方単体にブロック2 | 9.3 / 8.8 | +7% |  | ×1.25 |
| 防火線 <br><small>guardian_rare_firebreak</small> | 報酬・レア | スキル | 1 | 味方全体にブロック5 | 5.8 / 8.8 | -33% ▲ | ゲージ+1 | ×1.40 |
| 横陣 <br><small>guardian_rare_shield_line</small> | 報酬・レア | アタック | 1 | 単体6、1枚引く | 9 / 8.8 | +3% |  | ×1.22 |
| 衝撃吸収 <br><small>guardian_rare_shock_absorber</small> | 報酬・レア | スキル | 1 | 味方単体にブロック4 | 4.7 / 8.8 | -47% ▲ | 自身に堅陣1、ゲージ+1 | ×1.50 |
| 鋼の鎖 <br><small>guardian_rare_steel_chain</small> | 報酬・レア | アタック | 1 | 単体5、自身に護衛1 | 7 / 8.8 | -20% △ | 自身に堅陣1 | ×1.29 |
| 月の水切り <br><small>guardian_sylvie_skipping_stone</small> | 報酬・レア（guardian_sylvie専用） | アタック | 1 | 単体2×3、味方単体にブロック2 | 9.4 / 8.8 | +7% |  | ×1.31 |
| 翻る月 <br><small>guardian_sylvie_turning_moon</small> | 報酬・レア（guardian_sylvie専用） | スキル | 1 | 1枚引く | 3 / 8.8 | -66% ▲ | 次のアタックへの備え6 | ×1.00※ |
| 岩を穿つ <br><small>guardian_baldo_ext_pierce_rock</small> | 報酬・レア | アタック | 2 | 単体12、手薄2 | 16 / 17.5 | -9% |  | ×1.19 |
| 焼き入れ <br><small>guardian_baldo_ext_temper</small> | 報酬・レア | アーツ | 2 | 自身に攻勢1、味方単体にブロック6 | 17 / 17.5 | （アーツ） |  | ×1.27 |
| 地響き <br><small>guardian_baldo_tremor</small> | 報酬・レア（guardian_baldo専用） | アタック | 2 | 全体9、敵全体に萎縮1 | 16 / 17.5 | -9% |  | ×1.25 |
| 剣の誓約 <br><small>guardian_mireille_ext_sword_oath</small> | 報酬・レア | アタック | 2 | 単体10、味方単体にブロック6 | 17 / 17.5 | -3% |  | ×1.18 |
| 白翼の陣 <br><small>guardian_mireille_white_wing</small> | 報酬・レア（guardian_mireille専用） | スキル | 2 | 味方全体にブロック8、自身に堅牢6 | 16.3 / 17.5 | -7% |  | ×1.21 |
| 揺るがぬ礎 <br><small>guardian_rare_foundation</small> | 報酬・レア | スキル | 2 | 味方単体にブロック11、自身に堅持2 | 18.8 / 17.5 | +8% |  | ×1.19 |
| 地固め <br><small>guardian_rare_groundwork</small> | 報酬・レア | アーツ | 2 | 自身に守勢1、味方単体にブロック6 | 17 / 17.5 | （アーツ） |  | ×1.21 |
| 重ね壁 <br><small>guardian_rare_layered_wall</small> | 報酬・レア | スキル | 2 | 味方単体にブロック6、味方単体にブロック7 | 15.2 / 17.5 | -13% △ | 自身に堅陣1 | ×1.31 |
| 雪囲い <br><small>guardian_rare_snow_fence</small> | 報酬・レア | スキル | 2 | 味方単体にブロック10、味方単体に耐性2 | 17.7 / 17.5 | +1% |  | ×1.20 |
| 鏡の月 <br><small>guardian_sylvie_ext_mirror_moon</small> | 報酬・レア | スキル | 2 | 味方単体にブロック11、喪失 | 11.8 / 17.5 | -32% ▲ | 自身に反射3 | ×1.30 |
| 城塞砕き <br><small>guardian_epic_fortress_breaker</small> | 報酬・エピック | アタック | 1 | 単体9、条件付き 手薄2 | 13 / 10.5 | +24% △ |  | ×1.23 |
| 守護圏 <br><small>guardian_epic_guarding_zone</small> | 報酬・エピック | スキル | 1 | 味方単体にブロック6、条件付き エナジー+1 | 14 / 10.5 | +33% ▲ |  | ×1.17 |
| 月の跳躍 <br><small>guardian_sylvie_ext_lunar_leap</small> | 報酬・エピック | スキル | 1 | 味方単体にブロック4、1枚引く | 7.7 / 10.5 | -27% ▲ | ゲージ+2 | ×1.30 |
| 月光の綱渡り <br><small>guardian_sylvie_moon_walk</small> | 報酬・エピック（guardian_sylvie専用） | スキル | 1 | ブロック2、1枚引く、エナジー+1、喪失 | 11.3 / 10.5 | +8% |  | ×1.31 |
| 猛牛の突進 <br><small>guardian_baldo_bull_charge</small> | 報酬・エピック（guardian_baldo専用） | アタック | 2 | 単体11 | 11 / 21 | -48% ▲ | 単体（自身の失ったHP×0.3） | ×1.18※ |
| 雷つかみ <br><small>guardian_baldo_catch_lightning</small> | 報酬・エピック（guardian_baldo専用） | スキル | 2 | 自身に攻勢1、味方単体にブロック6、喪失 | 16 / 21 | -24% △ | 自身に反射3 | ×1.29 |
| 紅蓮の帯 <br><small>guardian_baldo_ext_crimson_sash</small> | 報酬・エピック | スキル | 2 | 自身に再生3、自身に攻勢1、喪失 | 21 / 21 | +0% |  | ×1.19 |
| 万年氷 <br><small>guardian_epic_ancient_ice</small> | 報酬・エピック | スキル | 2 | 味方単体にブロック14、自身にバリア1、喪失 | 20.3 / 21 | -3% |  | ×1.23 |
| 天蓋 <br><small>guardian_epic_canopy</small> | 報酬・エピック | スキル | 2 | 味方全体にブロック10、自身に堅持1 | 14.7 / 21 | -30% ▲ | 自身に堅陣2 | ×1.24 |
| 要塞化 <br><small>guardian_epic_fortification</small> | 報酬・エピック | アーツ | 2 | 自身に守勢2 | 20 / 21 | （アーツ） |  | ×1.50 |
| 大樹の庇護 <br><small>guardian_epic_great_tree</small> | 報酬・エピック | スキル | 2 | 味方全体にブロック7、味方全体に再生2、喪失 | 23.2 / 21 | +10% △ |  | ×1.10 |
| 天の関 <br><small>guardian_epic_heaven_gate</small> | 報酬・エピック | スキル | 2 | 味方単体にブロック13、自身に護衛1、自身に堅持1 | 20.2 / 21 | -4% |  | ×1.17 |
| 星の鉄床 <br><small>guardian_epic_star_anvil</small> | 報酬・エピック | アタック | 2 | 味方単体にブロック8 | 9.3 / 21 | -56% ▲ | 単体（自身のブロック×0.8） | ×1.25※ |
| 不落 <br><small>guardian_epic_unfallen</small> | 報酬・エピック（guardian_mireille専用） | スキル | 2 | ブロック6、自身に堅持1 | 10 / 21 | -52% ▲ | ブロック（自身のブロック×0.5） | ×1.23※ |
| 青天の翼 <br><small>guardian_mireille_ext_azure_wings</small> | 報酬・エピック | スキル | 2 | 味方全体にブロック12、味方全体に耐性1 | 20 / 21 | -5% |  | ×1.18 |
| 雷光の剣 <br><small>guardian_mireille_ext_lightning_sword</small> | 報酬・エピック | アタック | 2 | 味方単体にブロック7 | 8.2 / 21 | -61% ▲ | 全体（自身のブロック×0.5） | ×1.29※ |
| 白銀の旋風 <br><small>guardian_sylvie_ext_silver_gale</small> | 報酬・エピック | アタック | 2 | 全体10、味方単体にブロック6 | 20.3 / 21 | -3% |  | ×1.20 |
| 千の切っ先 <br><small>guardian_sylvie_thousand_points</small> | 報酬・エピック（guardian_sylvie専用） | アタック | 2 | 単体3×6 | 22.5 / 21 | +7% |  | ×1.17 |
| 金角の轟き <br><small>guardian_baldo_ext_golden_horns</small> | 報酬・エピック | アタック | 3 | 全体15、敵全体に萎縮2 | 28 / 31.5 | -11% △ |  | ×1.19 |
| 絶壁の都 <br><small>guardian_epic_cliff_city</small> | 報酬・エピック | スキル | 3 | 味方全体にブロック15、自身に護衛2 | 21.5 / 31.5 | -32% ▲ | ゲージ+3 | ×1.22 |
| 海割り <br><small>guardian_epic_split_sea</small> | 報酬・エピック | アタック | 3 | 全体15、味方単体にブロック9 | 30.5 / 31.5 | -3% |  | ×1.17 |
| 不動の峰 <br><small>guardian_epic_still_peak</small> | 報酬・エピック | アーツ | 3 | 自身に守勢1 | 10 / 31.5 | （アーツ） | [OnTurnStart] ブロック4 | ×1.00※ |
| 風の城塞 <br><small>guardian_mireille_ext_wind_citadel</small> | 報酬・エピック | アーツ | 3 | 自身に守勢1、自身に堅持3 | 19 / 31.5 | （アーツ） | [OnTurnStart] 単体（自身のブロック×0.8） | ×1.00※ |
| 星降る城門 <br><small>guardian_mireille_star_gate</small> | 報酬・エピック（guardian_mireille専用） | アタック | 3 | 味方単体にブロック14、自身に堅持1 | 19.3 / 31.5 | -39% ▲ | 単体（自身のブロック×0.6） | ×1.18※ |
| 不落の城塞 <br><small>guardian_legend_bastion</small> | 報酬・レジェンダリー | スキル | 2 | 味方単体にブロック30、自身に堅牢15、自身に耐性1、待機 | 58.5 / 24.5 | +139% ▲ |  | ×1.30 |
| 月下の返し <br><small>guardian_sylvie_legend_moon_counter</small> | 報酬・レジェンダリー（guardian_sylvie専用） | アタック | 2 | 単体12×2、味方単体にブロック10 | 38.3 / 24.5 | +56% ▲ | ゲージ+3 | ×1.35 |
| 山砕き <br><small>guardian_baldo_legend_mountain_breaker</small> | 報酬・レジェンダリー（guardian_baldo専用） | アタック | 3 | 全体18、HP12回復 | 36 / 36.8 | -2% | 単体（自身の失ったHP×0.7） | ×1.22※ |
| 蒼天の誓い <br><small>guardian_mireille_legend_sky_oath</small> | 報酬・レジェンダリー（guardian_mireille専用） | スキル | 3 | 味方全体にブロック18、自身に護衛3、自身に堅持3 | 36 / 36.8 | -2% | 自身に堅陣3 | ×1.19 |

## タクティシャン（91 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 目利き <br><small>tactician_basic_appraisal</small> | 初期・コモン（tactician_arle専用） | スキル | 0 | 1枚引く、ブロック1 | 4.2 / 4 | +4% |  | ×1.28 |
| 攪乱射撃 <br><small>tactician_basic_disrupting_shot</small> | 初期・コモン（tactician_yuno専用） | アタック | 0 | 単体3、攪乱1 | 6 / 4 | +50% ▲ |  | ×1.50 |
| 鈴鳴らし <br><small>tactician_basic_jingle</small> | 初期・コモン（tactician_theo専用） | スキル | 0 | ブロック2、自身に洞察1 | 4.3 / 4 | +8% |  | ×1.27 |
| 横撃ち <br><small>tactician_basic_flank_shot</small> | 初期・コモン（tactician_yuno専用） | アタック | 1 | 単体6、手薄1、伏策 | 8 / 7 | +14% △ |  | ×1.25 |
| 採取 <br><small>tactician_basic_gather_herbs</small> | 初期・コモン（tactician_arle専用） | スキル | 1 | ブロック3、ワイルド | 5.5 / 7 | -21% △ | ゲージ+1 | ×1.61 |
| 幕間 <br><small>tactician_basic_interlude</small> | 初期・コモン（tactician_theo専用） | スキル | 1 | ブロック3、エナジー+1、伏策 | 10.5 / 7 | +50% ▲ |  | ×1.22 |
| 火入れ <br><small>tactician_basic_kindle</small> | 初期・コモン（tactician_arle専用） | アタック | 1 | 単体3 | 3 / 7 | -57% ▲ | 単体（薬の本数×1） | ×1.67 |
| 風読み <br><small>tactician_basic_read_wind</small> | 初期・コモン（tactician_yuno専用） | スキル | 1 | 1枚引く、自身に洞察1、伏策 | 5 / 7 | -29% ▲ |  | ×1.80 |
| 輪くぐり <br><small>tactician_basic_ring_dive</small> | 初期・コモン（tactician_theo専用） | アタック | 1 | 単体4、ワイルド | 6 / 7 | -14% △ | ゲージ+1 | ×1.50 |
| 迎撃伏策 <br><small>tactician_basic_counterplan</small> | 初期・コモン（tactician_yuno専用） | スキル | 2 | ブロック8、ワイルド、伏策 | 11.3 / 14 | -19% △ |  | ×1.40 |
| 逆立ち <br><small>tactician_basic_handstand</small> | 初期・コモン（tactician_theo専用） | スキル | 2 | ブロック8、1枚引く | 12.3 / 14 | -12% △ |  | ×1.28 |
| ひと振り <br><small>tactician_basic_quick_shake</small> | 初期・コモン（tactician_arle専用） | アタック | 2 | 単体7 | 7 / 14 | -50% ▲ | 調合 arle_spark×1 | ×1.43 |
| 反復計画 <br><small>tactician_basic_recursive_plan</small> | 初期・コモン（tactician_yuno専用） | スキル | 3 | 自身に洞察1、ブロック8、再演 | 16.3 / 21 | -22% △ |  | ×1.34 |
| 早業 <br><small>tactician_basic_sleight_of_hand</small> | 初期・コモン（tactician_theo専用） | アタック | 3 | 単体13、ワイルド | 15 / 21 | -29% ▲ |  | ×1.33 |
| 煙に巻く <br><small>tactician_basic_smoke_trick</small> | 初期・コモン（tactician_arle専用） | スキル | 3 | 萎縮1、味方単体にブロック9 | 12.5 / 21 | -40% ▲ |  | ×1.28 |
| 泡の色 <br><small>tactician_arle_ext_bubble_hue</small> | 報酬・コモン | スキル | 0 | ブロック2 | 2.3 / 4 | -42% ▲ | ゲージ+1 | ×1.50 |
| 目印 <br><small>tactician_common_marker</small> | 報酬・コモン | スキル | 0 | 標的1 | 4 / 4 | +0% |  | ×1.50 |
| 抜け道 <br><small>tactician_common_shortcut</small> | 報酬・コモン | スキル | 0 | 1枚引く、伏策 | 3 / 4 | -25% △ |  | ×1.00※ |
| 指回し <br><small>tactician_theo_spinning_finger</small> | 報酬・コモン（tactician_theo専用） | スキル | 0 | ワイルド | 2 / 4 | -50% ▲ | ゲージ+1 | ×1.50※ |
| 狙い処 <br><small>tactician_yuno_ext_aim_point</small> | 報酬・コモン | アタック | 0 | 単体2、手薄1 | 4 / 4 | +0% |  | ×1.50 |
| 試し割り <br><small>tactician_arle_ext_test_break</small> | 報酬・コモン | アタック | 1 | 単体5 | 5 / 7 | -29% ▲ | 調合 arle_smoke×1 | ×1.40 |
| 鉱石粉砕 <br><small>tactician_arle_pulverize</small> | 報酬・コモン（tactician_arle専用） | アタック | 1 | 単体4 | 4 / 7 | -43% ▲ | 条件付き 調合 arle_spark×1 | ×1.50 |
| 滴定 <br><small>tactician_arle_titration</small> | 報酬・コモン（tactician_arle専用） | スキル | 1 | ブロック2 | 2.3 / 7 | -67% ▲ | 調合 arle_smoke×1 | ×2.00 |
| 先読み <br><small>tactician_common_foresight</small> | 報酬・コモン | スキル | 1 | エナジー+1 | 7 / 7 | +0% |  | ×1.29 |
| 分岐 <br><small>tactician_common_fork</small> | 報酬・コモン | アタック | 1 | 単体4、自身に洞察1 | 6 / 7 | -14% △ |  | ×1.33 |
| 観測 <br><small>tactician_common_observe</small> | 報酬・コモン | スキル | 1 | 1枚引く、ブロック3 | 6.5 / 7 | -7% |  | ×1.36 |
| 待ち針 <br><small>tactician_common_pin_trap</small> | 報酬・コモン | アタック | 1 | 単体5、萎縮1、伏策 | 7 / 7 | +0% |  | ×1.29 |
| 仕込み盾 <br><small>tactician_common_prepared_shield</small> | 報酬・コモン | スキル | 1 | ブロック6、伏策 | 7 / 7 | +0% |  | ×1.33 |
| 順繰り <br><small>tactician_common_relay</small> | 報酬・コモン | スキル | 1 | ブロック3、ワイルド | 5.5 / 7 | -21% △ | ゲージ+1 | ×1.39 |
| 煙幕 <br><small>tactician_common_smokescreen</small> | 報酬・コモン | スキル | 1 | 萎縮1、攪乱1 | 5 / 7 | -29% ▲ | 調合 arle_smoke×1 | ×1.40 |
| 脚止め <br><small>tactician_common_tripwire</small> | 報酬・コモン | スキル | 1 | 攪乱1、味方単体にブロック3 | 6.5 / 7 | -7% |  | ×1.36 |
| 風向き <br><small>tactician_common_wind_shift</small> | 報酬・コモン | スキル | 1 | ブロック2、伏策 | 2.3 / 7 | -67% ▲ | ゲージ+2 | ×2.00 |
| 鈴の合図 <br><small>tactician_theo_ext_bell_signal</small> | 報酬・コモン | スキル | 1 | ブロック2、自身に洞察1、ワイルド | 6.3 / 7 | -10% |  | ×1.34 |
| 知恵の輪 <br><small>tactician_theo_ext_puzzle_ring</small> | 報酬・コモン | アタック | 1 | 単体3、乗勢3: 単体4、ワイルド | 7 / 7 | +0% |  | ×1.36 |
| とんぼ返り <br><small>tactician_theo_flip</small> | 報酬・コモン（tactician_theo専用） | スキル | 1 | ワイルド | 2 / 7 | -71% ▲ | ブロック（現在コンボ×1.5） | ×1.50※ |
| 予備の矢 <br><small>tactician_yuno_ext_spare_arrow</small> | 報酬・コモン | アタック | 1 | 単体4、1枚引く、伏策 | 7 / 7 | +0% |  | ×1.29 |
| 罠の糸 <br><small>tactician_yuno_ext_trap_wire</small> | 報酬・コモン | スキル | 1 | 萎縮1、味方単体にブロック4、伏策 | 6.7 / 7 | -5% |  | ×1.35 |
| 目星 <br><small>tactician_yuno_mark_target</small> | 報酬・コモン（tactician_yuno専用） | アタック | 1 | 単体4、攪乱1 | 7 / 7 | +0% |  | ×1.29 |
| 伏刃 <br><small>tactician_common_hidden_blade</small> | 報酬・コモン（tactician_yuno専用） | スキル | 2 | ランダム12、伏策 | 13.3 / 14 | -5% |  | ×1.25 |
| 反応熱 <br><small>tactician_arle_ext_reaction_heat</small> | 報酬・レア | アタック | 1 | 単体4 | 4 / 8.8 | -54% ▲ | 単体（薬の本数×2） | ×1.50 |
| 分離 <br><small>tactician_arle_ext_separation</small> | 報酬・レア | スキル | 1 | 味方単体にブロック5 | 5.8 / 8.8 | -33% ▲ | 調合 arle_frost×1 | ×1.40 |
| 凍る雫 <br><small>tactician_arle_frozen_drop</small> | 報酬・レア（tactician_arle専用） | スキル | 1 | 萎縮1 | 2 / 8.8 | -77% ▲ | 調合 arle_frost×1 | ×2.00 |
| 地下水路 <br><small>tactician_rare_aqueduct</small> | 報酬・レア | スキル | 1 | 1枚引く、エナジー+1、伏策 | 10 / 8.8 | +14% △ |  | ×1.00※ |
| 夜明けの策 <br><small>tactician_rare_dawn_scheme</small> | 報酬・レア（tactician_yuno専用） | スキル | 1 | 2枚引く、自身に連環1、伏策 | 10 / 8.8 | +14% △ |  | ×1.50 |
| 囮 <br><small>tactician_rare_decoy</small> | 報酬・レア | スキル | 1 | 敵全体に萎縮1、味方単体にブロック4、伏策 | 8.7 / 8.8 | -1% |  | ×1.27 |
| 誘導 <br><small>tactician_rare_guide</small> | 報酬・レア | スキル | 1 | 標的1、1枚引く | 7 / 8.8 | -20% △ | ゲージ+1 | ×1.00※ |
| 組み替え <br><small>tactician_rare_rearrange</small> | 報酬・レア | スキル | 1 | 2枚引く、ブロック2 | 9.3 / 8.8 | +7% |  | ×1.25 |
| 合図 <br><small>tactician_rare_signal</small> | 報酬・レア | アーツ | 1 | 自身に攻勢1 | 10 / 8.8 | （アーツ） |  | ×1.40 |
| 足取り <br><small>tactician_rare_tracks</small> | 報酬・レア | スキル | 1 | ブロック6、ワイルド | 9 / 8.8 | +3% |  | ×1.37 |
| 急所 <br><small>tactician_rare_vital_point</small> | 報酬・レア | アタック | 1 | 単体5、標的1 | 9 / 8.8 | +3% |  | ×1.22 |
| 火花の輪 <br><small>tactician_theo_ext_spark_ring</small> | 報酬・レア | アタック | 1 | 単体3、ワイルド | 5 / 8.8 | -43% ▲ | 調合 arle_spark×1 | ×1.60 |
| すり替え <br><small>tactician_theo_switcheroo</small> | 報酬・レア（tactician_theo専用） | スキル | 1 | 1枚引く、ワイルド | 5 / 8.8 | -43% ▲ | ゲージ+1、標的を集める | ×2.00 |
| 追い風の矢 <br><small>tactician_yuno_ext_arrow_wind</small> | 報酬・レア | スキル | 1 | 2枚引く、伏策 | 7 / 8.8 | -20% △ | ゲージ+1 | ×1.00※ |
| 夜の照準 <br><small>tactician_yuno_ext_night_sight</small> | 報酬・レア | アタック | 1 | 単体5、標的1、伏策 | 9 / 8.8 | +3% |  | ×1.33 |
| 沸騰 <br><small>tactician_arle_boiling_point</small> | 報酬・レア（tactician_arle専用） | アタック | 2 | — | 0 / 17.5 | -100% ▲ | 単体（占有マス数×1.2）、調合 arle_spark×1 | — |
| 連環の計 <br><small>tactician_rare_chain_plan</small> | 報酬・レア | スキル | 2 | 味方全体にブロック11、自身に連環1 | 15.8 / 17.5 | -10% |  | ×1.22 |
| 夜襲の刻 <br><small>tactician_rare_night_raid</small> | 報酬・レア | アタック | 2 | 単体14、攪乱1、伏策 | 17 / 17.5 | -3% |  | ×1.24 |
| 双方向 <br><small>tactician_rare_two_way</small> | 報酬・レア | アタック | 2 | 単体8、味方単体にブロック7 | 16.2 / 17.5 | -8% |  | ×1.33 |
| 喝采 <br><small>tactician_theo_ext_applause</small> | 報酬・レア | スキル | 2 | 2枚引く、ブロック6、ワイルド | 16 / 17.5 | -9% |  | ×1.21 |
| 火の輪 <br><small>tactician_theo_fire_ring</small> | 報酬・レア（tactician_theo専用） | アタック | 2 | 全体9、ワイルド | 14 / 17.5 | -20% △ | ゲージ+2 | ×1.36 |
| 二重の罠 <br><small>tactician_yuno_ext_double_trap</small> | 報酬・レア | スキル | 2 | 単体6、味方単体にブロック10、伏策 | 17.7 / 17.5 | +1% |  | ×1.31 |
| 跳弾 <br><small>tactician_yuno_ricochet</small> | 報酬・レア（tactician_yuno専用） | アタック | 2 | 全体10、敵全体に萎縮1、伏策 | 17.3 / 17.5 | -1% |  | ×1.23 |
| 貫き射ち <br><small>tactician_rare_virulent_shot</small> | 報酬・レア | アタック | 3 | 単体20、手薄2 | 24 / 26.3 | -9% |  | ×1.21 |
| 計略回収 <br><small>tactician_epic_recover_scheme</small> | 報酬・エピック（tactician_yuno専用） | スキル | 1 | 除外から選んで1枚回収、喪失 | 6 / 10.5 | -43% ▲ | 山札から伏策を1枚手札へ | ×1.58 |
| 妙計終幕 <br><small>tactician_epic_venomous_finale</small> | 報酬・エピック | スキル | 1 | 2枚引く、手札を選んで1枚除外 | 8 / 10.5 | -24% △ | ゲージ+1 | ×1.13※ |
| 星渡り <br><small>tactician_theo_star_crossing</small> | 報酬・エピック（tactician_theo専用） | スキル | 1 | 2枚引く、スーパーワイルド | 10 / 10.5 | -5% | ゲージ+1 | ×1.00※ |
| 森の眼 <br><small>tactician_yuno_ext_forest_eye</small> | 報酬・エピック | スキル | 1 | ブロック4、1枚引く、伏策 | 7.7 / 10.5 | -27% ▲ | 調合 insight_potion×1 | ×1.30 |
| 極光の雫 <br><small>tactician_arle_ext_aurora_drop</small> | 報酬・エピック | スキル | 2 | 敵全体に萎縮1、敵全体に手薄1、喪失 | 7 / 21 | -67% ▲ | 全体（空きマス数×1）、調合 arle_eclipse×1 | ×1.00※ |
| 結晶樹 <br><small>tactician_arle_ext_crystal_tree</small> | 報酬・エピック | スキル | 2 | — | 0 / 21 | -100% ▲ | 調合 arle_ice×1、味方単体にブロック（占有マス数×0.8） | — |
| 星の蒸留 <br><small>tactician_arle_stellar_distillation</small> | 報酬・エピック（tactician_arle専用） | スキル | 2 | 2枚引く、喪失 | 6 / 21 | -71% ▲ | ゲージ+1、調合 arle_star×1 | ×1.00※ |
| 時を束ねる <br><small>tactician_epic_bind_time</small> | 報酬・エピック | スキル | 2 | 自身に連環2、2枚引く、喪失 | 12 / 21 | -43% ▲ | 自身に継続2、ゲージ+2 | ×1.42 |
| 封鎖 <br><small>tactician_epic_blockade</small> | 報酬・エピック | スキル | 2 | 味方単体にブロック14、敵全体に萎縮1、伏策 | 20.3 / 21 | -3% |  | ×1.23 |
| 決めの一手 <br><small>tactician_epic_decisive_move</small> | 報酬・エピック | アタック | 2 | 単体16、1枚引く | 19 / 21 | -10% |  | ×1.21 |
| 遠雷の合図 <br><small>tactician_epic_distant_thunder</small> | 報酬・エピック | アタック | 2 | 全体10、味方単体にブロック8、伏策 | 22.7 / 21 | +8% |  | ×1.18 |
| 未来の扉 <br><small>tactician_epic_future_door</small> | 報酬・エピック | スキル | 2 | エナジー+2、2枚引く、伏策 | 21 / 21 | +0% |  | ×1.24 |
| 重層防衛 <br><small>tactician_epic_layered_defense</small> | 報酬・エピック | アタック | 2 | 単体10、味方単体にブロック10 | 21.7 / 21 | +3% |  | ×1.30 |
| 大転換 <br><small>tactician_epic_reversal</small> | 報酬・エピック | スキル | 2 | 3枚引く、エナジー+1、喪失 | 18 / 21 | -14% △ |  | ×1.28 |
| 星読みの夜 <br><small>tactician_epic_star_reading</small> | 報酬・エピック | スキル | 2 | 3枚引く、自身に連環1、伏策 | 15 / 21 | -29% ▲ | ゲージ+2 | ×1.00※ |
| 天秤の逆転 <br><small>tactician_epic_tip_scales</small> | 報酬・エピック | スキル | 2 | 敵全体に萎縮2、敵全体に手薄2、味方単体にブロック5 | 21.8 / 21 | +4% |  | ×1.11 |
| 終幕の礼 <br><small>tactician_theo_curtain_call</small> | 報酬・エピック（tactician_theo専用） | アタック | 2 | 全体7、ワイルド | 11.3 / 21 | -46% ▲ | 全体（現在コンボ×2） | ×1.32※ |
| 無限の輪 <br><small>tactician_theo_ext_endless_ring</small> | 報酬・エピック | スキル | 2 | 2枚引く、自身に連環2、スーパーワイルド | 16 / 21 | -24% △ | ゲージ+2 | ×1.00※ |
| 夜空の舞台 <br><small>tactician_theo_ext_night_stage</small> | 報酬・エピック | アタック | 2 | 全体11、1枚引く、ワイルド | 19.7 / 21 | -6% |  | ×1.32 |
| 流星の矢 <br><small>tactician_yuno_ext_meteor_arrow</small> | 報酬・エピック | アタック | 2 | 全体14、敵全体に手薄1、伏策 | 22.7 / 21 | +8% |  | ×1.18 |
| 大爆発 <br><small>tactician_arle_great_blast</small> | 報酬・エピック（tactician_arle専用） | アタック | 3 | — | 0 / 31.5 | -100% ▲ | 全体（空きマス数×1.5）、調合 arle_blaze×1 | — |
| 雷の回路 <br><small>tactician_epic_storm_circuit</small> | 報酬・エピック | アタック | 3 | 全体16、1枚引く、ワイルド | 26.3 / 31.5 | -16% △ | ゲージ+3 | ×1.24 |
| 万里の射線 <br><small>tactician_yuno_ext_long_sight</small> | 報酬・エピック | アタック | 3 | 単体23、標的1、1枚引く | 30 / 31.5 | -5% |  | ×1.17 |
| 一斉射 <br><small>tactician_yuno_volley</small> | 報酬・エピック（tactician_yuno専用） | アタック | 3 | 全体10×2、敵全体に手薄1、伏策 | 33.6 / 31.5 | +7% |  | ×1.26 |
| 神算鬼謀 <br><small>tactician_legend_stratagem</small> | 報酬・レジェンダリー | スキル | 0 | 3枚引く、エナジー+3、喪失、スーパーワイルド | 35 / 7 | +400% ▲ |  | ×1.03 |
| 極彩の一滴 <br><small>tactician_arle_legend_prism_drop</small> | 報酬・レジェンダリー（tactician_arle専用） | スキル | 2 | 敵全体に萎縮1、敵全体に手薄1、1枚引く | 11 / 24.5 | -55% ▲ | 調合 arle_star×2 | ×1.73 |
| 空中大回転 <br><small>tactician_theo_legend_grand_orbit</small> | 報酬・レジェンダリー（tactician_theo専用） | アタック | 2 | 全体14、自身に連環2、エナジー+2、スーパーワイルド | 41.7 / 24.5 | +70% ▲ |  | ×1.13 |
| 天を射る <br><small>tactician_yuno_legend_pierce_heaven</small> | 報酬・レジェンダリー（tactician_yuno専用） | アタック | 2 | 全体20、3枚引く、エナジー+2、伏策 | 52.7 / 24.5 | +115% ▲ |  | ×1.15 |

## エンハンサー（91 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 道しるべ <br><small>enhancer_basic_guiding_light</small> | 初期・コモン（enhancer_ceres専用） | スキル | 0 | ブロック2、自身に洞察1 | 4.3 / 4 | +8% |  | ×1.27 |
| 誘い火 <br><small>enhancer_basic_lure_flame</small> | 初期・コモン（enhancer_lilith専用） | アタック | 0 | 単体2、手薄1 | 4 / 4 | +0% |  | ×1.25 |
| 予備調律 <br><small>enhancer_basic_preparation</small> | 初期・コモン（enhancer_lyra専用） | スキル | 0 | ブロック2、自身に洞察1 | 4.3 / 4 | +8% |  | ×1.54 |
| 花の祈り <br><small>enhancer_basic_flower_prayer</small> | 初期・コモン（enhancer_ceres専用） | スキル | 1 | HP3回復、味方単体に耐性1、喪失 | 5 / 7 | -29% ▲ |  | ×1.40 |
| 灯火 <br><small>enhancer_basic_lamplight</small> | 初期・コモン（enhancer_ceres専用） | アタック | 1 | 単体4 | 4 / 7 | -43% ▲ |  | ×1.75 |
| 朝の一音 <br><small>enhancer_basic_morning_note</small> | 初期・コモン（enhancer_lyra専用） | アタック | 1 | 単体5、自身に洞察1 | 7 / 7 | +0% |  | ×1.29 |
| 夜の帳 <br><small>enhancer_basic_night_veil</small> | 初期・コモン（enhancer_lilith専用） | スキル | 1 | 味方単体にブロック3、萎縮1、ワイルド | 7.5 / 7 | +7% |  | ×1.29 |
| 爪先の火 <br><small>enhancer_basic_spark_kick</small> | 初期・コモン（enhancer_lilith専用） | アタック | 1 | 単体4、単体2 | 6 / 7 | -14% △ |  | ×1.33 |
| 余韻の賛歌 <br><small>enhancer_basic_afterglow_hymn</small> | 初期・コモン（enhancer_lyra専用） | スキル | 2 | 自身に余韻1、味方単体にブロック6、ワイルド | 12 / 14 | -14% △ |  | ×1.28 |
| 宵待ち <br><small>enhancer_basic_dusk_vigil</small> | 初期・コモン（enhancer_lilith専用） | スキル | 2 | ブロック8 | 9.3 / 14 | -33% ▲ | ゲージ+1 | ×1.38 |
| 自己調律 <br><small>enhancer_basic_self_attunement</small> | 初期・コモン（enhancer_lyra専用） | アーツ | 2 | 自身に元気1、自身に攻勢1 | 14 / 14 | （アーツ） |  | ×1.71 |
| 陽だまり <br><small>enhancer_basic_sunshine</small> | 初期・コモン（enhancer_ceres専用） | スキル | 2 | ブロック7、味方単体に再生1、喪失、ワイルド | 13.2 / 14 | -6% |  | ×1.34 |
| 朝露払い <br><small>enhancer_basic_clear_path</small> | 初期・コモン（enhancer_ceres専用） | アタック | 3 | 単体12、萎縮1 | 14 / 21 | -33% ▲ |  | ×1.29 |
| 花の舞 <br><small>enhancer_basic_petal_dance</small> | 初期・コモン（enhancer_lyra専用） | アタック | 3 | 全体10、自身に余韻1 | 16.3 / 21 | -22% △ |  | ×1.24 |
| 尾の一振り <br><small>enhancer_basic_tail_sweep</small> | 初期・コモン（enhancer_lilith専用） | アタック | 3 | 全体11 | 14.7 / 21 | -30% ▲ |  | ×1.27 |
| 白い息 <br><small>enhancer_ceres_white_breath</small> | 報酬・コモン（enhancer_ceres専用） | スキル | 0 | HP2回復、喪失 | 1 / 4 | -75% ▲ | ゲージ+1 | ×2.00 |
| 澄んだ音 <br><small>enhancer_common_clear_tone</small> | 報酬・コモン | スキル | 0 | 味方単体に耐性1 | 3 / 4 | -25% △ |  | ×1.00※ |
| 深呼吸 <br><small>enhancer_common_deep_breath</small> | 報酬・コモン | スキル | 0 | ブロック2 | 2.3 / 4 | -42% ▲ | ゲージ+1 | ×1.50 |
| 調律 <br><small>enhancer_common_tuning</small> | 報酬・コモン（enhancer_lyra専用） | スキル | 0 | 自身に共鳴1 | 4 / 4 | +0% |  | ×1.29 |
| 魂の火種 <br><small>enhancer_lilith_ext_soul_spark</small> | 報酬・コモン | アタック | 0 | 単体2 | 2 / 4 | -50% ▲ | ゲージ+1 | ×2.00 |
| 爪弾き <br><small>enhancer_lyra_ext_pluck</small> | 報酬・コモン | スキル | 0 | 自身に洞察1、ワイルド | 4 / 4 | +0% |  | ×1.25 |
| 露の冠 <br><small>enhancer_ceres_ext_dew_crown</small> | 報酬・コモン | スキル | 1 | 味方単体に再生1、自身に洞察2、喪失 | 7 / 7 | +0% |  | ×1.29 |
| 小さな灯 <br><small>enhancer_ceres_ext_small_lamp</small> | 報酬・コモン | スキル | 1 | HP4回復、喪失 | 3 / 7 | -57% ▲ | ゲージ+1 | ×1.67 |
| 木漏れの庭 <br><small>enhancer_ceres_sunlit_garden</small> | 報酬・コモン（enhancer_ceres専用） | スキル | 1 | 単体4、条件付き 単体3 | 7 / 7 | +0% |  | ×1.29 |
| 余韻の護り <br><small>enhancer_common_afterglow_guard</small> | 報酬・コモン | スキル | 1 | ブロック3、自身に余韻1 | 6.5 / 7 | -7% |  | ×1.36 |
| 応急処置 <br><small>enhancer_common_first_aid</small> | 報酬・コモン | スキル | 1 | HP5回復、喪失 | 4 / 7 | -43% ▲ |  | ×1.50 |
| 恵みの風 <br><small>enhancer_common_fresh_wind</small> | 報酬・コモン | アタック | 1 | 単体4、味方単体に洞察1 | 6 / 7 | -14% △ |  | ×1.33 |
| 潤い <br><small>enhancer_common_moisture</small> | 報酬・コモン | スキル | 1 | 自身に再生1、ブロック3、喪失 | 6.5 / 7 | -7% |  | ×1.36 |
| 休息 <br><small>enhancer_common_repose</small> | 報酬・コモン | スキル | 1 | ブロック3、自身に洞察1 | 5.5 / 7 | -21% △ |  | ×1.42 |
| 芽吹き <br><small>enhancer_common_sprout</small> | 報酬・コモン | スキル | 1 | 味方単体にブロック2、味方単体に堅牢4 | 7 / 7 | +0% |  | ×1.33 |
| 活力注入 <br><small>enhancer_common_vitality_infusion</small> | 報酬・コモン | スキル | 1 | ブロック2、味方単体に元気1 | 6.3 / 7 | -10% |  | ×1.37 |
| ぬくもり <br><small>enhancer_common_warmth</small> | 報酬・コモン | スキル | 1 | HP3回復、ブロック3、喪失 | 5.5 / 7 | -21% △ |  | ×1.18 |
| 月の耳飾り <br><small>enhancer_lilith_ext_moon_earring</small> | 報酬・コモン | スキル | 1 | 手薄2、味方単体にブロック2 | 6.3 / 7 | -10% |  | ×1.37 |
| 指遊び <br><small>enhancer_lilith_finger_flame</small> | 報酬・コモン（enhancer_lilith専用） | アタック | 1 | 単体3×2 | 6.7 / 7 | -5% |  | ×1.33 |
| 眼差し <br><small>enhancer_lilith_gaze</small> | 報酬・コモン（enhancer_lilith専用） | スキル | 1 | 萎縮1、手薄1、味方単体にブロック2 | 6.3 / 7 | -10% |  | ×1.37 |
| 調べの跡 <br><small>enhancer_lyra_ext_melody_trace</small> | 報酬・コモン | アタック | 1 | 単体4、自身に余韻1 | 7 / 7 | +0% |  | ×1.29 |
| 星飾り <br><small>enhancer_lyra_ext_star_charm</small> | 報酬・コモン | スキル | 1 | ブロック3、自身に耐性1 | 6.5 / 7 | -7% |  | ×1.36 |
| 弦の囁き <br><small>enhancer_lyra_whispering_strings</small> | 報酬・コモン（enhancer_lyra専用） | スキル | 1 | ブロック5 | 5.8 / 7 | -17% △ | 条件付き ゲージ+1 | ×1.40 |
| 滋養 <br><small>enhancer_common_nourishment</small> | 報酬・コモン | スキル | 2 | HP6回復、味方単体に元気2、喪失 | 13 / 14 | -7% |  | ×1.23 |
| 朝露の雫 <br><small>enhancer_ceres_ext_dew_drop</small> | 報酬・レア | スキル | 1 | HP4回復、味方単体に元気1、味方単体に洞察1、喪失 | 9 / 8.8 | +3% |  | ×1.33 |
| 三日月の影 <br><small>enhancer_lilith_ext_crescent_shadow</small> | 報酬・レア | アタック | 1 | 単体5、萎縮1 | 7 / 8.8 | -20% △ | ゲージ+1 | ×1.29 |
| 魂の鏡 <br><small>enhancer_lilith_soul_mirror</small> | 報酬・レア（enhancer_lilith専用） | スキル | 1 | ブロック6、喪失 | 6 / 8.8 | -31% ▲ | 自身に反射2 | ×1.58 |
| 藤の風 <br><small>enhancer_lyra_ext_violet_breeze</small> | 報酬・レア | スキル | 1 | ブロック4、自身に洞察1 | 6.7 / 8.8 | -24% △ | ゲージ+1 | ×1.35 |
| 接ぎ木 <br><small>enhancer_rare_graft</small> | 報酬・レア | スキル | 1 | 味方単体に再生2、喪失 | 7 / 8.8 | -20% △ | デバフ全解除 | ×1.57 |
| 渡り蝶 <br><small>enhancer_rare_migrating_wings</small> | 報酬・レア | スキル | 1 | 1枚引く、味方単体に洞察2 | 7 / 8.8 | -20% △ | ゲージ+1 | ×1.29 |
| 再生処置 <br><small>enhancer_rare_regeneration_treatment</small> | 報酬・レア | スキル | 1 | 味方単体に再生3、喪失 | 11 / 8.8 | +26% ▲ |  | ×1.36 |
| 共振 <br><small>enhancer_rare_resonation</small> | 報酬・レア（enhancer_lyra専用） | スキル | 1 | 自身に共鳴1、自身に元気1 | 8 / 8.8 | -9% |  | ×1.50 |
| 燃え移り <br><small>enhancer_rare_spread_flame</small> | 報酬・レア | アタック | 1 | 単体6、自身に余韻1 | 9 / 8.8 | +3% |  | ×1.22 |
| 白花の灯籠 <br><small>enhancer_ceres_ext_lily_lantern</small> | 報酬・レア | スキル | 2 | 味方全体に再生2、自身に洞察1、喪失 | 17 / 17.5 | -3% |  | ×1.21 |
| 花明かり <br><small>enhancer_ceres_flower_light</small> | 報酬・レア（enhancer_ceres専用） | アーツ | 2 | 自身に癒光1 | 17 / 17.5 | （アーツ） |  | ×1.24 |
| 光の織り手 <br><small>enhancer_ceres_light_weaver</small> | 報酬・レア（enhancer_ceres専用） | スキル | 2 | 単体11、条件付き 単体5 | 16 / 17.5 | -9% | デバフ全解除 | ×1.25 |
| 蝙蝠の群れ <br><small>enhancer_lilith_bat_swarm</small> | 報酬・レア（enhancer_lilith専用） | アタック | 2 | 全体4×3 | 18.8 / 17.5 | +8% |  | ×1.25 |
| 宵の宝玉 <br><small>enhancer_lilith_ext_dusk_jewel</small> | 報酬・レア | アタック | 2 | 単体12、自身に元気1 | 16 / 17.5 | -9% |  | ×1.19 |
| 共鳴の弦 <br><small>enhancer_lyra_ext_echo_string</small> | 報酬・レア | スキル | 2 | 自身に共鳴1、自身に耐性2、2枚引く | 17 / 17.5 | -3% |  | ×1.18 |
| 夜想曲 <br><small>enhancer_lyra_ext_nocturne</small> | 報酬・レア | スキル | 2 | 敵全体に萎縮2、自身に余韻1、味方単体にブロック5 | 16.8 / 17.5 | -4% |  | ×1.14 |
| 波紋の歌 <br><small>enhancer_lyra_ripple_song</small> | 報酬・レア（enhancer_lyra専用） | スキル | 2 | 自身に共鳴1、自身に再生3、喪失 | 15 / 17.5 | -14% △ |  | ×1.27 |
| 残響結界 <br><small>enhancer_rare_afterglow_barrier</small> | 報酬・レア | スキル | 2 | ブロック9、味方全体に余韻1 | 16.5 / 17.5 | -6% |  | ×1.28 |
| 重奏 <br><small>enhancer_rare_duet</small> | 報酬・レア | アーツ | 2 | 自身に攻勢1、自身に耐性2 | 16 / 17.5 | （アーツ） |  | ×1.19 |
| 励起波 <br><small>enhancer_rare_excitation_wave</small> | 報酬・レア | アタック | 2 | 全体10、自身に元気1 | 17.3 / 17.5 | -1% |  | ×1.23 |
| 豊穣 <br><small>enhancer_rare_harvest</small> | 報酬・レア | スキル | 2 | 味方全体のHP4回復、味方全体に洞察2、喪失 | 15 / 17.5 | -14% △ |  | ×1.27 |
| 命の水 <br><small>enhancer_rare_living_water</small> | 報酬・レア | スキル | 2 | HP7回復、味方単体に再生1、喪失 | 10 / 17.5 | -43% ▲ | 調合 resistance_potion×1 | ×1.20 |
| 清めの泉 <br><small>enhancer_rare_pure_spring</small> | 報酬・レア | スキル | 2 | 味方全体のHP3回復、味方全体に耐性2、喪失 | 17 / 17.5 | -3% |  | ×1.24 |
| 目覚めの風 <br><small>enhancer_rare_waking_wind</small> | 報酬・レア | スキル | 2 | 味方全体に洞察2 | 8 / 17.5 | -54% ▲ | 自身に加速1、ゲージ+2 | ×1.00※ |
| 光の花道 <br><small>enhancer_ceres_ext_light_path</small> | 報酬・エピック | スキル | 2 | HP8回復、喪失 | 7 / 21 | -67% ▲ | 味方単体に加速1 | ×1.43 |
| 明けの明星 <br><small>enhancer_ceres_morning_star</small> | 報酬・エピック（enhancer_ceres専用） | アタック | 2 | 全体12、条件付き 自身に元気1 | 20 / 21 | -5% |  | ×1.20 |
| 永遠の春 <br><small>enhancer_epic_eternal_spring</small> | 報酬・エピック | スキル | 2 | 味方単体に再生5、味方単体に余韻1、喪失 | 22 / 21 | +5% |  | ×1.18 |
| 大共鳴 <br><small>enhancer_epic_grand_resonance</small> | 報酬・エピック（enhancer_lyra専用） | スキル | 2 | 自身に共鳴4、2枚引く、喪失 | 22 / 21 | +5% |  | ×1.18 |
| 満ち潮 <br><small>enhancer_epic_high_tide</small> | 報酬・エピック | アタック | 2 | 全体12 | 16 / 21 | -24% △ | ゲージ+2 | ×1.25 |
| 不滅の余韻 <br><small>enhancer_epic_immortal_afterglow</small> | 報酬・エピック | スキル | 2 | 味方全体に元気2、味方全体に余韻1、喪失 | 21 / 21 | +0% |  | ×1.29 |
| 命綱 <br><small>enhancer_epic_lifeline</small> | 報酬・エピック | スキル | 2 | 味方単体にブロック8、喪失 | 8.3 / 21 | -60% ▲ | 味方単体に復活8 | ×1.00※ |
| 奇跡の繭 <br><small>enhancer_epic_miracle_cocoon</small> | 報酬・エピック | スキル | 2 | HP8回復、味方単体にバリア2、味方単体に耐性1、喪失 | 20 / 21 | -5% |  | ×1.20 |
| 星の継承 <br><small>enhancer_epic_star_legacy</small> | 報酬・エピック | アーツ | 2 | 自身に共鳴1、自身に攻勢1 | 14 / 21 | （アーツ） |  | ×1.71 |
| 深紅の月 <br><small>enhancer_lilith_blood_moon</small> | 報酬・エピック（enhancer_lilith専用） | アタック | 2 | 全体12、敵全体に手薄1 | 20 / 21 | -5% |  | ×1.20 |
| 蝕の宝石 <br><small>enhancer_lilith_ext_eclipse_gem</small> | 報酬・エピック | アタック | 2 | 単体16、自身に攻勢1、喪失 | 25 / 21 | +19% △ |  | ×1.16 |
| 星の竪琴 <br><small>enhancer_lyra_ext_star_harp</small> | 報酬・エピック | アーツ | 2 | — | 0 / 21 | （アーツ） | [OnTurnStart] 自身に元気1 | — |
| 夜をほどく <br><small>enhancer_lyra_ext_unravel_night</small> | 報酬・エピック | スキル | 2 | 敵全体に萎縮2、敵全体に手薄1、味方全体に耐性1、1枚引く | 21 / 21 | +0% |  | ×1.19 |
| 太陽の揺り籠 <br><small>enhancer_ceres_ext_solar_cradle</small> | 報酬・エピック | スキル | 3 | 味方全体のHP6回復、味方全体に再生3、喪失 | 35 / 31.5 | +11% △ |  | ×1.11 |
| 春の奇跡 <br><small>enhancer_ceres_spring_miracle</small> | 報酬・エピック（enhancer_ceres専用） | アーツ | 3 | 味方単体に癒光1、味方全体のHP6回復 | 29 / 31.5 | （アーツ） |  | ×1.14 |
| 恵みの雨 <br><small>enhancer_epic_blessed_rain</small> | 報酬・エピック | スキル | 3 | 味方全体のHP8回復、味方全体にブロック8、味方全体に洞察1、喪失 | 28.3 / 31.5 | -10% △ |  | ×1.21 |
| 大地の鼓動 <br><small>enhancer_epic_heartbeat</small> | 報酬・エピック | スキル | 3 | 味方全体に再生3、味方全体に耐性2、喪失 | 35 / 31.5 | +11% △ |  | ×1.23 |
| 共鳴槽 <br><small>enhancer_epic_resonance_chamber</small> | 報酬・エピック | アーツ | 3 | — | 0 / 31.5 | （アーツ） | [OnTurnStart] ブロック4、[OnTurnStart] 自身に共鳴1 | — |
| 太陽の種 <br><small>enhancer_epic_sun_seed</small> | 報酬・エピック | スキル | 3 | 喪失 | -1 / 31.5 | -103% ▲ | 味方単体に成長1 | — |
| 天地の息吹 <br><small>enhancer_epic_world_breath</small> | 報酬・エピック | スキル | 3 | 味方全体のHP6回復、味方全体に洞察2、喪失 | 19 / 31.5 | -40% ▲ | 味方全体に加速1 | ×1.32 |
| 魂の嵐 <br><small>enhancer_lilith_ext_soul_storm</small> | 報酬・エピック | アタック | 3 | 全体16、敵全体に萎縮1 | 25.3 / 31.5 | -20% △ | ゲージ+2 | ×1.26 |
| 魂の奔流 <br><small>enhancer_lilith_soul_torrent</small> | 報酬・エピック（enhancer_lilith専用） | アタック | 3 | 単体8×3、自身に余韻1 | 31.2 / 31.5 | -1% |  | ×1.23 |
| 天の楽章 <br><small>enhancer_lyra_ext_celestial_score</small> | 報酬・エピック | スキル | 3 | 自身に共鳴1、味方全体に元気2、味方全体に洞察2 | 28 / 31.5 | -11% △ |  | ×1.14 |
| 天空の合奏 <br><small>enhancer_lyra_sky_ensemble</small> | 報酬・エピック（enhancer_lyra専用） | スキル | 3 | 自身に共鳴2、自身に攻勢1、自身に守勢1、喪失 | 27 / 31.5 | -14% △ |  | ×1.15 |
| 天上の讃歌 <br><small>enhancer_legend_hymn</small> | 報酬・レジェンダリー | アーツ | 1 | 自身に攻勢2、自身に守勢2 | 40 / 12.3 | （アーツ） |  | ×1.50 |
| 銀河の奏で <br><small>enhancer_lyra_legend_galaxy_song</small> | 報酬・レジェンダリー（enhancer_lyra専用） | スキル | 2 | 自身に共鳴2、自身に元気2 | 16 / 24.5 | -35% ▲ | 自身に加速2 | ×1.25 |
| 黎明の灯 <br><small>enhancer_ceres_legend_dawn_lamp</small> | 報酬・レジェンダリー（enhancer_ceres専用） | スキル | 3 | 味方全体のHP14回復、味方全体に再生5 | 68 / 36.8 | +85% ▲ | 味方全体に復活1 | ×1.12 |
| 宵闇の渦 <br><small>enhancer_lilith_legend_dusk_vortex</small> | 報酬・レジェンダリー（enhancer_lilith専用） | アタック | 3 | 全体10×3、敵全体に手薄2 | 55.1 / 36.8 | +50% ▲ |  | ×1.17 |

## ユニバーサル（33 枚）

| カード | 区分 | 種別 | コスト | 数値効果 | 点数 / 予算 | ずれ | 要判断の効果 | 強化率 |
|---|---|---|---|---|---|---|---|---|
| 攻撃の基本 <br><small>universal_basic_attack</small> | 初期・コモン | アタック | 1 | 単体 攻撃力×1 | 7 / 7 | +0% |  | ×1.30 |
| 防御の基本 <br><small>universal_basic_defense</small> | 初期・コモン | スキル | 1 | ブロック 守備力×1 | 7 / 7 | +0% |  | ×1.30 |
| 身構え <br><small>universal_common_brace</small> | 報酬・コモン | スキル | 0 | ブロック3 | 3.5 / 4 | -12% △ |  | ×1.33 |
| 即応 <br><small>universal_common_immediate_response</small> | 報酬・コモン | スキル | 0 | ブロック2、ワイルド | 4.3 / 4 | +8% |  | ×1.27 |
| 小突き <br><small>universal_common_jab</small> | 報酬・コモン | アタック | 0 | 単体4 | 4 / 4 | +0% |  | ×1.25 |
| 惑わしの胞子 <br><small>universal_common_foxfire</small> | 報酬・コモン | スキル | 1 | 萎縮2、攪乱1 | 7 / 7 | +0% |  | ×1.29 |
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
| 備え <br><small>universal_rare_readiness</small> | 報酬・レア | スキル | 1 | ブロック4 | 4.7 / 8.8 | -47% ▲ | 調合 insight_potion×1 | ×1.50 |
| なぎ払い <br><small>universal_rare_sweeping_cut</small> | 報酬・レア | アタック | 1 | 全体6 | 8 / 8.8 | -9% |  | ×1.33 |
| 追い風 <br><small>universal_rare_tailwind</small> | 報酬・レア | スキル | 1 | 1枚引く、手札1枚のコスト-1 | 8 / 8.8 | -9% |  | ×1.50 |
| 露払い <br><small>universal_rare_sweep</small> | 報酬・レア | アタック | 2 | 全体13 | 17.3 / 17.5 | -1% |  | ×1.23 |
| 三段突き <br><small>universal_rare_triple_thrust</small> | 報酬・レア | アタック | 2 | 単体5×3 | 17.6 / 17.5 | +1% |  | ×1.20 |
| 鉄壁 <br><small>universal_rare_iron_wall</small> | 報酬・レア | スキル | 3 | ブロック16、自身に堅牢6 | 25.7 / 26.3 | -2% |  | ×1.27 |
| 再構成 <br><small>universal_epic_reconstruction</small> | 報酬・エピック | スキル | 0 | 捨札から選んで1枚回収、喪失 | 3 / 6 | -50% ▲ |  | ×1.33 |
| 自由連結 <br><small>universal_epic_free_link</small> | 報酬・エピック | スキル | 1 | 1枚引く、スーパーワイルド | 6 / 10.5 | -43% ▲ |  | ×1.67 |
| 月の泉 <br><small>universal_epic_moonwell</small> | 報酬・エピック | スキル | 1 | 除外から選んで1枚回収、自身に耐性1、ブロック2、喪失 | 11.3 / 10.5 | +8% |  | ×1.26 |
| 一息 <br><small>universal_epic_second_wind</small> | 報酬・エピック | スキル | 1 | エナジー+2、喪失 | 13 / 10.5 | +24% △ |  | ×1.23 |
| 突破口 <br><small>universal_epic_breakthrough</small> | 報酬・エピック | アタック | 2 | 単体15、手薄3 | 21 / 21 | +0% |  | ×1.29 |
| 要塞の構え <br><small>universal_epic_fortress_stance</small> | 報酬・エピック | スキル | 2 | ブロック 守備力×3 | 21 / 21 | +0% |  | ×1.33 |
| 破音の鐘 <br><small>universal_epic_glass_bell</small> | 報酬・エピック | スキル | 2 | 敵全体に手薄2、敵全体に萎縮2、敵全体に攪乱1 | 22 / 21 | +5% |  | ×1.18 |
| 旋風斬 <br><small>universal_epic_whirlwind</small> | 報酬・エピック | アタック | 2 | 全体15 | 20 / 21 | -5% |  | ×1.27 |
| 渾身の一撃 <br><small>universal_epic_all_in</small> | 報酬・エピック | アタック | 3 | 単体 攻撃力×4.5 | 31.5 / 31.5 | +0% |  | ×1.33 |
| 総力防御 <br><small>universal_epic_total_defense</small> | 報酬・エピック | スキル | 3 | ブロック18、自身に耐性1、喪失 | 23 / 31.5 | -27% ▲ |  | ×1.30 |
| 黄金の夜明け <br><small>universal_legend_golden_dawn</small> | 報酬・レジェンダリー | スキル | 1 | 自身にバリア1、待機、喪失 | 7 / 12.3 | -43% ▲ | 手札を全て強化 | — |

## 大きくずれているカード（±25% 超）

査定の対象は 397 枚（うちアーツ 17 枚は別査定）。要判断の効果が残るカードは 106 枚。

### 要判断の効果なし（42 枚）

全部の効果に点数が付いているので、基準とそのまま比べられるカード。調整候補。

| カード | クラス | レア度 | コスト | 数値効果 | 点数 / 予算 | ずれ |
|---|---|---|---|---|---|---|
| 神算鬼謀 | タクティシャン | レジェンダリー | 0 | 3枚引く、エナジー+3、喪失、スーパーワイルド | 35 / 7 | +400% |
| 不落の城塞 | ガーディアン | レジェンダリー | 2 | 味方単体にブロック30、自身に堅牢15、自身に耐性1、待機 | 58.5 / 24.5 | +139% |
| 天を射る | タクティシャン | レジェンダリー | 2 | 全体20、3枚引く、エナジー+2、伏策 | 52.7 / 24.5 | +115% |
| 闘気循環 | ストライカー | エピック | 0 | 3枚引く、手札をランダムに1枚除外 | 11 / 6 | +83% |
| 空中大回転 | タクティシャン | レジェンダリー | 2 | 全体14、自身に連環2、エナジー+2、スーパーワイルド | 41.7 / 24.5 | +70% |
| 天下無双 | ストライカー | レジェンダリー | 2 | 全体20、自身に攻勢1、待機 | 39.7 / 24.5 | +62% |
| 攪乱射撃 | タクティシャン | コモン | 0 | 単体3、攪乱1 | 6 / 4 | +50% |
| 幕間 | タクティシャン | コモン | 1 | ブロック3、エナジー+1、伏策 | 10.5 / 7 | +50% |
| 宵闇の渦 | エンハンサー | レジェンダリー | 3 | 全体10×3、敵全体に手薄2 | 55.1 / 36.8 | +50% |
| 咎人の祈り | ストライカー | エピック | 1 | エナジー+1、2枚引く、カース「断絶」1枚を手札へ | 15 / 10.5 | +43% |
| 双気掌 | ストライカー | コモン | 1 | 単体3×2、位相を反転、1枚引く | 9.7 / 7 | +38% |
| 紅蓮抜刀 | ストライカー | コモン | 0 | 単体2、乗勢3: 2枚引く | 5.5 / 4 | +38% |
| 守護圏 | ガーディアン | エピック | 1 | 味方単体にブロック6、条件付き エナジー+1 | 14 / 10.5 | +33% |
| 冥府送り | ストライカー | エピック | 1 | 手札を全て除外、3枚引く | 14 / 10.5 | +33% |
| 朧残光 | ストライカー | レア | 1 | ブロック3、自身に残光1 | 11.5 / 8.8 | +31% |
| 連座 | ストライカー | レア | 1 | 単体6×2、代償1 | 11.3 / 8.8 | +30% |
| 死出の構え | ストライカー | コモン | 1 | ブロック5、1枚引く | 8.8 / 7 | +26% |
| 転息 | ストライカー | コモン | 1 | ブロック5、位相を反転、1枚引く | 8.8 / 7 | +26% |
| 再生処置 | エンハンサー | レア | 1 | 味方単体に再生3、喪失 | 11 / 8.8 | +26% |
| 総力防御 | ユニバーサル | エピック | 3 | ブロック18、自身に耐性1、喪失 | 23 / 31.5 | -27% |
| 花の祈り | エンハンサー | コモン | 1 | HP3回復、味方単体に耐性1、喪失 | 5 / 7 | -29% |
| 強がり | ガーディアン | コモン | 2 | ブロック6、自身に再生1、喪失 | 10 / 14 | -29% |
| 叩き落とし | ガーディアン | コモン | 3 | 単体13、手薄1 | 15 / 21 | -29% |
| 針の一突き | ガーディアン | コモン | 1 | 単体3、手薄1 | 5 / 7 | -29% |
| 奔流の構え | ストライカー | コモン | 1 | 1枚引く、位相を動に | 5 / 7 | -29% |
| 風読み | タクティシャン | コモン | 1 | 1枚引く、自身に洞察1、伏策 | 5 / 7 | -29% |
| 早業 | タクティシャン | コモン | 3 | 単体13、ワイルド | 15 / 21 | -29% |
| 尾の一振り | エンハンサー | コモン | 3 | 全体11 | 14.7 / 21 | -30% |
| 朝露払い | エンハンサー | コモン | 3 | 単体12、萎縮1 | 14 / 21 | -33% |
| 足払い | ガーディアン | コモン | 2 | 単体7、萎縮1 | 9 / 14 | -36% |
| 静動一如 | ストライカー | レア | 1 | 手札の1枚に効果刻印（位相を動に）、位相を静に、1枚引く | 5.4 / 8.8 | -38% |
| 肩当て | ガーディアン | コモン | 1 | 単体3、味方単体にブロック1 | 4.2 / 7 | -40% |
| 煙に巻く | タクティシャン | コモン | 3 | 萎縮1、味方単体にブロック9 | 12.5 / 21 | -40% |
| 灯火 | エンハンサー | コモン | 1 | 単体4 | 4 / 7 | -43% |
| 応急処置 | エンハンサー | コモン | 1 | HP5回復、喪失 | 4 / 7 | -43% |
| 型写し | ストライカー | エピック | 2 | 2枚引く、再演 | 12 / 21 | -43% |
| 自由連結 | ユニバーサル | エピック | 1 | 1枚引く、スーパーワイルド | 6 / 10.5 | -43% |
| 刈り払い | ストライカー | コモン | 2 | 全体7、カース「断絶」1枚を捨札へ | 7.3 / 14 | -48% |
| 再構成 | ユニバーサル | エピック | 0 | 捨札から選んで1枚回収、喪失 | 3 / 6 | -50% |
| 墓標 | ストライカー | レア | 1 | 2枚引く、代償1、喪失 | 4 / 8.8 | -54% |
| 怨念の鎖 | ストライカー | レア | 1 | カース「断絶」2枚を手札へ、喪失 | 1 / 8.8 | -89% |
| 流転の構え | ストライカー | コモン | 0 | 位相を反転 | 0 / 4 | -100% |

### 要判断の効果あり（72 枚・参考）

点数に入っていない効果があるので、ずれは「数えられた分だけ」の値。マイナスは、要判断の効果がその分の値を持つ、という読み方をする。

| カード | クラス | レア度 | コスト | 数値効果 | 要判断の効果 | 点数 / 予算 | ずれ |
|---|---|---|---|---|---|---|---|
| 黎明の灯 | エンハンサー | レジェンダリー | 3 | 味方全体のHP14回復、味方全体に再生5 | 味方全体に復活1 | 68 / 36.8 | +85% |
| 月下の返し | ガーディアン | レジェンダリー | 2 | 単体12×2、味方単体にブロック10 | ゲージ+3 | 38.3 / 24.5 | +56% |
| 月の跳躍 | ガーディアン | エピック | 1 | 味方単体にブロック4、1枚引く | ゲージ+2 | 7.7 / 10.5 | -27% |
| 森の眼 | タクティシャン | エピック | 1 | ブロック4、1枚引く、伏策 | 調合 insight_potion×1 | 7.7 / 10.5 | -27% |
| 堅陣構え | ガーディアン | コモン | 2 | ブロック7、ワイルド | 自身に堅陣1 | 10.2 / 14 | -27% |
| 重み | ガーディアン | コモン | 2 | 単体10 | 自身に堅陣1 | 10 / 14 | -29% |
| 首狩り | ストライカー | コモン | 1 | 単体5 | 単体（exhaustPileCount 参照） | 5 / 7 | -29% |
| 試し割り | タクティシャン | コモン | 1 | 単体5 | 調合 arle_smoke×1 | 5 / 7 | -29% |
| 煙幕 | タクティシャン | コモン | 1 | 萎縮1、攪乱1 | 調合 arle_smoke×1 | 5 / 7 | -29% |
| 星読みの夜 | タクティシャン | エピック | 2 | 3枚引く、自身に連環1、伏策 | ゲージ+2 | 15 / 21 | -29% |
| 天蓋 | ガーディアン | エピック | 2 | 味方全体にブロック10、自身に堅持1 | 自身に堅陣2 | 14.7 / 21 | -30% |
| 葬送 | ストライカー | エピック | 2 | 全体11 | 全体（exhaustPileCount 参照） | 14.7 / 21 | -30% |
| 魂の鏡 | エンハンサー | レア | 1 | ブロック6、喪失 | 自身に反射2 | 6 / 8.8 | -31% |
| 絶壁の都 | ガーディアン | エピック | 3 | 味方全体にブロック15、自身に護衛2 | ゲージ+3 | 21.5 / 31.5 | -32% |
| 鏡の月 | ガーディアン | レア | 2 | 味方単体にブロック11、喪失 | 自身に反射3 | 11.8 / 17.5 | -32% |
| 宵待ち | エンハンサー | コモン | 2 | ブロック8 | ゲージ+1 | 9.3 / 14 | -33% |
| 防火線 | ガーディアン | レア | 1 | 味方全体にブロック5 | ゲージ+1 | 5.8 / 8.8 | -33% |
| 分離 | タクティシャン | レア | 1 | 味方単体にブロック5 | 調合 arle_frost×1 | 5.8 / 8.8 | -33% |
| 銀河の奏で | エンハンサー | レジェンダリー | 2 | 自身に共鳴2、自身に元気2 | 自身に加速2 | 16 / 24.5 | -35% |
| 身軽な一歩 | ガーディアン | コモン | 1 | ブロック2、ワイルド | ゲージ+1 | 4.3 / 7 | -38% |
| 星降る城門 | ガーディアン | エピック | 3 | 味方単体にブロック14、自身に堅持1 | 単体（自身のブロック×0.6） | 19.3 / 31.5 | -39% |
| 天地の息吹 | エンハンサー | エピック | 3 | 味方全体のHP6回復、味方全体に洞察2、喪失 | 味方全体に加速1 | 19 / 31.5 | -40% |
| 深呼吸 | エンハンサー | コモン | 0 | ブロック2 | ゲージ+1 | 2.3 / 4 | -42% |
| 弾き上げ | ガーディアン | コモン | 0 | 味方単体にブロック2 | ゲージ+1 | 2.3 / 4 | -42% |
| 泡の色 | タクティシャン | コモン | 0 | ブロック2 | ゲージ+1 | 2.3 / 4 | -42% |
| 命の水 | エンハンサー | レア | 2 | HP7回復、味方単体に再生1、喪失 | 調合 resistance_potion×1 | 10 / 17.5 | -43% |
| 大喝 | ガーディアン | コモン | 1 | 萎縮1、ワイルド | ゲージ+1 | 4 / 7 | -43% |
| 弾む小盾 | ガーディアン | コモン | 1 | 単体4 | 次のアタックへの備え3 | 4 / 7 | -43% |
| 贄斬り | ストライカー | レア | 2 | 単体12、代償1 | 単体（exhaustPileCount 参照） | 10 / 17.5 | -43% |
| 鉱石粉砕 | タクティシャン | コモン | 1 | 単体4 | 条件付き 調合 arle_spark×1 | 4 / 7 | -43% |
| 時を束ねる | タクティシャン | エピック | 2 | 自身に連環2、2枚引く、喪失 | 自身に継続2、ゲージ+2 | 12 / 21 | -43% |
| 計略回収 | タクティシャン | エピック | 1 | 除外から選んで1枚回収、喪失 | 山札から伏策を1枚手札へ | 6 / 10.5 | -43% |
| 火花の輪 | タクティシャン | レア | 1 | 単体3、ワイルド | 調合 arle_spark×1 | 5 / 8.8 | -43% |
| すり替え | タクティシャン | レア | 1 | 1枚引く、ワイルド | ゲージ+1、標的を集める | 5 / 8.8 | -43% |
| 黄金の夜明け | ユニバーサル | レジェンダリー | 1 | 自身にバリア1、待機、喪失 | 手札を全て強化 | 7 / 12.3 | -43% |
| 終幕の礼 | タクティシャン | エピック | 2 | 全体7、ワイルド | 全体（現在コンボ×2） | 11.3 / 21 | -46% |
| 衝撃吸収 | ガーディアン | レア | 1 | 味方単体にブロック4 | 自身に堅陣1、ゲージ+1 | 4.7 / 8.8 | -47% |
| 備え | ユニバーサル | レア | 1 | ブロック4 | 調合 insight_potion×1 | 4.7 / 8.8 | -47% |
| 猛牛の突進 | ガーディアン | エピック | 2 | 単体11 | 単体（自身の失ったHP×0.3） | 11 / 21 | -48% |
| 刃合わせ | ガーディアン | コモン | 3 | 単体11 | 次のアタックへの備え3 | 11 / 21 | -48% |
| 魂の火種 | エンハンサー | コモン | 0 | 単体2 | ゲージ+1 | 2 / 4 | -50% |
| 硬化 | ガーディアン | コモン | 1 | 味方単体にブロック3 | 自身に堅陣1 | 3.5 / 7 | -50% |
| 雨宿り | ガーディアン | コモン | 1 | 味方単体にブロック3 | 調合 arle_frost×1 | 3.5 / 7 | -50% |
| 盾の一押し | ガーディアン | コモン | 1 | 味方単体にブロック3 | 単体（自身のブロック×0.3） | 3.5 / 7 | -50% |
| 鞘鳴り | ストライカー | コモン | 0 | ワイルド | 自身に節制1 | 2 / 4 | -50% |
| ひと振り | タクティシャン | コモン | 2 | 単体7 | 調合 arle_spark×1 | 7 / 14 | -50% |
| 指回し | タクティシャン | コモン | 0 | ワイルド | ゲージ+1 | 2 / 4 | -50% |
| 不落 | ガーディアン | エピック | 2 | ブロック6、自身に堅持1 | ブロック（自身のブロック×0.5） | 10 / 21 | -52% |
| 目覚めの風 | エンハンサー | レア | 2 | 味方全体に洞察2 | 自身に加速1、ゲージ+2 | 8 / 17.5 | -54% |
| 反応熱 | タクティシャン | レア | 1 | 単体4 | 単体（薬の本数×2） | 4 / 8.8 | -54% |
| 極彩の一滴 | タクティシャン | レジェンダリー | 2 | 敵全体に萎縮1、敵全体に手薄1、1枚引く | 調合 arle_star×2 | 11 / 24.5 | -55% |
| 星の鉄床 | ガーディアン | エピック | 2 | 味方単体にブロック8 | 単体（自身のブロック×0.8） | 9.3 / 21 | -56% |
| 小さな灯 | エンハンサー | コモン | 1 | HP4回復、喪失 | ゲージ+1 | 3 / 7 | -57% |
| 朝露の活力 | ストライカー | コモン | 1 | 1枚引く | 調合 arle_spark×1 | 3 / 7 | -57% |
| 火入れ | タクティシャン | コモン | 1 | 単体3 | 単体（薬の本数×1） | 3 / 7 | -57% |
| 命綱 | エンハンサー | エピック | 2 | 味方単体にブロック8、喪失 | 味方単体に復活8 | 8.3 / 21 | -60% |
| 雷光の剣 | ガーディアン | エピック | 2 | 味方単体にブロック7 | 全体（自身のブロック×0.5） | 8.2 / 21 | -61% |
| 翻る月 | ガーディアン | レア | 1 | 1枚引く | 次のアタックへの備え6 | 3 / 8.8 | -66% |
| 滴定 | タクティシャン | コモン | 1 | ブロック2 | 調合 arle_smoke×1 | 2.3 / 7 | -67% |
| 風向き | タクティシャン | コモン | 1 | ブロック2、伏策 | ゲージ+2 | 2.3 / 7 | -67% |
| 光の花道 | エンハンサー | エピック | 2 | HP8回復、喪失 | 味方単体に加速1 | 7 / 21 | -67% |
| 極光の雫 | タクティシャン | エピック | 2 | 敵全体に萎縮1、敵全体に手薄1、喪失 | 全体（空きマス数×1）、調合 arle_eclipse×1 | 7 / 21 | -67% |
| 星の蒸留 | タクティシャン | エピック | 2 | 2枚引く、喪失 | ゲージ+1、調合 arle_star×1 | 6 / 21 | -71% |
| とんぼ返り | タクティシャン | コモン | 1 | ワイルド | ブロック（現在コンボ×1.5） | 2 / 7 | -71% |
| 白い息 | エンハンサー | コモン | 0 | HP2回復、喪失 | ゲージ+1 | 1 / 4 | -75% |
| 凍る雫 | タクティシャン | レア | 1 | 萎縮1 | 調合 arle_frost×1 | 2 / 8.8 | -77% |
| 終焉の断頭台 | ストライカー | レジェンダリー | 3 | 手札を全て除外、喪失、終撃 | 単体（exhaustPileCount 参照）、自身に執行2 | 1 / 36.8 | -97% |
| 軽い足音 | ガーディアン | コモン | 0 | — | 次のアタックへの備え3 | 0 / 4 | -100% |
| 沸騰 | タクティシャン | レア | 2 | — | 単体（占有マス数×1.2）、調合 arle_spark×1 | 0 / 17.5 | -100% |
| 結晶樹 | タクティシャン | エピック | 2 | — | 調合 arle_ice×1、味方単体にブロック（占有マス数×0.8） | 0 / 21 | -100% |
| 大爆発 | タクティシャン | エピック | 3 | — | 全体（空きマス数×1.5）、調合 arle_blaze×1 | 0 / 31.5 | -100% |
| 太陽の種 | エンハンサー | エピック | 3 | 喪失 | 味方単体に成長1 | -1 / 31.5 | -103% |

## コスト帯の傾向（アタック・ブロックのカード数）

「アタック」はダメージを与える効果を持つカード、「ブロック」はブロックを得る効果を持つカード（両方持つカードは両方に数える）。初期デッキ用（Basic）と報酬（Reward）を合わせて数える。

### アタック

| クラス | 0 コスト | 1 コスト | 2 コスト | 3 コスト | 4 以上 |
|---|---|---|---|---|---|
| ストライカー | 4 | 17 | 16 | 12 | 0 |
| ガーディアン | 0 | 14 | 12 | 6 | 0 |
| タクティシャン | 2 | 14 | 17 | 6 | 0 |
| エンハンサー | 2 | 9 | 8 | 6 | 0 |
| ユニバーサル | 1 | 4 | 5 | 2 | 0 |

### ブロック

| クラス | 0 コスト | 1 コスト | 2 コスト | 3 コスト | 4 以上 |
|---|---|---|---|---|---|
| ストライカー | 1 | 17 | 4 | 1 | 0 |
| ガーディアン | 9 | 27 | 23 | 5 | 0 |
| タクティシャン | 3 | 16 | 11 | 2 | 0 |
| エンハンサー | 3 | 13 | 6 | 1 | 0 |
| ユニバーサル | 2 | 8 | 2 | 2 | 0 |

