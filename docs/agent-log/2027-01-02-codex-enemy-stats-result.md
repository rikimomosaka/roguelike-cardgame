# 敵の能力値と行動札の調整（2027-01-02）

敵81体中80体を強化。最初の通常2戦はHPを8%増、3戦目以降の森の通常敵は35%増、廃都は55〜65%増とした。行動札の固定アタック・ブロックはゼロ。強化後の突破率は統合後に測る。

[変換の集計](#2-倍率への変換) ／ [倍率の根拠](#3-能力値の初期案) ／ [新旧の比較](#変更前後の比較) ／ [検証](#4-検証) ／ [統合後の計測](#5-統合後の計測) ／ [受け渡し](#6-受け渡し)

起点は master 377a39fa。数値はすべてソロの組込定義。人数補正・状態変化・条件成立の有無は含めない。

## 1. 変更前の棚卸し

敵81体と独立召喚1体。味方化した敵は SummonCards.UnitFromEnemy が同じ定義から作るので、下表がサモンの基準値も兼ねる。

|層|区分|ID|名前|旧HP/A/D|
|---|---|---|---|---:|
|1層 森|通常|acorn_drummer|団栗の拍子取り|31/6/2|
|1層 森|通常|amethyst_stag|紫晶の噛み鍬|46/8/6|
|1層 森|通常|briar_dancer|返り棘の踊り子|20/5/2|
|1層 森|通常|dew_toad|露ふくれ茸蛙|35/8/2|
|1層 森|通常|key_pilgrim|折鍵の巡礼|42/7/5|
|1層 森|通常|kiln_boar|熾窯の猪|72/11/6|
|1層 森|通常|ladle_tanuki|福汲み茶釜狸|44/6/5|
|1層 森|通常|lantern_carp|送り灯の空鯉|40/7/4|
|1層 森|通常|mill_tortoise|願挽きの臼亀|34/7/5|
|1層 森|通常|moon_dormouse|月種抱きの山鼠|24/5/3|
|1層 森|通常|orchid_reaper|白蘭の刈り手|38/8/3|
|1層 森|通常|pin_kingfisher|三針カワセミ|57/8/3|
|1層 森|通常|sap_gardener|年輪の水遣り爺|80/9/6|
|1層 森|通常|split_heron|鏡割りの青鷺|78/12/8|
|1層 森|通常|tithe_hook|縁切りの関銭盗|64/10/7|
|1層 森|通常|vane_chick|逆風の風車雛|35/6/4|
|1層 森|通常|votive_hare|刻み鈴の野兎|56/10/3|
|1層 森|通常|wax_moth|封蝋の文蛾|32/7/3|
|1層 森|強敵|day_fox|日輪の盾狐|68/6/6|
|1層 森|強敵|harp_hart|弦角の白面鹿|114/6/4|
|1層 森|強敵|ink_porter|積読の墨担ぎ|116/8/5|
|1層 森|強敵|night_wolf|月旗の刃狼|64/5/4|
|1層 森|ボス|lost_registrar|忘名妃シルハ|233/10/8|
|1層 森|ボス|root_gate|結願門アラネ|240/12/12|
|1層 森|ボス|vow_lion|三誓の輪獅子|209/13/10|
|2層 廃都|通常|kyoshoku_c01|ネオンドローン|62/6/4|
|2層 廃都|通常|kyoshoku_c02|自動犯罪機|78/8/9|
|2層 廃都|通常|kyoshoku_c03|ゴーストップ|49/5/4|
|2層 廃都|通常|kyoshoku_c04|巡回する鉄猟犬|53/5/4|
|2層 廃都|通常|kyoshoku_c05|ボルトヴァイパー|65/6/5|
|2層 廃都|通常|kyoshoku_c06|偶像のホロドール|35/4/3|
|2層 廃都|通常|kyoshoku_c07|生体清掃ロボ|41/4/4|
|2層 廃都|通常|kyoshoku_c08|改札の番人|63/5/8|
|2層 廃都|通常|kyoshoku_c09|着信怨霊|35/3/2|
|2層 廃都|通常|kyoshoku_c10|監視蜘蛛|49/6/4|
|2層 廃都|通常|kyoshoku_c11|車掌人形|66/6/5|
|2層 廃都|通常|kyoshoku_c12|誘頭蛾|44/4/3|
|2層 廃都|通常|kyoshoku_c13|メモリートレーダー|68/6/6|
|2層 廃都|通常|kyoshoku_c14|狂運スロット|53/5/4|
|2層 廃都|通常|kyoshoku_c15|義手無限コレクター|76/7/5|
|2層 廃都|強敵|kyoshoku_c16|暴走迎車デッドヘッド|171/8/8|
|2層 廃都|強敵|kyoshoku_c17|音狂兵器ハウル|156/6/7|
|2層 廃都|強敵|kyoshoku_c18|廃モールの警備隊長|182/7/9|
|2層 廃都|強敵|kyoshoku_c19|汚濁龍スラッジ|178/8/8|
|2層 廃都|ボス|kyoshoku_c20|広告塔の女王ルージュ|302/7/10|
|2層 廃都|ボス|kyoshoku_c21|管制AIオルドクス|316/7/11|
|2層 廃都|ボス|kyoshoku_c22|中枢全脳ダイナモ|330/8/12|
|3層|通常|act3_brute|闇鎧騎士|150/21/14|
|3層|通常|act3_grunt|闇兵|80/13/6|
|3層|強敵|act3_elite|深淵の執行者|260/27/22|
|3層|ボス|act3_boss|終焉の王|480/12/26|
|旧1層|通常|bandit|バンディット|64/10/7|
|旧1層|通常|big_slime|ビッグ・スライム|72/7/5|
|旧1層|通常|blue_orc|ブルー・オーク|66/10/10|
|旧1層|通常|cave_bat_a|ケーブ・バット A|21/5/2|
|旧1層|通常|cave_bat_b|ケーブ・バット B|25/6/3|
|旧1層|通常|dark_cultist|ダーク・カルティスト|44/6/3|
|旧1層|通常|dire_wolf|ダイア・ウルフ|44/11/5|
|旧1層|通常|goblin_a|ゴブリン A|28/5/3|
|旧1層|通常|goblin_b|ゴブリン B|30/6/5|
|旧1層|通常|goblin_c|ゴブリン C|32/3/2|
|旧1層|通常|jaw_worm|ジョウ・ワーム|46/7/5|
|旧1層|通常|louse_red|レッド・ラウス|23/6/3|
|旧1層|通常|mushroom_a|マッシュルーム A|42/7/3|
|旧1層|通常|mushroom_b|マッシュルーム B|46/9/6|
|旧1層|通常|ogre|オーガ|50/6/6|
|旧1層|通常|red_orc|レッド・オーク|70/12/8|
|旧1層|通常|slime_acid_s|アシッド・スライム|20/3/1|
|旧1層|通常|slime_spike_s|スパイク・スライム|24/5/4|
|旧1層|強敵|hobgoblin|ホブゴブリン|120/6/3|
|旧1層|強敵|iron_golem_a|アイアン・ゴーレム A|40/6/6|
|旧1層|強敵|iron_golem_b|アイアン・ゴーレム B|44/7/6|
|旧1層|強敵|iron_golem_c|アイアン・ゴーレム C|48/4/8|
|旧1層|強敵|sleeping_dragon|眠れる竜|110/8/4|
|旧1層|ボス|guardian_golem|ガーディアン・ゴーレム|220/16/20|
|旧1層|ボス|six_ghost|シックスゴースト|250/2/1|
|旧1層|ボス|slime_king|キング・スライム|200/35/17|
|旧2層|通常|act2_brute|剛拳|110/15/10|
|旧2層|通常|act2_grunt|鋼兵|58/9/4|
|旧2層|強敵|act2_elite|重装機兵|190/19/18|
|旧2層|ボス|act2_boss|機兵隊長|340/8/20|
|独立召喚|味方|wisp|ウィスプ|30/3/3|

### アタック・ブロックの内訳

enemy_ の131枚と wisp_ の4枚について、デッキ・登場時行動に加えて全ファイルの全版・強化版を照合。技も別途集計した。表の「攻」「盾」は固定値、A と D は参照式。回数は同値効果の重複と repeat を含み、条件付き・放電分もすべて載せた。+ は強化版。

|区分|カードIDまたは技の位置|名称|変更前|
|---|---|---|---|
|札|enemy_act2_boss_charge|突撃|攻22|
|札|enemy_act2_boss_fortify|要塞化|盾20|
|札|enemy_act2_boss_volley|一斉射撃|攻8 ×3回|
|札|enemy_act2_brute_smash|叩きつけ|攻15|
|札|enemy_act2_elite_heavy|重撃|攻19|
|札|enemy_act2_elite_stance|構え|盾18|
|札|enemy_act2_grunt_slash|斬撃|攻9|
|札|enemy_act3_boss_bulwark|防壁|盾26|
|札|enemy_act3_boss_storm|嵐撃|攻12 ×4回|
|札|enemy_act3_boss_wrath|憤怒|攻30|
|札|enemy_act3_brute_crush|粉砕|攻21|
|札|enemy_act3_elite_execute|処刑|攻27|
|札|enemy_act3_elite_rampart|城壁|盾22|
|札|enemy_act3_grunt_pierce|刺突|攻13|
|札|enemy_bandit_backstab|背刺し|攻12|
|札|enemy_big_slime_bounce|跳ね回り|攻5、盾5|
|札|enemy_cave_bat_b_dive|急降下|攻6|
|札|enemy_dark_cultist_dark_strike|闇の一撃|攻6|
|札|enemy_goblin_b_hide|隠れる|盾6|
|札|enemy_goblin_c_throw_knife|投げナイフ|攻3 ×2回|
|札|enemy_guardian_golem_defensive_mode|防御形態|盾20|
|札|enemy_guardian_golem_fierce_bash|猛撃|攻32|
|札|enemy_guardian_golem_twin_slam|双撃|攻16 ×2回|
|札|enemy_hobgoblin_rush|突進|攻14|
|札|enemy_iron_golem_a_iron_fist|鉄拳|攻9|
|札|enemy_iron_golem_a_plating|装甲|盾9|
|札|enemy_iron_golem_b_hammer_swing|鉄槌|攻10|
|札|enemy_iron_golem_c_fortify|要塞化|攻4、盾8|
|札|enemy_iron_golem_c_ground_pound|地鳴らし|攻8|
|札|enemy_jaw_worm_bellow|咆哮|盾6|
|札|enemy_louse_red_curl|丸まる|盾3|
|札|enemy_mushroom_b_sporecoat|胞子の衣|盾6|
|札|enemy_ogre_club_smash|棍棒打ち|攻14|
|札|enemy_six_ghost_divider|分裂|攻6 ×6回|
|札|enemy_six_ghost_inferno|業火|攻2 ×6回|
|札|enemy_sleeping_dragon_fire_breath|火炎の息|攻18|
|札|enemy_sleeping_dragon_tail_swipe|尾の一撃|攻8 ×2回|
|札|enemy_slime_king_slam|叩き潰し|攻35|
|札|enemy_slime_spike_s_flame_tackle|火炎体当たり|攻5|
|札|wisp_aegis|燐盾|盾3|
|札|wisp_aegis|燐盾+|盾5|
|札|wisp_scatterflame|散火|攻2|
|札|wisp_scatterflame|散火+|攻3|
|札|wisp_spark|火花|攻3|
|札|wisp_spark|火花+|攻5|
|札|wisp_will_o_wisp|鬼火|攻1|
|札|wisp_will_o_wisp|鬼火+|攻2|
|奥義|act2_boss.ultimateSkill|斉射命令|攻10 ×3回|
|奥義|act2_elite.ultimateSkill|破城槌|攻24|
|奥義|act3_boss.ultimateSkill|終焉の九刻|攻999 ×9回|
|奥義|act3_elite.ultimateSkill|深淵の斬撃|攻28|
|奥義|guardian_golem.ultimateSkill|崩山双拳|攻13 ×2回|
|奥義|harp_hart.ultimateSkill|響き矢|攻6 ×2回|
|奥義|hobgoblin.ultimateSkill|大振り|攻12|
|奥義|iron_golem_a.ultimateSkill|鉄拳落とし|攻8|
|奥義|iron_golem_c.ultimateSkill|鉄杭|攻8|
|奥義|lost_registrar.ultimateSkill|名簿抹消|攻13|
|奥義|night_wolf.ultimateSkill|月食|攻10|
|奥義|root_gate.ultimateSkill|千願の奔流|攻8 ×2回|
|奥義|six_ghost.ultimateSkill|六灯送り|攻3 ×6回|
|奥義|sleeping_dragon.ultimateSkill|灼熱の吐息|攻18|
|奥義|slime_king.ultimateSkill|王の大跳躍|攻24|
|奥義|vow_lion.ultimateSkill|三重の誓約|攻5 ×3回|
|札|enemy_briar_dancer_thorn|棘の裾|D|
|札|enemy_common_attack|通常攻撃|A|
|札|enemy_common_defend|通常防御|D|
|札|enemy_common_double_attack|連続攻撃|A×0.6 ×2回|
|札|enemy_common_heavy_attack|強攻撃|A×1.5|
|札|enemy_common_heavy_defend|強防御|D×1.5|
|札|enemy_day_fox_rim|盾の縁|D×0.8、A×0.8|
|札|enemy_dew_toad_bubble|露の泡|A×0.6|
|札|enemy_harp_hart_note|撥ね弦|A×1.6|
|札|enemy_harp_hart_tune|角弦調べ|D|
|札|enemy_ink_porter_quill|筆圧|D、A、A×0.8|
|札|enemy_key_pilgrim_lock|鍵折り|A×0.8|
|札|enemy_kiln_boar_cinder|熾火突き|A×0.8|
|札|enemy_kyoshoku_c01_lock|追尾光|A×0.6 ×2回|
|札|enemy_kyoshoku_c02_can|缶弾|D×0.7、A×0.8|
|札|enemy_kyoshoku_c03_yellow|黄|A×0.6|
|札|enemy_kyoshoku_c04_bite|電牙|A×0.6 ×3回|
|札|enemy_kyoshoku_c04_hunt|追跡|A×0.6|
|札|enemy_kyoshoku_c05_bolt|漏電|A×0.6、A×1.2|
|札|enemy_kyoshoku_c08_close|通行止め|A×0.7|
|札|enemy_kyoshoku_c08_gate|遮断板|D×0.8|
|札|enemy_kyoshoku_c09_ring|三連着信|A×0.6 ×3回|
|札|enemy_kyoshoku_c10_eye|死角狙い|A×1.4|
|札|enemy_kyoshoku_c11_ticket|検札|A×0.9、D×0.6|
|札|enemy_kyoshoku_c12_flame|誘蛾灯|A×0.8|
|札|enemy_kyoshoku_c13_trade|買い取り|D|
|札|enemy_kyoshoku_c14_coin|コイン弾|A×0.7|
|札|enemy_kyoshoku_c14_spin|リール回転|A×0.7|
|札|enemy_kyoshoku_c15_crush|盾剥がし|A×0.8|
|札|enemy_kyoshoku_c16_drive|急発進|A×1.3|
|札|enemy_kyoshoku_c17_amp|増幅|A×0.6|
|札|enemy_kyoshoku_c17_wave|音圧|A×0.6 ×4回|
|札|enemy_kyoshoku_c18_secure|制圧|A×0.9、D×0.5|
|札|enemy_kyoshoku_c19_sludge|汚泥|A×0.9|
|札|enemy_kyoshoku_c20_rouge|視線独占|A×0.5 ×2回|
|札|enemy_kyoshoku_c20_screen|幻影|A×0.5 ×3回|
|札|enemy_kyoshoku_c21_route|経路変更|A×0.8、D×0.4|
|札|enemy_kyoshoku_c22_cell|電池|A×0.8|
|札|enemy_kyoshoku_c22_spark|電弧|A×0.7、A×1.2|
|札|enemy_lantern_carp_embers|飛び灯|A×0.6|
|札|enemy_lost_registrar_ledger|未返の帳|D、A×0.9|
|札|enemy_lost_registrar_seal|朱の落款|A×1.2|
|札|enemy_mill_tortoise_grind|石臼まわし|D|
|札|enemy_moon_dormouse_startle|寝返り蹴り|A ×2回|
|札|enemy_night_wolf_banner|旗上げ|D|
|札|enemy_night_wolf_fang|月の欠け牙|A×0.6 ×2回|
|札|enemy_orchid_reaper_reap|二枚花|A×0.7 ×2回|
|札|enemy_pin_kingfisher_needles|針の雨|A×0.4 ×3回|
|札|enemy_root_gate_fall|願の実落とし|A×0.8、A×0.6|
|札|enemy_root_gate_knock|門叩き|A×1.1|
|札|enemy_root_gate_root|根締め|D|
|札|enemy_sap_gardener_water|年輪戻し|D×0.7|
|札|enemy_split_heron_cleave|鏡の割れ目|A|
|札|enemy_tithe_hook_tithe|関銭取り|D|
|札|enemy_vane_chick_gust|逆しま風|A×0.4 ×3回|
|札|enemy_votive_hare_beat|ひと刻み|A|
|札|enemy_vow_lion_absolve|赦しの三声|A×0.3 ×3回|
|札|enemy_vow_lion_judge|裁きの一牙|A×1.8|
|札|enemy_vow_lion_oath|守りの誓い|D|
|戦技|kyoshoku_c03.tacticalSkill|赤|A×2|
|戦技|kyoshoku_c11.tacticalSkill|発車|A×2.5|
|戦技|kyoshoku_c14.tacticalSkill|大当たり|A×1.5|
|奥義|kyoshoku_c16.ultimateSkill|暴走|A×1.5|
|奥義|kyoshoku_c17.ultimateSkill|共振|A×0.6 ×4回|
|戦技|kyoshoku_c18.tacticalSkill|警戒線|D×0.5|
|奥義|kyoshoku_c18.ultimateSkill|強制排除|A×0.8 ×3回|
|奥義|kyoshoku_c19.ultimateSkill|地割れ|A×1.5|
|奥義|kyoshoku_c20.ultimateSkill|大放映|A×2 ×2回|
|戦技|kyoshoku_c21.tacticalSkill|赤|A×1.5|
|奥義|kyoshoku_c21.ultimateSkill|全線封鎖|A×2|
|奥義|kyoshoku_c22.ultimateSkill|全能放電|A×帯電|

残る33枚にはアタック・ブロックがない。終焉の王の奥義は時間制限として固定を維持（§2）。落雷は場の処理で、全能放電はすでに帯電×A。

## 2. 倍率への変換

1件は JSON の効果1要素。強化版も数え、repeat は展開しない。カード数は ID 単位で、技は1枠を1種とする。

|対象|種数|アタック件数|ブロック件数|
|---|---:|---:|---:|
|変換・敵札|39|47|12|
|変換・ウィスプ|4|6|2|
|変換・奥義|15|27|0|
|変換合計|58|80|14|
|既存参照・敵札|59|63|19|
|既存参照・技|12|11|1|
|固定維持・終焉の九刻|1|9|0|

旧値を旧Aまたは旧Dで割り、0.1刻みの上下候補のうち、1撃ごとに切り上げた実数値の差が最小の倍率を選択。同差なら大きい方。等倍も100%と明記。旧能力値でのカードの差は全件ゼロ。技は下表に示す4種で1撃あたり±1。

|変換対象|倍率|旧能力値での変更前→変換直後|
|---|---|---|
|enemy_act2_boss_charge|A×2.7|22→22|
|enemy_act2_boss_fortify|D×1|20→20|
|enemy_act2_boss_volley|A×1 ×3回|8→8 ×3回|
|enemy_act2_brute_smash|A×1|15→15|
|enemy_act2_elite_heavy|A×1|19→19|
|enemy_act2_elite_stance|D×1|18→18|
|enemy_act2_grunt_slash|A×1|9→9|
|enemy_act3_boss_bulwark|D×1|26→26|
|enemy_act3_boss_storm|A×1 ×4回|12→12 ×4回|
|enemy_act3_boss_wrath|A×2.5|30→30|
|enemy_act3_brute_crush|A×1|21→21|
|enemy_act3_elite_execute|A×1|27→27|
|enemy_act3_elite_rampart|D×1|22→22|
|enemy_act3_grunt_pierce|A×1|13→13|
|enemy_bandit_backstab|A×1.2|12→12|
|enemy_big_slime_bounce|A×0.7、D×1|5→5 ×2回|
|enemy_cave_bat_b_dive|A×1|6→6|
|enemy_dark_cultist_dark_strike|A×1|6→6|
|enemy_goblin_b_hide|D×1.2|6→6|
|enemy_goblin_c_throw_knife|A×1 ×2回|3→3 ×2回|
|enemy_guardian_golem_defensive_mode|D×1|20→20|
|enemy_guardian_golem_fierce_bash|A×2|32→32|
|enemy_guardian_golem_twin_slam|A×1 ×2回|16→16 ×2回|
|enemy_hobgoblin_rush|A×2.3|14→14|
|enemy_iron_golem_a_iron_fist|A×1.5|9→9|
|enemy_iron_golem_a_plating|D×1.5|9→9|
|enemy_iron_golem_b_hammer_swing|A×1.4|10→10|
|enemy_iron_golem_c_fortify|A×1、D×1|4→4、8→8|
|enemy_iron_golem_c_ground_pound|A×2|8→8|
|enemy_jaw_worm_bellow|D×1.2|6→6|
|enemy_louse_red_curl|D×1|3→3|
|enemy_mushroom_b_sporecoat|D×1|6→6|
|enemy_ogre_club_smash|A×2.3|14→14|
|enemy_six_ghost_divider|A×3 ×6回|6→6 ×6回|
|enemy_six_ghost_inferno|A×1 ×6回|2→2 ×6回|
|enemy_sleeping_dragon_fire_breath|A×2.2|18→18|
|enemy_sleeping_dragon_tail_swipe|A×1 ×2回|8→8 ×2回|
|enemy_slime_king_slam|A×1|35→35|
|enemy_slime_spike_s_flame_tackle|A×1|5→5|
|wisp_aegis|D×1|3→3|
|wisp_aegis+|D×1.6|5→5|
|wisp_scatterflame|A×0.6|2→2|
|wisp_scatterflame+|A×1|3→3|
|wisp_spark|A×1|3→3|
|wisp_spark+|A×1.6|5→5|
|wisp_will_o_wisp|A×0.3|1→1|
|wisp_will_o_wisp+|A×0.6|2→2|
|act2_boss.ultimateSkill|A×1.2 ×3回|10→10 ×3回|
|act2_elite.ultimateSkill|A×1.3|24→25|
|act3_elite.ultimateSkill|A×1|28→27|
|guardian_golem.ultimateSkill|A×0.8 ×2回|13→13 ×2回|
|harp_hart.ultimateSkill|A×1 ×2回|6→6 ×2回|
|hobgoblin.ultimateSkill|A×2|12→12|
|iron_golem_a.ultimateSkill|A×1.3|8→8|
|iron_golem_c.ultimateSkill|A×2|8→8|
|lost_registrar.ultimateSkill|A×1.3|13→13|
|night_wolf.ultimateSkill|A×2|10→10|
|root_gate.ultimateSkill|A×0.6 ×2回|8→8 ×2回|
|six_ghost.ultimateSkill|A×1.5 ×6回|3→3 ×6回|
|sleeping_dragon.ultimateSkill|A×2.2|18→18|
|slime_king.ultimateSkill|A×0.7|24→25|
|vow_lion.ultimateSkill|A×0.4 ×3回|5→6 ×3回|

固定の札はゼロ。唯一の固定技は終焉の九刻（10ターンごとに999×9撃）。Aや人数に依存させず、明示された決着期限とする。帯電・落雷、回復、反射、攻勢などの状態量、HP条件はアタック・ブロックの固定値ではないため維持。サモン札を使う主人公の追加効果も対象外。

## 3. 能力値の初期案

01:53の追加指示を反映。初期デッキで通常2戦までは安定し、3戦目以降は育成が生存に効くことを優先する。セラ標準で第1層70〜85%を出発点とし、育成で回復できるなら下振れも許容。以下は推定に基づく試行値で、調整後の突破率は未計測。

|対象|体数|HP倍率|A倍率|D倍率|
|---|---:|---:|---:|---:|
|1層・通常前半|23|108%|108%|105%|
|1層・通常後半|13|135%|125%|120%|
|1層・強敵|8|130%|120%|120%|
|1層・ボス|6|120%|115%|115%|
|2層 廃都・通常|15|165%|160%|145%|
|2層 廃都・強敵|4|165%|160%|150%|
|2層 廃都・ボス|3|155%|160%|145%|
|旧2層・全区分|4|140%|130%|125%|
|3層・通常|2|140%|130%|125%|
|3層・強敵|1|135%|125%|125%|
|3層・ボス|1|130%|125%|120%|
|据え置き|2|100%|100%|100%|

正の値を四捨五入（0.5は上）。低いA/Dの一律切り上げによる急増を避けた。倍率はJSONに反映済みで戦闘中に再適用しない。第1層は旧版も同じ区分とし、前後両方に出る旧敵は序盤を優先。ホブゴブリンはチュートリアルで120 HP・初撃6を使うため据え置き。ウィスプは独立した味方なので能力値は維持。

- 第1層は NormalBattles.Start が通常マス2戦まで Early、以降 Late を選ぶ。森の祠の両群に重複はない。後半は二体の片方を倒すまでの時間を延ばし、被弾を増やす。強敵は育成の効き目を測りやすくし、すでに消耗があるボスは上げ幅を抑えた。イベントでの戦闘は通常戦の回数に含まれない。
- [既存の較正資料](2027-01-02-claude-sera-calibration-result.md)の平均HP損失は第1層の通常4.24／1.72、ボス18.19。第2層は通常0.59／0.33、ボス1.47。第3層は強敵17.29、ボス25.89。通常の区分は資料では行単位なので目安。指示書の評価400ラン（sera-standard/2、1層97.8%、2層条件付き100%、3層累積87.5%）とは別の集計。
- 廃都は早期決着を減らし、帯電や周期技が働く時間を確保。Aが低い敵も第1層の育成済みデッキに脅威となるよう引き上げた。旧第2層と第3層は既に高打点なので控えめにした。第3層ボスは10ターンの制限を残し、HP624で単純平均62.4／ターンの削りが要る（ブロック等を除く）。永続の攻勢、技の周期、ゲージ、デッキ枚数、ヒット数は維持。

森の祠の編成ごとの合計HPは、通常前半9組が44〜80から48〜86、通常後半5組が73〜86から98〜116、強敵3組が114〜132から148〜171、ボス3組が209〜240から251〜288になる。前半の最大と後半の最小の差が12 HPになり、3戦目から二体分の攻撃に備える必要がある。

### 変更前後の比較

|層|区分|ID|名前|旧HP/A/D|新HP/A/D|
|---|---|---|---|---:|---:|
|1層 森|通常前半|acorn_drummer|団栗の拍子取り|31/6/2|33/6/2|
|1層 森|通常後半|amethyst_stag|紫晶の噛み鍬|46/8/6|62/10/7|
|1層 森|通常前半|briar_dancer|返り棘の踊り子|20/5/2|22/5/2|
|1層 森|通常前半|dew_toad|露ふくれ茸蛙|35/8/2|38/9/2|
|1層 森|通常後半|key_pilgrim|折鍵の巡礼|42/7/5|57/9/6|
|1層 森|通常前半|kiln_boar|熾窯の猪|72/11/6|78/12/6|
|1層 森|通常後半|ladle_tanuki|福汲み茶釜狸|44/6/5|59/8/6|
|1層 森|通常後半|lantern_carp|送り灯の空鯉|40/7/4|54/9/5|
|1層 森|通常前半|mill_tortoise|願挽きの臼亀|34/7/5|37/8/5|
|1層 森|通常前半|moon_dormouse|月種抱きの山鼠|24/5/3|26/5/3|
|1層 森|通常後半|orchid_reaper|白蘭の刈り手|38/8/3|51/10/4|
|1層 森|通常前半|pin_kingfisher|三針カワセミ|57/8/3|62/9/3|
|1層 森|通常前半|sap_gardener|年輪の水遣り爺|80/9/6|86/10/6|
|1層 森|通常前半|split_heron|鏡割りの青鷺|78/12/8|84/13/8|
|1層 森|通常前半|tithe_hook|縁切りの関銭盗|64/10/7|69/11/7|
|1層 森|通常後半|vane_chick|逆風の風車雛|35/6/4|47/8/5|
|1層 森|通常前半|votive_hare|刻み鈴の野兎|56/10/3|60/11/3|
|1層 森|通常前半|wax_moth|封蝋の文蛾|32/7/3|35/8/3|
|1層 森|強敵|day_fox|日輪の盾狐|68/6/6|88/7/7|
|1層 森|強敵|harp_hart|弦角の白面鹿|114/6/4|148/7/5|
|1層 森|強敵|ink_porter|積読の墨担ぎ|116/8/5|151/10/6|
|1層 森|強敵|night_wolf|月旗の刃狼|64/5/4|83/6/5|
|1層 森|ボス|lost_registrar|忘名妃シルハ|233/10/8|280/12/9|
|1層 森|ボス|root_gate|結願門アラネ|240/12/12|288/14/14|
|1層 森|ボス|vow_lion|三誓の輪獅子|209/13/10|251/15/12|
|2層 廃都|通常|kyoshoku_c01|ネオンドローン|62/6/4|102/10/6|
|2層 廃都|通常|kyoshoku_c02|自動犯罪機|78/8/9|129/13/13|
|2層 廃都|通常|kyoshoku_c03|ゴーストップ|49/5/4|81/8/6|
|2層 廃都|通常|kyoshoku_c04|巡回する鉄猟犬|53/5/4|87/8/6|
|2層 廃都|通常|kyoshoku_c05|ボルトヴァイパー|65/6/5|107/10/7|
|2層 廃都|通常|kyoshoku_c06|偶像のホロドール|35/4/3|58/6/4|
|2層 廃都|通常|kyoshoku_c07|生体清掃ロボ|41/4/4|68/6/6|
|2層 廃都|通常|kyoshoku_c08|改札の番人|63/5/8|104/8/12|
|2層 廃都|通常|kyoshoku_c09|着信怨霊|35/3/2|58/5/3|
|2層 廃都|通常|kyoshoku_c10|監視蜘蛛|49/6/4|81/10/6|
|2層 廃都|通常|kyoshoku_c11|車掌人形|66/6/5|109/10/7|
|2層 廃都|通常|kyoshoku_c12|誘頭蛾|44/4/3|73/6/4|
|2層 廃都|通常|kyoshoku_c13|メモリートレーダー|68/6/6|112/10/9|
|2層 廃都|通常|kyoshoku_c14|狂運スロット|53/5/4|87/8/6|
|2層 廃都|通常|kyoshoku_c15|義手無限コレクター|76/7/5|125/11/7|
|2層 廃都|強敵|kyoshoku_c16|暴走迎車デッドヘッド|171/8/8|282/13/12|
|2層 廃都|強敵|kyoshoku_c17|音狂兵器ハウル|156/6/7|257/10/11|
|2層 廃都|強敵|kyoshoku_c18|廃モールの警備隊長|182/7/9|300/11/14|
|2層 廃都|強敵|kyoshoku_c19|汚濁龍スラッジ|178/8/8|294/13/12|
|2層 廃都|ボス|kyoshoku_c20|広告塔の女王ルージュ|302/7/10|468/11/15|
|2層 廃都|ボス|kyoshoku_c21|管制AIオルドクス|316/7/11|490/11/16|
|2層 廃都|ボス|kyoshoku_c22|中枢全脳ダイナモ|330/8/12|512/13/17|
|3層|通常|act3_brute|闇鎧騎士|150/21/14|210/27/18|
|3層|通常|act3_grunt|闇兵|80/13/6|112/17/8|
|3層|強敵|act3_elite|深淵の執行者|260/27/22|351/34/28|
|3層|ボス|act3_boss|終焉の王|480/12/26|624/15/31|
|旧1層|通常前半|bandit|バンディット|64/10/7|69/11/7|
|旧1層|通常前半|big_slime|ビッグ・スライム|72/7/5|78/8/5|
|旧1層|通常前半|blue_orc|ブルー・オーク|66/10/10|71/11/11|
|旧1層|通常前半|cave_bat_a|ケーブ・バット A|21/5/2|23/5/2|
|旧1層|通常前半|cave_bat_b|ケーブ・バット B|25/6/3|27/6/3|
|旧1層|通常前半|dark_cultist|ダーク・カルティスト|44/6/3|48/6/3|
|旧1層|通常後半|dire_wolf|ダイア・ウルフ|44/11/5|59/14/6|
|旧1層|通常後半|goblin_a|ゴブリン A|28/5/3|38/6/4|
|旧1層|通常後半|goblin_b|ゴブリン B|30/6/5|41/8/6|
|旧1層|通常後半|goblin_c|ゴブリン C|32/3/2|43/4/2|
|旧1層|通常前半|jaw_worm|ジョウ・ワーム|46/7/5|50/8/5|
|旧1層|通常前半|louse_red|レッド・ラウス|23/6/3|25/6/3|
|旧1層|通常後半|mushroom_a|マッシュルーム A|42/7/3|57/9/4|
|旧1層|通常後半|mushroom_b|マッシュルーム B|46/9/6|62/11/7|
|旧1層|通常後半|ogre|オーガ|50/6/6|68/8/7|
|旧1層|通常前半|red_orc|レッド・オーク|70/12/8|76/13/8|
|旧1層|通常前半|slime_acid_s|アシッド・スライム|20/3/1|22/3/1|
|旧1層|通常前半|slime_spike_s|スパイク・スライム|24/5/4|26/5/4|
|旧1層|強敵|hobgoblin|ホブゴブリン|120/6/3|120/6/3|
|旧1層|強敵|iron_golem_a|アイアン・ゴーレム A|40/6/6|52/7/7|
|旧1層|強敵|iron_golem_b|アイアン・ゴーレム B|44/7/6|57/8/7|
|旧1層|強敵|iron_golem_c|アイアン・ゴーレム C|48/4/8|62/5/10|
|旧1層|強敵|sleeping_dragon|眠れる竜|110/8/4|143/10/5|
|旧1層|ボス|guardian_golem|ガーディアン・ゴーレム|220/16/20|264/18/23|
|旧1層|ボス|six_ghost|シックスゴースト|250/2/1|300/2/1|
|旧1層|ボス|slime_king|キング・スライム|200/35/17|240/40/20|
|旧2層|通常|act2_brute|剛拳|110/15/10|154/20/13|
|旧2層|通常|act2_grunt|鋼兵|58/9/4|81/12/5|
|旧2層|強敵|act2_elite|重装機兵|190/19/18|266/25/23|
|旧2層|ボス|act2_boss|機兵隊長|340/8/20|476/10/25|
|独立召喚|味方|wisp|ウィスプ|30/3/3|30/3/3|

## 4. 検証

### 予告と実行

- 敵の予告（CombatIntentProjector）と実行（EnemyAttackingResolver）はともに EffectApplier.ResolveActorStatAtExecution を通る。通常の札と技の文面も既存の自動生成を使用。エンジン、表示コード、探索には手を加えていない。
- EnemyCardPlannerTests の追加例は実データの鉄拳・装甲・鉄拳落としを5ターン目に予約。予約後にAを7、Dを5、敵ブロック補正を200%にした。攻撃は切り上げた11＋10の2撃、盾は8×2。予告21・16と実際のHP減少・獲得ブロック、文面のA×1.5、D×1.5、A×1.3を検査した。
- 多段予告のServerテスト2件は初回失敗。テストが敵IDだけ入れ替えて元の敵のAを残しており、別個体のA=5で計算されていた。対象の定義からAを入れ、ゴブリン C は4×2、シックスゴーストは2×3×6の合計と回数をAPIで確認した。実装側の修正は不要だった。
- 人数補正は敵のAに戦闘開始時、盾に行動時。以前の固定打点にも人数によるA補正が効くようになる。サモンには元の敵の基礎値を使う。守勢や被弾、対象の途中退場などによる最終残量と予告の違いは従来どおり。

### 保存と参照

敵・札・遭遇のID、デッキ、技の発動設定、セーブ形式は不変。保存済みの ActiveBattle は遭遇IDを保持し、サーバーに戦闘セッションがあればその状態を使う。セッションがなく戦闘を開始し直すときは BattleController.Start → BattleEngine.Start で現行定義を読む。旧数値のまま固定する移行は行わない。

SummonBattleTests で旧版のジョウ・ワーム（HP46）の戦闘と旧抽選列を保存・復元し、同じ遭遇IDから新しいHP50・A8・D5で開始できることを検査した。傷ありのサモンは h30 が30/50として出る。hf は現行の最大HP。全81体のサモンでデッキ、能力、技と初動を既存テストで確認。個人のセーブファイルは読み書きしていない。

### 実行範囲

.NET 10.0.405、DOTNET_PROCESSOR_COUNT=2、MSBuild -m:1。並行計測に配慮して絞り込み、テストを順次実行。次は最終データでの集計で、倍率化段階のCore 62件は重複加算していない。

|対象|結果|フィルター（FullyQualifiedName の部分一致、いずれか）|
|---|---|---|
|Core.Tests|419件合格、スキップ0|EnemySkillTests、EnemyCardPlannerTests、BattlePartyScalingTests、CardScalePercentTests、EmbeddedDataLoaderTests、EmbeddedDataCatalogValidatorTests、EnemyCurseInsertionTests、KyoshokuTests、SummonActsAtOnceTests、SummonCardTests、SummonRewardTests、SummonBattleTests、TutorialBattleTests、EncounterQueueTests、NormalBattleTests、RunStateSerializerTests、RunStateSerializerMigrationTests、CombatIntentProjectorTests|
|Server.Tests|26件合格、スキップ0|EnemySkillDtoTests、SummonCardApiTests、SummonBattleApiTests、CatalogControllerTests.GetEnemies、BattleIntentApiTests|
|Server.Tests 予告|3件合格、スキップ0|BattleStateDtoMapperTests.Enemy_multihit、BattleStateDtoMapperTests.Intent_uses|

- Node 26.15.0 で全70編成と全デッキ・登場時行動の参照を照合。起点のJSONに対して能力値と変換94件以外のフィールドが同じことを比較した。元から参照式の94件、固定の9撃も保持。対象カードとユニットのローカル上書きなし。
- node tools/card-codes.mjs --check は合格。node tools/card-value-audit.mjs をUTF-8で再生成して照合し、生成日だけの差なので同梱しなかった。敵・ウィスプは査定プール外。
- 長時間の探索を伴う CpuSearchContentSmokeTests、全件テスト、通しのラン、E2E、画面の目視は未実施。統合・公開作業と本計測は親の担当。

## 5. 統合後の計測

1. **初期デッキのみ**。新規ランで追加ピック・強化・追加レリック・サモン持ち込み等の成長を外し、通常マス1・2戦目の生存率と残りHP、3戦目以降の損失と敗北を分ける。初期の2戦で敗北が偏る編成と、育成しなくても後半を無傷で抜ける編成を探す。イベント戦は別集計とする。
2. **通常ラン**。同じ評価シードと sera-standard/2 で変更前400ランと比較し、12人にも広げる。層ごとの到達数・条件付き突破率・累積突破率を併記。通常後半・強敵・ボス別に被害、決着ターン、ピック・強化・レリック・サモン有無で差を確認する。通常ランで序盤の育成による改善が見えるかを重視する。
3. **偏り**。森の後半ペアと輪獅子の三撃、廃都の着信怨霊3体、ダイナモの帯電×A、終焉の王の10ターン到達率を確認。廃都だけが極端な壁にならないか、同時に強くなる味方化敵が難化を相殺しないか、協力プレイで旧固定多段の負担が増えすぎないかに注意する。

## 6. 受け渡し

共有Git管理領域の index.lock 作成が Permission denied となったため、作業ツリー内の独立したGit管理領域で起点から4段階にコミット。元ブランチのHEADは変更していない。受け渡しは作業ツリー直下から見て **.artifacts/enemy-stats-codex-20270102.bundle**（前提 377a39fa、ブランチ enemy-stats-codex-20270102）。棚卸し 6e6ea62d、変換 11b5c782、能力値 0489f010、最後に本報告。指示書と追補は含めていない。統合・push・4173更新・公開版更新は行っていない。

- 本体は src/Core/Data/Cards/ の敵39枚とウィスプ4枚、src/Core/Data/Enemies/ の81体（ホブゴブリンは奥義だけ）。プレイヤー側、src/Core/Run/Cpu/、戦闘AUTOには変更なし。
- 現行表の更新は docs/current-enemy-card-ai-spec.md と docs/current-kyoshoku-spec.md。Coreの変更テストは EnemySkillTests、BattlePartyScalingTests、EnemyCardPlannerTests、SummonBattleTests、SummonCardTests、SummonRewardTests。Serverは SummonCardApiTests、BattleStateDtoMapperTests。後者は多段予告のテスト1か所。並行作業で同じファイルを扱う場合はこの範囲を照合する。
