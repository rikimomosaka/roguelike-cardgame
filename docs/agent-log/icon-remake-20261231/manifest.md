# UIアイコンの選定表と素材の棚卸し　2026-12-31

**43点すべて選定前。** [01–27 行動予告とシステム](sheet-remake-1.png)　[28–43 戦闘・地図・休憩](sheet-remake-2.png)　[採用済みの状態49点](sheet-status-adopted.png)　[作業報告](../2026-12-31-codex-icon-replace-remake-result.md)

画像は左から既存拡大、提案拡大、提案実寸の暗地・明地。100%で開くと実寸を確認できる。既存16pxは8倍、30・32pxは4倍、48pxは3倍の最近傍表示。名前から提案PNG、IDから現行PNGを開ける。選定欄では各行の「□」を1つ「■」に変える。

## 全8カテゴリ・192ファイル

[表示用の実ファイル](../../../src/Client/public/assets/icons/) と [パスの定義](../../../src/Client/src/presentation/assets.ts) を照合した。寸法はPNGの縦横（正方形は一辺）と舞台のCSS px。端末の物理画素数や舞台全体の縮尺は含めない。状態はこの作業後の寸法。状態以外の140点は変更していない。

| カテゴリ | 点数 | 現行素材 | 主な表示場所と表示サイズ | 参照・今回の扱い |
|---|---:|---|---|---|
| intent | 8 | 16px | 敵の頭上の予告32px、攻撃見込み24px、行動の記録28px、戦闘記録の小印24px | `IntentIconId`・`intentIcon`。提案30px |
| system | 19 | 16px | 上部バー・休憩・商人32px、時間・帯電・値札16px、報酬の金貨48px。旧メニューは34px枠の80% | `SystemIconId`・`systemIcon`。提案30px |
| battle | 3 | 32px | 旧戦闘の original テーマ64px、v2の除外32px | `BattleIconId`・`battleIcon`・`battlePile`。提案32px |
| map | 9 | 32px | v2地図の通常マス32px（小画面40px）、次の候補・開始時のマス・ボス64px、凡例・経路32px | `MapIconId`・`mapIcon`。提案32px |
| scene | 4 | 48pxが3点、288×48が1点 | 旧休憩の薪と炎を192px枠で合成、回復は38px枠の86% | `SceneArtId`・`sceneArt`。提案48px。炎は1コマのみ |
| relics | 64 | 32px | 持ち物・上部バー32px、商人・報酬・デッキ64px、戦闘記録28px | `relicIcon`。個々のレリックを描くアイテム絵のため対象外 |
| potions | 33 | 32px | 戦闘の持ち物32／48px、商人・報酬64px、記録28px | `potionIcon`。個々のポーションを描くアイテム絵のため対象外 |
| status | 52 | 30pxが49点、16pxが3点 | 状態30px、標的・亀裂などの付与予告32px、戦闘記録24／28px、場の標的16px | `statusIcon`。作業1の採用分と下記の旧規格3点。全点を提案から除外 |

- 旧規格の `block` は旧戦闘のHP脇の盾32px、`on_hit` はカード説明の被弾時の印1.15em、`status_unknown` は未知の状態の代替。原画と表示用PNGは維持した。
- 状態以外のUI用5カテゴリは型とファイル名が全件一致。旧画面とv2で別の絵を使う場所がある。v2の山札・捨札・デッキは `v2/ui/cardBackIcons.ts` が描く38pxの印、旧戦闘の character テーマは `ui/battle/common/` を使う。いずれも今回のPNGの範囲外。
- 表で直接参照未確認とした6点は型とファイルを確認し、実在するUI素材として提案に含めた。アイテムは開発版の差し替え、別名、強化版での共用があるため、点数は定義ID数とは異なる。
- 主な確認先は [予告と状態](../../../src/Client/src/v2/battle/Actor.tsx)、[予告への変換](../../../src/Client/src/screens/battleScreen/dtoAdapter.ts)、[戦闘CSS](../../../src/Client/src/v2/styles/battle.css)、[共通CSS](../../../src/Client/src/v2/styles/pixel.css)、[地図とランのCSS](../../../src/Client/src/v2/styles/run.css)、[小画面](../../../src/Client/src/v2/styles/compact.css)、[上部バー](../../../src/Client/src/v2/run/RunHeader.tsx)、[報酬](../../../src/Client/src/v2/run/RewardLayer.tsx)、[旧戦闘](../../../src/Client/src/screens/BattleScreen.css)、[旧休憩](../../../src/Client/src/screens/RestScreen.css)。

