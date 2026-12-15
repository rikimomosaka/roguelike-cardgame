# カードプール別の描写監査と再制作　2026年12月15日

[指示書](2026-12-15-codex-card-pool-audit-instruction.md)と[ユニバーサル絵の追補](2026-12-15-codex-character-card-art-addendum.md)に基づく試作。日本時間12時12分ごろに着手。所要約18分。採用・組み込みは保留。対象は現行の233定義、配布中の固定絵133点、直近3回の試作127点。絵違いを含むPNGの点数とカードIDの件数を区別した。

## 結論

**現行の表示で要対応と判定したのは31 ID。今回の新作24点と前回までの試作7点で補える。** さらに、境界事例6点にも人物・固有意匠を除いた比較案を作った。生成原本は計30点。比較案は31件の外数。

| 判定 | 件数 | 内訳と対応 |
|---|---:|---|
| 初期デッキ用の本人絵がない | 9 | ミレイユ・ユノ・リラ各3。今回新規。 |
| 固有枠の本人絵がない | 12 | 同3人各3を新規。セラは「残心」「型写し」を差し替え、「攻めの呼吸」に前回案を使う。 |
| 共有にプレイアブル本人の姿がある | 0 | 現行21点に本人は確認できない。前回試作の2点に人物の影があり、比較案を制作。 |
| クラス汎用で特定キャラの意匠が強い | 4 | 「流転の構え」「研ぎ澄まし」「返し刃」「残光の舞」。意匠の組み合わせからの判断。 |
| つかさ使用時の専用差分が未登録 | 6 | 通常の共通絵は適合。つかさの初期デッキ表示に限って不足し、前回の6点で補える。 |
| **合計** | **31** | **本体の描写・原画不足25件と、つかさ用差分の未登録6件。** |

全233 IDを排他的に数えると、適合93、上記の要対応31、現行の境界4、クラス汎用の絵が未収録27、描写ルールの対象外78（敵64、召喚1、ユニット行動4、カース9）。境界4件と、現行絵は適合するが前回試作に影がある共有2件が比較案の6件。前回の「研ぎ澄まし」も要注意だが、現行の要対応4件の中に含めて一度だけ数えた。

## スマートフォン確認用PNG

| 略記 | シート | 掲載内容 |
|---|---|---|
| ミ | [鉄衛騎士ミレイユ](2026-12-15-card-pool-audit/mireille.png) | 初期3・固有3 |
| ユ | [作戦参謀ユノ](2026-12-15-card-pool-audit/yuno.png) | 初期3・固有3 |
| リ | [調律師リラ](2026-12-15-card-pool-audit/lyra.png) | 初期3・固有3 |
| ス | [ストライカー](2026-12-15-card-pool-audit/striker.png) | セラ固有3（1番は前回案）、共有の比較2、汎用の修正4・比較4 |
| 前回 | [歌言つかさ](2026-12-15-starter-card-art/tsukasa-starter-deck.png) | 既作の初期デッキ8種。専用差分6種と基本攻防2種。 |

**4枚とも静的再構成。ゲーム実画面での確認はしていない。** 左に現行の枠・種別プレート・紋章・コスト台座・宝石・名称・コスト・効果文を重ねた初期状態、右に単体の5倍と原寸を載せた。未強化の効果文は既存カタログ出力 `tmp/treward-cards.json` と[用語表示](../../src/Client/src/components/CardDesc.tsx)に基づく。実画面の字幅・行送り・光沢・マスク境界・動的なバッジ等に差が生じ得る。ゲーム内での動作、動画や戦闘中の変化は確認範囲外。

## 分類の根拠

1. [カード定義](../../src/Core/Data/Cards/)の全JSONから `poolKinds`、`poolClass`、`eligibleCharacterIds`、管理番号 `code` を取得。名称は現行定義を優先し、新作30点の種別・レアリティ・コストは activeVersion の spec と照合した。[管理番号順一覧](../current-card-pool-list.md)と全233組のID・番号が一致。古いカタログに残る「烈紅閃」は現行名「残光閃」で記録した。
2. [全7人のキャラクター定義](../../src/Core/Data/Characters/)の deck を集計した。同じIDの複数枚は1種として判定した。管理番号の `D` はクラス別24種と全員共通の `UXD` 2種。つかさの残り6種は実デッキにある `UXW` で、通常のユニバーサル報酬でもある。初期デッキとの重なりを併記し、主分類ではユニバーサルに一度だけ載せた。
3. [管理番号仕様 §1–3](../current-card-code-spec.md)・[CardCode](../../src/Core/Data/CardCode.cs)に従い、クラスの通常報酬は3文字目が `P` なら固有27、`K` なら共有21（セラ9、シオン6、カイン6）、`W` ならクラス汎用49（ストライカー22、残り各9）。先頭2文字と characterClass・cardCodeNumber で由来を確認した。共有と汎用は共に eligibleCharacterIds が空で、ここだけでは識別できない。
4. [取得仕様](../current-character-class-card-pool-spec.md)、[CardPoolRules](../../src/Core/Data/CardPoolMetadata.cs)、[報酬抽選](../../src/Core/Rewards/RewardGenerator.cs)も確認した。`K` は仕様上、由来の人物が解放済みなら同クラスの全員が使える。現行の通常抽選はクラスと取得可能キャラを照合し、所有フラグで個別に絞っていない。絵の分類には管理番号の区分を用いた。内部IDの `common`、`phase`、`sera_ext` 等は判定根拠にしていない。
5. `V` の表記だけでは取得経路を確定できない。`Legend` 8種は専用の描写が必要な3種（本人を指定）、クラス共通4種、ユニバーサル1種。3人の専用全面絵は現行・前回とも本人を確認。共通5種は鐘、城、火山、盤面、朝日と剣で該当する特定人物なし。8種とも全面仕様のまま。ウィスプ召喚は `UXV` だが通常プール外。敵64種は[敵定義](../../src/Core/Data/Enemies/)の deck・openingActions、`MXZ` 4種は[ウィスプのデッキ](../../src/Core/Data/Units/wisp.json)と照合した。
6. [アート仕様 §4.5](../current-art-asset-spec.md)と今回の指示を併用。[配布用の通常125点と全面8点](../../src/Client/public/assets/cards/)を目視し、[セラ7点](2026-12-15-codex-sera-card-art-worklog.md)、[初期デッキ22点](2026-12-15-codex-starter-card-art-worklog.md)、[キャラクター絵98点](2026-12-15-codex-character-card-art-worklog.md)も加工後のサイズで照合した。未選定の生成途中の候補は集計していない。

## 判断が分かれる描写

- **固有**　「攻めの呼吸」は管理番号 S1PCS01。現行の観客らしき影は本人の描写として扱わない。セラを描いた前回案で解消する。「型写し」「残心」は光剣・刀だけだったため本人を加えた。ミレイユ、ユノ、リラの初期・固有計18種は表示する原画がないので不足とした。別途ある汎用27種は絵がなく禁止要素の有無を判定できない。今回の人物描写の対象外として未収録のまま残した。
- **共有**　旧「百裂打ち」は光拳、「燕返し」は燕と軌跡で適合。前回の試作はそれぞれ無名の拳士・笠をかぶった剣士を指示していた。プレイアブル本人と断定できない一方、縮小すると人物の影が本人に見える余地がある。比較案は人影をなくし、前者は五つの光拳と赤青の流線、後者は白い燕と斬光に絞った。現行絵を維持する選択も可能。
- **クラス汎用**　[旧絵の制作指示](../../tools/art-pipeline/gen-striker-pool-art.mjs)にもあるシオンの赤青と拳法・反転、セラの紅い帯状の残光と花弁が組み合わさる場合を要修正と判断。人物名を含むIDや色一つだけでは決めなかった。「研ぎ澄まし」の前回案は無名の僧だが指示に拳の左右の赤青が残るので、金属札の案を優先する。
- **比較案**　「静の太刀」「奔流の構え」は単色の位相表現、「鎮めの一喝」は小さな炎と青い波、「刃風」は風と花畑。由来はあるが個人の印とは断定せず、別の材質や配色も用意した。「備えの型」「闘志」の試作は汎用の防具を着た無名の人物。「連牙」は牙状の二連撃で、これらには特定の主人公と識別できる組み合わせがなく維持とした。
- **前回試作の内訳**　127点のうち、今回の描写条件で適合58点、要注意3点（上記の共有2点と「研ぎ澄まし」）、対象外66点（敵64、ウィスプ召喚、カース「恐怖」）。特定のプレイアブル本人を共有・汎用に明示した試作は確認できなかった。

