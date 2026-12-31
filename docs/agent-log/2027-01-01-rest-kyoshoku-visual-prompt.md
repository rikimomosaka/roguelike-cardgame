# 虚飾の廃都・休憩所の背景 `camp_kyoshoku.png` のビジュアルプロンプト（2027-01-01）

第2層「虚飾の廃都」の休憩所に使う背景 1 枚の、生成用プロンプトと構図の指定。絵を作るのはチャッピー（Codex）。画面の配線は同じ日の [報告書](2027-01-01-claude-rest-kyoshoku-result.md) を参照。

マスターの指示: 無人の都市の道でキャンプしているイメージ。土や森は描かない。焚き火をしていることと、焚き火の配置は変えない。デザインは、ほかの虚飾の背景を元にする。

## 1. 納品する絵

| 項目 | 決まり |
|---|---|
| ファイル | `src/Client/public/assets/v2/places/camp_kyoshoku.png`（この名前で配線済み） |
| 規格 | 480×320・96 色以内・不透明のパレット PNG（ほかの `places/` と同じ） |
| 原画 | 1536×1024（3:2）で描き、既存の `tools/art-pipeline` の面積平均の縮小と減色で規格に直す |
| 置いてはいけない物 | 使わない試作を `public/assets/v2/places/` に残さない（余った絵があるとテスト「この画面だけの絵は、どれもどこかで使っている」が落ちる） |

## 2. 焚き火の位置（変えられない所）

主人公と仲間の席・火の粉・火の光は、今の `night_camp.png` の焚き火の座標で決め打ちしてある。**絵のほうを座標に合わせる。** 座標は 480×320 の絵のドットで、左上が (0, 0)。

| 物 | 480×320 の座標 | 割合 | 1536×1024 の原画をそのまま縮める場合 |
|---|---|---|---|
| 火の足元の中心（薪の下・石の輪の中心の少し下） | (179, 222) | 左から 37%、上から 69% | (573, 710) |
| 炎と石の輪がすべて入る四角 | (146, 168)〜(212, 231) | 横 30〜44%、縦 53〜72% | (467, 538)〜(678, 739) |
| 炎の先 | y = 168 前後 | 上から 53% | y = 538 前後 |

- 許すずれは、480×320 で縦横とも 3 ドットまで。火の輪が四角からはみ出すと、手前や左右に立つ人の足と重なる。
- 生成した原画で火がずれた時は、位置が合うように原画を切り出してから縮める（`night_camp` も、原画の (27, 112) から 1368×912 を切り出して合わせてある）。切り出しても、比は 3:2 のままにする。
- 形も今の焚き火にそろえる: 低い石の輪（丸い石が 1 周）、交差した薪が 2〜3 本、炎は 1 つの束で、芯が淡い黄・外が橙。色の目安は、芯 `#FFE27A`、中 `#FFB030`、外 `#F07020`。ドラム缶・電気ストーブ・ガスの炎には替えない。

## 3. 人と窓が載る所（空けておく所）

- **下の半分（y = 155 から下）は、平らな路面だけ。** 最大で主人公 4 人と仲間 4 体が、火の左右・手前・奥に立つ。段差・水たまりの縁・車・ごみ・柵・線路を置かない。人の足元の目安は、奥が y = 168、左の奥が (54, 212)、左が (113, 226)、右が (249, 228)。
- **右の 4 割（x = 290 から右）は、暗く静かにする。** HP と「休む」「鍛える」の窓が載る。看板・明るい窓・強い反射を置かず、建物の影と暗い路地だけにする。境目を縦の線で切らず、闇へなじませる。
- 路面の始まる線は y = 150〜160。今の `night_camp` の地面の線（155 前後）と同じ高さにすると、立つ人の大きさと合う。
- 画面の形によって、絵の端が切れる（`places.ts` の `cropOf` の式を手で計算した値）。看板など見せたい物は、**x = 55〜290・y = 100〜150** に入れると、どの形でも見える。

| 舞台の形 | 見える所（絵のドット） | 上の帯に隠れるのは | 右の窓の左の端 |
|---|---|---|---|
| 1280×720（ふつうの PC） | x 11〜469、y 47〜304 | y 66 まで | x 306（スマホの大きさの時は 276） |
| 1584×720（横に長いスマホ） | x 11〜469、y 84〜292 | y 100 まで | x 313 |
| 1280×1024（縦に長い窓） | x 50〜430、y 11〜316 | y 27 まで | x 295 |

- 上の 2 割（y = 64 まで）は、暗い空と電線だけにする。看板を置かない。

## 4. 画風と色（既存の絵を見て決めた目安）

