# 2026-12-30　敵・召喚・二重対象と第1層の計測結果

[依頼原文](2026-12-30-codex-engine-batch-instruction.md)に従い、1〜5の順で実施した。**敵・味方化サモンの単体・ランダム攻撃は残り0件**。育成後のボス戦は49/72勝、通しは52/72突破。育成後55〜85%に収まったのは9組中4組で、セラ3組が下、シオン2組が上に残る。

## 受け渡し

- 基点 `dc13c97d112b91b8987ed73bb52f39df2fa4c623`、作業先 `tmp/engine-20261230`、bundle の参照は `refs/heads/engine-codex-20261230` だけ。項目5までの先頭は `64af976cc06395a17baaab2d4618ef7202fb6145`。その次のコミットで指示書と本報告を一緒に収録する。
- **bundle 先頭の確定値**は作成・検証後、`tmp/engine-bundle-20261230/2026-12-30-codex-engine-batch-result.md` の冒頭に記録する。コミット内の本文にそのコミット自身のハッシュを入れると値が変わるため、同梱版では `git bundle list-heads engine-20261230.bundle refs/heads/engine-codex-20261230` の値を参照する。
- この作業ツリー用の Git 管理領域で `index.lock` と `HEAD.lock` の作成が拒否され、通常のステージと参照更新ができなかった。権限の自動承認も `approval request failed`。この作業フォルダー内の `.artifacts/engine/repo` で基点を共有し、同名ブランチに項目ごとにコミットした。作業ファイルは同じ場所にあり、別ツリーのファイルは変更していない。通常の Git からは基点のまま作業差分が見える。受け渡す履歴は bundle を正とする。
- 他ツリーへの統合、push、既存サーバーへの接続・停止、4173・公開版更新は行っていない。

|順|コミット|変更の中心|
|---|---|---|
|1|`e0373e42`|全体攻撃と対象別の予告、全数検査|
|2|`3cf271e2`|戦技・奥義、新状態2種、解除、AUTO、アイコンと用語|
|3|`9f68ee10`|二重対象と未選択時の解決、全クラスの札、査定|
|4|`68c42ac3`|セラ2札と結願門、測定コード、数値資料とテスト|
|5|`64af976c`|第2層と第1層別パターンの設計案|

## 1　全体攻撃の全数監査

対象は敵59体（森の祠25、旧26、第2・3層各4）、同じ59体の味方化、独立召喚1体。敵カード99種とウィスプ4種の有効版を通常・強化とも検査した。登場時専用札も含む。単体 / ランダム / 全体の順にカード効果は 26 / 3 / 59 → 0 / 0 / 88、敵の技は 9 / 0 / 26 → 0 / 0 / 36。単体・ランダムの例外はゼロ。攪乱による解決時のランダム化は既存仕様。毒など単体の弱体は攻撃に数えない。

各行はデッキと登場時の札IDを重複除外し、通常・強化の明記分と技を足した攻撃効果数。共通札は使用者ごとに数える。新全体には項目2の技変更も含む。味方化では戦技・奥義を引き継がず、デッキと登場時の札を引き継ぐ。攻撃は味方化後も全体で、防御・支援も使える。個体ごとの全数検査は EnemySkillTests に固定した。

|層|名前|ID|旧単|旧乱|旧全|新全|
|---|---|---|---|---|---|---|
|祠|団栗の拍子取り|acorn_drummer|0|0|3|3|
|2層|機兵隊長|act2_boss|0|0|10|10|
|2層|剛拳|act2_brute|1|0|2|2|
|2層|重装機兵|act2_elite|1|0|2|3|
|2層|鋼兵|act2_grunt|0|0|3|3|
|3層|終焉の王|act3_boss|0|0|15|15|
|3層|闇鎧騎士|act3_brute|0|0|2|2|
|3層|深淵の執行者|act3_elite|0|0|3|3|
|3層|闇兵|act3_grunt|0|0|4|4|
|祠|紫晶の噛み鍬|amethyst_stag|0|0|3|3|
|旧|バンディット|bandit|0|0|2|2|
|旧|ビッグ・スライム|big_slime|0|0|3|3|
|旧|ブルー・オーク|blue_orc|0|0|1|1|
|祠|返り棘の踊り子|briar_dancer|0|0|2|2|
|旧|ケーブ・バット A|cave_bat_a|0|0|3|3|
|旧|ケーブ・バット B|cave_bat_b|0|0|2|2|
|旧|ダーク・カルティスト|dark_cultist|0|0|3|3|
|祠|日輪の盾狐|day_fox|1|0|1|2|
|祠|露ふくれ茸蛙|dew_toad|1|0|1|2|
|旧|ダイア・ウルフ|dire_wolf|0|0|1|1|
|旧|ゴブリン A|goblin_a|0|0|3|3|
|旧|ゴブリン B|goblin_b|0|0|2|2|
|旧|ゴブリン C|goblin_c|0|0|3|3|
|旧|ガーディアン・ゴーレム|guardian_golem|2|0|4|6|
|祠|弦角の白面鹿|harp_hart|3|0|2|5|
|旧|ホブゴブリン|hobgoblin|0|0|4|5|
|祠|積読の墨担ぎ|ink_porter|2|0|1|3|
|旧|アイアン・ゴーレム A|iron_golem_a|0|0|3|4|
|旧|アイアン・ゴーレム B|iron_golem_b|0|0|2|2|
|旧|アイアン・ゴーレム C|iron_golem_c|0|0|3|4|
|旧|ジョウ・ワーム|jaw_worm|0|0|2|2|
|祠|折鍵の巡礼|key_pilgrim|1|0|2|3|
|祠|熾窯の猪|kiln_boar|2|0|1|2|
|祠|福汲み茶釜狸|ladle_tanuki|0|0|3|3|
|祠|送り灯の空鯉|lantern_carp|0|0|2|2|
|祠|忘名妃シルハ|lost_registrar|3|0|2|5|
|旧|レッド・ラウス|louse_red|0|0|3|3|
|祠|願挽きの臼亀|mill_tortoise|0|0|2|2|
|祠|月種抱きの山鼠|moon_dormouse|2|0|1|3|
|旧|マッシュルーム A|mushroom_a|0|0|2|2|
|旧|マッシュルーム B|mushroom_b|0|0|2|2|
|祠|月旗の刃狼|night_wolf|3|0|3|6|
|旧|オーガ|ogre|0|0|2|2|
|祠|白蘭の刈り手|orchid_reaper|2|0|1|3|
|祠|三針カワセミ|pin_kingfisher|3|0|2|5|
|旧|レッド・オーク|red_orc|0|0|1|1|
|祠|結願門アラネ|root_gate|1|0|5|6|
|祠|年輪の水遣り爺|sap_gardener|0|0|2|2|
|旧|シックスゴースト|six_ghost|0|0|19|19|
|旧|眠れる竜|sleeping_dragon|0|0|6|6|
|旧|アシッド・スライム|slime_acid_s|0|0|2|2|
|旧|キング・スライム|slime_king|0|0|3|3|
|旧|スパイク・スライム|slime_spike_s|0|0|2|2|
|祠|鏡割りの青鷺|split_heron|1|0|1|2|
|祠|縁切りの関銭盗|tithe_hook|0|0|2|2|
|祠|逆風の風車雛|vane_chick|0|3|3|6|
|祠|刻み鈴の野兎|votive_hare|1|0|0|1|
|祠|三誓の輪獅子|vow_lion|1|0|7|8|
|祠|封蝋の文蛾|wax_moth|0|0|2|2|
|独立|ウィスプ|wisp|4|0|2|6|