## つかさの初期デッキと基本攻防

[前回の出し分け表](2026-12-15-codex-character-card-art-worklog.md)を引き継ぐ。「小突き」「重い一撃」「牽制」「突破口」「身構え」「即応」は他キャラも得られる。元の `<cardId>.png` を必ず残し、採用時に `<cardId>__tutorial_tsukasa.png` を追加登録する。**つかさ使用時のみ専用絵、他キャラ・主人公未指定時は既存の共通絵。** 本人が必要なのはつかさの初期デッキ側。前回の専用試作6点は適合しているが、配布一覧には未登録。

「攻撃の基本」「防御の基本」は各7人の差分を現行・試作ともに確認した。[絵の選択](../../src/Client/src/presentation/assets.ts)と[枠の選択](../../src/Client/src/components/CardArtOwner.tsx)に従い、絵は各本人、枠はクラス別。つかさは専用絵とユニバーサル枠。主人公未指定の一覧は従来の共通絵とユニバーサル枠。共通絵がセラ版と同一なのは従来の基本2種の仕様。ミレイユの現行絵には本人がいるが旧髪型であり、既に前回の差分で concept_02 に合わせた。今回つかさの髪型や装飾、体形、左右は変更していない。

## 要対応31件と比較案6件の一覧

対応欄の「ス2」はストライカーのシートの2番。ミ・ユ・リも同じ。前回試作の新規描き直しが不要なものも明示した。

### 要対応分

| カード名とID | プール・人物 | 現行絵と前回案 | 必要な描写・構図 | 対応 |
|---|---|---|---|---|
| 自己調律 `enhancer_basic_self_attunement` | 初期デッキ・リラ | 固定絵なし | 胸元の二つの光を呼吸で揃える。背景は葡萄色の静かな礼拝堂。 | 今回新規・リ1 |
| 予備調律 `enhancer_basic_preparation` | 初期デッキ・リラ | 固定絵なし | 調律の直前、杖の弦に耳を寄せて小さな金の波を聴く。 | 今回新規・リ2 |
| 余韻の賛歌 `enhancer_basic_afterglow_hymn` | 初期デッキ・リラ | 固定絵なし | 星空の野外舞台で歌い、弧を描く余韻がひとすじ長く残る。 | 今回新規・リ3 |
| 足固め `guardian_basic_foothold` | 初期デッキ・ミレイユ | 固定絵なし | 石畳に踏み込む脚と低く構えた盾。青い輪が足元を固める。 | 今回新規・ミ1 |
| 堅陣構え `guardian_basic_defensive_form` | 初期デッキ・ミレイユ | 固定絵なし | 胸元の剣を軸に六角形の障壁を結ぶ。 | 今回新規・ミ2 |
| 護衛線 `guardian_basic_cover_line` | 初期デッキ・ミレイユ | 固定絵なし | 橋を横切る白青の防衛線。横向きの盾で守る範囲を広げる。 | 今回新規・ミ3 |
| 攪乱射撃 `tactician_basic_disrupting_shot` | 初期デッキ・ユノ | 固定絵なし | 傾いた構図で弩を振り抜き、交差する翠の軌道で敵を惑わせる。 | 今回新規・ユ1 |
| 迎撃伏策 `tactician_basic_counterplan` | 初期デッキ・ユノ | 固定絵なし | 引き寄せた光糸が格子を作り、飛んできた矢を止める。 | 今回新規・ユ2 |
| 反復計画 `tactician_basic_recursive_plan` | 初期デッキ・ユノ | 固定絵なし | 地図を上からのぞき、前に打った一手を環状の光でたどり直す。 | 今回新規・ユ3 |
| 調律 `enhancer_common_tuning` | 固有・リラ | 固定絵なし | 一弦を引く指に寄り、紫の波が円い守りへ変わる瞬間。 | 今回新規・リ4 |
| 大共鳴 `enhancer_epic_grand_resonance` | 固有・リラ | 固定絵なし | 廃聖堂を見下ろし、杖を振り上げるリラと紫と金の二重の共鳴を描く。 | 今回新規・リ6 |
| 共振 `enhancer_rare_resonation` | 固有・リラ | 固定絵なし | 湖上で身をひねる舞。杖と水面の波紋が中央で響き合う。 | 今回新規・リ5 |
| 援護姿勢 `guardian_common_support_posture` | 固有・ミレイユ | 固定絵なし | 振り返り、背後の味方に進路を示す。青い外套の縁を灯りが照らす。 | 今回新規・ミ4 |
| 不落 `guardian_epic_unfallen` | 固有・ミレイユ | 固定絵なし | 崩れる砦で剣を掲げ、三筋の金光が立ちのぼる。 | 今回新規・ミ6 |
| かばい手 `guardian_rare_covering_hand` | 固有・ミレイユ | 固定絵なし | 伸ばした掌と白い鳥の加護を、守られる側の視点から描く。 | 今回新規・ミ5 |
| 攻めの呼吸 `striker_common_offensive_breath` | 固有・セラ | 闘技場の渦だけ。手前の影はセラを識別できない。前回は適合・セラ本人 | セラ本人を描く | 前回案を使用 |
| 型写し `striker_epic_form_copy` | 固有・セラ | 交差する光剣のみ。セラ不在 | セラの刃に紫の光剣を交差させ、二枚の札を重ねる。 | 今回差し替え・ス3 |
| 残心 `striker_rare_composure` | 固有・セラ | 月下の刀掛けだけ。セラ不在 | 三連斬りの余波を背に、腰を落として視線を戻すセラ。 | 今回差し替え・ス2 |
| 伏刃 `tactician_common_hidden_blade` | 固有・ユノ | 固定絵なし | 夜の路地の物陰で振り返り、袖口に伏せた短剣が一瞬だけ光る。 | 今回新規・ユ4 |
| 計略回収 `tactician_epic_recover_scheme` | 固有・ユノ | 固定絵なし | 消えかけた札を光の糸で引き戻し、手前に緑の防壁を展開する。 | 今回新規・ユ6 |
| 夜明けの策 `tactician_rare_dawn_scheme` | 固有・ユノ | 固定絵なし | 朝日を背に二枚の策を開く。光の線が次の一手へ続く。 | 今回新規・ユ5 |
| 返し刃 `striker_phase_return_edge` | クラス汎用・ストライカー | 赤から青へ折り返す二色の気。シオンの二相を想起 | 同じ銀の軌跡が石柱をかすめて鋭角に折り返す。 | 今回差し替え・ス8 |
| 流転の構え `striker_phase_flowing_stance` | クラス汎用・ストライカー | 山門の上で対をなす朱青の気。シオンの静動を想起 | 輪の内外で流れを入れ替える水と砂。二色の気流を使わずに反転を示す。 | 今回差し替え・ス6 |
| 研ぎ澄まし `striker_phase_honing` | クラス汎用・ストライカー | 包帯の拳と左右の朱青。シオンの拳法の特徴が重なる。前回は要注意・無名の僧。朱青の指定あり | 二枚の金属札を砥石で磨く。双究を対になる刻印で表現。 | 今回差し替え・ス7 |
| 残光の舞 `striker_sera_ext_afterglow_dance` | クラス汎用・ストライカー | 紅いリボン状の残光と赤い花弁。セラの意匠が重なる | 無人の回廊にずれた菱形の光を残し、反復で残光を示す。 | 今回差し替え・ス9 |
| 小突き `universal_common_jab` | ユニバーサル・全員・つかさ初期 | 木の訓練標的。前回は適合・つかさ差分 | つかさ使用時だけ本人の専用絵 | 前回の専用絵を追加。共通絵維持 |
| 重い一撃 `universal_common_heavy_strike` | ユニバーサル・全員・つかさ初期 | 鉄槌。前回は適合・つかさ差分 | つかさ使用時だけ本人の専用絵 | 前回の専用絵を追加。共通絵維持 |
| 身構え `universal_common_brace` | ユニバーサル・全員・つかさ初期 | 壁際の丸盾。前回は適合・つかさ差分 | つかさ使用時だけ本人の専用絵 | 前回の専用絵を追加。共通絵維持 |
| 即応 `universal_common_immediate_response` | ユニバーサル・全員・つかさ初期 | 盾と閃光。前回は適合・つかさ差分 | つかさ使用時だけ本人の専用絵 | 前回の専用絵を追加。共通絵維持 |
| 突破口 `universal_epic_breakthrough` | ユニバーサル・全員・つかさ初期 | 門を貫く光。前回は適合・つかさ差分 | つかさ使用時だけ本人の専用絵 | 前回の専用絵を追加。共通絵維持 |
| 牽制 `universal_rare_deterrence` | ユニバーサル・全員・つかさ初期 | 森に向けた槍先。前回は適合・つかさ差分 | つかさ使用時だけ本人の専用絵 | 前回の専用絵を追加。共通絵維持 |