元にした絵: `places/shop_kyoshoku_junk`・`places/treasure_kyoshoku`・`places/relic_kyoshoku`、戦闘背景 `fields/curtain_avenue`・`fields/curtain_crossing`・`fields/hub_plaza`、地図 `fields/neon_capital`。色の値は目で見た目安で、測った値ではない。

| 項目 | 見て分かったこと | この絵での指定 |
|---|---|---|
| 一番近い画風 | `places/` の 3 枚は、重い鉄骨・配管・敷石を細かく描いた手打ちのドット絵。`fields/` は平らな面と細い光の線で、もう少し記号的 | `places/` の 3 枚、特に `shop_kyoshoku_junk` の路地に合わせる。`fields/` からは看板の形と街の並びだけを借りる |
| ドットの粗さ | 480×320 で、細い線が 1 ドット、敷石の目地が 1〜2 ドット、敷石 1 枚が横 30〜70 ドット | 同じ。にじみ・滑らかな陰影・半端な大きさのドットを混ぜない。市松のディザは、光の境目と空だけ |
| 影の色 | 黒ではなく、藍から青紫の闇（`#0C0A1C`〜`#1A1630`） | 画面の 6 割以上をこの範囲にする |
| 路面 | `shop_kyoshoku_junk` は、濡れた不揃いの敷石（`#1C1C34`〜`#30304C`）。`treasure_kyoshoku` は、大きな板の床 | 濡れたアスファルトと、割れて不揃いな敷石。白線は、かすれた切れ端が少しだけ。草や苔は無し |
| 差し色 | 水色 `#38D0E8`、桃色 `#F040A0`、紫 `#9048D8`、少しの琥珀 `#F0A040` | 街の側は水色・桃色・紫だけ。琥珀と橙は、焚き火と、その照り返しだけに使う（火が主役に見えるように） |
| 灯りの強さ | 商店と宝物庫は、灯りが小さく点々とあり、白く飛んだ所が無い | 看板は小さく、数は 4〜6 個。白に近い明るさは、焚き火の芯だけ。看板は、芯でも 8 割ほどの明るさで止める |
| 反射 | 灯りの真下に、縦へ伸びる途切れ途切れの筋 | 看板の筋は、看板の真下の奥の路面（y = 155〜185）だけに薄く。焚き火には届かせない。火の周りには、橙の照り返しが敷石の角に乗る |
| 雨 | 3 枚とも、細い縦の雨の線がある | **止んだ後。** 雨の線は描かず、路面だけ濡らす（火が燃えているため） |

### 焚き火の光の広さ

- 橙の明かりは、火の足元を中心に、横 130 ドット・縦 45 ドットほどの楕円まで。そこから外は、2〜3 段で藍の路面へ戻す。
- `night_camp` のように、地面全体を橙に塗らない。ゲームの側で、火の揺れる光をこの上に足すので、描いた光が広いと地面が白っぽく飛ぶ。
- 敷石の面は暗いまま残し、火の側の縁と、濡れた面の照り返しだけを橙にする。

### 光紋（看板の印）

- 看板の印は、どの言語の字でもない幾何の印だけ: 弧・点・輪・波・山形・格子を組み合わせた物（`fields/curtain_avenue` の縦の看板と丸い看板を参照）。
- 日本語・漢字・英字・数字・記号（！・？・矢印・通貨・十字）に見える形は使わない。実在の会社・店・信号・標識の印に似せない。
- 固有名詞や看板の名前に「ネオン」を使わない（下の英文の `neon` は、光る管という画材の説明だけに使う）。

## 5. 描く物・描かない物

| 描く | 描かない |
|---|---|
| 両側に建物の並ぶ、広い無人の道。奥の消える点は、絵のまん中の上寄り（(240, 112) 前後） | 土・砂・草・苔・蔦・木・森・山・星の並ぶ田舎の空 |
| 左: 錆びた配管と室外機のある機械じかけの建物、下りたシャッター、小さな光紋の看板 | 人・人影・ロボット・動物・目のある看板（目の看板は商店の印） |
| 奥: 高架の線路と、霞んだ高い建物の影、窓の小さな灯り | 「帳の塔」（冠と緞帳の塔）と、ルージュの広告画面（場所が決まっている物なので、ここには出さない） |
| 左の奥、壁ぎわに小さく、布を張った風よけ（`night_camp` の小さな天幕の代わり。高さ 20 ドットほど、光らせない） | 車・自転車・ドラム缶・椅子・丸太・荷物（席と重なる） |
| 頭の上に渡る、垂れた電線 | 読める字・数字・ロゴ・署名・枠・UI・カード |

`shop_kyoshoku_junk` には敷石の間に小さな草があるが、この絵には描かない（マスターの「土や森ではなく」の指示のため）。