単体の手薄を付けて全体攻撃する時、後列の予告まで増えていた。単体弱体を受ける席だけに補正を反映し、前列15・後列10を実ダメージと比較した。全体の各対象で防御・ジャストガード・反射を処理する。かばうは本人への一撃と、選択した相手のブロック・護衛・手薄・バリア後の残りを別に受ける。HP減少予測は解決試算を使用し、頭上の攻撃値にはかばう分を加算しない。再生・履歴・図鑑は共通の効果定義、表示名と範囲を使用する。

## 2　戦技・奥義一覧

Tはターン周期、Gは消費ゲージ。1ターン1ゲージは設計の目安。実際はカード・防御等で増えるため同時発動があり、通常カード計画後に奥義分を確保して戦技→奥義で予約する。攻撃は補正前の全体打点。自己強化と全体弱体を区別し、強敵・ボスは全員、遅い奥義に永続攻勢か大打を置いた。表にない通常34体は両方なしのまま。

|区分|敵|戦技 旧→新|新効果|奥義 旧→新|新効果|
|---|---|---|---|---|---|
|2層・ボス|機兵隊長|装甲展開 G4→G3|バリア1・弱体無効2|斉射命令 T6→T5|全体10×3|
|2層・通常|剛拳|踏み込み T4→T2|手薄1|—|—|
|2層・強敵|重装機兵|装甲固定 T4→G3|弱体無効2|破城槌 G7→T5|全体24|
|3層・ボス|終焉の王|黒曜の盾 G4→G3|弱体無効2・堅牢4|終焉の九刻 T10→T10|全体999×9|
|3層・通常|闇鎧騎士|黒鉄の守り T3→T2|バリア1|—|—|
|3層・強敵|深淵の執行者|断罪の構え G4→G3|強化封じ1|深淵の斬撃 T6→T5|全体28|
|旧・通常|ビッグ・スライム|弾む体 T3→T2|再生2|—|—|
|旧・通常|ブルー・オーク|青鋼の構え T4→T2|弱体無効2|—|—|
|祠・強敵|日輪の盾狐|日輪の守り T4→G3|弱体無効2|落日の輪 なし→T6|攻勢2|
|旧・ボス|ガーディアン・ゴーレム|石扉の構え T4→T3|各人の先頭バフ1種解除|崩山双拳 G7→G6|全体13×2|
|祠・強敵|弦角の白面鹿|弦の構え T4→G3|追撃2|響き矢 G6→T5|全体6×2|
|旧・強敵|ホブゴブリン|威嚇 なし→G3|萎縮1|大振り なし→T6|全体12|
|祠・強敵|積読の墨担ぎ|墨染め T4→G3|萎縮1|千巻の重み なし→T6|攻勢3|
|旧・強敵|アイアン・ゴーレム A|鉄拳の予備動作 なし→G3|追撃2|鉄拳落とし なし→T5|全体8|
|旧・強敵|アイアン・ゴーレム B|鋼の皮膜 なし→G3|弱体無効2|鉄芯加熱 なし→T6|攻勢2|
|旧・強敵|アイアン・ゴーレム C|鉄壁 T4→G3|堅牢3|鉄杭 なし→T6|全体8|
|祠・通常|熾窯の猪|窯火の突進 T4→T2|火傷3|—|—|
|祠・ボス|忘名妃シルハ|帳の綴じ直し T4→T3|各人の先頭バフ1種解除|名簿抹消 G8→G7|全体13・萎縮1|
|祠・強敵|月旗の刃狼|月下の一牙 G4→G3|手薄1|月食 なし→T5|全体10|
|祠・ボス|結願門アラネ|絡み根 T4→T3|強化封じ1|千願の奔流 G8→G7|全体8×2|
|祠・通常|年輪の水遣り爺|年輪の盾 T3→T2|堅牢2・再生1|—|—|
|旧・ボス|シックスゴースト|鬼火の輪 G4→G3|火傷3|六灯送り T6→T5|全体3×6|
|旧・強敵|眠れる竜|逆鱗 G4→G3|反射1|灼熱の吐息 T7→T6|全体18・火傷3|
|旧・ボス|キング・スライム|粘膜の鎧 T4→G2|堅牢3・再生2|王の大跳躍 G7→T5|全体24|
|祠・ボス|三誓の輪獅子|護りの輪 T4→T3|弱体無効2|三重の誓約 G8→G7|全体5×3|