### 判定が分かれる比較案

| カード名とID | プール・人物 | 現行絵と前回案 | 必要な描写・構図 | 対応 |
|---|---|---|---|---|
| 燕返し `striker_sera_ext_swallow_return` | 共有・セラ由来 | 白い燕と斬光のみ。前回は要注意・月下に笠姿の小さな剣士 | 白燕と紅い折り返しの斬光に絞り、遠景の人影をなくす。 | 人影なしの比較案・ス4 |
| 百裂打ち `striker_epic_hundred_blows` | 共有・シオン由来 | 光の拳のみ。前回は要注意・黒髪の拳士の影と赤青の帯 | 五つの光拳だけを放射状に迫らせ、奥の拳士を取り除く。 | 人影なしの比較案・ス5 |
| 静の太刀 `striker_phase_calm_blade` | クラス汎用・ストライカー | 雨を切る青い弧。静の青一色で個人性は弱い | 葦原の静かな水面で、しずくを断つ白銀の一閃を見せる。 | 比較案・ス10 |
| 奔流の構え `striker_phase_motion_form` | クラス汎用・ストライカー | 赤い激流。動の赤一色で個人性は弱い | 堰を越える琥珀色の激流。斜めの勢いだけで動を伝える。 | 比較案・ス11 |
| 鎮めの一喝 `striker_phase_quelling_shout` | クラス汎用・ストライカー | 青い衝撃波と下の小さな炎。二色の対比は弱い | 音圧が砂塵を押し戻す。円弧を境に止まる砂で防御も見せる。 | 比較案・ス12 |
| 刃風 `striker_sera_ext_blade_gale` | クラス汎用・ストライカー | 白い風刃と赤い花畑。セラ由来だが固有装備なし | 渓谷に吹き抜ける白い風の刃。黄葉を巻き込み画面の奥まで広げる。 | 比較案・ス13 |

## 制作・容量・引き渡し

[権利と制作工程](../../art/source/_prototypes/2026-12-15-card-pool-audit/rights.md) ／ [生成指示全文](../../art/source/_prototypes/2026-12-15-card-pool-audit/prompts.json) ／ [制作台帳](../../art/source/_prototypes/2026-12-15-card-pool-audit/production.json) ／ [単体PNG](../../art/source/_prototypes/2026-12-15-card-pool-audit/pixel/) ／ [全件データ](../../art/source/_prototypes/2026-12-15-card-pool-audit/inventory.json)

- OpenAI組み込み画像生成を使用。正式採用ドット・立ち絵を参考に、セラはv3、ミレイユは `art-work/mireille/concept_02.png` の髪型を優先。ユノとリラは各自の立ち絵とドットを参照。戦闘コマ転用、反転、パーツ作画は行っていない。背景、ポーズ、視点、技の光を個別に設計した。
- 1,448×1,086の原画から、外周の縮小率と局所コントラスト、目や髪の明色を調整し、106×80px・不透明64色に加工。枠を重ねた状態で「足固め」の靴、「反復計画」の軌跡、「残心」の三本の斬光などの位置を調整した。「型写し」の交差する剣と「百裂打ち」の拳などは小さくても読めるよう再生成した。
- 保存した30点を縮小処理から再出力し、全点一致。確認用PNGの原寸と5倍表示も再掲1点を含め、単体絵と全6,834,880画素が一致した。原本と旧絵、権利記録を分け、実行時の依存は増やしていない。VRChat公開・単体再配布の個別許諾は未確認。

### 配布容量

`src/Client/public/` は **4,769,633 B、今回の増減は0 B**。今回のPNGだけを現行から追加・置換する試算。重なる集計行を足し合わせない。

| 範囲 | 点数 | 交換元 | 新PNG | 差分 |
|---|---:|---:|---:|---:|
| 初期・固有の新規 | 18 | 0 B | 92,767 B | +92,767 B |
| セラの固有 | 2 | 8,738 B | 9,155 B | +417 B |
| クラス汎用 | 4 | 20,912 B | 18,348 B | -2,564 B |
| 今回の要対応小計 | 24 | 29,650 B | 120,270 B | +90,620 B |
| 共有の比較 | 2 | 11,032 B | 9,923 B | -1,109 B |
| 汎用の比較 | 4 | 18,929 B | 20,235 B | +1,306 B |
| 比較案小計 | 6 | 29,961 B | 30,158 B | +197 B |
| 新作全点 | 30 | 59,611 B | 150,428 B | +90,817 B |

前回の「攻めの呼吸」差し替えとつかさ用6点追加の計7件は合わせて+25,364 B。今回の要対応24点と合わせて**31件で+115,984 B**、比較案6点も採用した場合は**37件で+116,181 B**。単体PNGの実バイト数で、過去のその他の試作、登録情報、通信圧縮や移植先での変換は含まない。今回の原本67,340,698 Bと確認シート1,867,011 Bは配布外。

### 提出範囲

親は追補 `65ee60a8ca246f7be84ffec805962bfb8454245f`。本体の .git が読み取り専用のため `tmp/card-pool-audit-20261215.bundle` のブランチ `card-pool-audit-20261215` に今回の追加分だけを収録。pushなし。ゲームロジック、カード定義、カード名・効果、抽選条件、既存画像や前回の試作は変更していない。テスト、シミュレーション、開発サーバーの起動も行っていない。

## 全233定義の照合表

1行が1カードID。区分ごとの表に分けた。前回欄の「—」は対応する提出済み試作なし。「未収録」は固定絵がなく描写そのものを判断できない場合。「対象外」は今回の主人公の描写条件が及ばないもの。初期・固有で固定絵がない場合は「本人不足」とした。

### 初期デッキ（24種）