## 43点の選定

| 番号 | 日本語名 | カテゴリ/id | 現行サイズ・表示場所 | 提案モチーフ | 生成回数 | 選定 |
|---:|---|---|---|---|---:|---|
| 01 | [単体攻撃予告](proposals/intent/attack.png) | [`intent/attack`](../../../src/Client/public/assets/icons/intent/attack.png) | 16×16・頭上の攻撃対象別予告32px、戦闘記録でも使用 | 赤い照準の中心を貫く一本の銀剣。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 02 | [ランダム攻撃予告](proposals/intent/attack_random.png) | [`intent/attack_random`](../../../src/Client/public/assets/icons/intent/attack_random.png) | 16×16・頭上の攻撃対象別予告32px、戦闘記録でも使用 | 左上へ向く剣と、行き先を入れ替える金の分岐矢印。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 03 | [全体攻撃予告](proposals/intent/attack_all.png) | [`intent/attack_all`](../../../src/Client/public/assets/icons/intent/attack_all.png) | 16×16・頭上の攻撃対象別予告32px、戦闘記録でも使用 | 赤い斬撃の弧で結んだ扇状の三本の剣。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 04 | [防御予告](proposals/intent/block.png) | [`intent/block`](../../../src/Client/public/assets/icons/intent/block.png) | 16×16・頭上のブロック予告32px、記録の盾24px | 太い銀の縁と真鍮の横帯がある黒鉄の盾。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 05 | [強化予告](proposals/intent/buff.png) | [`intent/buff`](../../../src/Client/public/assets/icons/intent/buff.png) | 16×16・頭上の強化予告32px | 古金の上矢印と両脇に昇る光。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 06 | [弱体化予告](proposals/intent/debuff.png) | [`intent/debuff`](../../../src/Client/public/assets/icons/intent/debuff.png) | 16×16・頭上の弱体化予告32px | 暗紫の下矢印が地面を砕く。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 07 | [回復予告](proposals/intent/heal.png) | [`intent/heal`](../../../src/Client/public/assets/icons/intent/heal.png) | 16×16・頭上の回復予告32px | 左上の白い光を受ける紅玉のハート。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 08 | [蓄電刻印予告](proposals/intent/engrave_charge.png) | [`intent/engrave_charge`](../../../src/Client/public/assets/icons/intent/engrave_charge.png) | 16×16・頭上の刻印チャージ予告32px、記録24px | 紫の刻印板に青緑の閃光を刻む。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 09 | [ラン放棄](proposals/system/abandon.png) | [`system/abandon`](../../../src/Client/public/assets/icons/system/abandon.png) | 16×16・旧メニューのラン放棄（34px枠の80%） | 裂けて四方に離れた赤銅の交差印。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 10 | [図鑑](proposals/system/bestiary.png) | [`system/bestiary`](../../../src/Client/public/assets/icons/system/bestiary.png) | 16×16・型に登録。画面からの直接参照は未確認 | 表紙に金の星が光る革装の古書。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 11 | [帯電](proposals/system/charge.png) | [`system/charge`](../../../src/Client/public/assets/icons/system/charge.png) | 16×16・カード文、戦場の雷雨・予告の稲妻16px | 青緑の結晶のように鋭く折れた稲妻。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 12 | [閉じる](proposals/system/close.png) | [`system/close`](../../../src/Client/public/assets/icons/system/close.png) | 16×16・型に登録。画面からの直接参照は未確認 | 継ぎ目のない深紅の交差印。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 13 | [続ける](proposals/system/continue.png) | [`system/continue`](../../../src/Client/public/assets/icons/system/continue.png) | 16×16・旧メニューの続行（34px枠の80%） | 右向きのエメラルドの再生ボタン。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 14 | [デッキ](proposals/system/deck.png) | [`system/deck`](../../../src/Client/public/assets/icons/system/deck.png) | 16×16・旧上部バー32px、旧報酬のデッキ確認 | 銀の四芒星を刻んだ青いカード2枚。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 15 | [カード削除](proposals/system/discard.png) | [`system/discard`](../../../src/Client/public/assets/icons/system/discard.png) | 16×16・商人の削除32px | 赤い輪の握りと鈍い銀刃の鋏。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 16 | [ゴールド](proposals/system/gold.png) | [`system/gold`](../../../src/Client/public/assets/icons/system/gold.png) | 16×16・上部バー32px、商店16px、報酬48px | 高さの違う小さな金貨の積み重ね。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 17 | [読み込み中](proposals/system/loading.png) | [`system/loading`](../../../src/Client/public/assets/icons/system/loading.png) | 16×16・型に登録。画面からの直接参照は未確認 | 黒鉄の枠で金色の砂が落ちる砂時計。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 18 | [ロック](proposals/system/lock.png) | [`system/lock`](../../../src/Client/public/assets/icons/system/lock.png) | 16×16・型に登録。画面からの直接参照は未確認 | 太い銀のつると大きな鍵穴の錠前。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 19 | [地図](proposals/system/map.png) | [`system/map`](../../../src/Client/public/assets/icons/system/map.png) | 16×16・上部バー32px、旧メニュー | 赤い封蝋を押した羊皮紙の巻物。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 20 | [商人](proposals/system/merchant.png) | [`system/merchant`](../../../src/Client/public/assets/icons/system/merchant.png) | 16×16・旧商店の店主（64px枠の92%） | 金縁の紺のフードの奥からのぞく両目。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 21 | [休憩](proposals/system/rest.png) | [`system/rest`](../../../src/Client/public/assets/icons/system/rest.png) | 16×16・休憩の選択肢32px | 深い赤の座面と木のそり脚の揺り椅子。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 22 | [カード報酬](proposals/system/reward.png) | [`system/reward`](../../../src/Client/public/assets/icons/system/reward.png) | 16×16・旧報酬のカード（38px枠の80%） | 金の菱形が輝く赤い扇状のカード3枚。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 23 | [ゴールド報酬](proposals/system/reward_gold.png) | [`system/reward_gold`](../../../src/Client/public/assets/icons/system/reward_gold.png) | 16×16・型に登録。画面からの直接参照は未確認 | 口を開けた金袋とあふれる金貨。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 24 | [設定](proposals/system/settings.png) | [`system/settings`](../../../src/Client/public/assets/icons/system/settings.png) | 16×16・上部バー32px、旧メニュー | 八つの歯と中心の穴が際立つ銀の歯車。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 25 | [経過時間](proposals/system/time.png) | [`system/time`](../../../src/Client/public/assets/icons/system/time.png) | 16×16・上部バーの経過時間16px | 白い文字盤と針を備えた金の懐中時計。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 26 | [使用不可](proposals/system/unavailable.png) | [`system/unavailable`](../../../src/Client/public/assets/icons/system/unavailable.png) | 16×16・管理用の空画像に対する代替。表示寸法は呼び出し先による | 太い斜線を渡した赤い禁止の輪。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 27 | [カード強化](proposals/system/upgrade.png) | [`system/upgrade`](../../../src/Client/public/assets/icons/system/upgrade.png) | 16×16・休憩の強化32px、旧休憩でも使用 | 金床を叩く槌と橙色の火花。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 28 | [山札](proposals/battle/pile_draw.png) | [`battle/pile_draw`](../../../src/Client/public/assets/icons/battle/pile_draw.png) | 32×32・旧戦闘の山札64px（original テーマ） | 青い星紋の背を揃えた厚いカードの山。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 29 | [墓地（捨札）](proposals/battle/pile_discard.png) | [`battle/pile_discard`](../../../src/Client/public/assets/icons/battle/pile_discard.png) | 32×32・旧戦闘の捨札64px（original テーマ） | くすんだ青の札がのぞく縦溝の鉄箱。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 30 | [除外](proposals/battle/pile_exhaust.png) | [`battle/pile_exhaust`](../../../src/Client/public/assets/icons/battle/pile_exhaust.png) | 32×32・戦闘の除外32px、旧戦闘64px（original テーマ） | 暗い中心へ巻き込む紫の渦。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 31 | [開始地点](proposals/map/start.png) | [`map/start`](../../../src/Client/public/assets/icons/map/start.png) | 32×32・開始マス64px、経路32px | 石台から右へなびく真紅の旗。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 32 | [通常敵](proposals/map/enemy.png) | [`map/enemy`](../../../src/Client/public/assets/icons/map/enemy.png) | 32×32・地図32／40／64px、経路32px | 簡素な鉄の柄で交差する銀の二刀。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 33 | [強敵](proposals/map/elite.png) | [`map/elite`](../../../src/Client/public/assets/icons/map/elite.png) | 32×32・地図32／40／64px、経路32px | 赤い宝玉を中央に据えた金の双剣。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 34 | [ボス](proposals/map/boss.png) | [`map/boss`](../../../src/Client/public/assets/icons/map/boss.png) | 32×32・ボスのマス64px、経路32px | 尖塔と王冠を頂く紫の玉座。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 35 | [イベント](proposals/map/event.png) | [`map/event`](../../../src/Client/public/assets/icons/map/event.png) | 32×32・地図32／40／64px、経路32px | 古金の円盤に強く輝く四芒の星。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 36 | [商人の店](proposals/map/merchant.png) | [`map/merchant`](../../../src/Client/public/assets/icons/map/merchant.png) | 32×32・地図32／40／64px、経路32px | 緑と金の縞の日よけを掛けた店車。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 37 | [休憩地点](proposals/map/rest.png) | [`map/rest`](../../../src/Client/public/assets/icons/map/rest.png) | 32×32・地図32／40／64px、経路32px | 丸石で囲んだ橙色の焚き火。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 38 | [宝箱](proposals/map/treasure.png) | [`map/treasure`](../../../src/Client/public/assets/icons/map/treasure.png) | 32×32・地図32／40／64px、経路32px | 金の帯をかけた栗色の宝箱と大きな錠前。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 39 | [未判明の地点](proposals/map/unknown.png) | [`map/unknown`](../../../src/Client/public/assets/icons/map/unknown.png) | 32×32・地図32／40／64px、経路32px | 半ば影に覆われた羊皮紙に閉じた目。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 40 | [焚き火（全景）](proposals/scene/rest_fire.png) | [`scene/rest_fire`](../../../src/Client/public/assets/icons/scene/rest_fire.png) | 48×48・型に登録。画面からの直接参照は未確認 | 炭火の薪に金色の炎が立ちのぼる。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 41 | [焚き火の炎](proposals/scene/rest_flame.png) | [`scene/rest_flame`](../../../src/Client/public/assets/icons/scene/rest_flame.png) | 288×48（48角×6）・旧休憩の焚き火192px枠、炎の6コマ | 紅から白へ燃え上がる三筋の火。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 42 | [焚き火の薪](proposals/scene/rest_logs.png) | [`scene/rest_logs`](../../../src/Client/public/assets/icons/scene/rest_logs.png) | 48×48・旧休憩の焚き火192px枠、薪の下絵 | 年輪の見える太い薪を放射状に組む。 | 1 | □ 採用　□ 既存継続　□ 別案 |
| 43 | [休んで回復](proposals/scene/rest_heal.png) | [`scene/rest_heal`](../../../src/Client/public/assets/icons/scene/rest_heal.png) | 48×48・旧休憩の回復（38px枠の86%） | 紫雲に浮かぶ金の三日月と二つの星。 | 1 | □ 採用　□ 既存継続　□ 別案 |