終焉の王は10ターン目にゲージ3以上なら黒曜の盾と九刻が重なる。毎ターン1ずつ余りなく増える例なら戦技は3・6・9、奥義は10で初回の重なりはない。九刻は全体999×9を維持し、通常の防御や状態の影響を受ける。

強化封じ（赤斜線、buffLock）は新たなバフを、弱体無効（星盾、debuffWard）は新たなデバフを防ぐ。自陣終了時に1減り、後者には余韻が効く。先に付いた側が相互付与を防ぎ、弱体無効は耐性を使わない。バフ解除は弱体無効や耐性で防げない。シルハとガーディアン・ゴーレムは3ターンごとに各人の表示順で先頭のバフ1種類だけを解除。強化封じは別の敵に分けた。詳細は[状態仕様](../current-battle-status-spec.md)。

## 3　二重対象の監査

組込509札の有効版を通常・強化・入れ子まで走査。両側を明示していた4枚に、敵効果と同じ札にある単体支援36枚（防御35、回復1）を加えた。15枚の保留分をすべて含む。単は選択、全は生存者全員。通常と強化は同じ対象。盾撃の捨札は使用者の手札操作。旧版46件は保存用に維持。

|番号|札|ID|敵|味方|判定|
|---|---|---|---|---|---|
|E3DCS02|夜の帳|enhancer_basic_night_veil|単弱体|単ブロック|自身→味方単体|
|E2PEA01|明けの明星|enhancer_ceres_morning_star|全攻撃|全回復|既存|
|E3KCS01|月の耳飾り|enhancer_lilith_ext_moon_earring|単弱体|単ブロック|自身→味方単体|
|E3PCS01|眼差し|enhancer_lilith_gaze|単弱体|単ブロック|自身→味方単体|
|E1KRS03|夜想曲|enhancer_lyra_ext_nocturne|全弱体|単ブロック|自身→味方単体|
|E1KES01|夜をほどく|enhancer_lyra_ext_unravel_night|全弱体|全バフ|既存|
|GXVLA02|山砕き|guardian_baldo_legend_mountain_breaker|全攻撃・単攻撃|単回復|自身→味方単体|
|G2DCA01|刃合わせ|guardian_basic_blade_bind|単攻撃|単ブロック|自身→味方単体|
|G1DCA01|返し斬り|guardian_basic_return_cut|単攻撃|単ブロック|自身→味方単体|
|G3DCA01|肩当て|guardian_basic_shoulder_ram|単攻撃|単ブロック|自身→味方単体|
|GXWCS03|門止め|guardian_common_gate_lock|単弱体|単ブロック|自身→味方単体|
|GXWCA01|盾撃|guardian_common_shield_bash|単攻撃|単ブロック|自身→味方単体|
|GXWEA03|海割り|guardian_epic_split_sea|全攻撃|単ブロック|既存|
|GXWEA02|星の鉄床|guardian_epic_star_anvil|単攻撃|単ブロック|自身→味方単体|
|G1KEA01|雷光の剣|guardian_mireille_ext_lightning_sword|単攻撃|単ブロック|自身→味方単体|
|G1KRA01|剣の誓約|guardian_mireille_ext_sword_oath|単攻撃|単ブロック|自身→味方単体|
|G1PCA01|盾の一押し|guardian_mireille_shield_shove|単攻撃|単ブロック|自身→味方単体|
|G1PEA01|星降る城門|guardian_mireille_star_gate|単攻撃|単ブロック|自身→味方単体|
|GXWRA02|弾性|guardian_rare_elasticity|単攻撃|単ブロック|自身→味方単体|
|G2KCA01|弾む小盾|guardian_sylvie_ext_bouncing_buckler|単攻撃|単ブロック|自身→味方単体|
|G2KEA01|白銀の旋風|guardian_sylvie_ext_silver_gale|全攻撃|単ブロック|既存|
|GXVLA01|月下の返し|guardian_sylvie_legend_moon_counter|単攻撃|単ブロック|自身→味方単体|
|G2PRA01|月の水切り|guardian_sylvie_skipping_stone|単攻撃|単ブロック|自身→味方単体|
|G2PCA01|月燕返し|guardian_sylvie_swallow_turn|単攻撃|単ブロック|自身→味方単体|
|SXWEA02|双流交差|striker_epic_crosscurrent|単攻撃|単ブロック|自身→味方単体|
|SXWCS05|鎮めの一喝|striker_phase_quelling_shout|単弱体|単ブロック|自身→味方単体|
|S1PRA01|残心|striker_rare_composure|単攻撃|単ブロック|自身→味方単体|
|SXWRS02|迎え撃ち|striker_rare_meet_head_on|単攻撃|単ブロック|自身→味方単体|
|T2KES02|結晶樹|tactician_arle_ext_crystal_tree|全弱体|単ブロック|自身→味方単体|
|T2KRS01|分離|tactician_arle_ext_separation|単弱体|単ブロック|自身→味方単体|
|T2DCS03|煙に巻く|tactician_basic_smoke_trick|単弱体|単ブロック|自身→味方単体|
|TXWCS08|脚止め|tactician_common_tripwire|単弱体|単ブロック|自身→味方単体|
|TXWES03|封鎖|tactician_epic_blockade|全弱体|単ブロック|自身→味方単体|
|TXWEA03|遠雷の合図|tactician_epic_distant_thunder|全攻撃|単ブロック|自身→味方単体|
|TXWEA01|重層防衛|tactician_epic_layered_defense|単攻撃|単ブロック|自身→味方単体|
|TXWES07|天秤の逆転|tactician_epic_tip_scales|全弱体|単ブロック|自身→味方単体|
|TXWRS03|囮|tactician_rare_decoy|全弱体|単ブロック|自身→味方単体|
|TXWRA04|双方向|tactician_rare_two_way|単攻撃|単ブロック|自身→味方単体|
|T1KRS02|二重の罠|tactician_yuno_ext_double_trap|単弱体|単ブロック|自身→味方単体|
|T1KCS01|罠の糸|tactician_yuno_ext_trap_wire|単弱体|単ブロック|自身→味方単体|