| 管理番号 | カード名とID | クラス・由来等 | 現行の判定と根拠 | 前回試作の判定 | 今回の対応 |
|---|---|---|---|---|---|
| `E1DCP01` | 自己調律 `enhancer_basic_self_attunement` | リラ | 本人不足・固定絵なし | — | 今回新規・リ1 |
| `E1DCS01` | 予備調律 `enhancer_basic_preparation` | リラ | 本人不足・固定絵なし | — | 今回新規・リ2 |
| `E1DCS02` | 余韻の賛歌 `enhancer_basic_afterglow_hymn` | リラ | 本人不足・固定絵なし | — | 今回新規・リ3 |
| `G1DCS01` | 足固め `guardian_basic_foothold` | ミレイユ | 本人不足・固定絵なし | — | 今回新規・ミ1 |
| `G1DCS02` | 堅陣構え `guardian_basic_defensive_form` | ミレイユ | 本人不足・固定絵なし | — | 今回新規・ミ2 |
| `G1DCS03` | 護衛線 `guardian_basic_cover_line` | ミレイユ | 本人不足・固定絵なし | — | 今回新規・ミ3 |
| `S1DCA01` | 抜き打ち `striker_basic_quickdraw` | セラ | 適合・セラ本人 | 適合・セラ本人 | 維持 |
| `S1DCA02` | 袈裟斬り `striker_basic_kesa_slash` | セラ | 適合・セラ本人 | 適合・セラ本人 | 維持 |
| `S1DCA03` | 決着斬り `striker_basic_finishing_slash` | セラ | 適合・セラ本人 | 適合・セラ本人 | 維持 |
| `S1DCS01` | 見切り `striker_basic_parry` | セラ | 適合・セラ本人 | 適合・セラ本人 | 維持 |
| `S1DCS02` | 踏み込み `striker_basic_step` | セラ | 適合・セラ本人 | 適合・セラ本人 | 維持 |
| `S2DCA01` | 寸勁 `striker_basic_inch_strike` | シオン | 適合・シオン本人 | 適合・シオン本人 | 維持 |
| `S2DCA02` | 動の型 `striker_basic_motion_form` | シオン | 適合・シオン本人 | 適合・シオン本人 | 維持 |
| `S2DCA03` | 崩拳 `striker_basic_crushing_fist` | シオン | 適合・シオン本人 | 適合・シオン本人 | 維持 |
| `S2DCA04` | 双掌打 `striker_basic_twin_palm` | シオン | 適合・シオン本人 | 適合・シオン本人 | 維持 |
| `S2DCS01` | 静の型 `striker_basic_calm_form` | シオン | 適合・シオン本人 | 適合・シオン本人 | 維持 |
| `S3DCA01` | 罪科の刃 `striker_basic_blade_of_guilt` | カイン | 適合・カイン本人 | 適合・カイン本人 | 維持 |
| `S3DCA02` | 断頭 `striker_basic_beheading` | カイン | 適合・カイン本人 | 適合・カイン本人 | 維持 |
| `S3DCA03` | 刈り払い `striker_basic_reaping_sweep` | カイン | 適合・カイン本人 | 適合・カイン本人 | 維持 |
| `S3DCS01` | 死出の構え `striker_basic_deathly_stance` | カイン | 適合・カイン本人 | 適合・カイン本人 | 維持 |
| `S3DCS02` | 怨嗟の帳 `striker_basic_grudge_veil` | カイン | 適合・カイン本人 | 適合・カイン本人 | 維持 |
| `T1DCA01` | 攪乱射撃 `tactician_basic_disrupting_shot` | ユノ | 本人不足・固定絵なし | — | 今回新規・ユ1 |
| `T1DCS01` | 迎撃伏策 `tactician_basic_counterplan` | ユノ | 本人不足・固定絵なし | — | 今回新規・ユ2 |
| `T1DCS02` | 反復計画 `tactician_basic_recursive_plan` | ユノ | 本人不足・固定絵なし | — | 今回新規・ユ3 |

### 基本攻防（2種）

| 管理番号 | カード名とID | クラス・由来等 | 現行の判定と根拠 | 前回試作の判定 | 今回の対応 |
|---|---|---|---|---|---|
| `UXDCA01` | 攻撃の基本 `universal_basic_attack` | 全7人 | 適合・7人全員に本人差分。共通絵はセラと同一 | 適合・7人の絵違い | キャラ別の絵・クラス枠を維持 |
| `UXDCS01` | 防御の基本 `universal_basic_defense` | 全7人 | 適合・7人全員に本人差分。共通絵はセラと同一 | 適合・7人の絵違い | キャラ別の絵・クラス枠を維持 |

### 固有（27種）

| 管理番号 | カード名とID | クラス・由来等 | 現行の判定と根拠 | 前回試作の判定 | 今回の対応 |
|---|---|---|---|---|---|
| `E1PCS01` | 調律 `enhancer_common_tuning` | リラ | 本人不足・固定絵なし | — | 今回新規・リ4 |
| `E1PES01` | 大共鳴 `enhancer_epic_grand_resonance` | リラ | 本人不足・固定絵なし | — | 今回新規・リ6 |
| `E1PRS01` | 共振 `enhancer_rare_resonation` | リラ | 本人不足・固定絵なし | — | 今回新規・リ5 |
| `G1PCS01` | 援護姿勢 `guardian_common_support_posture` | ミレイユ | 本人不足・固定絵なし | — | 今回新規・ミ4 |
| `G1PES01` | 不落 `guardian_epic_unfallen` | ミレイユ | 本人不足・固定絵なし | — | 今回新規・ミ6 |
| `G1PRS01` | かばい手 `guardian_rare_covering_hand` | ミレイユ | 本人不足・固定絵なし | — | 今回新規・ミ5 |
| `S1PCA01` | 紅蓮抜刀 `striker_sera_crimson_draw` | セラ | 適合・セラ本人 | 適合・セラ本人 | 維持 |
| `S1PCS01` | 攻めの呼吸 `striker_common_offensive_breath` | セラ | 本人不足・闘技場の渦だけ。手前の影はセラを識別できない | 適合・セラ本人 | 前回案を使用 |
| `S1PEA01` | 乱れ咲き `striker_sera_afterglow_bloom` | セラ | 適合・セラ本人 | 適合・セラ本人 | 維持 |
| `S1PES01` | 型写し `striker_epic_form_copy` | セラ | 本人不足・交差する光剣のみ。セラ不在 | — | 今回差し替え・ス3 |
| `S1PRA01` | 残心 `striker_rare_composure` | セラ | 本人不足・月下の刀掛けだけ。セラ不在 | — | 今回差し替え・ス2 |
| `S1PRS01` | 朧残光 `striker_sera_hazy_afterglow` | セラ | 適合・セラ本人 | 適合・セラ本人 | 維持 |
| `S2PCA01` | 双気掌 `striker_shion_twin_qi_palm` | シオン | 適合・シオン本人 | 適合・シオン本人 | 維持 |
| `S2PCS01` | 転息 `striker_shion_breath_shift` | シオン | 適合・シオン本人 | 適合・シオン本人 | 維持 |
| `S2PEA01` | 天地返し `striker_shion_heaven_earth` | シオン | 適合・シオン本人 | 適合・シオン本人 | 維持 |
| `S2PES01` | 明鏡止水 `striker_shion_clear_mirror` | シオン | 適合・シオン本人 | 適合・シオン本人 | 維持 |
| `S2PRA01` | 旋風脚 `striker_shion_whirlwind_kick` | シオン | 適合・シオン本人 | 適合・シオン本人 | 維持 |
| `S2PRS01` | 静動一如 `striker_shion_still_motion` | シオン | 適合・シオン本人 | 適合・シオン本人 | 維持 |
| `S3PCA01` | 首狩り `striker_cain_headhunt` | カイン | 適合・カイン本人 | 適合・カイン本人 | 維持 |
| `S3PCS01` | 呪詛の護り `striker_cain_curse_ward` | カイン | 適合・カイン本人 | 適合・カイン本人 | 維持 |
| `S3PEA01` | 断罪 `striker_cain_condemnation` | カイン | 適合・カイン本人 | 適合・カイン本人 | 維持 |
| `S3PES01` | 冥府送り `striker_cain_netherworld` | カイン | 適合・カイン本人 | 適合・カイン本人 | 維持 |
| `S3PRA01` | 連座 `striker_cain_joint_guilt` | カイン | 適合・カイン本人 | 適合・カイン本人 | 維持 |
| `S3PRS01` | 怨念の鎖 `striker_cain_grudge_chains` | カイン | 適合・カイン本人 | 適合・カイン本人 | 維持 |
| `T1PCS01` | 伏刃 `tactician_common_hidden_blade` | ユノ | 本人不足・固定絵なし | — | 今回新規・ユ4 |
| `T1PES01` | 計略回収 `tactician_epic_recover_scheme` | ユノ | 本人不足・固定絵なし | — | 今回新規・ユ6 |
| `T1PRS01` | 夜明けの策 `tactician_rare_dawn_scheme` | ユノ | 本人不足・固定絵なし | — | 今回新規・ユ5 |

### 固有伝説（3種）

| 管理番号 | カード名とID | クラス・由来等 | 現行の判定と根拠 | 前回試作の判定 | 今回の対応 |
|---|---|---|---|---|---|
| `SXVLA02` | 緋天一閃 `striker_sera_legend_crimson_heaven` | セラ | 適合・セラ本人・全面 | 適合・セラ本人 | 維持 |
| `SXVLA03` | 双龍天翔 `striker_shion_legend_two_heavens` | シオン | 適合・シオン本人・全面 | 適合・シオン本人 | 維持 |
| `SXVLA04` | 終焉の断頭台 `striker_cain_legend_final_guillotine` | カイン | 適合・カイン本人・全面 | 適合・カイン本人 | 維持 |

