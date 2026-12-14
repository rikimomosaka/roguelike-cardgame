# 2026-12-15　シオン・カイン・歌言つかさの戦闘アニメーション試作１

[指示書](2026-12-15-codex-striker-animation-instruction.md) に沿い、3人を現行と比較できるようにした。画像はキャラごとにGIFと透過PNGの2点。試作専用の [2026-12-15-striker-animation](2026-12-15-striker-animation/) に保存した。

## 成果物

| キャラ | 比較GIF | 1周・フレーム数 | GIFバイト | 透過PNG | 寸法・コマ数 | PNGバイト | 合計バイト |
|---|---|---|---:|---|---|---:|---:|
| 転相拳士シオン | [shion-comparison-v1.gif](2026-12-15-striker-animation/shion-comparison-v1.gif) | 35.10秒・320枚 | 1,517,887 | [shion-sprites-v1.png](2026-12-15-striker-animation/shion-sprites-v1.png) | 2048×1536・143コマ | 157,099 | 1,674,986 |
| 断絶鎌魔カイン | [cain-comparison-v1.gif](2026-12-15-striker-animation/cain-comparison-v1.gif) | 35.10秒・318枚 | 2,284,558 | [cain-sprites-v1.png](2026-12-15-striker-animation/cain-sprites-v1.png) | 2048×1408・127コマ | 196,402 | 2,480,960 |
| 歌言つかさ | [tsukasa-comparison-v1.gif](2026-12-15-striker-animation/tsukasa-comparison-v1.gif) | 34.94秒・312枚 | 1,371,093 | [tsukasa-sprites-v1.png](2026-12-15-striker-animation/tsukasa-sprites-v1.png) | 2048×1408・123コマ | 115,713 | 1,486,806 |

合計5,642,752バイト。プロジェクトの配布容量の増加は0バイト。いずれも左がゲームの現行素材、右が試作１。GIFは608×408で無限ループ。各区分の番号、名前、進行位置、等速表示を付けた。同じ森の背景で両方の128×128を整数2倍表示し、同じ接地線を使用した。画面移動やゲーム側のカットインは比較に含めていない。

## 各キャラの演出

[現行仕様](../current-characters-and-class-cards.md) と `src/Core/Data/Characters/` の `striker_shion.json`、`striker_cain.json`、`tutorial_tsukasa.json` を参照した。攻撃・防御・通常スキルの補足名は比較用。

- **転相拳士シオン**　画面左の赤い前髪と目、画面右の青い前髪と目、赤の拳と青の掌を区別した。「転身」は位相を反転する戦技。1回目は青の受けから赤の突きへ、2回目は赤の拳から青の受けへ移る。「両極拳」はブロックと位相に応じた追加効果に合わせ、両掌の前で赤と青の光が輪を作る。通常の攻撃とは区別した。
- **断絶鎌魔カイン**　仮面、フード、赤い裏地、枷と鎖、鋲と赤い刃の大鎌を維持した。待機中の閉眼表現は仮面の赤い光を消す。大鎌の張り出しを含めて現行の大きめの枠に合わせた。「業招き」では断絶を加えて1枚引くことを、手元に引き寄せる赤と金の2枚の札で表した。「処刑執行」は自身への執行付与に合わせ、大鎌を掲げて外套が開き、目と刃が光る。
- **歌言つかさ**　前髪の花と交差ピンは画面右側。両脇の赤いリボン、ピンクの髪と袖、水色のスカート、脚や靴の飾りも立ち絵を参照した。既存の戦闘と同様に素手で構える。戦技「エール」は拳を高く突き上げる応援。奥義「アンコール」はステップとジャンプから両手を伸ばし、敵全体への攻撃を広がる音符と光で表した。

## GIFの開始秒とPNGの行

区分の開始秒は導入の待機を含む。時間は1回の動作分で、複数の数値はシオン、カイン、つかさの順。アイドルは2周期、攻撃から被弾までは各2回、間に1周期のアイドルを挟んだ。ダウンは終端をさらに1.5秒保持。ループの先頭で立ち姿に切り替わる。