- 敵・味方の選択を別々に保持。指定された側だけ更新し、味方未選択は使用者、敵未選択は最小の生存枠。通常手札で敵の未選択時に弱体が抜けていたため BeginAllyCard を通した。非攻撃は実行開始時の選択、単体攻撃はターン終了時の選択で、予約分がまとめて移る。伏策と残光はその効果列の開始時に選び直す。2段入力は追加しない。
- 自己バフ併用の監査対象は朝の一音、花の舞、宵の宝玉、蝕の宝石、魂の奔流、調べの跡、夜想曲、燃え移り、重み、星降る城門、鋼の鎖、終焉の断頭台、暁光破、天下無双、刻み上げ、緋天一閃、双龍天翔、分岐、目印、終幕の礼、空中大回転、気合い打ち。札にある本人の強化や構え、手札・調合・位相・資源の操作は自己効果のまま。星降る城門・雷光の剣・星の鉄床の打点は従来どおり使用者の盾で決まり、味方に渡した分を加算しない。
- キャラ13定義ではミレイユの鉄壁反攻が全体防御と単体攻撃を併用し、既に両方を解決。リリスの全体回復と敵への技は別契機。レリック65、層開始データ3、ポーション26、独立召喚1、敵59、サモン設定も確認。ほかに両側の単体を同時指定する定義はない。敵AIの自己防御と範囲攻撃は項目1に含め、プレイヤーの選択を参照しない。

## 4　セラの調整と森の祠の計測

### 今回の変更

[12月28日の確認計測](2026-12-28-codex-batch3-result.md)ではセラがボス初期0/24、育成14/24、結願門の育成3人計が22/24。今回は1〜3の変更後に一度で測れるよう、この記録を起点に次の値を先に入れた。組込版を使用し、このツリーに管理画面の上書きはなかった。

|対象|旧→新|据え置き|
|---|---|---|
|袈裟斬り（通常／強化）|13／16 → 15／19|コスト・枚数|
|決着斬り（通常／強化）|12／15 → 15／18|乗勢4での加算6／8、残光の規則|
|結願門アラネ|HP235 → 240（+2.1%）|他のボスのHP|

組込札の有効版の打点を変更し、既存の版番号と非アクティブな版を保持した。現行資料の旧打点も有効版に合わせ直した。仮237枚の横並びの数値調整はしていない。

### 測定条件

Release、共通の8シード（7919 + i × 104729、i = 0〜7）。本番と同じターン内探索と AUTO を使い、実時間による打ち切りだけを無効にした。各戦は40ターン終了後も未決着なら打ち切り。HP損失は最大値から終了時の残り（下限0）を引き、敗北と打ち切りも含めて平均した。戦闘ごとに全快で開始する比較1,992戦、人数別128戦、通し72ランを各1回、バックグラウンドで実行。再現手順は[開発の手引き](../current-dev-guide.md)の戦闘比較と通しランを参照。通しも RCG_WALK_RUNS=8。生の記録はローカルの .artifacts/engine/ にある shrine.jsonl、party.jsonl、walk.jsonl。リポジトリには集計表を残す。

### 第1層の通しラン

層開始レリックは先頭、強敵の少ない経路を選び、休憩はHP6割未満か強化候補なしなら回復、それ以外は末尾から強化。買い物や召喚の最適化なし。Skipは報酬札を見送り、Randomは無作為、Highestは最高レアリティ（同率先頭）。Skipでも休憩強化などは行う。到達は層への進入。通しは各人24回で打ち切りゼロ。

|キャラ|見送り|無作為|最高レア|合計|
|---|---|---|---|---|
|残光剣士セラ|3/8 (37.5%)|5/8 (62.5%)|6/8 (75.0%)|14/24 (58.3%)|
|転相拳士シオン|6/8 (75.0%)|7/8 (87.5%)|8/8 (100.0%)|21/24 (87.5%)|
|断絶鎌魔カイン|6/8 (75.0%)|5/8 (62.5%)|6/8 (75.0%)|17/24 (70.8%)|
|全体|15/24 (62.5%)|17/24 (70.8%)|20/24 (83.3%)|52/72 (72.2%)|

|キャラ|方針|層（目標%）|到達%|突破%|終了時平均枚数|敗北・打切（件数）|
|---|---|---:|---:|---:|---:|---|
|残光剣士セラ|Skip|1（70）|100.0|37.5|10.0|enc_b_gate×3、enc_b_registry×1、enc_e_quill×1|
|残光剣士セラ|Random|1（70）|100.0|62.5|18.8|enc_b_registry×1、enc_s_wind×1、enc_b_gate×1|
|残光剣士セラ|Highest|1（70）|100.0|75.0|19.4|enc_b_gate×1、enc_b_oaths×1|
|断絶鎌魔カイン|Skip|1（70）|100.0|75.0|10.0|enc_b_registry×1、enc_e_quill×1|
|断絶鎌魔カイン|Random|1（70）|100.0|62.5|19.2|enc_b_registry×1、enc_b_gate×2|
|断絶鎌魔カイン|Highest|1（70）|100.0|75.0|19.4|enc_b_gate×2|
|転相拳士シオン|Skip|1（70）|100.0|75.0|10.0|enc_b_registry×1、enc_b_gate×1|
|転相拳士シオン|Random|1（70）|100.0|87.5|19.5|enc_b_oaths×1|
|転相拳士シオン|Highest|1（70）|100.0|100.0|19.6||

### ボス別の初期・育成比較