## 生成指示の記録

内蔵画像生成を透過指定で1点につき1回使用した。計43回、再生成なし。既存絵を見て、その意味を個別の英文で指定した。文字を使わず、02の疑問符は分岐矢印、35の感嘆符は光る星、39の疑問符は閉じた目に置き換えた。08の「蓄電刻印」は刻印チャージ予告、11の「帯電」はカードなどに付く数の印。41の既存欄は6コマのうち先頭。41・42は組み合わせる前のデザイン確認用で、採用時にはコマの制作と重ね位置の調整が必要。

<details>
<summary>共通文と個別の主題（全43件）</summary>

`{n}` は提案の一辺、`{m}` はその値から4を引いた数、`{subject}` は下の各行の英文。生成時は `transparent_background=true`。生成後の縮小、色の整理と個別調整は作業報告に記載した。

```text
Use case: stylized-concept. Draw ONE original dark fantasy dungeon card RPG interface sprite for a Japanese game. A very small LOW RESOLUTION {n}x{n} pixel art icon enlarged hugely by nearest neighbor on a square transparent canvas. Only {n} large square pixels across! Use a compact approximately square {m}x{m} silhouette centered with two empty pixels on all sides. A single strong silhouette for instant readability on dark navy at postage stamp size. Serious, weighty, beautifully hand-crafted. Black iron shadows, burnished silver, aged gold, deep jewel colors. Brilliant top left rim lights, thick continuous ink-black outline and broad stepped facets, clean sharp chunky pixel clusters. Limited 20-28 colors. No dithering. Make each defining feature at least 3 sprite pixels thick. Keep important details away from bottom right where the game adds a badge.
Subject: {subject}
Absolutely NO text, lettering, digits, punctuation, glyphs, runes or watermark. No frame around the canvas, no UI tile, no backing plate, floor, scenery, shadows on ground, smoky haze, floating dust, stray pixels, smooth strokes or gradients. No cute, toy or casual look. Entire object fully visible and isolated with real transparent alpha. Only this one sprite.
```