| 行 | シオン・カイン開始秒 | つかさ開始秒 | シオン | カイン | つかさ | コマ数 | 動作ms |
|---|---:|---:|---|---|---|---:|---:|
| 1 | 0.00 | 0.00 | アイドル | アイドル | アイドル | 12 | 1200 |
| 2 | 2.40 | 2.40 | 静の位相・眠り | 静の位相・眠り | 静の位相・眠り | 3 | 1600 |
| 3 | 4.60 | 4.60 | 攻撃１　正拳突き | 攻撃１　振り下ろし | 攻撃１　パンチ | 12 | 600 |
| 4 | 7.95 | 7.95 | 攻撃２　上段蹴り | 攻撃２　横薙ぎ | 攻撃２　キック | 12 | 600 |
| 5 | 11.30 | 11.30 | 攻撃３　突き上げ | 攻撃３　斬り上げ | 攻撃３　跳び込み | 12 | 600 |
| 6 | 14.65 | 14.65 | 防御　交差受け | 防御　柄受け | 防御　身構え | 12 | 720 |
| 7 | 18.24 | 18.24 | スキル　調息 | スキル　呪いの掌 | スキル　ハート | 12 | 720 |
| 8 | 21.83 | 21.83 | 戦技　転身（静から動） | 戦技　業招き | 戦技　エール | 16 / 16 / 12 | 800 / 800 / 720 |
| 9 | 25.58 | 25.42 | 奥義　両極拳 | 奥義　処刑執行 | 奥義　アンコール | 16 | 800 |
| 10 | 29.33 | 29.17 | 被弾 | 被弾 | 被弾 | 8 | 400 |
| 11 | 32.28 | 32.12 | ダウン | ダウン | ダウン | 12 | 720 |
| 12 | 24.33 | — | 戦技　転身（動から静） | — | — | 16 | 800 |

- PNGは16列。各行を左から右へ、1マス128×128で切り出す。止めと共通のコマを含む。空きマスは透明。12行目はシオンの戦技の2回目。GIF内では8番目の区分に含めた。
- **閉眼静止は3人とも2行2列目**。左上原点の (128, 128) から128×128をそのまま保持できる。GIFの2行目のみ100、1400、100ms。その他の行は動作時間をコマ数で等分した。
- 左の再生時間は `src/Client/src/presentation/generated/actor-assets.json` に合わせた。現行の静止画は比較用に保持。現行に攻撃３の専用画像がないため左は攻撃１を再掲。シオンとカインの戦技には専用素材がないため左で奥義と同じ `skill` を使用。つかさは既存の制作記録に従って左の戦技を `cast`、奥義を `skill` とした。これにより、つかさの戦技は720ms、他2人は800ms。左右それぞれのコマ切り替え時刻を保持し、動作の始まりと終わりを揃えた。変化のないフレームは表示時間を加算している。

## 制作手順

1. [セラ試作３](2026-12-15-codex-sera-animation3-worklog.md) のドット化、待機の扱い、比較枠と書き出し処理を再利用した。キャラ本体の原画は全員分を新規に生成。各キャラともAは構えと攻撃16姿勢、Bは防御・スキル・戦技・奥義16姿勢、Cは被弾とダウン12姿勢。1枚1254×1254の透過原画を各3枚、計9枚にまとめ、計132姿勢から使うコマを選んだ。画像反転は全工程で使用していない。
2. アルファ値128以上の連結領域と原画ごとの目元の座標を対応させ、境界の半透明部分も取り込んだ。面積とアルファ値に応じて縮小し、キャラごとに共通パレットで減色。暗いまつ毛、赤と青の目、仮面の発光、髪飾りの青緑を縮小時に残し、輪郭と孤立点を整理した。キャラの手描き部品を土台にする工程はない。
3. 大きさは立ち姿、横位置は目元、縦位置は足元を基準に個別に調整した。待機はA1を使い続け、頭・肩・胸の呼吸を一緒に上下1画素、布だけを少し遅らせた。瞬きはシオンがA2、つかさがC4の目元を中心に移植し、カインは仮面の発光を消した。待機中に別の姿勢へ上体ごと切り替わる原因を除いた。
4. 被弾は膝を曲げて重心を後ろに移し、顎を引いたまま戻る。ダウンは被弾の反応を引き継ぎ、膝をついてから手、肘へと体重を預ける。接地前後の顔の高さが逆戻りしにくい姿勢を選んだ。カインだけは大鎌を手前に寝かせるため最後に刃の位置も考慮した。
5. 火花、光の軌跡、残像、砂、被弾色、札、音符などの演出はコードで追加した。透過PNGに演出を含めて収録し、比較GIFではキャラ色と演出色を先に確保して背景を減色した。

