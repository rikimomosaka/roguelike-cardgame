# カードプール拡張とイラスト差し替えの報告

2026-12-19　基点 `master e85f360c`　実装 `5ca87c95`

ストライカー4人とも、通常報酬は**コモン20種・レア20種・エピック20種**になった。ユニバーサルは**各10種**。ユニバーサルの「各レアリティ」には、既存の入手機会があるレジェンダリーも含めた。通常の3段階とボスの特別枠は分けたままにした。

新規32種、イラスト差し替え6点、旧固定カード「ウィスプ」1種の削除で、組込定義は233種から264種になった。既存のほかのカードの効果・コスト・レアリティ・取得条件に変更はない。

## スマートフォン用の選択表

番号は3枚通し。配信用PNGを整数倍に拡大し、カード名・レアリティ・管理番号を付けた。

- [01〜12　描き直し6点とつかさ専用6種](2026-12-19-card-pool-art/01-redraw-tsukasa.png)
- [13〜29　ストライカー汎用11種とユニバーサル通常6種](2026-12-19-card-pool-art/02-rewards.png)
- [30〜38　ユニバーサルのレジェンダリー9種](2026-12-19-card-pool-art/03-legends.png)

## 枚数の調査

各欄は **変更前 → 変更後**。単独の数字は変化なし。基点の組込JSONと変更後の有効版をカードIDで数え、強化後や絵違いは重複させていない。コモンからエピックは `Reward`、レジェンダリーは `Legend` が対象。レジェンダリーの専用と汎用は管理番号の3文字目が共に V なので `eligibleCharacterIds` で判別した。

### 誰に由来するか

共通は仕様書の「共有」枠。ここは各キャラ由来の枚数で、実際に選べる共通カードは下の4行を足した数になる。

| 所属・由来 | 区分 | Promo | コモン | レア | エピック | レジェンダリー | Token |
|---|---|---:|---:|---:|---:|---:|---:|
| シオン | 専用 S2P | 0 | 2 | 2 | 2 | 1 | 0 |
| セラ | 専用 S1P | 0 | 2 | 2 | 2 | 1 | 0 |
| カイン | 専用 S3P | 0 | 2 | 2 | 2 | 1 | 0 |
| つかさ | 専用 S0P | 0 | 0 → 2 | 0 → 2 | 0 → 2 | 0 | 0 |
| シオン | 共通 S2K | 0 | 2 | 2 | 2 | 0 | 0 |
| セラ | 共通 S1K | 0 | 3 | 3 | 3 | 0 | 0 |
| カイン | 共通 S3K | 0 | 2 | 2 | 2 | 0 | 0 |
| つかさ | 共通 S0K | 0 | 0 | 0 | 0 | 0 | 0 |
| ストライカー | 汎用 SXW・クラス共通のレジェンダリー | 0 | 11 | 7 → 11 | 4 → 11 | 1 | 0 |
| ユニバーサル | 全クラス UXW・UXV | 0 | 8 → 10 | 8 → 10 | 8 → 10 | 1 → 10 | 0 |

### 選択したキャラから見た候補

通常の各枠は **本人の専用＋所持者全員の共通＋クラス汎用**。共通は現行のCoreでは全て利用可能。全員所持の状態で集計した。下表のレジェンダリーはクラス側だけを数えた。

| 選択キャラ | 区分 | Promo | コモン | レア | エピック | レジェンダリー | Token |
|---|---|---:|---:|---:|---:|---:|---:|
| シオン | 専用 | 0 | 2 | 2 | 2 | 1 | 0 |
| シオン | 共通 | 0 | 7 | 7 | 7 | 0 | 0 |
| シオン | 汎用 | 0 | 11 | 7 → 11 | 4 → 11 | 1 | 0 |
| **シオン** | **合計** | 0 | 20 | 16 → 20 | 13 → 20 | 2 | 0 |
| セラ | 専用 | 0 | 2 | 2 | 2 | 1 | 0 |
| セラ | 共通 | 0 | 7 | 7 | 7 | 0 | 0 |
| セラ | 汎用 | 0 | 11 | 7 → 11 | 4 → 11 | 1 | 0 |
| **セラ** | **合計** | 0 | 20 | 16 → 20 | 13 → 20 | 2 | 0 |
| カイン | 専用 | 0 | 2 | 2 | 2 | 1 | 0 |
| カイン | 共通 | 0 | 7 | 7 | 7 | 0 | 0 |
| カイン | 汎用 | 0 | 11 | 7 → 11 | 4 → 11 | 1 | 0 |
| **カイン** | **合計** | 0 | 20 | 16 → 20 | 13 → 20 | 2 | 0 |
| つかさ | 専用 | 0 | 0 → 2 | 0 → 2 | 0 → 2 | 0 | 0 |
| つかさ | 共通 | 0 | 7 | 7 | 7 | 0 | 0 |
| つかさ | 汎用 | 0 | 11 | 7 → 11 | 4 → 11 | 1 | 0 |
| **つかさ** | **合計** | 0 | 18 → 20 | 14 → 20 | 11 → 20 | 1 | 0 |
| 全員 | ユニバーサル（別枠） | 0 | 8 → 10 | 8 → 10 | 8 → 10 | 1 → 10 | 0 |