## 6. 生成用プロンプト（そのまま使える英文）

`night_camp` を作った時のプロンプト（`art/source/_prototypes/2026-12-24-missing-backgrounds/index.md` の 01）と同じ組み立てで、火の位置の言い方を引き継いだ。参照画像を渡せる時は、画風の参照に `shop_kyoshoku_junk.png` と `treasure_kyoshoku.png`、火の位置と形の参照に `night_camp.png` を渡し、`night_camp.png` からは焚き火だけを借りると伝える。

```text
Use case: stylized-concept. One original full-bleed LANDSCAPE 3:2 (1536x1024) pixel art environment background for a Japanese RPG set in an abandoned machine city. Designed on a 480x320 pixel grid.

Art direction: painstaking hand-placed 16-bit pixel art, crisp square pixel clusters and stepped silhouettes, selective checker dithering, limited 96-color palette, deep ink-indigo and violet shadows, small luminous accents in cyan, magenta and violet, strong layering and atmospheric distance. Dense mechanical detail on the buildings, quiet empty surfaces on the street. Match the look of a rain-soaked cyberpunk back alley with riveted iron, rusted pipes and uneven wet paving slabs. No smooth digital painting, blur, 3D or photo.

Scene: a campfire rest stop in the middle of a deserted city street at night, just after the rain has stopped. A wide empty road of cracked wet asphalt and uneven dark slate paving slabs runs away between silent machine-built buildings. Along the LEFT side: rusted pipes, ventilation units, closed roller shutters, and four to six SMALL glowing tube signs in cyan, magenta and violet. In the distance: an elevated rail viaduct and hazy tower silhouettes with a few tiny lit windows. A few slack cables cross overhead. Far in the background at the left, against a wall, one small dark tarpaulin lean-to, unlit.

The campfire: a single modest, vivid gold-orange wood fire, two or three crossed burning logs inside a low ring of rounded stones, standing directly on the paving, just left of center. Critical: base of the fire precisely 37 percent across from the left, 69 percent down from the top. The stone ring and flame together stay between 30 and 44 percent across and between 53 and 72 percent down. It is the brightest and the only warm orange object in the picture. Its light is a small oval pool on the wet slabs, roughly 27 percent of picture width and 14 percent of picture height, catching the edges of the stones and wet highlights, then falling quickly to indigo.

Composition: seen from a little above. The street surface begins at about 49 percent down from the top, and the entire area below that line is continuous EMPTY level paving across the full width, low contrast, with nothing standing on it except the campfire, because eight character sprites will be placed there later. Ample clear floor in front of, behind and on both sides of the fire. The RIGHT 40 percent is quiet deep indigo shadow, a dark building side and an unlit alley with no signs, no bright windows and no strong reflections, blending softly into the rest with no hard vertical divide. Keep the top 20 percent plain dark sky and cables. Place the small signs between 12 and 55 percent across and between 31 and 47 percent down. Vertical broken streaks of sign reflections only on the far part of the street just below the signs, faint, never reaching the fire.

Signs show only invented abstract geometric glyphs made of arcs, dots, rings, waves and chevrons. They must not resemble letters, kanji, kana, numerals, arrows, currency marks or any real logo.

No soil, no dirt, no sand, no grass, no moss, no vines, no trees, no forest, no hills. No falling rain. No people, no silhouettes of people, no robots, no animals, no eyes. No vehicles, barrels, chairs, crates or litter on the street. No giant screen, no crown-topped tower, no theater curtains.

Only the scene itself, edge to edge. No text, lettering, numbers, logos, signatures, watermarks, cards, UI, borders, panels or vignettes.
```

## 7. 採用前に見る所

- [ ] 480×320 に縮めた絵で、火の足元が (179, 222) から縦横 3 ドット以内。石の輪と炎が (146, 168)〜(212, 231) に入る。
- [ ] `night_camp.png` と重ねて、火の大きさと路面の始まる高さがそろう。
- [ ] 土・草・木・苔が 1 つも無い。敷石の隙間にも生えていない。
- [ ] 下の半分に、火のほかに何も置かれていない。
- [ ] 右の 4 割に、看板と明るい窓が無い。
- [ ] 焚き火より明るい物・焚き火のほかに橙に光る物が無い（ゲームの側は、明るい所を自動で灯りとして拾うため）。
- [ ] 看板の印が、どの言語の字にも数字にも見えない。人・人影が無い。
- [ ] `shop_kyoshoku_junk`・`treasure_kyoshoku`・`relic_kyoshoku` と並べて、同じ街に見える。
- [ ] 480×320・96 色以内・不透明。