## 確認範囲と引き渡し

- 保存した全6点を読み戻し、書き出し時のデータと一致。PNGのCRC、寸法、透過、全393コマの外周に画像が掛からないことを確認。全行の先頭とダウン以外の末尾は各自の待機の先頭と画素単位で一致した。
- GIF全950フレームを復号して時間、無限ループ、左右のキャラと共通背景の対応画素を照合。画素の不一致は0件。最短表示は50ms。実機のスマートフォンやゲーム内での再生は未確認。ドット化後も髪の束や衣装の細部、大鎌の見かけの長さ、細かい飾りの見え方には原画とポーズによる差がある。
- セラの試作1〜3と4人の現行戦闘用画像の計46点をセラ試作３のコミットと照合し、バイト単位で一致。既存の素材とロジック、カード数値、バランス、CPU、サーバー側の確定順序は変更していない。本採用なし。指示によりテスト・シミュレーションは実行せず、5114・5173の操作も行っていない。
- 本体の `.git` は読み取り専用。セラ試作３の `6bc0a2e88faf59d63f142671b5cf4a74d4dd38be` を親にして、別管理のGitで画像6点と本記録だけを `tmp/striker-animation-20261215.bundle` にまとめた。取り込みはリーダー担当。pushなし。
- 計測開始は日本時間02時40分37秒。画像6点の保存終了は02時57分54秒（17分17秒後）。引き渡しまでの合計は最終報告に記載。原画生成は複数キャラで同時に進めた。Aの待ち時間と、B・Cのうち長い方の待ち時間を合わせるとシオン7分50秒、カイン6分58秒、つかさ7分50秒。GIF・PNGの書き出しと保存は順に25秒、21秒、25秒。共通の加工や確認作業を含むキャラ別の総工数は分離していない。

## 出所・利用条件

- キャラクターの既存デザインはプロジェクト内の [転相拳士シオン](../art/characters/striker_shion.md)、[断絶鎌魔カイン](../art/characters/striker_cain.md)、[歌言つかさ](../art/characters/tutorial_tsukasa.md) を参照した。生成時の参照元は `art/source/standing_hd/` の `striker_shion.png`、`striker_cain.png`、`tsukasa.png`。既存の原画は制作記録上、シオンとカインがユーザーによるChatGPT生成、つかさがユーザー提供。
- 左の現行画像は `src/Client/public/assets/actors/heroes/` 配下の `striker_shion`、`striker_cain`、`tutorial_tsukasa`（既存の原画、PixelLabモーション等）。背景は `src/Client/public/assets/backgrounds/battle/battle_forest.png`。いずれも既存の利用条件を引き継ぐ。
- 新規原画はOpenAI組み込み画像生成の出力。元デザインの権利および利用サービスの契約条件に従う。外部の画像・素材集を新規に追加していない。VRChat公開・素材単体再配布に関する個別の許諾確認は行っていない。透過PNGと上記のコマ情報で移植でき、特定のWeb技術、ゲームエンジン、追加の実行時ライブラリに依存しない。
- 比較用のDotGothic16とSilkscreenはそれぞれ既存の `@fontsource` パッケージのSIL Open Font License 1.1。制作時の圧縮・展開で使用したfflateはMIT。フォントやツール本体を同梱していない。
- 生成元9枚と加工処理、各コマの目元と縮尺の指定、生成プロンプトはローカルの作業用 `tmp/striker-animation-working.zip`（15,005,539バイト）に保管した。閲覧には不要で、bundleの対象外。

