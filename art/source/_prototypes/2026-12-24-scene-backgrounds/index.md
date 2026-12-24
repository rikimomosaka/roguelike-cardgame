# 場面背景　全20景

[番号と名前入りの選択シートを開く（PNG）](selection.png)　｜　[既存背景の分析と制作計画](plan.md)　｜　[画像生成プロンプト](prompts.md)

選択シートには規格版を等倍で掲載。左上から右へ4景ずつ並べた。原画と規格版は同じ番号のフォルダに入っている。

| 番号 | 名前 | 系統 | 想定場面 | 画像 |
|---|---|---|---|---|
| 01 | 雲湯の湯屋 | 共同浴場 | 湯に浸かって体力を回復する | [原画](01-bathhouse/original.png) ・ [規格版](01-bathhouse/480x320.png) |
| 02 | 朱砂の香料市 | 香辛料の取引所 | 旅の品を売買する | [原画](02-spice-exchange/original.png) ・ [規格版](02-spice-exchange/480x320.png) |
| 03 | 麦穂のパン窯 | 製パン所 | 旅の糧を補充する | [原画](03-bakery/original.png) ・ [規格版](03-bakery/480x320.png) |
| 04 | 七彩の染め場 | 染織業 | 装備の色を選ぶ | [原画](04-dyehouse/original.png) ・ [規格版](04-dyehouse/480x320.png) |
| 05 | 風車の麦丘 | 穀倉地帯 | 村で収穫を手伝う | [原画](05-windmills/original.png) ・ [規格版](05-windmills/480x320.png) |
| 06 | 極光の氷棚 | 極地の氷河 | 氷の裂け目を越える | [原画](06-glacier/original.png) ・ [規格版](06-glacier/480x320.png) |
| 07 | 金砂の風紋 | 砂丘砂漠 | 砂嵐をやり過ごす | [原画](07-dunes/original.png) ・ [規格版](07-dunes/480x320.png) |
| 08 | 珊瑚のゆりかご | 海底の礁原 | 海底の素材を採集する | [原画](08-reef/original.png) ・ [規格版](08-reef/480x320.png) |
| 09 | 雲間の石林 | 石灰岩の奇峰群 | 霧が晴れて地形を見渡す | [原画](09-karst/original.png) ・ [規格版](09-karst/480x320.png) |
| 10 | 縞岩の迷路 | 乾燥地の狭谷 | 狭い谷の出口を探す | [原画](10-badlands/original.png) ・ [規格版](10-badlands/480x320.png) |
| 11 | 雲渡りの飛空艇 | 空の航路 | 次の地域へ出航する | [原画](11-airship/original.png) ・ [規格版](11-airship/480x320.png) |
| 12 | 潮待ちの水門 | 運河の治水施設 | 水位を変えて航路を開く | [原画](12-tidemill/original.png) ・ [規格版](12-tidemill/480x320.png) |
| 13 | 白波の灯台 | 外海の航路標識 | 嵐の中で目印を見つける | [原画](13-lighthouse/original.png) ・ [規格版](13-lighthouse/480x320.png) |
| 14 | 天球の観測室 | 天文台 | 星の動きから進路を読む | [原画](14-observatory/original.png) ・ [規格版](14-observatory/480x320.png) |
| 15 | 時の振り子 | 時計塔の機構室 | 仕掛けの動きを止める | [原画](15-clockworks/original.png) ・ [規格版](15-clockworks/480x320.png) |
| 16 | 蜜色の養蜂場 | 養蜂 | 薬の原料を受け取る | [原画](16-apiary/original.png) ・ [規格版](16-apiary/480x320.png) |
| 17 | 薄紅の塩田 | 天日製塩 | 塩の取引を持ちかける | [原画](17-saltpans/original.png) ・ [規格版](17-saltpans/480x320.png) |
| 18 | 巨骨の原 | 化石層の露頭 | 太古の痕跡を調べる | [原画](18-fossils/original.png) ・ [規格版](18-fossils/480x320.png) |
| 19 | 雷鳴の草原 | 高原の雷雨 | 雷雲の下で進退を決める | [原画](19-storm/original.png) ・ [規格版](19-storm/480x320.png) |
| 20 | 空にほどける滝 | 浮遊群島 | 未知の領域へ入る | [原画](20-sky-isles/original.png) ・ [規格版](20-sky-isles/480x320.png) |

## ファイル仕様

- `original.png` は画像生成時の原画（横1536×縦1024）。
- `480x320.png` はイベント背景と同じ横480×縦320、96色の不透明なパレットPNG。既存の `tools/art-pipeline/lib/pixel.mjs` の `fitCover` で面積平均縮小し、`quantize` で減色した。
- いずれも試作。名前と想定場面は選択用の仮案。ゲームには組み込んでおらず、実画面上の表示や演出との重なりは未確認。