### 共有（21種）

| 管理番号 | カード名とID | クラス・由来等 | 現行の判定と根拠 | 前回試作の判定 | 今回の対応 |
|---|---|---|---|---|---|
| `S1KCA01` | 残光閃 `striker_sera_ext_afterglow_flash` | セラ由来 | 適合・紅い残光とリボン | — | 維持 |
| `S1KCS01` | 鞘鳴り `striker_sera_ext_scabbard_ring` | セラ由来 | 適合・鞘と波紋 | — | 維持 |
| `S1KCS02` | 残像の型 `striker_sera_ext_afterimage_form` | セラ由来 | 適合・刀と三つの軌跡 | — | 維持 |
| `S1KEA01` | 光芒一閃 `striker_sera_ext_radiant_flash` | セラ由来 | 適合・空を割る閃光 | — | 維持 |
| `S1KES01` | 闘気循環 `striker_epic_battle_breath` | セラ由来 | 適合・橙の闘気の渦 | — | 維持 |
| `S1KES02` | 残光連携 `striker_sera_ext_afterglow_link` | セラ由来 | 適合・交差する斬光と紅い帯 | — | 維持 |
| `S1KRA01` | 燕返し `striker_sera_ext_swallow_return` | セラ由来 | 適合・白い燕と斬光のみ | 要注意・月下に笠姿の小さな剣士 | 人影なしの比較案・ス4 |
| `S1KRS01` | 納刀 `striker_sera_ext_sheathing` | セラ由来 | 適合・刀と朱の緒 | — | 維持 |
| `S1KRS02` | 月影の呼吸 `striker_sera_ext_moonshadow_breath` | セラ由来 | 適合・月と帯のような風 | — | 維持 |
| `S2KCA01` | 烈火の踏み込み `striker_phase_blazing_step` | シオン由来 | 適合・炎の足跡 | — | 維持 |
| `S2KCS01` | 静水の構え `striker_phase_calm_form` | シオン由来 | 適合・道場の静かな水面 | — | 維持 |
| `S2KEA01` | 百裂打ち `striker_epic_hundred_blows` | シオン由来 | 適合・光の拳のみ | 要注意・黒髪の拳士の影と赤青の帯 | 人影なしの比較案・ス5 |
| `S2KES01` | 陰陽流転 `striker_phase_yin_yang` | シオン由来 | 適合・陰陽の二つの流れ | — | 維持 |
| `S2KRA01` | 怒涛 `striker_phase_surge` | シオン由来 | 適合・二色の波 | — | 維持 |
| `S2KRS01` | 静動の理 `striker_phase_principle` | シオン由来 | 適合・炎と水の陰陽 | — | 維持 |
| `S3KCA01` | 血刃 `striker_cain_ext_blood_edge` | カイン由来 | 適合・血色の刃だけ | — | 維持 |
| `S3KCS01` | 業の盾 `striker_cain_ext_karma_guard` | カイン由来 | 適合・鉄鎖の盾 | — | 維持 |
| `S3KEA01` | 葬送 `striker_cain_ext_funeral_march` | カイン由来 | 適合・墓地の灯火 | — | 維持 |
| `S3KES01` | 咎人の祈り `striker_cain_ext_sinners_prayer` | カイン由来 | 適合・祭壇の髑髏 | — | 維持 |
| `S3KRA01` | 贄斬り `striker_cain_ext_offering_slash` | カイン由来 | 適合・祭壇の赤い筋 | — | 維持 |
| `S3KRS01` | 墓標 `striker_cain_ext_gravestone` | カイン由来 | 適合・墓石と鎌 | — | 維持 |

### クラス汎用（49種）

| 管理番号 | カード名とID | クラス・由来等 | 現行の判定と根拠 | 前回試作の判定 | 今回の対応 |
|---|---|---|---|---|---|
| `EXWCS01` | 余韻の護り `enhancer_common_afterglow_guard` | エンハンサー | 未収録・固定絵なし | — | 今回対象外 |
| `EXWCS02` | 応急処置 `enhancer_common_first_aid` | エンハンサー | 未収録・固定絵なし | — | 今回対象外 |
| `EXWCS03` | 活力注入 `enhancer_common_vitality_infusion` | エンハンサー | 未収録・固定絵なし | — | 今回対象外 |
| `EXWEP01` | 共鳴槽 `enhancer_epic_resonance_chamber` | エンハンサー | 未収録・固定絵なし | — | 今回対象外 |
| `EXWES01` | 不滅の余韻 `enhancer_epic_immortal_afterglow` | エンハンサー | 未収録・固定絵なし | — | 今回対象外 |
| `EXWES02` | 命綱 `enhancer_epic_lifeline` | エンハンサー | 未収録・固定絵なし | — | 今回対象外 |
| `EXWRS01` | 再生処置 `enhancer_rare_regeneration_treatment` | エンハンサー | 未収録・固定絵なし | — | 今回対象外 |
| `EXWRS02` | 残響結界 `enhancer_rare_afterglow_barrier` | エンハンサー | 未収録・固定絵なし | — | 今回対象外 |
| `EXWRS03` | 励起波 `enhancer_rare_excitation_wave` | エンハンサー | 未収録・固定絵なし | — | 今回対象外 |
| `GXWCA01` | 盾撃 `guardian_common_shield_bash` | ガーディアン | 未収録・固定絵なし | — | 今回対象外 |
| `GXWCA02` | 受け流し `guardian_common_parry` | ガーディアン | 未収録・固定絵なし | — | 今回対象外 |
| `GXWCS01` | 受けの型 `guardian_common_defensive_stance` | ガーディアン | 未収録・固定絵なし | — | 今回対象外 |
| `GXWEA01` | 城塞砕き `guardian_epic_fortress_breaker` | ガーディアン | 未収録・固定絵なし | — | 今回対象外 |
| `GXWEP01` | 要塞化 `guardian_epic_fortification` | ガーディアン | 未収録・固定絵なし | — | 今回対象外 |
| `GXWES01` | 守護圏 `guardian_epic_guarding_zone` | ガーディアン | 未収録・固定絵なし | — | 今回対象外 |
| `GXWRA01` | 横陣 `guardian_rare_shield_line` | ガーディアン | 未収録・固定絵なし | — | 今回対象外 |
| `GXWRS01` | 反攻 `guardian_rare_counteroffensive` | ガーディアン | 未収録・固定絵なし | — | 今回対象外 |
| `GXWRS02` | 持ち堪え `guardian_rare_endure` | ガーディアン | 未収録・固定絵なし | — | 今回対象外 |
| `SXWCA01` | 先駆け `striker_common_step_in` | ストライカー | 適合・直進する閃光 | — | 維持 |
| `SXWCA02` | 連牙 `striker_common_chain_fang` | ストライカー | 適合・闘技場に二本の牙形の軌跡。紅白だけで固有装備なし | — | 維持 |
| `SXWCA03` | 静の太刀 `striker_phase_calm_blade` | ストライカー | 境界・雨を切る青い弧。静の青一色で個人性は弱い | — | 比較案・ス10 |
| `SXWCA04` | 返し刃 `striker_phase_return_edge` | ストライカー | 要修正・赤から青へ折り返す二色の気。シオンの二相を想起 | — | 今回差し替え・ス8 |
| `SXWCS01` | 受け身 `striker_common_ukemi` | ストライカー | 適合・道場の砂塵 | — | 維持 |
| `SXWCS02` | 流転の構え `striker_phase_flowing_stance` | ストライカー | 要修正・山門の上で対をなす朱青の気。シオンの静動を想起 | — | 今回差し替え・ス6 |
| `SXWCS03` | 昇破 `striker_common_rising_break` | ストライカー | 適合・砕けた地面と上昇光 | — | 維持 |
| `SXWCS04` | 研ぎ澄まし `striker_phase_honing` | ストライカー | 要修正・包帯の拳と左右の朱青。シオンの拳法の特徴が重なる | 要注意・無名の僧。朱青の指定あり | 今回差し替え・ス7 |
| `SXWCS05` | 奔流の構え `striker_phase_motion_form` | ストライカー | 境界・赤い激流。動の赤一色で個人性は弱い | — | 比較案・ス11 |
| `SXWCS06` | 鎮めの一喝 `striker_phase_quelling_shout` | ストライカー | 境界・青い衝撃波と下の小さな炎。二色の対比は弱い | — | 比較案・ス12 |
| `SXWCS07` | 備えの型 `striker_common_guard_form` | ストライカー | 適合・交差する革手甲。固有の配色・紋章なし | 適合・無名の武人 | 維持 |
| `SXWEA01` | 一閃終幕 `striker_epic_flash_finale` | ストライカー | 適合・夕景を横切る白光と旗 | — | 維持 |
| `SXWEP01` | 乱舞終式 `striker_epic_dance_finale` | ストライカー | 適合・無数の剣風 | — | 維持 |
| `SXWEP02` | 残光の舞 `striker_sera_ext_afterglow_dance` | ストライカー | 要修正・紅いリボン状の残光と赤い花弁。セラの意匠が重なる | — | 今回差し替え・ス9 |
| `SXWES01` | 不動の構え `striker_epic_immovable` | ストライカー | 適合・波に耐える岩 | — | 維持 |
| `SXWRA01` | 回転斬り `striker_rare_spinning_slash` | ストライカー | 適合・金の回転軌道 | — | 維持 |
| `SXWRA02` | 刻み上げ `striker_rare_rising_flurry` | ストライカー | 適合・階段状の斬跡 | — | 維持 |
| `SXWRA03` | 刃風 `striker_sera_ext_blade_gale` | ストライカー | 境界・白い風刃と赤い花畑。セラ由来だが固有装備なし | — | 比較案・ス13 |
| `SXWRA04` | 収束斬 `striker_rare_converging_slash` | ストライカー | 適合・金の収束光 | — | 維持 |
| `SXWRP01` | 闘志 `striker_rare_fighting_spirit` | ストライカー | 適合・鉄拳と赤い炎。固有の装具なし | 適合・無名の全身甲冑 | 維持 |
| `SXWRS01` | 気炎 `striker_rare_sunder` | ストライカー | 適合・炎の噴出 | — | 維持 |
| `SXWRS02` | 迎え撃ち `striker_rare_meet_head_on` | ストライカー | 適合・一般の剣の交差 | — | 維持 |
| `TXWCS01` | 先読み `tactician_common_foresight` | タクティシャン | 未収録・固定絵なし | — | 今回対象外 |
| `TXWCS02` | 仕込み盾 `tactician_common_prepared_shield` | タクティシャン | 未収録・固定絵なし | — | 今回対象外 |
| `TXWCS03` | 煙幕 `tactician_common_smokescreen` | タクティシャン | 未収録・固定絵なし | — | 今回対象外 |
| `TXWEA01` | 重層防衛 `tactician_epic_layered_defense` | タクティシャン | 未収録・固定絵なし | — | 今回対象外 |
| `TXWES01` | 毒計終幕 `tactician_epic_venomous_finale` | タクティシャン | 未収録・固定絵なし | — | 今回対象外 |
| `TXWES02` | 時を束ねる `tactician_epic_bind_time` | タクティシャン | 未収録・固定絵なし | — | 今回対象外 |
| `TXWRA01` | 猛毒射撃 `tactician_rare_virulent_shot` | タクティシャン | 未収録・固定絵なし | — | 今回対象外 |
| `TXWRP01` | 合図 `tactician_rare_signal` | タクティシャン | 未収録・固定絵なし | — | 今回対象外 |
| `TXWRS01` | 連環の計 `tactician_rare_chain_plan` | タクティシャン | 未収録・固定絵なし | — | 今回対象外 |