| 作業用の原画 | 生成ファイル | SHA-256 |
|---|---|---|
| shion-A.png | exec-a78b1d82-16c1-410b-b85b-9412314ca28b.png | `9d24ad5941708786d9337887637d36d849cbd0c5fde4d02f1e92607a2b77db41` |
| shion-B.png | exec-6d2f0de4-2c33-4510-8972-1be1e9eb12c2.png | `5f223a6bedd269b3f18bee82026e58f999ad9a215fee2e484d26813b9a8aa4af` |
| shion-C.png | exec-da904464-b215-4041-8489-ecdcb5949c1d.png | `f90d06c57b7885ba585586753b97b80e574977d47f3a73f370b4716e64af6dab` |
| cain-A.png | exec-adda250d-50cc-492a-addc-a266215df87a.png | `062f9c2630375d0d1148f652fd7413cfe41a31a8c3d5e89890035072de350697` |
| cain-B.png | exec-98a901af-b9b6-4b5c-93fe-31afd9c04489.png | `71530d5f57c8128814d0560412d33dfee8dc5ff587914bc2451b28bc1ed97ab0` |
| cain-C.png | exec-15a7400a-c894-44da-8db3-27797b0b89d9.png | `cee54c826f7b9038935490183c5b12e343a49ad7cfe71fa1aa629f57bb5bfb26` |
| tsukasa-A.png | exec-57f5cb60-1999-4423-a904-097ebc21972c.png | `95c4ff8efb333b07cf777a634feb8f5081044a1b947d293aebedbf27390827bc` |
| tsukasa-B.png | exec-70aa930c-d24e-47d3-982f-eef6a0db8323.png | `ff8ecb80c2520b4494d3131b06cc2457698a90309c95dc4a8b07f0a50c784c56` |
| tsukasa-C.png | exec-287276b1-5197-4081-b2c1-f5e42505dc8e.png | `43ba25a5a32b1711c39d7cdaf516f61fb5ca918434175230242813bd75a1d839` |

## コマの使用順

A・Bは4列×4行、Cは3列×4行。左上から横に番号を振った。各行はPNG行番号、現行側の素材名、試作側の原画順。up・air・settleはA1からの呼吸、closedは閉眼静止。位置移動と演出を加える前の順番を記す。

### 転相拳士シオン

```text
01  idle       A1 A1 up air air air settle A1 closed A1 A1 A1
02  still      A1 closed A1
03  attack     A1 B2 A3 A5 A6 A7 A8 A8 A7 A4 A3 A1
04  attack_alt A1 B2 A9 A10 A10 A11 A12 A12 A11 A10 A9 A1
05  attack     A1 A3 A4 A14 A13 A14 A15 A16 A16 A15 A4 A1
06  guard      A1 B2 B3 B3 B4 B4 B4 B4 B3 B3 B2 A1
07  cast       A1 B2 B5 B6 B7 B7 B8 B8 B7 B6 B5 A1
08  skill      A1 B2 B9 B9 B10 B10 B3 B11 B11 B13 A6 B12 B12 A4 A3 A1
09  skill      A1 A3 B5 B13 B13 B14 B14 B14 B15 B16 B16 B16 B15 B14 B5 A1
10  hurt       A1 C2 C3 C3 C4 C5 A3 A1
11  down       A1 C2 C3 C4 C6 C7 C8 C9 C10 C11 C12 C12
12  skill      A1 A3 A4 A6 B12 B12 B13 B11 B11 B3 B10 B9 B9 B9 B2 A1
```

### 断絶鎌魔カイン

```text
01  idle       A1 A1 up air air air settle A1 closed A1 A1 A1
02  still      A1 closed A1
03  attack     A1 A5 A6 A6 B16 A7 A8 A8 A13 A14 B5 A1
04  attack_alt A1 A2 A3 A9 A9 A10 A11 A12 A12 A13 A14 A1
05  attack     A1 A2 A3 A4 A13 A14 A15 A16 A16 A5 A2 A1
06  guard      A1 B2 B3 B3 B4 B4 B4 B4 B3 B3 B2 A1
07  cast       A1 B5 B6 B6 B7 B8 B8 B8 B7 B6 B5 A1
08  skill      A1 B5 B6 B7 B9 B9 B10 B10 B11 B11 B12 B12 B12 B7 B6 A1
09  skill      A1 A2 A3 A4 B13 B13 B14 B15 B15 B16 B16 B16 A6 A6 A5 A1
10  hurt       A1 C2 C3 C3 C4 C5 A2 A1
11  down       A1 C2 C3 C4 C6 C7 C8 C9 C11 C11 C12 C12
```

### 歌言つかさ

```text
01  idle       A1 A1 up air air air settle A1 closed A1 A1 A1
02  still      A1 closed A1
03  attack     A1 B9 A3 A5 A6 A7 A8 A8 A7 A6 A3 A1
04  attack_alt A1 B9 A9 A10 A10 A11 A12 A12 A11 A10 A9 A1
05  attack     A1 A3 A4 A13 A14 A15 A16 A16 A7 A4 A3 A1
06  guard      A1 B9 B3 B3 B4 B4 B4 B4 B3 B3 B9 A1
07  cast       A1 B9 B5 B6 B7 B7 B8 B8 B8 B6 B9 A1
08  cast       A1 A3 B10 B11 B12 B12 B12 B12 B11 B11 B9 A1
09  skill      A1 B9 B5 B13 B14 B14 B15 B15 B15 B14 B16 B16 B16 B13 B5 A1
10  hurt       A1 C2 C3 C3 C4 C5 B9 A1
11  down       A1 C2 C3 C4 C6 C7 C8 C9 C10 C11 C12 C12
```