- 選択時に20種を超える通常枠は変更前後ともない。4人の専用をまとめたカタログ全体では各レア度 **24 → 26、20 → 26、17 → 26** 種。選んでいない3人分の専用6種は同時に出ない。削除で調整していない。
- 初期専用の `Basic` はシオン・セラ・カインが各5種、ユニバーサルが2種。いずれもコモン。つかさの固定デッキはユニバーサルの再利用で、初期専用0種。案内役の非表示設定や台本の16枚は維持した。つかさの20種は `tutorial_tsukasa` を使う開発用ランなどでの候補数。
- Promo と Token は列挙値として存在するが、この取得プールにはない。ユニバーサルの基本カード2種と、削除前もプール外だったウィスプは10種の集計に含めていない。
- ボス報酬のレジェンダリー抽選率は1枠5%のまま。抽選時の候補はユニバーサルを足してシオン・セラ・カイン各3 → 12種、つかさ2 → 11種。**個別の既存レジェンダリーの出現割合は下がる**。「一戦の英雄譚」と開発用 `@legendary` が参照する全体は8 → 17種。
- 他3クラスは今後の拡張対象と解釈した。現在は各4種で、目標に対して各16種不足。[取得仕様 §3.1](../current-character-class-card-pool-spec.md#31-取得できる種類数2026-12-19) と [管理番号の仕様 §5](../current-card-code-spec.md#5-枠の定数) に将来のクラスでも維持する比率を明記した。[自動生成一覧](../current-card-pool-list.md) の先頭でキャラごとの過不足を追える。

## イラストの変更と固定召喚の廃止

| 番号 | 名前 | 新しい構図 |
|---|---|---|
| 01 | 身構え（つかさ） | 森の遠景から、両腕を交差して衝撃を受ける上半身の構図へ。共通版は維持 |
| 02 | 残像の型 | 月下の水面に、セラを思わせる一閃と時間差のある光跡 |
| 03 | 備えの型 | 朝の道場で丸盾を囲む防壁 |
| 04 | 踏ん張り | 強風の崖に根を張る松 |
| 05 | 気合い打ち | 的の中心に集まる光 |
| 06 | 闘志 | 火山から立ち上る獅子の炎 |

指示の「踏ん切り」は基点に同名の定義がない。該当する人型の絵と名称から、`UXWCS04`「踏ん張り」（`universal_common_hold_ground`）を対象とした。名前と性能は維持した。

つかさは現行の選択画とカード絵を参照し、色白の肌、ボブ、画面右の髪飾りと前髪の向きを確認した。左右反転はしていない。共通・汎用の新作に人の姿はなく、汎用では固有装備も使っていない。札・金属札・カード形の発光は38点とも描いていない。

- 内蔵画像生成を使用。生成画を既存の `fitCover` と `quantize` で64色以内にドット化し、通常29点を106×80、全面9点を112×157にした。採用原本は `art/source/cards/art/` と `art/source/cards/art-full/`、配信先は `src/Client/public/assets/cards/` の同名フォルダ。各ファイルのベース名は [一覧](../current-card-pool-list.md) の内部ID。01のみ `universal_common_brace__tutorial_tsukasa`。
- 旧素材は `art/source/_archive/2026-12-19/card-pool/` に保存。旧原本6点と既存の付随JSON5件、旧配信絵6点、比較用旧版5点、固定召喚の絵1点の計23ファイルを基点と照合した。02〜06は旧版テーマでも差し替え後の絵を使う。01は従来どおりキャラ別テーマだけの差分。過去の試作原画には触れていない。
- 固定の「ウィスプ」`starter_summon_3` を組込データ、図鑑用の絵・対応表、表示の特例、テストの前提から外した。開発用とE2E用デッキのサモン例はケーブ・バット Aに変更した。
- 召喚元ユニットとその行動4種、動的サモンの仕組みは維持した。旧IDの実装上の参照はセーブ移行の1か所だけ。既存ランに残る固定カードは `summon.wisp.r1.c3.hf` に変換する。召喚元とコスト3は引き継ぐが、旧ワイルド・強化後のスーパーワイルドは引き継がず、現行サモン同様に撃破時はデッキから消える。

<a id="new-cards"></a>

## 追加カードの効果と査定

コストは強化前後で共通。表の「強化」は変化する箇所だけを記した。† は強化前後とも1ターン1回。手札の強化、軽減、刻印、回収の対象はプレイヤーが選ぶ。軽減はそのカードを使うまで、刻印は発動すると消える。点数は通常版の査定値と予算の順。

[査定の基準](../current-card-value-baseline.md) と [再集計した査定表](../card-value-audit.md) で通常23種は予算比 −8.6%〜＋4.8%、レジェンダリー9種は −3.4%〜＋9.8%。最大は「黒日蝕」。初案の「逆さ砂時計」は待機込みで＋31%だったため待機を外し、＋6%に調整した。全体への複数の状態変化は同時付与にまとめ、ドローや回収とエナジーの組み合わせには使用回数の制限を付けた。

### つかさ専用

| 番号 | 名前・管理番号 | レア度 | コスト | 通常 | 強化 | 点数／予算 |
|---|---|---|---:|---|---|---:|
| 07 | 一拍目 `S0PCA01` | コモン | 1 | ワイルドで単体5 | 単体7 | 7.0／7.0 |
| 08 | カウントイン† `S0PCS01` | コモン | 1 | 1枚引き、自身に元気1 | 乗勢2で2ブロックも得る | 7.0／7.0 |
| 09 | 裏拍旋回 `S0PRA01` | レア | 2 | 単体6×2、乗勢3でエナジー＋1 | 8×2 | 16.8／17.5 |
| 10 | リフレイン† `S0PRS01` | レア | 1 | 捨札1枚回収、連環1、乗勢3で1枚引く | ドローの条件を解除 | 8.5／8.8 |
| 11 | 流星ライブ `S0PEA01` | エピック | 3 | 敵全体17、乗勢3で全体に追加11 | 22と追加13 | 30.0／31.5 |
| 12 | 喝采の虹† `S0PES01` | エピック | 2 | 味方全体に元気1、2枚引き、乗勢2でエナジー＋1 | 3枚引く | 19.9／21.0 |

### ストライカー汎用

| 番号 | 名前・管理番号 | レア度 | コスト | 通常 | 強化 | 点数／予算 |
|---|---|---|---:|---|---|---:|
| 13 | 逆巻き† `SXWRA05` | レア | 1 | 単体6、位相反転、乗勢2で1枚引く | 単体8 | 8.1／8.8 |
| 14 | 崩し割り `SXWRA06` | レア | 2 | 単体13、その敵に手薄2 | 単体17 | 17.0／17.5 |
| 15 | 焼き締め `SXWRS04` | レア | 1 | 5ブロック、手札1枚に4ブロックの効果を刻印 | 最初のブロックが7 | 9.1／8.8 |
| 16 | 水切り† `SXWRS03` | レア | 0 | ワイルド、連環1 | 乗勢3で1枚引く | 5.0／5.0 |
| 17 | 三連雷 `SXWEA03` | エピック | 2 | ランダムな敵に4×3、乗勢3で敵全体に萎縮2 | 5×3と萎縮3 | 19.7／21.0 |
| 18 | 暁光破 `SXWEA04` | エピック | 2 | 敵全体12、位相を動にし、乗勢3で元気1 | 全体16 | 20.0／21.0 |
| 19 | 落峰† `SXWEA05` | エピック | 3 | 単体24、乗勢4でエナジー＋3 | 単体31 | 31.4／31.5 |
| 20 | 双流交差 `SXWEA02` | エピック | 1 | 双究、単体4と3ブロック | 単体5と5ブロック | 10.5／10.5 |
| 21 | 陣太鼓† `SXWES02` | エピック | 1 | 自身に元気1、乗勢3で味方全体に連環1、1枚引く | 連環の条件を解除 | 10.0／10.5 |
| 22 | 風の門† `SXWES03` | エピック | 1 | 捨札1枚回収、エナジー＋1 | 2ブロックを追加 | 11.0／10.5 |
| 23 | 鉄の契り `SXWES04` | エピック | 2 | 9ブロックと攻勢1 | 13ブロック | 20.5／21.0 |

### ユニバーサル通常報酬

| 番号 | 名前・管理番号 | レア度 | コスト | 通常 | 強化 | 点数／予算 |
|---|---|---|---:|---|---|---:|
| 24 | 磨き上げ `UXWCS06` | コモン | 1 | 3ブロック、手札1枚を強化 | 5ブロック | 6.5／7.0 |
| 25 | 眠り胞子 `UXWCS05` | コモン | 1 | 敵単体に萎縮2と攪乱1 | 萎縮3 | 7.0／7.0 |
| 26 | 追い風† `UXWRS06` | レア | 1 | 1枚引き、手札1枚のコスト−1 | 2枚引く | 8.0／8.8 |
| 27 | 螺旋焼印 `UXWRS05` | レア | 1 | 5ブロック、手札1枚にワイルドを刻印 | 7ブロック | 8.8／8.8 |
| 28 | 月の泉† `UXWES06` | エピック | 1 | 除外から1枚回収、耐性1 | 耐性2 | 10.0／10.5 |
| 29 | 破音の鐘 `UXWES07` | エピック | 2 | 敵全体に手薄2、萎縮2、攪乱1 | 手薄3 | 22.0／21.0 |

### ユニバーサルのレジェンダリー

| 番号 | 名前・管理番号 | レア度 | コスト | 通常 | 強化 | 点数／予算 |
|---|---|---|---:|---|---|---:|
| 30 | 不死鳥の羽化 `UXVLS07` | レジェンダリー | 2 | 待機・喪失。味方全体に再生2と耐性1 | 耐性2 | 24.0／24.5 |
| 31 | 世界樹の庇護 `UXVLS09` | レジェンダリー | 2 | 待機・喪失。味方全体にバリア1と堅牢5 | 堅牢8 | 23.7／24.5 |
| 32 | 星辰の巡り† `UXVLS02` | レジェンダリー | 2 | 待機・喪失。3枚引き、手札2枚のコストを各−1 | 4枚引く | 24.0／24.5 |
| 33 | 黒日蝕 `UXVLA01` | レジェンダリー | 3 | 待機。敵全体22、その後に手薄2 | 全体28 | 40.3／36.8 |
| 34 | 星を打つ炉 `UXVLS03` | レジェンダリー | 1 | 待機。手札2枚を強化、元気1 | 3枚強化 | 13.0／12.3 |
| 35 | 永久氷晶 `UXVLS05` | レジェンダリー | 2 | 待機。14ブロック、堅持1、敵全体に萎縮1 | 19ブロック | 26.3／24.5 |
| 36 | 双龍の祝福 `UXVLS08` | レジェンダリー | 2 | 待機・喪失。自身に攻勢1、守勢1、元気1 | バリア1を追加 | 26.0／24.5 |
| 37 | 審判の天秤 `UXVLS06` | レジェンダリー | 2 | 待機・喪失。敵全体に攪乱2、味方全体にバリア1 | 味方全体に耐性1を追加 | 24.0／24.5 |
| 38 | 逆さ砂時計† `UXVLS04` | レジェンダリー | 1 | 喪失。除外から1枚回収、エナジー＋1 | 1枚引く | 13.0／12.3 |

## 確認と受け渡し

- `dotnet build RoguelikeCardGame.slnx` はテストプロジェクトを含めて成功した。NuGetへの接続で認証エラーが出たためローカルキャッシュを使った。初回の全体ビルドでは変更対象外の `CpuSearchContentSmokeTests.cs:228` に既存の CS8602 が1件。最終の差分ビルドはエラー・警告とも0件。
- `tsc -b` と Vite の本番ビルドが成功した。Windowsのドライブ照会が `spawn EPERM` になるため、既存の `tmp/bp-no-drive-map.cjs` をビルド時に読み込んだ。500 kBを超えるチャンクの警告がある。
- 組込カタログを読み込み、`DataCatalogIntegrityValidator` と `CardCodeValidator` が通った。`CardPoolRules` で4人の候補を数え、32種の通常・強化後で `CardTextFormatter` の表示文が変わることを確認した。通常報酬144種、初期26種、レジェンダリー17種、残り77種で計264種。
- `node tools/card-codes.mjs --check` で採番と一覧が一致した。表示される不足は他3クラスの通常報酬と初期固有カードだけ。査定は `node tools/card-value-audit.mjs` を使った。査定表はツールの仕様で開発用上書きを含み、日付はUTC。プール調査は上書きなしの組込データで行った。
- 38点を目視し、配信一覧への登録、原本との画素一致、サイズと色数、本番ビルド内のファイルとの一致を確認した。アーカイブ23件は基点と同じGitオブジェクト。ユーザー指定に従い、**テストスイート・自動対戦は実行していない**。実機のカード枠内表示、戦闘での操作感と勝率は未確認。
- 作業元の `.git` は読み取り専用だったため、`tmp` 内の別Git管理領域で基点からコミットを作成した。元の `master` は動かしていない。成果物は作業ツリーにも反映済み。指示書と無関係な素材はバンドルに含めていない。

- **バンドル**　`tmp/card-pool-art-20261219.bundle`
- **参照先**　`refs/heads/codex/card-pool-art-20261219`
- **前提**　`e85f360c64b33486d79932ae8c56ca38dae2958e`

取り込み先が基点のクリーンな `master` の場合は次の手順で適用できる。すでに差分がある本作業ツリーに重ねて適用する必要はない。

```powershell
git bundle verify tmp/card-pool-art-20261219.bundle
git fetch tmp/card-pool-art-20261219.bundle refs/heads/codex/card-pool-art-20261219
git merge --ff-only FETCH_HEAD
```

<a id="art-prompts"></a>

## 画像生成に使用した最終プロンプト

<details>
<summary>共通文と番号ごとの構図を展開</summary>

内蔵の画像生成で1点ずつ生成した。各テンプレートの `{scene}` を下表の同じ番号の文に置き換えた。つかさ用は第1参照が `art/source/portraits_hd/tutorial_tsukasa_pick.png`、第2参照が基点のつかさ差分6点（身構え、攻撃の基本、即応、牽制、重い一撃、小突き）を3列2行に並べたもの。

#### 01、07〜12　つかさ

```text
Use case: identity-preserve. Image 1 is the definitive design of our original playable character Tsukasa. Image 2 is our in-game pixel art reference for scale and style only. Create one NEW illustration of Tsukasa in this exact costume. Preserve the left-right asymmetry, never mirror: strawberry star clip and crossed pins on viewer RIGHT, large red-pink ribbon bows at both sides on her short rounded bubblegum pink bob with the single hooked ahoge bending toward viewer RIGHT, very pale porcelain skin, magenta eyes, sailor collar pink top, red bow, detached pink sleeves, turquoise pleated skirt with yellow bow. Japanese RPG, cute SD anime proportions of reference 2, expressive face, clear readable hands. Landscape 4:3 composition, full bleed from edge to edge. {scene} Style: polished hand-pixeled 16-bit Japanese fantasy RPG key art. Clear chunky pixel clusters and stair-step edges at 106x80 logical pixels, tightly limited saturated colors, deep dark contrasting shadows, luminous crisp highlights, dramatic lighting and depth. One strong simple shape readable even when small. No UI, no borders or framing, no lettering, no icons, no watermark, no playing cards, papers, plaques, metal tablets, rectangles, or card-shaped lights. Opaque complete background.
```

#### 02〜06、13〜29　人物なし

```text
Use case: stylized-concept. One original fantasy RPG ability illustration. Absolutely NO people, faces, humanoids, silhouettes of people, hands or body parts, costumes, armor or character-specific gear anywhere, even in background. Landscape 4:3 composition, full bleed from edge to edge. {scene} Style: polished hand-pixeled 16-bit Japanese fantasy RPG key art. Clear chunky pixel clusters and stair-step edges at 106x80 logical pixels, tightly limited saturated colors, deep dark contrasting shadows, luminous crisp highlights, dramatic lighting and depth. One strong simple shape readable even when small. No UI, no borders or framing, no lettering, no icons, no watermark, no playing cards, papers, plaques, metal tablets, rectangles, or card-shaped lights. Opaque complete background.
```

#### 30〜38　全面

```text
Use case: stylized-concept. One original fantasy RPG ability illustration. Absolutely NO people, faces, humanoids, silhouettes of people, hands or body parts, costumes, armor or character-specific gear anywhere, even in background. Portrait vertical 5:7 composition, full bleed dramatic legendary illustration. Keep focal object in upper middle 55% with environment continuing below. {scene} Style: polished hand-pixeled 16-bit Japanese fantasy RPG key art. Clear chunky pixel clusters and stair-step edges at 112x157 logical pixels, tightly limited saturated colors, deep dark contrasting shadows, luminous crisp highlights, dramatic lighting and depth. One strong simple shape readable even when small. No UI, no borders or framing, no lettering, no icons, no watermark, no playing cards, papers, plaques, metal tablets, rectangles, or card-shaped lights. Opaque complete background.
```

| 番号 | 構図 |
|---|---|
| 01 | A taut defensive pose: tight waist-up three-quarter frontal shot, she is the sole subject large in frame with both forearms crossed in an X in front of her chest to brace for an impact, tiny gloved fists near shoulders below chin, BOTH eyes open and determined, head fully visible. Bright cyan curved shockwave sweeps across her forearms, glowing aqua flecks, deep indigo stage background with two diagonal blue spotlights. No forest. |
| 02 | Three translucent curved pink afterimages following a single brilliant silver crescent slash arcing above a reflecting pond at night. Pink cherry blossom petals trail the arc. Indigo mist in dark bamboo, deep navy and muted teal, subtle pink reflections. Emphasize the three echoes. No figure, no weapon. |
| 03 | A bright circular golden defensive ward with concentric rings of energy coalesces around a single old bronze round shield propped upright on mossy stone in an empty Japanese dojo, morning amber light from the left, pale gold sparks. Close low angle. |
| 04 | A huge gnarled windswept pine with exposed roots gripping a cracked russet cliff point, battered by diagonal storm winds and flying leaves; distant sky-blue thunderclouds, gold sidelight. Low close-up emphasizes the unyielding roots. |
| 05 | A single golden comet-like burst hits the exact red bullseye of a round straw practice target at a dramatic oblique angle, strong white-hot spark at the center and straw scattering, long gold streak from top left. Empty outdoor training ground at dusk, blurred teal trees and dark timber. |
| 06 | A blazing crimson flame takes the shape of a fierce roaring lion's head in profile facing right, rising out of red embers at the foot of a dark volcanic mountain. Heroic, sharply silhouetted, orange mane and red fire streaks, deep violet sky. |
| 07 | Her first beat of the song. Medium shot from the front she is smiling confidently, snapping her fingers with her raised white gloved hand next to her face. Small gold starburst at the fingertips and concentric music ripples, coral and teal stage. |
| 08 | Counting in. Tight shoulders-up front view, she wears an intense focused look, touches a gloved finger to her ear, listening to the rhythm of pale blue and gold sound waves coming in from left. Rich purple dark backstage background. |
| 09 | Dynamic mid-shot from above. A determined dancer spins around sweeping one arm towards the right like a blade, unleashing two citrus-yellow rising arcs, pink ribbons trailing, mint blue concert stage floor. Face visible. |
| 10 | Joyful encore sung into a round silver microphone. Strong diagonal waist-up view, eyes happily closed, three magenta and gold musical notes spiralling from the mic, deep cobalt and violet concert spotlights. |
| 11 | Epic action. Framed from thigh up, frontal. Tsukasa leaping down from upper right and throwing an enormous golden shooting star diagonally toward lower left. Fierce excited expression, red ribbons streaming upwards, blazing orange and hot pink streaks against a midnight festival sky. |
| 12 | Standing center stage with arms wide open towards us in a triumphant cheer, eyes open, warm joyous expression, strong foreshortening, waist-up medium shot. Huge rainbow ring rising behind her, radiant gold star-shaped confetti, brilliant blue concert lighting, no audience visible. |
| 13 | A bright silver spiraling rip current swings a rolling blue wave around a black split basalt rock, moving diagonally. Tropical sea at twilight with electric aqua spray and orange sun. |
| 14 | A shockwave splitting the circular stone ground of an empty ancient arena in two with a fiery crack racing to the foreground, jagged dust in amber sunset. |
| 15 | A huge cherry-hot round iron ring on an old anvil is being struck by flying sparks at a forge. A ribbon of white heat curling up in a dark midnight blue forge. |
| 16 | A vivid blue swallow skimming water with one wingtip, tracing a white arc connecting two ripples. Graceful speed, jade reed marsh, amber dawn. |
| 17 | Three white forks of lightning striking a jagged cliff simultaneously under massive violet storm clouds, tempestuous sea crashing into a stone arch. |
| 18 | A white hot solar ring exploding out of a black eclipse above red mountains. A powerful warm gold horizontal beam, large black stone fragments burst outwards. |
| 19 | Massive dark meteoric boulder roaring down diagonally, rim of brilliant orange and fuchsia fire across a deep indigo sky, tiny volcano below. |
| 20 | Intersecting opposing currents of ice-blue and red hot fire form an X over dark still water. White impact star in center. Dramatic low view. |
| 21 | A massive vermilion japanese taiko drum with a pale round face thundering and glowing, double circular red and amber pressure waves shaking the dust. Dark red torch-lit temple ground. |
| 22 | A circular opening in a thick wall of turquoise storm clouds at sunrise. Wind streaming in toward the eye, revealing a bright road climbing a distant cliff. God rays. |
| 23 | Five links of a heavy black forged chain in extreme closeup stretched taut across the frame diagonally, center link glowing gold and white, hot sparks flying in a dark bronze furnace. |
| 24 | An ancient rough wheel-shaped whetstone spinning, bright golden embers spraying in a curved arc from a small polished steel sphere atop it. Rustic dark workshop with warm side light. |
| 25 | Pale green glowing spherical spores erupting from a purple mushroom cluster on moss in a shadowy forest. Spore cloud curls through the scene like sleep mist. Rich turquoise and violet. |
| 26 | One large enchanted white feather flying rapidly uphill on a spiral of mint wind through a deep green valley under blue summer skies. Sunlight catching its golden tip. |
| 27 | An ornate hot iron spiral branding tool at an angle leaving a glowing bright orange spiral brand on rough tree bark. Radiant sparks against a dark purple forest. |
| 28 | A round ancient stone well overflowing with luminous blue liquid and white motes swelling upward; crescent moon hanging over night garden ruins and wisteria. Lavender and turquoise. |
| 29 | Beautiful chiming cracked violet crystal bell hanging from a dark wooden bough, multiple bright circular rings of amber sound spreading into a misty pine valley, a small crow flying away. |
| 30 | A radiant phoenix erupting from a giant glowing ember in a dark obsidian crater, both flaming wings raised, golden red and white luminous feathers. |
| 31 | Colossal golden leafed world tree on a floating mountain island, living roots glowing emerald, waterfalls plunging into clouds, a luminous green aurora sky. |
| 32 | An ornate golden astronomical orrery with three tilted open rings around a glowing blue planet, orbiting golden moon beads, deep indigo galaxy behind, observatory floor. |
| 33 | An immense black sun sucking a shattered volcanic mountain up into its corona of crimson sparks. Dark blood-red storm sky torn open by beams of black and scarlet radiance. |
| 34 | A bright six-point star of molten gold being born upon a colossal iron anvil under a shower of starlight in a blue cosmic forge, gold and teal. |
| 35 | A gigantic faceted sapphire blue crystal emerging from a halo of icy spikes and swirling snow in a cobalt blue glacier valley. Brilliant white glints, shafts of lavender skylight. |
| 36 | A golden dragon and blue dragon circling each other in clouds, two bold serpentine oriental dragon heads facing each other and spitting fire onto a blazing pearl between them. |
| 37 | An ancient gigantic perfectly balanced set of bronze scales with shallow round pans hanging by chains from a central gilded pillar, gold shafts of light piercing dark storm clouds, gold lightning. |
| 38 | A giant ornate golden hourglass hovering above a moonlit silver desert, a luminous pink stream of sand flows upwards. Purple night sky full of thin curving star trails. |

</details>