単独全快で各ボスと個別に対戦。育成は別の乱数列で弱2・中2・強敵1の報酬から最高レアを1枚ずつ追加し、新しい順に強化可能な2枚を強化。道中の被害や追加レリックを持ち込まない。ここでの勝率と上の通し突破率は条件が異なる。

|キャラ|ボス|初期勝率|育成勝率|育成の平均損失HP|育成の平均ターン|育成55〜85%|
|---|---|---|---|---|---|---|
|残光剣士セラ|三誓の輪獅子|2/8 (25.0%)|4/8 (50.0%)|56.9|5.6|下回る|
|残光剣士セラ|忘名妃シルハ|0/8 (0.0%)|4/8 (50.0%)|63.8|6.5|下回る|
|残光剣士セラ|結願門アラネ|0/8 (0.0%)|4/8 (50.0%)|56.8|6.4|下回る|
|残光剣士セラ|3体計|2/24 (8.3%)|12/24 (50.0%)|59.1|6.2|下回る|
|転相拳士シオン|三誓の輪獅子|8/8 (100.0%)|8/8 (100.0%)|52.9|6.0|上回る|
|転相拳士シオン|忘名妃シルハ|3/8 (37.5%)|5/8 (62.5%)|65.9|8.5|範囲内|
|転相拳士シオン|結願門アラネ|6/8 (75.0%)|8/8 (100.0%)|42.1|6.0|上回る|
|転相拳士シオン|3体計|17/24 (70.8%)|21/24 (87.5%)|53.6|6.8|上回る|
|断絶鎌魔カイン|三誓の輪獅子|0/8 (0.0%)|5/8 (62.5%)|61.0|4.6|範囲内|
|断絶鎌魔カイン|忘名妃シルハ|1/8 (12.5%)|5/8 (62.5%)|53.5|5.8|範囲内|
|断絶鎌魔カイン|結願門アラネ|4/8 (50.0%)|6/8 (75.0%)|53.5|5.8|範囲内|
|断絶鎌魔カイン|3体計|5/24 (20.8%)|16/24 (66.7%)|56.0|5.4|範囲内|
|3人計|三誓の輪獅子|10/24 (41.7%)|17/24 (70.8%)|56.9|5.4|範囲内|
|3人計|忘名妃シルハ|4/24 (16.7%)|14/24 (58.3%)|61.0|6.9|範囲内|
|3人計|結願門アラネ|10/24 (41.7%)|18/24 (75.0%)|50.8|6.0|範囲内|
|3人計|3体計|24/72 (33.3%)|49/72 (68.1%)|56.3|6.1|範囲内|

育成後は9組中4組が目安の範囲内。セラは全ボス4/8、シオンは獅子と門で8/8。1勝で12.5ポイント動く。ボスごとの3人合計は範囲内でも、個々の組には差が残った。セラは前回の初期0→2勝、育成14→12勝、門は育成22→18勝。敵の行動も同時に変わったため、カード・HP変更単独の効果は分離できない。再測定や結果を見た後の追加調整はしていない。

### セラのAUTOの切り分け

|デッキ|結果|件数|平均ターン|平均終撃数|平均奥義数|平均残光再実行枚数|終撃ゼロ|再実行ゼロ|
|---|---|---|---|---|---|---|---|---|
|初期|勝|2|5.0|3.0|2.0|7.5|0|0|
|初期|敗|22|5.9|2.4|2.2|5.0|0|0|
|育成|勝|12|6.0|1.9|2.0|5.0|0|0|
|育成|敗|12|6.3|2.8|1.8|4.5|0|1|

育成時の敗戦でも12戦すべてで終撃、11戦で残光の再実行があった。固定手札で乗勢4から終撃と残光を含む86以上の打点を出せることもテストした。一方、終撃回数は負けた試合の方が多く、回数だけで手順の良否は判定できない。手動対照は未実施。次は同じ初手で防御との配分、奥義を使う順番、終撃前の打点を手動と比べたい。

### 通常12人の初期デッキ

20編成 × 各8戦。分布は各ターン帯で終了した件数で、21〜40には40ターン打ち切りも含む。右端にその内数を示す。

|キャラ|勝数・率|弱 /40|中 /72|強敵 /24|ボス /24|平均損失HP|平均損失率|平均ターン|1〜3|4〜6|7〜10|11〜20|21〜40|打ち切り|
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
|残光剣士セラ|138/160 (86.3%)|40|72|24|2|16.1|23.0%|3.4|102|50|8|0|0|0|
|転相拳士シオン|153/160 (95.6%)|40|72|24|17|19.1|23.8%|3.8|102|39|18|1|0|0|
|断絶鎌魔カイン|141/160 (88.1%)|40|72|24|5|15.7|23.8%|3.3|104|52|4|0|0|0|
|不屈闘体バルド|160/160 (100.0%)|40|72|24|24|9.0|6.9%|5.3|30|91|35|4|0|0|
|軽業傭兵シルヴィ|160/160 (100.0%)|40|72|24|24|3.2|2.9%|5.9|21|99|24|16|0|0|
|作戦参謀ユノ|134/160 (83.8%)|40|72|19|3|15.8|25.5%|8.0|25|64|48|13|10|4|
|鉄衛騎士ミレイユ|149/160 (93.1%)|40|72|22|15|16.9|16.9%|9.5|1|74|37|31|17|0|
|連環道化テオ|136/160 (85.0%)|40|72|24|0|15.4|24.0%|4.6|63|69|25|3|0|0|
|錬成術師アルル|159/160 (99.4%)|40|72|24|23|5.6|9.3%|4.1|69|71|20|0|0|0|
|調律師リラ|141/160 (88.1%)|40|72|24|5|9.4|17.4%|4.9|62|70|18|9|1|0|
|癒光聖女セレス|138/160 (86.3%)|40|72|16|10|8.8|15.7%|10.5|0|54|60|22|24|0|
|吸魂妖魔リリス|138/160 (86.3%)|40|72|24|2|9.9|17.0%|6.9|9|94|35|21|1|0|
|12人計（区分母数は12倍）|1747/1920 (91.0%)|480|864|273|130|12.1|17.2%|5.9|588|827|332|120|53|4|