## 使用した生成プロンプト

各回の文は、共通文、キャラ指定、該当の動作指定を改行で連結したもの。B・Cでは末尾に参照指定を改行で追加した。角括弧の区分名は記録用で入力に含まない。9回ともOpenAI組み込み画像生成で透過指定。Aは当該キャラの立ち絵、B・Cは立ち絵と同じキャラのAをこの順で参照した。

```text
[共通 A・B]
Use case: identity-preserve. Make production animation keyframes of this original Japanese anime JRPG character from the supplied design reference. A SQUARE transparent sprite sheet. Exactly SIXTEEN separate small whole-body illustrations, arranged in FOUR columns and FOUR rows of equal cells. Each figure fully visible with generous clear space between every pose. No cropping, borders, labels, floor, shadows or visual effects. Each frame is for extraction. High quality anime game art, crisp strong dark ink outlines, cel shading, clear legible facial expression and strong silhouette. Same proportions as the design: 3.5 heads tall. Maintain identity and size precisely. Camera fixed in three-quarter view facing SCREEN RIGHT throughout. No mirroring or back views! Keep head and shoulders anatomically aligned throughout, gaze toward right side of canvas in all 16 frames. Frame 1 matches the reference character exactly in the instructed idle pose. Pose-to-pose movement must be distinct and fluid.

[共通 C]
Use case: identity-preserve. Make production animation keyframes of this original Japanese anime JRPG character from the supplied design reference. A SQUARE transparent sprite sheet. Exactly TWELVE separate small whole-body illustrations, arranged in THREE columns and FOUR rows of equal cells. Each figure fully visible with generous clear space between every pose. No cropping, borders, labels, floor, shadows or visual effects. Each frame is for extraction. High quality anime game art, crisp strong dark ink outlines, cel shading, clear legible facial expression and strong silhouette. Same proportions as the design: 3.5 heads tall. Maintain identity and size precisely. Camera fixed in three-quarter view facing SCREEN RIGHT throughout. No mirroring or back views! Keep head and shoulders anatomically aligned throughout, face aimed toward right side of canvas in all 12 frames. Frame 1 matches the reference character exactly in the instructed idle pose. Pose-to-pose movement must be distinct and fluid.

[参照指定 B・C]
Image 1 is the character design reference. Image 2 shows earlier keyframes of the same character. Match size and style and use the first frame of image 2 as the exact idle pose reference.
```

### 転相拳士シオン