### クラス伝説（4種）

| 管理番号 | カード名とID | クラス・由来等 | 現行の判定と根拠 | 前回試作の判定 | 今回の対応 |
|---|---|---|---|---|---|
| `EXVLP01` | 天上の讃歌 `enhancer_legend_hymn` | エンハンサー | 適合・鐘と紫の光 | — | 維持 |
| `GXVLS01` | 不落の城塞 `guardian_legend_bastion` | ガーディアン | 適合・城塞と結界 | — | 維持 |
| `SXVLA01` | 天下無双 `striker_legend_peerless` | ストライカー | 適合・火山の噴火 | — | 維持 |
| `TXVLS01` | 神算鬼謀 `tactician_legend_stratagem` | タクティシャン | 適合・星座と盤面 | — | 維持 |

### ユニバーサル（24種）

| 管理番号 | カード名とID | クラス・由来等 | 現行の判定と根拠 | 前回試作の判定 | 今回の対応 |
|---|---|---|---|---|---|
| `UXWCA01` | 小突き `universal_common_jab` | 全員・つかさ初期 | 共通適合／初期不足・木の訓練標的 | 適合・つかさ差分 | 前回の専用絵を追加。共通絵維持 |
| `UXWCA02` | 気合い打ち `universal_common_precise_strike` | 全クラス | 適合・標的を打つ腕のみ | 適合・無名の拳士 | 維持 |
| `UXWCA03` | 重い一撃 `universal_common_heavy_strike` | 全員・つかさ初期 | 共通適合／初期不足・鉄槌 | 適合・つかさ差分 | 前回の専用絵を追加。共通絵維持 |
| `UXWCA04` | 力任せ `universal_common_full_force` | 全クラス | 適合・地を割る槌 | — | 維持 |
| `UXWCS01` | 身構え `universal_common_brace` | 全員・つかさ初期 | 共通適合／初期不足・壁際の丸盾 | 適合・つかさ差分 | 前回の専用絵を追加。共通絵維持 |
| `UXWCS02` | 即応 `universal_common_immediate_response` | 全員・つかさ初期 | 共通適合／初期不足・盾と閃光 | 適合・つかさ差分 | 前回の専用絵を追加。共通絵維持 |
| `UXWCS03` | 構え直し `universal_common_rebrace` | 全クラス | 適合・石壁と盾 | — | 維持 |
| `UXWCS04` | 踏ん張り `universal_common_hold_ground` | 全クラス | 適合・踏み込む脚のみ | 適合・無名の旅人 | 維持 |
| `UXWEA01` | 突破口 `universal_epic_breakthrough` | 全員・つかさ初期 | 共通適合／初期不足・門を貫く光 | 適合・つかさ差分 | 前回の専用絵を追加。共通絵維持 |
| `UXWEA02` | 旋風斬 `universal_epic_whirlwind` | 全クラス | 適合・竜巻 | — | 維持 |
| `UXWEA03` | 渾身の一撃 `universal_epic_all_in` | 全クラス | 適合・山頂の剣 | — | 維持 |
| `UXWES01` | 再構成 `universal_epic_reconstruction` | 全クラス | 適合・回転する札 | — | 維持 |
| `UXWES02` | 自由連結 `universal_epic_free_link` | 全クラス | 適合・光る鎖 | — | 維持 |
| `UXWES03` | 一息 `universal_epic_second_wind` | 全クラス | 適合・夕日の風 | — | 維持 |
| `UXWES04` | 要塞の構え `universal_epic_fortress_stance` | 全クラス | 適合・城壁の結界 | — | 維持 |
| `UXWES05` | 総力防御 `universal_epic_total_defense` | 全クラス | 適合・盾のドーム | — | 維持 |
| `UXWRA01` | 牽制 `universal_rare_deterrence` | 全員・つかさ初期 | 共通適合／初期不足・森に向けた槍先 | 適合・つかさ差分 | 前回の専用絵を追加。共通絵維持 |
| `UXWRA02` | なぎ払い `universal_rare_sweeping_cut` | 全クラス | 適合・草原を払う斬光 | — | 維持 |
| `UXWRA03` | 露払い `universal_rare_sweep` | 全クラス | 適合・露と弧状の光 | — | 維持 |
| `UXWRA04` | 三段突き `universal_rare_triple_thrust` | 全クラス | 適合・三本の光 | — | 維持 |
| `UXWRS01` | 装備点検 `universal_rare_equipment_check` | 全クラス | 適合・整備用具 | — | 維持 |
| `UXWRS02` | 予備動作 `universal_rare_preparatory_motion` | 全クラス | 適合・稽古場の風 | — | 維持 |
| `UXWRS03` | 備え `universal_rare_readiness` | 全クラス | 適合・盾と書付 | — | 維持 |
| `UXWRS04` | 鉄壁 `universal_rare_iron_wall` | 全クラス | 適合・盾の列 | — | 維持 |