優先順ではバルド・シルヴィが全勝で平均損失9.0・3.2 HP。ユノの打ち切り4件はいずれも積読の墨担ぎ（enc_e_quill、種7919・426835・531564・741022）。ミレイユは149勝だが平均9.5ターン。今回は比較までとし、耐久力や火力は変更していない。

### 人数補正の比較

セラ、シオン、カイン、ミレイユの順で種ごとに先頭を交代し、必要人数を順に取った。全員初期デッキで各席をAUTO操作。各欄は勝数／8戦、1人平均損失HP、平均ターン。打ち切りは0件。

|敵|1人 100%|2人 120%|3人 135%|4人 150%|
|---|---|---|---|---|
|三針カワセミ|8/8 ・ 2.3 ・ 2.5|8/8 ・ 1.3 ・ 2.4|8/8 ・ 1.8 ・ 2.4|8/8 ・ 3.0 ・ 2.5|
|折鍵の巡礼・逆風の風車雛|8/8 ・ 8.3 ・ 5.3|8/8 ・ 7.9 ・ 3.9|8/8 ・ 10.3 ・ 3.6|8/8 ・ 6.7 ・ 3.4|
|弦角の白面鹿|8/8 ・ 16.3 ・ 4.9|8/8 ・ 19.1 ・ 4.8|8/8 ・ 21.0 ・ 4.5|8/8 ・ 21.6 ・ 4.3|
|三誓の輪獅子|3/8 ・ 72.1 ・ 7.6|0/8 ・ 79.0 ・ 6.4|0/8 ・ 79.0 ・ 7.4|0/8 ・ 79.0 ・ 7.8|

白面鹿は全勝だが1人平均損失が16.3→21.6 HPに増え、輪獅子は2〜4人で全敗。人数が増えるほど一律に楽になる傾向は見えない。編成差があり、育成後の多人数戦は未計測。現行値を維持し、次回は育成後も含めて100／110／120／130%と比較する案を推す。

## 5　第2層と第1層別パターン

[潮の天文台・風待ちの市の設計案](../proposed-act2-and-act1-alternate-20261230.md)に、各22体（計44体）の名前、役割、何を問うか、味方化後の役割、比較項目を記載。採用後は第2層を新規IDで揃え、仮4体を含む旧6編成を通常抽選から外す。既存キュー・セーブ・図鑑・履歴の参照を残す。今回は提案のみで、抽選変更、仮敵の削除、新規敵の実装や作画は行っていない。

## 暫定判断

1. 全体化の対象は攻撃効果。単体の弱体、自己強化、状態による対象の乱れはそれぞれ本来の規則を維持した。人数補正は現状維持。次回の対照値だけを項目4に示した。
2. 1ゲージを1ターン相当と見て遅い側を奥義に統一。強敵11体・ボス8体には大打か永続攻勢を採用した。通常敵は技を持つ6体だけ2ターン周期、長期戦用の奥義なし。終焉の王だけは10ターンを維持した。
3. 強化封じは原則1、敵の自己付与の弱体無効は自陣終了で減るため2。既存の状態は消さない。弱体無効はバフ解除・簒奪の対象、強化封じはデバフなのでバフ解除対象外。解除は生存する各人につき表示順の先頭1種を全量とし、ブロック・位相・負の補正・執行由来の攻勢分を除外した。執行自体の解除では派生分も外す。同じボスに解除と封じを重ねなかった。AUTOでは本人に強化封じ1段−5点、弱体無効1段+4点。記号は上矢印に斜線と星の盾を採用し、原本と配信用を追加した。
4. 二重対象は直接渡せる防御・回復を含め、本人の強化・手札操作・消費資源は保持した。未選択時の味方は自分、敵は生存する最前の枠。即時効果はその時点で確定し、予約した単体攻撃だけが敵の選び直しに追随する。
5. 計測は既存の共通8シードを使用。12月28日の記録から小幅な補正を決め、戦技変更と合わせた状態を1回だけ測った。セラの残光規則、他11人の固有バランス、仮札の一括査定変更は見送った。第2層・第1層別案はそれぞれ20〜25体を満たす22体とした。

## 確認と修正

- カードの管理番号は `node tools/card-codes.mjs --check` で確認。追加・削除・改名・分類変更なし。`node tools/card-value-audit.mjs` の出力をUTF-8で更新した。組込データのカタログ、報酬、戦闘、サモン、Serverの取得経路を対象にした。
- 作業中は対象を絞って実行。単体弱体の予告と通常手札の未選択時の解決を修正し、予告など30件、新状態・敵技など66件と57件（CPUのコンテンツ検査を含む）、二重対象など73件、取得・報酬などCore 212件とServer 61件、Client表示171件が各回の最終確認で成功した。重複を含む。
- 段階末の全件は .NET と Vitest を各1回。失敗した範囲だけを再実行した。全件を再実行した結果としては扱わない。

|確認|全件実行時|原因と再確認|
|---|---|---|
|Core|3,623成功・2失敗|セラ旧打点の期待値と、通常版2枚が同打点になった捨札回収テストを修正。強化版19で最大打点の選択を検査し、残光込みの期待値も86に更新。対象73/73成功|
|Server|801成功・16失敗・2スキップ|一時ファイル権限とWindowsイベントログの制約。作業内の一時フォルダーとイベントログ無効の環境変数で DevCardWriterTests・BattleFinalizeFailureTests 16/16、FeedbackApiTests 13/13成功。既存スキップは NonBattleMoveTests の Event と Treasure の報酬2件|
|Vitest|284ファイル成功、1ファイル初期化失敗。3,786件成功・5件スキップ|Viteのネットワークドライブ確認用 net use が spawn EPERM。ローカル限定の補助で同じ拒否エラーをViteの失敗コールバックに渡し、標準のパス解決で skinBundles.test.ts 7/7成功。製品設定と依存パッケージは変更なし|
|型・静的検査|`npx tsc -b` と `npm run lint` とも終了0|Client|
|Playwright|起動前に spawn EPERM|5124・5183指定で guardian-trial、ui-v2-roster、run-walk を試行。権限の自動承認も approval request failed。専用サーバーは起動せず、残存プロセスなし|