```text
Shion: short tousled black hair with one cowlick. Lock asymmetric colors as shown: RED side fringe, RED eye and RED fist on viewer's LEFT and BLUE fringe BLUE eye and open BLUE palm on viewer's RIGHT. White sleeveless kung fu coat, black belt, loose navy trousers, dark shoes with red and blue straps, cloth tails blowing left. Bare arms and jewel gauntlets, unarmed. Maintain exact design, calm serious expression.

[A]
Row 1: (1) the reference wide ready stance with raised forward blue open palm, rear red fist chambered. (2) SAME pose eyes closed in calm concentration, no changes. (3) lower arms slightly and soften knees (4) lean forward in a tighter two fist stance.
Row 2: a red fist straight punch sequence. (1) sink a little, pull red fist back (2) weight shifts to front leg (3) step into full horizontal extension red fist to screen right (4) follow through lower over a bent front knee, red fist still fully extended.
Row 3: blue side kick. (1) weight on rear foot (2) front knee lifted high to chest (3) front foot kicking straight out to right at shoulder height (4) high extended side kick to right, cloth flying.
Row 4: rising punch. (1) crouch very low, fist near floor (2) rise partway, fist reaches forward (3) spring upward with red fist in front of face (4) full reach high red uppercut, one knee up.

[B]
Row 1: 1 same idle ready stance, 2 both gauntlets drawing inward, 3 cross forearms in front of chest, 4 low crouched tight X forearm guard, face visible.
Row 2: 1 open hands near waist, 2 bring palms together, 3 same with palms pressed in prayer at chest and eyes closed, 4 deep grounded breathing pose knees bent, palms together.
Row 3: martial arts stance change, low fluid weight shift, 1 lead open blue palm forward in defense, 2 pull blue palm back and draw red fist to chest, 3 one hand high and one low, 4 red fist forward confidently in offensive stance.
Row 4: 1 deep stance chamber both hands at hips, 2 gather both hands close to center, 3 shift into a forward step with BOTH palms pushing, 4 fully extended double palm thrust toward right. No energy effects.

[C]
Unhurt, understated flinch and gradual collapse from fatigue. In ALL frames chin gently tucked, comfortable head aligned with spine, no twisting head up.
Row 1: (1) same ready stance as previous sheet. (2) flinch, eyes shut tight, shift slightly toward rear foot and bend knees a little (3) deepest recoil, shoulders only slightly back, knees bend more absorbing shock. Never arch backwards.
Row 2: (1) aftershock, knees bent, shoulders ease forward, eyes closed (2) recovering with half-open eyes and slightly bent knees (3) sinking onto one knee exhausted with eyes closed.
Row 3: eyes stay CLOSED. (1) both knees near floor, lean forward (2) one hand bracing on ground with knees folded (3) elbows bend, chest going closer to ground.
Row 4: THREE distinct HORIZONTAL resting poses lowered progressively. Boots always towards LEFT and head on RIGHT. (1) lying on one hip, supporting head on elbow (2) almost down on side, cheek just above bent forearm (3) natural relaxed fully horizontal resting pose curled on side with cheek resting comfortably on forearm, face visible, eyes gently closed, neutral brow and mouth, exhausted, no smile. Keep entire figure in frame, no symbols or effects. Preserve red and blue asymmetric details.
```

### 断絶鎌魔カイン

```text
Cain: the black hooded reaper. NEVER show any face except a small smooth pointed ivory mask with two round black sockets and red glowing dots, no mouth. Torn charcoal cloak with deep crimson lining, brown belts and boots, gauntlets with short dangling shackle chains. Always include the single enormous dark iron crescent scythe with red blade edge and rivets, same length throughout, fully inside each cell. All poses use the exact mask and clothing in the reference.

[A]
Row 1: (1) wide ready stance scythe diagonal across body with crescent overhead exactly as reference (2) lean forward in ready stance (3) knees bent holding shaft a little flatter (4) low athletic stance.
Row 2: overhead slash. (1) bring scythe up (2) raise blade high behind hood (3) scythe sweeping diagonally down in front toward screen right (4) deep lunge, finish with blade on ground far to right.
Row 3: horizontal reaping sweep. (1) bend low blade drawn far behind on left (2) scythe sweeping from left at knee level (3) big horizontal sweep to right (4) stretched low follow through blade far in front on screen right.
Row 4: rising slash. (1) kneel with blade down on right (2) rise while pulling blade up (3) stand tall raising it in front (4) scythe high above in a small jump, cloak trailing.

[B]
Row 1: 1 wide ready stance 2 bring shaft forward 3 sink down guarding with shaft held horizontal across chest 4 brace in deep crouch, forearms tight and horizontal staff.
Row 2: 1 pull scythe upright, 2 plant butt of shaft on ground by side 3 hold staff upright while opening other hand 4 extend open hand forward, cape drifting back.
Row 3: 1 planted vertical scythe at side, open palm reaching out 2 raise free hand as if summoning 3 beckon curling fingers inward 4 clench fist to chest as if absorbing power.
Row 4: 1 plant feet, hold scythe with both hands 2 drawing it diagonally up overhead 3 menacing full height pose scythe raised above, 4 same with dramatic mantle billowing, glowing eyes. Keep the blade fully in frame. No flying magic or effects.

[C]
Unhurt, understated flinch and gradual collapse from fatigue. In ALL frames chin gently tucked, comfortable head aligned with spine, no twisting head up.
Row 1: (1) same ready stance as previous sheet. (2) flinch, eyes shut tight, shift slightly toward rear foot and bend knees a little (3) deepest recoil, shoulders only slightly back, knees bend more absorbing shock. Never arch backwards.
Row 2: (1) aftershock, knees bent, shoulders ease forward, eyes closed (2) recovering with half-open eyes and slightly bent knees (3) sinking onto one knee exhausted with eyes closed.
Row 3: eyes stay CLOSED. (1) both knees near floor, lean forward (2) one hand bracing on ground with knees folded (3) elbows bend, chest going closer to ground.
Row 4: THREE distinct HORIZONTAL resting poses lowered progressively. Boots always towards LEFT and head on RIGHT. (1) lying on one hip, supporting head on elbow (2) almost down on side, cheek just above bent forearm (3) natural relaxed fully horizontal resting pose curled on side with cheek resting comfortably on forearm, face visible, eyes gently closed, neutral brow and mouth, exhausted, no smile. Keep entire figure in frame, no symbols or effects. Keep mask on at all times, red glow goes out leaving both dark sockets when eyes are closed. Scythe slips to ground stretched horizontally flat in foreground in the final row.
```