### 共通伝説（1種）

| 管理番号 | カード名とID | クラス・由来等 | 現行の判定と根拠 | 前回試作の判定 | 今回の対応 |
|---|---|---|---|---|---|
| `UXVLS01` | 黄金の夜明け `universal_legend_golden_dawn` | 全クラス | 適合・朝日と剣 | — | 維持 |

### 召喚（1種）

| 管理番号 | カード名とID | クラス・由来等 | 現行の判定と根拠 | 前回試作の判定 | 今回の対応 |
|---|---|---|---|---|---|
| `UXVCU01` | ウィスプ `starter_summon_3` | ユニバーサル・特殊 | 対象外・召喚先の自動絵 | 対象外・ウィスプ | 変更なし |

### ユニット行動（4種）

| 管理番号 | カード名とID | クラス・由来等 | 現行の判定と根拠 | 前回試作の判定 | 今回の対応 |
|---|---|---|---|---|---|
| `MXZXA01` | 鬼火 `wisp_will_o_wisp` | ウィスプ | 対象外・固定絵なし | — | 変更なし |
| `MXZXA02` | 火花 `wisp_spark` | ウィスプ | 対象外・固定絵なし | — | 変更なし |
| `MXZXA03` | 散火 `wisp_scatterflame` | ウィスプ | 対象外・固定絵なし | — | 変更なし |
| `MXZXS01` | 燐盾 `wisp_aegis` | ウィスプ | 対象外・固定絵なし | — | 変更なし |

### カース（9種）

| 管理番号 | カード名とID | クラス・由来等 | 現行の判定と根拠 | 前回試作の判定 | 今回の対応 |
|---|---|---|---|---|---|
| `XXHXH01` | 烙印 `curse_brand` | 特殊 | 対象外・烙印 | — | 変更なし |
| `XXHXH02` | 後悔 `curse_regret` | 特殊 | 対象外・壊れた懐中時計 | — | 変更なし |
| `XXHXH03` | 重荷 `curse_burden` | 特殊 | 対象外・鉄球と鎖 | — | 変更なし |
| `XXHXH04` | 強欲 `curse_avarice` | 特殊 | 対象外・髑髏の錠 | — | 変更なし |
| `XXHXH05` | 恐怖 `curse_dread` | 特殊 | 対象外・暗い森の目 | 対象外・森の影 | 変更なし |
| `XXHXH06` | 眩暈 `curse_vertigo` | 特殊 | 対象外・螺旋の階段 | — | 変更なし |
| `XXHXH07` | 鈍痛 `curse_ache` | 特殊 | 対象外・棘に覆われた心臓 | — | 変更なし |
| `XXHXH08` | 忘却 `curse_oblivion` | 特殊 | 対象外・散る本 | — | 変更なし |
| `XXHXH09` | 断絶 `curse_severance` | 特殊 | 対象外・断たれた鎖 | — | 変更なし |

### 敵行動（64種）