.NET 全件は `dotnet test -m:1 -p:BuildInParallel=false -p:NuGetAudit=false --artifacts-path .artifacts/engine/full`、Clientは `npx vitest run --configLoader native --pool threads --maxWorkers 4`。記録は .artifacts/engine/ の full.log、t4.log、srvRetry.log、feedbackRetry.log、vitest.log、skin.log、e2e.log 等。統合作業がないため統合時のE2E core・CIは実行していない。

## マスター実画面確認項目

- [ ] 2人以上で単体の手薄と全体攻撃を受け、頭上予告・各席のHP減少予測と結果を見比べる。かばう時は本人分と引受分を分け、味方側のブロック、ジャストガード、反射も見る。
- [ ] 同じ敵を味方化し、複数の敵に全体攻撃が届くことを確認。AUTO・履歴・再生・図鑑の対象文言も見る。
- [ ] 輪獅子の星盾、門の強化封じ、シルハの3ターン解除を確認。残りターン・無効にされた効果・解除対象が読み取れるか、終焉の王は10ターン目の同時発動と9連撃が読めるかを見る。
- [ ] 敵2体と味方2人で返し斬り・盾撃・山砕きなどを使い、付与直後に両側を切り替える。既に配ったブロックや回復が移らず、予約攻撃だけが次の敵へ移ることを確認する。
- [ ] セラの終撃前の手順、育成後の門、複数人の輪獅子、ユノ対墨担ぎを確認。バルド・シルヴィの安定性とミレイユの所要ターンも比較する。

## 未完了・引き継ぎ

- 育成後の全9組を目安内に収めるには至っていない。セラの操作差、人数補正の別案、ユノの長期戦の再計測は次の判断対象。今回の測定回数を守り、未測定の追い調整はしていない。
- 実ブラウザーの確認と、登録済み作業ツリーの Git 参照・インデックスへの反映は権限の制約で未完了。通常の `git status` は差分あり。納品履歴についてはこのフォルダーで `git --git-dir=.artifacts/engine/repo --work-tree=. status --short` で確認できる。
- 第2層の差し替えと第1層別案の実装は採否決定後。公開・統合や敵アニメーションは今回の範囲外。

## 変更ファイル一覧（基点から142件）

実装・仕様・設計・テストの140件と指示書・報告書の2件。ログや管理画面のローカルデータ、依存パッケージを含まない。