### 歌言つかさ

```text
Tsukasa: bubbly original pink-haired singing idol, short pink bob with single cowlick, two huge crimson side ribbons, magenta eyes. The tiny red flower clip with two crossed mint/yellow pins MUST be on the bangs on viewer's RIGHT in every pose, always with the same orientation! Sailor style pink long puff sleeves, red chest bow, two gold stars, turquoise flared skirt and white petticoat, red ribbon at back waist, red band on near thigh, white socks and pastel sneakers. Unarmed. Keep tasteful family-friendly level camera. No microphone.

[A]
Row 1: (1) READY POSE both feet on ground, feet apart with one foot forward, slightly bent elbows, little fists raised like a playful fighter, smiling. (2) SAME stance eyes gently closed, no other change. (3) small bounce with knees bent (4) lean forward ready to move.
Row 2: straight punch. (1) sink a little bringing fists to chest (2) step forward (3) full horizontal punch toward screen right (4) follow through with arm extended hard to right, back foot lifted, big confident smile.
Row 3: kick. (1) shift weight onto rear leg (2) front knee lifts (3) extend front sneaker toward screen right at waist height (4) cheerful high front kick to screen RIGHT.
Row 4: jumping strike. (1) crouch low (2) push off floor with one knee up (3) jump with fist raised (4) airborne lunge with one fist punching ahead towards screen right. Keep the skirt covering fully.

[B]
Row 1: 1 match idle, 2 pull fists to chest, 3 arms crossed X guarding just under chin, 4 sink low with arms still crossed in front in defense, determined expression.
Row 2: 1 hands open by waist, 2 hands together near heart, 3 eyes closed gentle smile cupping hands at chest, 4 both hands forming a heart sign, winking.
Row 3: enthusiastic cheer! 1 fists close to body, 2 bend knees a little more, 3 excitedly raise a fist up 4 one fist stretched STRAIGHT UP above head, one knee up, big cheerful smile.
Row 4: idol encore 1 arms outstretched like dancing, 2 turning step facing right with one arm raised and ribbons flaring behind, 3 perform a little hop with arms up in V, 4 both palms extended forward to the right with an open mouth singing, skirt and hair flutter. Same flower hair clip on screen RIGHT. No magic effects.

[C]
Unhurt, understated flinch and gradual collapse from fatigue. In ALL frames chin gently tucked, comfortable head aligned with spine, no twisting head up.
Row 1: (1) same ready stance as previous sheet. (2) flinch, eyes shut tight, shift slightly toward rear foot and bend knees a little (3) deepest recoil, shoulders only slightly back, knees bend more absorbing shock. Never arch backwards.
Row 2: (1) aftershock, knees bent, shoulders ease forward, eyes closed (2) recovering with half-open eyes and slightly bent knees (3) sinking onto one knee exhausted with eyes closed.
Row 3: eyes stay CLOSED. (1) both knees near floor, lean forward (2) one hand bracing on ground with knees folded (3) elbows bend, chest going closer to ground.
Row 4: THREE distinct HORIZONTAL resting poses lowered progressively. Boots always towards LEFT and head on RIGHT. (1) lying on one hip, supporting head on elbow (2) almost down on side, cheek just above bent forearm (3) natural relaxed fully horizontal resting pose curled on side with cheek resting comfortably on forearm, face visible, eyes gently closed, neutral brow and mouth, exhausted, no smile. Keep entire figure in frame, no symbols or effects. Keep flower hairclip always on screen RIGHT. Maintain modest full skirt coverage in each frame.
```