| 管理番号 | カード名とID | クラス・由来等 | 現行の判定と根拠 | 前回試作の判定 | 今回の対応 |
|---|---|---|---|---|---|
| `M1BXA01` | 猛撃 `enemy_guardian_golem_fierce_bash` | ガーディアン・ゴーレム | 対象外・持ち主の自動絵 | 対象外・ガーディアン・ゴーレムの案 | 変更なし |
| `M1BXA02` | 双撃 `enemy_guardian_golem_twin_slam` | ガーディアン・ゴーレム | 対象外・持ち主の自動絵 | 対象外・ガーディアン・ゴーレムの案 | 変更なし |
| `M1BXA03` | 分裂 `enemy_six_ghost_divider` | シックスゴースト | 対象外・持ち主の自動絵 | 対象外・シックスゴーストの案 | 変更なし |
| `M1BXA04` | 業火 `enemy_six_ghost_inferno` | シックスゴースト | 対象外・持ち主の自動絵 | 対象外・シックスゴーストの案 | 変更なし |
| `M1BXA05` | 叩き潰し `enemy_slime_king_slam` | キング・スライム | 対象外・持ち主の自動絵 | 対象外・キング・スライムの案 | 変更なし |
| `M1BXS01` | 防御形態 `enemy_guardian_golem_defensive_mode` | ガーディアン・ゴーレム | 対象外・持ち主の自動絵 | 対象外・ガーディアン・ゴーレムの案 | 変更なし |
| `M1BXS02` | 鼓舞 `enemy_six_ghost_embolden` | シックスゴースト | 対象外・持ち主の自動絵 | 対象外・シックスゴーストの案 | 変更なし |
| `M1BXS03` | 分裂 `enemy_slime_king_divide` | キング・スライム | 対象外・持ち主の自動絵 | 対象外・キング・スライムの案 | 変更なし |
| `M1BXS04` | 咆哮 `enemy_slime_king_roar` | キング・スライム | 対象外・持ち主の自動絵 | 対象外・キング・スライムの案 | 変更なし |
| `M1BXS05` | 怨嗟 `enemy_six_ghost_grudge` | シックスゴースト・開幕 | 対象外・持ち主の自動絵 | 対象外・シックスゴーストの案 | 変更なし |
| `M1FXA01` | 突進 `enemy_hobgoblin_rush` | ホブゴブリン | 対象外・持ち主の自動絵 | 対象外・ホブゴブリンの案 | 変更なし |
| `M1FXA02` | 鉄拳 `enemy_iron_golem_a_iron_fist` | アイアン・ゴーレム A | 対象外・持ち主の自動絵 | 対象外・アイアン・ゴーレム Aの案 | 変更なし |
| `M1FXA03` | 鉄槌 `enemy_iron_golem_b_hammer_swing` | アイアン・ゴーレム B | 対象外・持ち主の自動絵 | 対象外・アイアン・ゴーレム Bの案 | 変更なし |
| `M1FXA04` | 要塞化 `enemy_iron_golem_c_fortify` | アイアン・ゴーレム C | 対象外・持ち主の自動絵 | 対象外・アイアン・ゴーレム Cの案 | 変更なし |
| `M1FXA05` | 地鳴らし `enemy_iron_golem_c_ground_pound` | アイアン・ゴーレム C | 対象外・持ち主の自動絵 | 対象外・アイアン・ゴーレム Cの案 | 変更なし |
| `M1FXA06` | 火炎の息 `enemy_sleeping_dragon_fire_breath` | 眠れる竜 | 対象外・持ち主の自動絵 | 対象外・眠れる竜の案 | 変更なし |
| `M1FXA07` | 尾の一撃 `enemy_sleeping_dragon_tail_swipe` | 眠れる竜 | 対象外・持ち主の自動絵 | 対象外・眠れる竜の案 | 変更なし |
| `M1FXS01` | 咆哮 `enemy_hobgoblin_bellow` | ホブゴブリン | 対象外・持ち主の自動絵 | 対象外・ホブゴブリンの案 | 変更なし |
| `M1FXS02` | 装甲 `enemy_iron_golem_a_plating` | アイアン・ゴーレム A | 対象外・持ち主の自動絵 | 対象外・アイアン・ゴーレム Aの案 | 変更なし |
| `M1FXS03` | 過熱 `enemy_iron_golem_b_overheat` | アイアン・ゴーレム B | 対象外・持ち主の自動絵 | 対象外・アイアン・ゴーレム Bの案 | 変更なし |
| `M1FXS04` | まどろみ `enemy_sleeping_dragon_slumber` | 眠れる竜・開幕 | 対象外・持ち主の自動絵 | 対象外・眠れる竜の案 | 変更なし |
| `M1ZXA01` | 背刺し `enemy_bandit_backstab` | バンディット | 対象外・持ち主の自動絵 | 対象外・バンディットの案 | 変更なし |
| `M1ZXA02` | 跳ね回り `enemy_big_slime_bounce` | ビッグ・スライム | 対象外・持ち主の自動絵 | 対象外・ビッグ・スライムの案 | 変更なし |
| `M1ZXA03` | 急降下 `enemy_cave_bat_b_dive` | ケーブ・バット B | 対象外・持ち主の自動絵 | 対象外・ケーブ・バット Bの案 | 変更なし |
| `M1ZXA04` | 闇の一撃 `enemy_dark_cultist_dark_strike` | ダーク・カルティスト | 対象外・持ち主の自動絵 | 対象外・ダーク・カルティストの案 | 変更なし |
| `M1ZXA05` | 投げナイフ `enemy_goblin_c_throw_knife` | ゴブリン C | 対象外・持ち主の自動絵 | 対象外・ゴブリン Cの案 | 変更なし |
| `M1ZXA06` | 棍棒打ち `enemy_ogre_club_smash` | オーガ | 対象外・持ち主の自動絵 | 対象外・オーガの案 | 変更なし |
| `M1ZXA07` | 火炎体当たり `enemy_slime_spike_s_flame_tackle` | スパイク・スライム | 対象外・持ち主の自動絵 | 対象外・スパイク・スライムの案 | 変更なし |
| `M1ZXS01` | 雄叫び `enemy_blue_orc_war_cry` | ブルー・オーク | 対象外・持ち主の自動絵 | 対象外・ブルー・オークの案 | 変更なし |
| `M1ZXS02` | 金切り声 `enemy_cave_bat_a_screech` | ケーブ・バット A | 対象外・持ち主の自動絵 | 対象外・ケーブ・バット Aの案 | 変更なし |
| `M1ZXS03` | 詠唱 `enemy_dark_cultist_incantation` | ダーク・カルティスト・開幕 | 対象外・持ち主の自動絵 | 対象外・ダーク・カルティストの案 | 変更なし |
| `M1ZXS04` | 遠吠え `enemy_dire_wolf_howl` | ダイア・ウルフ | 対象外・持ち主の自動絵 | 対象外・ダイア・ウルフの案 | 変更なし |
| `M1ZXS05` | 挑発 `enemy_goblin_a_taunt` | ゴブリン A | 対象外・持ち主の自動絵 | 対象外・ゴブリン Aの案 | 変更なし |
| `M1ZXS06` | 隠れる `enemy_goblin_b_hide` | ゴブリン B | 対象外・持ち主の自動絵 | 対象外・ゴブリン Bの案 | 変更なし |
| `M1ZXS07` | 咆哮 `enemy_jaw_worm_bellow` | ジョウ・ワーム | 対象外・持ち主の自動絵 | 対象外・ジョウ・ワームの案 | 変更なし |
| `M1ZXS08` | 丸まる `enemy_louse_red_curl` | レッド・ラウス | 対象外・持ち主の自動絵 | 対象外・レッド・ラウスの案 | 変更なし |
| `M1ZXS09` | 胞子雲 `enemy_mushroom_a_spore_cloud` | マッシュルーム A | 対象外・持ち主の自動絵 | 対象外・マッシュルーム Aの案 | 変更なし |
| `M1ZXS10` | 胞子の衣 `enemy_mushroom_b_sporecoat` | マッシュルーム B | 対象外・持ち主の自動絵 | 対象外・マッシュルーム Bの案 | 変更なし |
| `M1ZXS11` | 激昂 `enemy_red_orc_rage` | レッド・オーク | 対象外・持ち主の自動絵 | 対象外・レッド・オークの案 | 変更なし |
| `M1ZXS12` | 舐める `enemy_slime_acid_s_lick` | アシッド・スライム | 対象外・持ち主の自動絵 | 対象外・アシッド・スライムの案 | 変更なし |
| `M1ZXS13` | すり取り `enemy_bandit_pickpocket` | バンディット・開幕 | 対象外・持ち主の自動絵 | 対象外・バンディットの案 | 変更なし |
| `M2BXA01` | 突撃 `enemy_act2_boss_charge` | 機兵隊長 | 対象外・持ち主の自動絵 | 対象外・機兵隊長の案 | 変更なし |
| `M2BXA02` | 一斉射撃 `enemy_act2_boss_volley` | 機兵隊長 | 対象外・持ち主の自動絵 | 対象外・機兵隊長の案 | 変更なし |
| `M2BXS01` | 要塞化 `enemy_act2_boss_fortify` | 機兵隊長 | 対象外・持ち主の自動絵 | 対象外・機兵隊長の案 | 変更なし |
| `M2FXA01` | 重撃 `enemy_act2_elite_heavy` | 重装機兵 | 対象外・持ち主の自動絵 | 対象外・重装機兵の案 | 変更なし |
| `M2FXS01` | 構え `enemy_act2_elite_stance` | 重装機兵 | 対象外・持ち主の自動絵 | 対象外・重装機兵の案 | 変更なし |
| `M2ZXA01` | 叩きつけ `enemy_act2_brute_smash` | 剛拳 | 対象外・持ち主の自動絵 | 対象外・剛拳の案 | 変更なし |
| `M2ZXA02` | 斬撃 `enemy_act2_grunt_slash` | 鋼兵 | 対象外・持ち主の自動絵 | 対象外・鋼兵の案 | 変更なし |
| `M3BXA01` | 嵐撃 `enemy_act3_boss_storm` | 終焉の王 | 対象外・持ち主の自動絵 | 対象外・終焉の王の案 | 変更なし |
| `M3BXA02` | 憤怒 `enemy_act3_boss_wrath` | 終焉の王 | 対象外・持ち主の自動絵 | 対象外・終焉の王の案 | 変更なし |
| `M3BXS01` | 防壁 `enemy_act3_boss_bulwark` | 終焉の王 | 対象外・持ち主の自動絵 | 対象外・終焉の王の案 | 変更なし |
| `M3FXA01` | 処刑 `enemy_act3_elite_execute` | 深淵の執行者 | 対象外・持ち主の自動絵 | 対象外・深淵の執行者の案 | 変更なし |
| `M3FXS01` | 城壁 `enemy_act3_elite_rampart` | 深淵の執行者 | 対象外・持ち主の自動絵 | 対象外・深淵の執行者の案 | 変更なし |
| `M3FXS02` | 宣告 `enemy_act3_elite_verdict` | 深淵の執行者・開幕 | 対象外・持ち主の自動絵 | 対象外・深淵の執行者の案 | 変更なし |
| `M3ZXA01` | 粉砕 `enemy_act3_brute_crush` | 闇鎧騎士 | 対象外・持ち主の自動絵 | 対象外・闇鎧騎士の案 | 変更なし |
| `M3ZXA02` | 刺突 `enemy_act3_grunt_pierce` | 闇兵 | 対象外・持ち主の自動絵 | 対象外・闇兵の案 | 変更なし |
| `MXWXA01` | 通常攻撃 `enemy_common_attack` | 共通34体 | 対象外・持ち主の自動絵 | 対象外・鋼兵の案 | 持ち主単位の案 |
| `MXWXA02` | 連続攻撃 `enemy_common_double_attack` | 共通6体 | 対象外・持ち主の自動絵 | 対象外・ゴブリン Aの案 | 持ち主単位の案 |
| `MXWXA03` | 強攻撃 `enemy_common_heavy_attack` | 共通10体 | 対象外・持ち主の自動絵 | 対象外・眠れる竜の案 | 持ち主単位の案 |
| `MXWXS01` | 臨戦態勢 `enemy_common_prepare` | 共通13体 | 対象外・持ち主の自動絵 | 対象外・ダイア・ウルフの案 | 持ち主単位の案 |
| `MXWXS02` | 通常防御 `enemy_common_defend` | 共通34体 | 対象外・持ち主の自動絵 | 対象外・ガーディアン・ゴーレムの案 | 持ち主単位の案 |
| `MXWXS03` | 強防御 `enemy_common_heavy_defend` | 共通8体 | 対象外・持ち主の自動絵 | 対象外・キング・スライムの案 | 持ち主単位の案 |
| `MXWXS04` | 攻勢強化 `enemy_common_strengthen` | 共通5体 | 対象外・持ち主の自動絵 | 対象外・オーガの案 | 持ち主単位の案 |
| `MXWXS05` | 萎縮付与 `enemy_common_weaken` | 共通5体 | 対象外・持ち主の自動絵 | 対象外・シックスゴーストの案 | 持ち主単位の案 |