- 01 `intent/attack`　ONE silver broadsword with antique gold guard rising diagonally from bottom left to upper right, passing through the center of a THICK crimson circular targeting sight with four short radial notches behind it. Clear open gaps, just one target and one sword.
- 02 `intent/attack_random`　A short broad silver sword pointing to upper LEFT from lower center. Beside the blade at upper right, two very prominent thick golden shuffle arrows cross paths and fork in different directions, like branching unpredictable attacks. Clearly separate silver sword and two bold golden arrowheads. No target or circle.
- 03 `intent/attack_all`　THREE distinct broad silver blades with dark red cores, sharing one golden guard near bottom center, spread in a wide symmetrical fan aiming left, straight up and right. A wide sweeping blood red crescent slash joins them from side to side, hitting everyone. No circle.
- 04 `intent/block`　One squat heavy heater shield straight on with dark gunmetal face, massive silver beveled rim, raised bright vertical silver spine, one horizontal brass band held by large rivets. No jewel or crest.
- 05 `intent/buff`　A single extremely bold faceted golden arrow pointing straight UP, broad triangular head and chunky shaft with amber shadows. A pair of pale gold four-point glints rising beside its shoulders. Clear iconic upward silhouette.
- 06 `intent/debuff`　A single extremely bold amethyst arrow pointing straight DOWN. Wide faceted purple arrowhead, thick purple shaft. Two jagged violet shards kicking up from its low tip like a shattering impact. Clear oppressive downward silhouette.
- 07 `intent/heal`　One big faceted garnet red heart with rich raspberry facets, deep burgundy shadow side, a strong ivory pink four-point healing shine on its upper left lobe. Clean unmistakable heart shape with a deep top notch. No wings.
- 08 `intent/engrave_charge`　A thick obsidian square tablet with amethyst beveled raised edges and an enormous turquoise white four-point starburst being cut into the front face. Deep turquoise trailing groove cuts diagonally out of the stone at upper right. This is an enchanted engraving, not a book.
- 09 `system/abandon`　An abandoned run: two broad diagonal bars of deep red cracked metal forming a huge broken cancellation cross. Snapped at center into FOUR chunky jagged pieces separated by a very visible empty space. Orange fractured edges. No circle.
- 10 `system/bestiary`　One closed thick brown leather bestiary grimoire seen at a slight angle, gilt reinforced corners, ivory page block at bottom and a single large four-point amber compass star embossed in the center of the cover. No clasp, no writing.
- 11 `system/charge`　One very broad brilliant turquoise lightning bolt jaggedly descending from upper right to lower left. Faceted like cut emerald, cyan-white hot center, cold dark teal shadow edge. A very clear zigzag, no other elements.
- 12 `system/close`　One solid, unbroken deep ruby red beveled diagonal close cross formed of two thick symmetrical metal bars fused at center. Glossy ruby facets with sharp corners. No circle, no cracks, no gaps.
- 13 `system/continue`　An emerald green PLAY button. One huge RIGHT-pointing triangular gemstone with slightly clipped corners seated inside a fitted antique gold triangular bezel with an iron underside. Absolutely clear play silhouette.
- 14 `system/deck`　Exactly TWO separate offset upright portrait playing cards showing their dark sapphire-blue backs with thin silver borders and large white silver four-pointed compass star emblem. Rear one tilted left, front one upright. Flat front view, clear overlap.
- 15 `system/discard`　An open pair of stout silver scissors, two long sharp silver blades pointing up in a V, round antique brass pivot, two LARGE crimson red handles with black hollow centers below. No card.
- 16 `system/gold`　Two tight stacks of thick shiny gold coins viewed from slightly above, tall tower on right and shorter two coins on left. Each coin has a crisp dark separation, a broad gleam and a plain raised rim. No marks or bag.
- 17 `system/loading`　A single upright hourglass, two broad caps of aged bronze joined by two iron pillars, luminous pale silver glass enclosing bright golden sand falling through a narrow throat. Distinct triangular upper and lower bulbs.
- 18 `system/lock`　A stout closed padlock, heavy silver U-shaped shackle with clearly visible open space under arch, solid antique gold body with a single oversize pitch-black keyhole cutout.
- 19 `system/map`　An old ivory parchment world map rolled into a scroll tilted diagonally from bottom left to top right. Thick curled ends, a dark red ribbon and a large round vermilion wax seal at the center. No markings.
- 20 `system/merchant`　Bust of one mysterious itinerant merchant in a deep midnight indigo hood trimmed in rich old gold, bright pale eyes glinting inside completely black face opening, heavy folded cloak with a single turquoise clasp. No face details or smile.
- 21 `system/rest`　A clearly recognizable high backed dark oak rocking chair with stout wooden arms, broad red velvet seat cushion and TWO sweeping long curved rocking runners visible below. Three-quarter view facing left, golden light on wood edges. Empty chair.
- 22 `system/reward`　A fan of THREE portrait fantasy playing cards with rich crimson backs, thick ivory gold borders and a single large gleaming golden diamond on the center card. Distinct red and cream card corners. No coins.
- 23 `system/reward_gold`　A bulging open burgundy leather treasure pouch with thick golden drawstring overflowing with a mound of brilliant round gold coins. One coin tumbling out at left. Coin faces blank. Emphasize the bright treasure at the top.
- 24 `system/settings`　One bold circular steel gear viewed exactly face-on. Eight huge squared-off teeth, luminous beveled silver rim, black iron recesses with thin antique brass inner ring around a very large hollow transparent center.
- 25 `system/time`　Antique gold pocket watch with thick wind-up suspension loop at top, round ivory dial and two very bold black hands pointing up and right. Just four small metal studs at quarter hours. Absolutely blank dial without numerals or letters.
- 26 `system/unavailable`　A single red prohibition sign in the shape of a thick crimson enamel circular ring crossed by one wide diagonal slash from top left to bottom right. Two transparent open spaces. Heavy red bevel with pale highlights.
- 27 `system/upgrade`　A chunky dark steel blacksmith anvil at the bottom, a large steel hammer with brown handle angled above it striking the anvil, a bright orange impact spark on the left. Strong silhouettes separated by open gaps.
- 28 `battle/pile_draw`　A THICK neat draw pile of many tightly stacked fantasy cards viewed from above at a slight angle. Sapphire blue back on top with bright silver four-point compass star and thin double silver trim. A thick stack of clearly separated pale layered edges visible along bottom and right. No loose cards.
- 29 `battle/pile_discard`　A short fluted open iron waste bin seen from the front with three spent blue cards poking out at different angles in a fan, each shows a silver four-point star on a faded blue back. Bright raised lip halfway up the image. No lid.
- 30 `battle/pile_exhaust`　A bold spiral vortex of three intensely violet curved energy blades curling inward into a deep black void. Clear large center, sharp silver lilac highlights, broad angular sweeping arcs with dark gaps like a magical banishment portal viewed face on.
- 31 `map/start`　One dramatic crimson red pennant fluttering horizontally to the right from a dark spear pole with gold spearhead planted in a low mound of grey cobblestones. Thick wind-blown red folds, no insignia.
- 32 `map/enemy`　Two plain slightly curved silver sabres crossing in a strong diagonal cross, sharp tips pointing up, simple leather-bound hilts pointing down. Cold steel, no gold, gems or ornament, absolutely no backdrop.
- 33 `map/elite`　Two very broad ornate golden greatswords crossing diagonally, tips pointing upward. A HUGE faceted blood red ruby at their crossing in a winged spiked golden mount. Dominant fierce gold silhouette with crimson center.
- 34 `map/boss`　A sinister empty gothic throne viewed frontally, high purple upholstery, two tall black iron finials, massive silver armrests and a clear three-point gold crown above the seat. Ominous, imposing, simple.
- 35 `map/event`　A thick circular bronze medallion facing forward, dark copper enamel inset with one massive glowing raised four-point radiant golden star centered on its face. A dramatic flash of discovery. No writing or punctuation.
- 36 `map/merchant`　A tiny wooden traveling shop cart seen from the side with one huge gold-rimmed spoked wheel and a scalloped canopy with broad emerald green and gold vertical stripes. A single red apple on its counter. No people.
- 37 `map/rest`　One bold amber and vermilion campfire with a white hot center rising from a recognizable wide ring of large angular grey stones. Top two thirds is one bright flame. No ground or scenery.
- 38 `map/treasure`　One closed mahogany treasure chest with domed lid, chunky gold reinforcing straps and one huge centered golden lock with black keyhole. Slight three-quarter view. No coins or objects around.
- 39 `map/unknown`　Upright square of tattered aged ivory parchment with curled corners, a large solid dark symbol of a firmly CLOSED eyelid with three downward lashes across the middle, half in shadow. A mysterious unexplored location. No writing, no punctuation or map lines.
- 40 `scene/rest_fire`　A complete roaring campfire with a triangular golden orange blaze, three sharp flame tongues and an ivory core, atop a clearly visible crossed pile of stout charred cedar logs with copper end grain and bright ember seams. No rocks, ground or sparks.
- 41 `scene/rest_flame`　A single isolated roaring flame ONLY. Three bold tongues curl upwards, tall central one bends to the right, white hot core, bright golden yellow inside with orange and deep vermilion outer tongues. Rounded bottom tapering to one point. Absolutely no logs, embers or sparks.
- 42 `scene/rest_logs`　A campfire base of five stout charred oak logs in a radial crisscrossed campfire pile, cut ends with warm golden rings facing viewer, rough dark brown bark and glowing thin orange seams. Wide and low, viewed slightly from above. Wood ONLY, no fire, no flame, no stones.
- 43 `scene/rest_heal`　A luminous antique gold crescent moon with two pale gold four-pointed stars inside its opening on right. It rests atop a compact low bank of dusky purple night clouds. A quiet restful emblem. No face, no landscape.

</details>