```text
art/source/icons/status/buff_lock.png
art/source/icons/status/debuff_ward.png
docs/agent-log/2026-12-30-codex-engine-batch-instruction.md
docs/agent-log/2026-12-30-codex-engine-batch-result.md
docs/card-value-audit.md
docs/current-battle-status-spec.md
docs/current-card-value-baseline.md
docs/current-characters-and-class-cards.md
docs/current-content-workbench-spec.md
docs/current-cpu-card-play-policy.md
docs/current-dev-guide.md
docs/current-enemy-card-ai-spec.md
docs/current-participant-cpu-replay-spec.md
docs/current-party-run-foundation-spec.md
docs/proposed-act2-and-act1-alternate-20261230.md
src/Client/public/assets/icons/status/buff_lock.png
src/Client/public/assets/icons/status/debuff_ward.png
src/Client/src/cardValue/cardValue.ts
src/Client/src/components/CardDesc.test.tsx
src/Client/src/components/CardDesc.tsx
src/Client/src/screens/battleScreen/battleAudioCues.ts
src/Client/src/screens/battleScreen/dtoAdapter.test.ts
src/Client/src/screens/battleScreen/dtoAdapter.ts
src/Client/src/screens/dev/DevSpecTypes.ts
src/Client/src/screens/dev/EffectEditor.tsx
src/Client/src/screens/dev/StructuredJsonEditor.tsx
src/Core/Battle/Engine/BattleEngine.PlayCard.cs
src/Core/Battle/Engine/CardTargetRules.cs
src/Core/Battle/Engine/Cpu/CpuCardWorth.cs
src/Core/Battle/Engine/EffectApplier.cs
src/Core/Battle/Engine/EnemyCardPlanner.cs
src/Core/Battle/Engine/PositiveBuffApplicationRules.cs
src/Core/Battle/Engine/SkillEffectRules.cs
src/Core/Battle/Engine/TurnStartProcessor.cs
src/Core/Battle/Projection/CombatIntentProjector.cs
src/Core/Battle/Projection/IntentTarget.cs
src/Core/Battle/Statuses/BattleStatusIds.cs
src/Core/Battle/Statuses/BattleStatusTextCatalog.cs
src/Core/Battle/Statuses/StatusDefinition.cs
src/Core/Cards/CardTextFormatter.cs
src/Core/Data/Cards/enemy_day_fox_rim.json
src/Core/Data/Cards/enemy_dew_toad_bubble.json
src/Core/Data/Cards/enemy_harp_hart_note.json
src/Core/Data/Cards/enemy_ink_porter_quill.json
src/Core/Data/Cards/enemy_key_pilgrim_lock.json
src/Core/Data/Cards/enemy_kiln_boar_cinder.json
src/Core/Data/Cards/enemy_lost_registrar_ledger.json
src/Core/Data/Cards/enemy_lost_registrar_seal.json
src/Core/Data/Cards/enemy_moon_dormouse_startle.json
src/Core/Data/Cards/enemy_night_wolf_fang.json
src/Core/Data/Cards/enemy_orchid_reaper_reap.json
src/Core/Data/Cards/enemy_pin_kingfisher_needles.json
src/Core/Data/Cards/enemy_root_gate_knock.json
src/Core/Data/Cards/enemy_split_heron_cleave.json
src/Core/Data/Cards/enemy_vane_chick_gust.json
src/Core/Data/Cards/enemy_votive_hare_beat.json
src/Core/Data/Cards/enemy_vow_lion_judge.json
src/Core/Data/Cards/enhancer_basic_night_veil.json
src/Core/Data/Cards/enhancer_lilith_ext_moon_earring.json
src/Core/Data/Cards/enhancer_lilith_gaze.json
src/Core/Data/Cards/enhancer_lyra_ext_nocturne.json
src/Core/Data/Cards/guardian_baldo_legend_mountain_breaker.json
src/Core/Data/Cards/guardian_basic_blade_bind.json
src/Core/Data/Cards/guardian_basic_return_cut.json
src/Core/Data/Cards/guardian_basic_shoulder_ram.json
src/Core/Data/Cards/guardian_common_gate_lock.json
src/Core/Data/Cards/guardian_common_shield_bash.json
src/Core/Data/Cards/guardian_epic_star_anvil.json
src/Core/Data/Cards/guardian_mireille_ext_lightning_sword.json
src/Core/Data/Cards/guardian_mireille_ext_sword_oath.json
src/Core/Data/Cards/guardian_mireille_shield_shove.json
src/Core/Data/Cards/guardian_mireille_star_gate.json
src/Core/Data/Cards/guardian_rare_elasticity.json
src/Core/Data/Cards/guardian_sylvie_ext_bouncing_buckler.json
src/Core/Data/Cards/guardian_sylvie_legend_moon_counter.json
src/Core/Data/Cards/guardian_sylvie_skipping_stone.json
src/Core/Data/Cards/guardian_sylvie_swallow_turn.json
src/Core/Data/Cards/striker_basic_finishing_slash.json
src/Core/Data/Cards/striker_basic_kesa_slash.json
src/Core/Data/Cards/striker_epic_crosscurrent.json
src/Core/Data/Cards/striker_phase_quelling_shout.json
src/Core/Data/Cards/striker_rare_composure.json
src/Core/Data/Cards/striker_rare_meet_head_on.json
src/Core/Data/Cards/tactician_arle_ext_crystal_tree.json
src/Core/Data/Cards/tactician_arle_ext_separation.json
src/Core/Data/Cards/tactician_basic_smoke_trick.json
src/Core/Data/Cards/tactician_common_tripwire.json
src/Core/Data/Cards/tactician_epic_blockade.json
src/Core/Data/Cards/tactician_epic_distant_thunder.json
src/Core/Data/Cards/tactician_epic_layered_defense.json
src/Core/Data/Cards/tactician_epic_tip_scales.json
src/Core/Data/Cards/tactician_rare_decoy.json
src/Core/Data/Cards/tactician_rare_two_way.json
src/Core/Data/Cards/tactician_yuno_ext_double_trap.json
src/Core/Data/Cards/tactician_yuno_ext_trap_wire.json
src/Core/Data/Cards/wisp_spark.json
src/Core/Data/Cards/wisp_will_o_wisp.json
src/Core/Data/ContentAuthoringCatalog.cs
src/Core/Data/EmbeddedDataCatalogValidator.cs
src/Core/Data/Enemies/act2_boss.json
src/Core/Data/Enemies/act2_brute.json
src/Core/Data/Enemies/act2_elite.json
src/Core/Data/Enemies/act3_boss.json
src/Core/Data/Enemies/act3_brute.json
src/Core/Data/Enemies/act3_elite.json
src/Core/Data/Enemies/big_slime.json
src/Core/Data/Enemies/blue_orc.json
src/Core/Data/Enemies/day_fox.json
src/Core/Data/Enemies/dew_toad.json
src/Core/Data/Enemies/guardian_golem.json
src/Core/Data/Enemies/harp_hart.json
src/Core/Data/Enemies/hobgoblin.json
src/Core/Data/Enemies/ink_porter.json
src/Core/Data/Enemies/iron_golem_a.json
src/Core/Data/Enemies/iron_golem_b.json
src/Core/Data/Enemies/iron_golem_c.json
src/Core/Data/Enemies/key_pilgrim.json
src/Core/Data/Enemies/kiln_boar.json
src/Core/Data/Enemies/lost_registrar.json
src/Core/Data/Enemies/night_wolf.json
src/Core/Data/Enemies/orchid_reaper.json
src/Core/Data/Enemies/pin_kingfisher.json
src/Core/Data/Enemies/root_gate.json
src/Core/Data/Enemies/sap_gardener.json
src/Core/Data/Enemies/six_ghost.json
src/Core/Data/Enemies/sleeping_dragon.json
src/Core/Data/Enemies/slime_king.json
src/Core/Data/Enemies/vane_chick.json
src/Core/Data/Enemies/votive_hare.json
src/Core/Data/Enemies/vow_lion.json
tests/Core.Tests/Battle/Definitions/Loaders/EnemySkillTests.cs
tests/Core.Tests/Battle/Engine/CardTargetUnityTests.cs
tests/Core.Tests/Battle/Engine/Cpu/CpuTurnSearchGimmickTests.cs
tests/Core.Tests/Battle/Engine/ShrineSimulation.cs
tests/Core.Tests/Battle/Engine/StatusImmunityTests.cs
tests/Core.Tests/Battle/Engine/StrikerBattleSimulationTests.cs
tests/Core.Tests/Battle/Engine/StrikerPoolCardTests.cs
tests/Core.Tests/Battle/Projection/TargetDamagePreviewTests.cs
tests/Core.Tests/Battle/Statuses/StatusDefinitionTests.cs
tests/Core.Tests/Data/ExpandedRewardCardCatalogTests.cs
tests/Core.Tests/Data/FinisherCardPowerTests.cs
tests/Server.Tests/Services/RunBaselineTests.cs
```
