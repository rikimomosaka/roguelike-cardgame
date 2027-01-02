# 画像素材の規格と管理（現行）

2026-11-25 策定。ゲーム内の画像をすべて「本物のドット絵」（低解像度・少色・半透明なし）に置き換え、
規格・フォルダ・命名をそろえて、後から追加・差し替えしやすくする。

- 旧提案 [proposed-graphics-asset-pipeline.md](proposed-graphics-asset-pipeline.md) のうち、
  キャラのモーション規格とAI生成の流れはこの文書に取り込んだ。未決事項（§8）は引き続きそちらで扱う。
- キャラ個別の制作記録は `docs/art/characters/*.md`。

## 1. 基本ルール

1. **すべての画像はドット絵**。半透明なし（アルファは 0 か 255）、色数は種類ごとの上限以内。
2. **表示は整数倍**。各素材は「絵のドット数」と「表示倍率」を持ち、表示サイズ = ドット数 × 倍率。
   表示側は `image-rendering: pixelated` で拡大する（ぼかさない）。
3. **同じ種類の素材はキャンバスサイズを固定**。大きさの違いはキャンバスの中に描き込む（表示側で拡大縮小しない）。
4. **元画像（高解像度・編集用）と表示用は分ける**。
   - 元画像: `art/source/<種類>/<id>.png`（git 管理）
   - 表示用: `src/Client/public/assets/<種類>/<id>.png`（ビルドスクリプトが生成する。手で編集しない）
5. **コードから画像パスを直接書かない**。必ず `src/Client/src/presentation/assets.ts` の関数を通す。
   CSS は関数を呼べないので `/assets/...` を直接書く（主人公ごとの UI は CSS 変数 `--hero-ui-*` で渡す）。

## 2. 種類ごとの規格

倍率の「×2」は、絵の 1 ドットを画面の 2px で表示する。ステージ（1280×720）の基準倍率は ×2。

| 種類 | 表示用フォルダ | キャンバス（ドット） | 倍率 | 色数上限 | 備考 |
|---|---|---|---|---|---|
| 戦闘背景 | `backgrounds/battle/` | 640×360 | ×2 | 96 | 画面全体 |
| マップ背景 | `backgrounds/map/` | 640×360 | ×2 | 96 | |
| イベント背景 | `backgrounds/events/` | 480×320 | 表示枠に合わせる | 96 | 3:2 |
| 戦闘キャラ（主人公・味方・敵） | `actors/<区分>/<id>/` | 128×128、つかさは256×256 | ×2、つかさは等倍 | 通常32、採用シート110 | §3 |
| 立ち絵（カットイン等） | `portraits/` | 120×160 | ×2 以上 | 48 | 3:4 |
| 会話の立ち絵（ドット絵） | `standing/` | 200×290 | ×3 | 48 | 表情差分は `<id>_<表情>.png` |
| 会話・奥義のきれいな立ち絵 | `standing_hd/` | 600×870 | ×1 | — | ドット絵にしない例外（§4.7）。表示用は WebP |
| 状態アイコン（バフ・デバフ） | `icons/status/` | 30×30 | ×1（行動予告内は32px） | 24 | 原寸のまま使う。例外の3点は下記参照 |
| 敵の行動予測アイコン | `icons/intent/` | 30×30 | 24・28・32px | 27 | 頭上は32px |
| システムアイコン | `icons/system/` | 30×30 | 主に32px | 27 | デッキ・ゴールド報酬は16×16のまま |
| 戦闘の大きいアイコン | `icons/battle/` | 32×32 | ×2 | 24 | 山札・捨札・除外（64px 表示） |
| レリック | `icons/relics/` | 32×32 | ×1〜×2 | 24 | |
| ポーション | `icons/potions/` | 32×32 | ×1〜×2 | 24 | |
| マップのマス | `icons/map/` | 32×32 | 32・40・64px | 24／27 | 採用5点は27色 |
| 休憩画面などの場面の絵 | `icons/scene/` | 48×48 | 焚き火×4 | 24／31 | 回復は31色。コマ数は `<id>.json` の frames |
| カードの背面 | `cards/back/` | 112×157 | ×1 | 32 | `default.png`。山札・墓地・デッキのアイコンはこの絵を小さく描き直したもの（§4.6） |
| カード枠 | `cards/frames/<部位>/` | 112×157 | ×1 | 48 | カードの表示幅 112px に一致。マスクは 4 色、コスト台座は 28×28・16 色。種類の枠（`types`）とイラストの窓（`masks`）は `gen-card-type-frames.mjs` がコードで描く（[current-card-frame-system.md](current-card-frame-system.md)） |
| カードイラスト | `cards/art/` | 106×80 | ×1 | 64 | ファイル名はカード ID。見える範囲は種類ごとの窓で変わる。いちばん広い所で x11–94・y12–68（§4.5） |
| レジェンダリーの全面の絵 | `cards/art-full/` | 112×157 | ×1 | 64 | ファイル名はカード ID。カード全面に出す縦長の絵（§4.5.2） |
| レジェンダリーの枠 | `cards/frames/legend/` | 112×157 | ×1 | 16 | クラス 4 種 + ユニバーサル。外の縁だけ（内側は透明）。`gen-legend-frames.mjs` がコードで描く（§4.5.2） |
| キャラ専用UI | `ui/heroes/<id>/` | §4 | ×2 | 32 | |
| 敵の汎用UI | `ui/enemy/` | §4 | ×2 | 32 | |
| 共通UI | `ui/common/` | 部品ごと | ×2 | 32 | |

## 3. 戦闘キャラ（表示枠は共通の256×256px）

- 原則 **128×128 ドット**、表示 ×2（256×256px）。つかさは256×256ドットを等倍で表示する。
- **地面の線は論理座標で 123 行目**（足の一番下のドット）。横の中心は 64 列目。
- **大きさはキャンバスの中で描き分ける**。小さい敵はキャンバスの下の方に小さく描く。
  目安の身長（ドット）: 小型 24〜60 / 中型 64〜90 / 大型 95〜120。主人公は約 76。16 ドット未満にはしない（形が読めない）。
  2026-12-02 に、基本サイズの敵（ホブゴブリン・オークなどの人型）が主人公と近い大きさになるよう全体を描き直した
  （`tools/art-pipeline/rescale-enemy-heights.mjs`: 身長 51 までは 1.5 倍、それより大きい敵は 51〜101 を 76〜120 に縮めて並べる。浮いている敵の lift も 1.5 倍）。
- 敵・味方ユニットの身長と浮き具合は `art/source/actors/<区分>/<id>.json` の `height`・`lift`（地面から何ドット上げるか）。
  初期値は旧方式（heightTier で拡大縮小）での見た目の大きさから算出した（`tools/art-pipeline/init-actor-meta.mjs`）。
- 影の幅・効果の中心はビルドが測り、128×128の論理座標に揃えて `src/Client/src/presentation/generated/actor-assets.json` に書く。
- **飛んでいるキャラ**は、体の中心を 72 行目あたり（地面から約 50 ドット上）に置く。影は表示側が地面に描く。
- 正面方向: 主人公・味方は右向き、敵は左向き。

**まばたき・閉眼の共通仕様（2026-12-16）**

- 全キャラクターのまばたき・閉眼コマには、眉毛も口も描かない。待機中のまばたき（閉じかけ・開きかけを含む）と、静の位相・休眠中に保持する閉眼コマの両方に適用する。
- 仮面を着けたカインは、まぶたを描かず、仮面の目のあかりを暗くして閉眼を表す。
- 採用シートでは `idle` のまばたきと `still` の開閉、横一列のシートでは `idle.png` のまばたきと `blink.png`（配布時は `still.png`）を確認する。表情の切り替えで頭や足元の位置をずらさない。

### 3.1 採用済み戦闘シート（2026-12-27）

主人公は `art/source/actors/heroes/<id>/battle.png` と同名の JSON を優先する。これだけでビルドできる。旧方式の `character.json` は採用シートがないときだけ読む。
原本は16列、行・列・閉眼の静止位置は0始まり。時間はミリ秒で記録し、`frameMs` がない動作は均等割りする。
待機時の足元はつかさが247行目、ほかの12人が123行目。いずれも表示枠の下に8pxを空ける。
原画の向きと色を維持し、採用版だけはシート全体で透明色を除き最大110色とする。

- 配布用の `battle.png` は同じ絵を共有する8列のシート。`actor-assets.json` の `atlas.indices` が再生順を示す。立ち絵と読み込み失敗時は `stand.png` を使う。
- 戦技は `tactical`、シオンの動から静への転身は `tactical_return`、奥義は `skill`。攻撃は3種類。静・休眠中は閉眼の1コマ、ダウンは最終姿勢を保持する。
- 通常12人の共通11動作は1人159コマ。待機16、閉眼3、攻撃3種・防御・詠唱・戦技・奥義・ダウンは各16、被弾12。閉眼の中央を保持するため再生順は計157コマ。シオンは転身戻りが別に16コマ。待機は100msずつ1.6秒で一周。単発の時間配分は `frameMs` に従い、V2では動作の指定時間に比例配分する。
- [9人の採用全身原画](../art/source/_prototypes/2026-12-27-motion-d/README.md)を基に、[中割りと効果を加えたシート](../art/source/_prototypes/2026-12-27-motion-smooth-fx/README.md)を使用する。攻撃3種・防御・詠唱・戦技・奥義に本人の色と武器に合わせた光を入れ、本体の不透明画素は覆わない。ストライカー3人の光は従来のものを保つ。
- 待機先頭で、単独の跳ね毛・角・装飾を除く頭頂から接地までを、同じ頭頂から顎までの高さで割る。セラ3.33、シオン2.81の中間付近を目安に、全高とは分けて揃える。[測定表と判断記録](agent-log/2026-12-27-codex-motion-d-result.md)を参照。
- 通常12人は待機の9コマ目と静・休眠の閉眼を共有し、ダウンの末尾は顔を伏せたうつぶせで止める。ミレイユは髪を下ろした concept_02 版。シルヴィは口を開く時だけ口を描き、リラは左右の目と閉じたまぶたの高さを揃える。待機の高さはシルヴィ74、セレス73、アルル68ドット（95%、94%、92%）。
- バルドは両足を接地させたまま膝を曲げて受ける。V2でも被弾・防御時に体を後ろへずらさない。9人とも残光の連撃で本体・残像を左右反転しない。立ち絵の寸法を変えたら `src/Client/src/v2/battle/heads.ts` の頭・体の位置も確認する。
- [待機・閉眼](agent-log/2026-12-27-codex-motion-smooth-fx-01-idle.gif)・[攻撃3種](agent-log/2026-12-27-codex-motion-smooth-fx-02-attacks.gif)・[防御からダウンまで](agent-log/2026-12-27-codex-motion-smooth-fx-03-actions.gif)・[差し替え直前の原本・配布物・再生表](../art/source/_archive/battle-before-smooth-fx-20261227/)
- 旧原画と `character.json` は元の場所に保管する。旧配布画像は[先行4人](../art/source/_archive/battle-before-20261215/)・[2026-12-25の8人](../art/source/_archive/battle-before-20261225/)に保管し、既存カードの再合成ではこちらのコマ番号を使う。
- つかさは[G blink2版](agent-log/2026-12-19-codex-tsukasa-blink2-restore-report.md)を使用する。P01「自然な立ち姿」を基準に全コマで口を省き、まばたき・閉眼中は眉も省く。静・眠りはP01の閉眼姿勢を共有する。攻撃は左腕の踏み込みパンチ、軸足をつけた前蹴り、右ストレートの順。戦技「エール」は両手を広げて一度だけ跳び、着地してP01に戻る。奥義以外は `frameMs` を参照する。
- 原本と時間表は[G blink2版](../art/source/_archive/battle-blink2-20261218/tutorial_tsukasa/)、[復元直前の128角版](../art/source/_archive/battle-current-20261219/tutorial_tsukasa/)、[開眼調整前の128角版](../art/source/_archive/battle-style-adopt-20261218/tutorial_tsukasa/)、[anim3版](../art/source/_archive/battle-anim3-20261218/tutorial_tsukasa/)、[anim2版](../art/source/_archive/battle-anim2-20261218/tutorial_tsukasa/)、[微笑みのあるP01版](../art/source/_archive/battle-p01-20261218/tutorial_tsukasa/)、[v7版](../art/source/_archive/battle-v7-20261217/tutorial_tsukasa/)を保存している。
- [つかさの待機](agent-log/2026-12-18-codex-tsukasa-blink2-report.md)は、1.2秒の揺れ3回を16コマにまとめ、2回目だけまばたきする。通常時は3.6秒、演出軽減時は7.2秒で一周する。[変更前の原本と時間表](../art/source/_archive/battle-anim4-20261218/tutorial_tsukasa/)
- セラ（`default`）の旧配布シートはセル5から斬撃で、現行の待機0〜15と互換性がない。`presentation/assets.ts` の actorSheet はセラの battle.png だけに配布 PNG の SHA-256 先頭12桁を版として付ける。差し替え時は版とテストの期待値を更新し、待機2行・閉眼セル8・攻撃後の待機復帰を確認する。
- 差し替えは原本2点を更新し、`node tools/art-pipeline/build-assets.mjs actors/heroes --only <id>` で再生成する。[採用版の対応表と制作記録](agent-log/2026-12-15-codex-animation-adopt-worklog.md)

### 3.2 従来の横一列のシート

- モーション（主人公。敵は idle のみ必須）

| ファイル | コマ数 | 時間 | ループ | 要点 |
|---|---|---|---|---|
| `idle.png` | 8 | 1200ms | する | 呼吸 1px・まばたき 1 コマ・髪や服の遅れ揺れ |
| `attack.png` | 6 | 600ms | しない | 3 コマ目が命中 |
| `attack_alt.png` | 6 | 600ms | しない | 同上（振りかぶり→振り下ろし等、attack と違う動き） |
| `skill.png` | 8 | 800ms | しない | 5 コマ目で技を放つ |
| `guard.png` | 6 | 720ms | しない | 防御効果を持つスキル用。2 コマ目で構えが固まる（ここでブロックが付く） |
| `cast.png` | 6 | 720ms | しない | それ以外のスキル用（強化・ドロー等）。3 コマ目で効果が出る |
| `hurt.png` | 4 | 400ms | しない | 1 コマ目は赤フラッシュ |
| `down.png` | 6 | 720ms | しない | 最後のコマで止める |
| `stand.png` | 1 | — | — | idle の 1 コマ目（読み込み中・失敗時の代わり） |

- 各シートは 128×128 のコマを横に並べる。全コマで地面の線と横の中心をそろえる。
- 敵は `actors/enemies/<id>/stand.png`（1 コマ）から始め、動きは後から足す（無いモーションは表示側が stand で代用）。

第1層「森の祠」の25体（2026-12-28）は `art/source/actors/enemies/<imageId>.png` と同名のJSONを原本とする。128角、32色以内、二値透過。地上は下端123、浮遊する三針カワセミ・封蝋の文蛾・送り灯の空鯉は中心を72行目前後に置く。`node tools/art-pipeline/build-assets.mjs actors/enemies` で表示用と寸法表を更新する。敵は静止画のみ。

「虚飾の廃都」の22体（2026-12-31）も同じ置き場所。採用した 128 角の絵を 1 ドットも変えずに使う（JSON は `mode: native`。切り取り・反転・減色なし）。番号と画像 ID の表は `tools/art-pipeline/kyoshoku-enemies.mjs`、名前は `src/Client/src/presentation/kyoshokuFoes.ts`。
帯電・刻印の予告・標的・亀裂は30×30の原本を使う。敵は静止画のみ（動きは後で作る）。
C12 誘頭蛾は両前翅に眼状紋と鱗粉の帯を持ち、マネキンの頭を抱えて飛ぶ。地面の123行目から20ドット浮かせ、下端103・中心72を保つ。[差し替え前の原本と表示用](../art/source/_archive/2026-12-31-c12/)

## 4. キャラ専用UI・敵の汎用UI

戦闘画面下部の操作部品は、**主人公ごとに専用の絵**を持つ（キャラの色・モチーフに合わせる）。
文字（技名・数値）は HTML で重ねるので、画像には文字を入れない。

| ファイル（`ui/heroes/<id>/`） | キャンバス | 用途 |
|---|---|---|
| `combo.png` | 56×28 | ゲージ枠 |
| `tactical.png` | 44×28 | 戦技ボタン |
| `ultimate.png` | 44×28 | 奥義ボタン |
| `ready.png` | 76×32 | 準備完了（READY）ボタン |
| `energy.png` | 36×36 | エナジーの枠（中央に数値。2026-12-02 に 32→36 へ少し大きくした。枠の外に丸い光は出さない） |
| `intent_plate.png` | 48×16 | 頭上の行動予告の下地（味方側。スロットのキャラごとに切り替え） |

- 押せない状態は表示側のフィルター（暗く・彩度を下げる）で表す。状態ごとの画像は作らない。
- 専用UIが無い主人公（新キャラの試作中・設定抜け）は `ui/heroes/default_frame/`（汎用の枠: 茶色の地に真鍮の縁、角の鋲だけの落ち着いた形）を使う。
  専用UIを持つ主人公は `presentation/assets.ts` の `HEROES_WITH_OWN_UI`、戦技・奥義の名前の光の色は同じファイルの `HERO_UI_GLOW`（無ければ汎用の色）。
- 絵は `tools/art-pipeline/gen-hero-ui.mjs` がコードで描く（2026-12-02。各素材の `.json` は `mode: native`）。キャラの配色とモチーフはテーマとしてまとめてある。
  つかさ以外の枠は、外から 輪郭 → 金属の縁（立体）→ 溝 → 差し色の細い線 → 地（縁の内側の影・模様）で、
  その上に 四隅の金具・左右の留め具・上の紋章（奥義は下の飾りも）を重ねる（同日、情報量を増やして作り直した）:

| キャラ | 地・縁 | 形とモチーフ |
|---|---|---|
| 汎用（`default_frame`） | 焦げ茶・真鍮と金の細線 | 縁の彫り、四隅の鋲付きの金具、左右の鋲。奥義だけ金の縁と宝石・下の飾り。エナジーは四隅に鋲の付いた輪 |
| 残光剣士セラ（`default`） | 紺・銀、差し色は赤 | 切り落とした角から伸びる刃先、左右の鍔、地に斬撃の軌跡、下に赤い残光の筋。エナジーは東西南北の刃先と赤い弧、READY は刀（柄・鍔・切っ先）、戦技は二筋の閃光、奥義は交差した刀と金の縁 |
| 転相拳士シオン | 墨色、縁と差し色の線の左が青（静）・右が赤（動） | 角張った枠、両端に白いバンテージ、左右に青と赤の珠、地に疾風の線。エナジーは S 字で分かれる陰陽の輪とテープ、戦技（転身）は向かい合う矢印、奥義は大きな陰陽の印と青と赤の気 |
| 鉄衛騎士ミレイユ | 王家の青・厚い鋼と金の縁 | 縁の鋲、四隅の鋼の金具、左右の小盾、地にキルトの菱目。エナジーは翼のある盾、戦技は金の縁の盾、奥義は大きく広げた白い翼、READY の両端に翼 |
| 作戦参謀ユノ | 深緑・革と真鍮 | 地図のように角を欠き、方眼と赤い進路の点線（行き先に ×）、四隅の真鍮金具、左右の照準。エナジーは 16 方位の目盛りの羅針盤（北が赤）、READY は矢（矢羽・軸・鋼の矢じり）、戦技は照準、奥義は鎖と毒の雫 |
| 調律師リラ | 紫・細かな彫りの金とラベンダーの線 | 五線と音符の玉、四隅の金の渦巻き、左右の宝石の垂れ飾り。エナジーは竪琴の頭飾りと左右の渦巻き、戦技は音符、奥義は竪琴の紋章と垂れ飾り、READY の両端に音符 |
| 歌言つかさ | 桃色・白とシアンの縁 | 丸い角、きらきら。エナジーは星の形、コンボはリボン、戦技はハート、奥義は金の星、READY は両端にリボンの尾 |

- 確認用の一覧: `node tools/art-pipeline/preview-hero-ui.mjs --out <png>`（1 キャラ 1 行）。

共通UI（`ui/common/`）: 枠・パネル・ボタン・ゲージの溝・丸い部品。
`tools/art-pipeline/gen-ui-frames.mjs` が tokens.css の茶色・金でコードから描く（端の模様が 1 ドット単位でそろい、
9 分割で伸ばしても崩れない）。CSS は `src/Client/src/styles/pixel-frames.css` の 1 か所で当てる。

| 種類 | 画像 | 用途 |
|---|---|---|
| 窓（外へはみ出して描く） | `panel.png` 24×24 | ポップアップ・メニュー・山札一覧など、中の見出しが端まで塗る窓 |
| 大きいパネル | `panel.png` | 画面全体の外枠・一覧の外枠（額縁用に中を塗らない版もある） |
| 小さい箱 | `box.png` 12×12 | ラベル・数値・上部バーの項目 |
| へこんだ枠 | `inset.png` / `inset_active.png` 12×12 | 選択肢の行・アイコンの台・入力欄（ホバー・選択中は金の縁） |
| ボタン | `button*.png` 16×16 | 通常・ホバー・控えめ・危険・危険ホバー |
| ツールチップ | `tooltip.png` 12×12 | |
| ゲージの溝 | `bar.png` 6×6 | HP バー・ゲージ・スライダー。目立たないよう茶色の 1 ドットの縁だけ（中身は 2px 内側） |
| 丸い部品 | `node_*.png` / `slot_round.png` | マップのマス（状態・大きさごと）・ポーション枠 |

- 新しい部品に枠を付けるときは、`pixel-frames.css` の該当する種類のセレクタ一覧に足す。
- アニメーション（transition・animation・transform・filter・box-shadow）は各画面の CSS のまま。
  縁の色を変える演出は見えなくなるので、ホバー・選択中は「アクティブな枠」の画像に切り替える。
- キャラごとの色を使う枠（キャラ選択・図鑑のキャラ欄）と、水色の再生系UI（行動記録・待機通知）は意味のある色なので CSS のまま。

マップの道（マス同士をつなぐ線）は SVG のなめらかな線のまま。ドット単位で描く方式も試したが、斜めの道の段差が強すぎたので戻した（2026-11-25）。

敵の汎用UI（`ui/enemy/`）:

| ファイル | キャンバス | 用途 |
|---|---|---|
| `intent_plate.png` | 48×16 | 頭上の行動予測（アイコン＋数値）の下地 |
| `action_plate.png` | 64×16 | 行動時のカード名の札 |
| `action_button.png` | 24×12 | 「行動」（再生）ボタン |
| `energy.png` | 32×32 | 敵の行動再生中のエナジーの枠 |
| `combo.png` / `tactical.png` / `ultimate.png` | 56×28 / 44×28 / 44×28 | 敵の行動を見ている間のコンボ・戦技・奥義の枠（黒い石に深紅の縁と棘、上に角。`gen-hero-ui.mjs` の ENEMY、2026-12-03） |

### 4.5 カードイラスト

2026-12-27 に[候補台帳](../art/source/_prototypes/2026-12-23-nonstriker-card-art/index.md)から D01–12 を基本攻防の6人分、D13–48・P01–45・K01–63・W01–99 を通常絵、L01–09 を本人伝説に採用。原画は台帳の場所に保管。L10–12 は別案のまま。基本攻防は共通 ID に `__キャラID` を付けた[12人の差分](agent-log/2026-12-26-codex-engine-ceres-cards-merchant-basics.png)を使う。

- 置き場所は `art/source/cards/art/<カードID>.png`（106×80）。ビルドすると表示用の一覧（`generated/actor-assets.json` の `cardArt`）に載り、
  `Card` コンポーネントが `cardId` からイラストを表示する。一覧に無いカードは従来どおり仮表示（ILLUST）。
- 絵は種類ごとの窓の形（アタック=六角形、スキル=丸角、アーツ=十字形、召喚=門、状態異常=右上を落とした札、カース=左右ぎざぎざ）で切り抜かれる（2026-12-05〜）。
  窓のいちばん広い範囲は絵の座標で x11–94・y12–68（84×57）だが、四隅は種類によって大きく隠れる（アタックは四隅が斜めに、召喚は上の左右が丸く落ちる）。
  顔など必ず見せたいものは、どの種類でも見える中央の 50×45（x28–77・y19–63）に収める。その外側は「見えたら良い」背景・エフェクトにする。
  下端の中央（x24–81・y64 より下）は種類名の台座に隠れる。
- 生成の指示文は `tools/art-pipeline/card-art-prompts.mjs` に一覧で持つ。
  - 初期デッキの「攻撃の基本」「防御の基本」（クラスごと）: 背景だけ生成し、そのクラスの主人公のモーションの 1 コマを等倍で合成する（膝上の構図）。
    「防御の基本」は guard（防御モーション）のコマを使う（4 人とも guard の 4 コマ目）。
  - 誰を描くかは、カードの枠（[current-card-code-spec.md](current-card-code-spec.md)）で決まる（2026-12-05 にユーザーが再確認）。
    - **専用**（`?nP`。そのキャラだけのプール）: そのキャラをイラストに登場させる（立ち絵を参照画像に渡す）。
    - **汎用**（`?XW`）・ユニバーサル: 特定キャラの意匠・武器・衣装を使わず、自然現象・道具・効果で表す。初期デッキ等のキャラ別差分は該当キャラを描く。
    - **共有**（`?nK`）: 人物の姿は見せず、題材・色・装備はそのキャラに寄せる（セラ = 刀・紅い残光・リボン、シオン = 赤と青・静と動・拳法）。
  - 2026-12-19 の汎用 6 種とセラ専用「攻めの呼吸」の[採用指示文](agent-log/2026-12-19-codex-pool-fix2-report.md#art-prompts)を参照。つかさ専用の旧 6 種の名前と原本は [保管先](../art/source/_archive/2026-12-19/pool-fix2/README.md) に残す。
  - 札・金属札・カード状の光は全区分で描かない。つかさは色白で、髪型と髪飾りの左右を維持する。反転しない。差し替え前の絵は `art/source/_archive/` に保管する。
  - カードを足した・名前や題材を変えた時は、同じ作業の中で絵まで作る。ストライカーの指示文は `tools/art-pipeline/gen-striker-pool-art.mjs`（PixelLab で 1 枚につき 4 案）。
- 流れ:
  1. `node tools/art-pipeline/gen-card-art.mjs --ids <id,...> --seeds 1,2` で候補を `art-work/cards/<id>_<seed>.png` に作る（1 枚 1 回分）。
  2. `node tools/art-pipeline/card-art-preview.mjs --out art-work/review/x.png <id>:<種類>:<所属>:<候補のパス> ...` で実際の枠に重ねて比べる。
  3. `node tools/art-pipeline/compose-card-art.mjs <id>=<seed> ...` で採用した候補を `art/source/cards/art/` に置く（背景のカードはここで合成。横の `<id>.json` に採用した seed を記録）。
  4. `node tools/art-pipeline/build-assets.mjs cards/art`。

### 4.5.2 レジェンダリーカードの見た目（2026-12-05〜、たたき台）

- レジェンダリー（レア度 4）で全面の絵があるカードは、ふつうのカードと違う作りで出す（`Card` コンポーネントが自動で切り替える。全面の絵が無ければ今までの見た目）。
  - **絵**: `art/source/cards/art-full/<カードID>.png`（112×157、カードと同じ大きさの縦長）。名前・説明文の下にも絵が続く。
    文字を読めるように、名前の下と説明文の下だけ絵を少し暗くする（画面側で重ねる。絵には描き込まない）。
  - **枠**: 今までの所属の枠は使わない。`cards/frames/legend/<所属>.png`（クラス 4 種 + ユニバーサル）の、いちばん外の縁だけ。
    縁はクラスの色の帯と金の線、四隅に金の飾り。`node tools/art-pipeline/gen-legend-frames.mjs` がコードで描く。
  - **種類の見分け**: 絵の枠（`cards/frames/types`）は今までの物をそのまま重ねる。絵は枠の外へはみ出してカード全体に広がる。
  - **名前**: 金色（`--rarity-l`）。コストの台座は今までの物。
- **動き**: 絵そのものは動かさず、光と粒を重ねて動いているように見せる（絵を何枚も描かない）。
  - 背景（マップ・イベント・戦闘）と同じ仕組み（`AmbientScene`: 差し込む光・光のゆらぎ・漂う粒）を絵の上に重ねる。
    カードごとの定義は `src/Client/src/components/ambient/legendaryCardScenes.ts`（座標は絵のドット単位。絵の光っている所に合わせる）。
    定義の無いカードは、所属の色の既定の演出になる。背景と違って主役なので、光は背景より強くしてよい。
  - ほかに、カードの上を斜めに走る光（数秒に一度）と、金の縁の明滅。
  - ゲーム内の設定「モーション量」に従う（軽減でゆっくり、オフで停止）。
- 絵の作り方: `node tools/art-pipeline/gen-legendary-art.mjs [カードID]`（PixelLab で 1 枚につき 4 案、`art-work/cardart/full_<ID>/`）→
  選んだ物を `art/source/cards/art-full/<ID>.png` に置く → `node tools/art-pipeline/build-assets.mjs cards/art-full`。
  主役は絵の枠の窓（x14–98・y33–90）に入るように、上寄りの中央に置く。誰を描くかの決まりは §4.5 と同じ。
- 今あるレジェンダリーは 17 枚（各クラス 1 枚 + ユニバーサル 1 枚 + 本人専用 12 枚）。
- 「黎明の灯」と「銀河の奏で」は2026-12-27に顔がスキル枠内に入るよう再生成した。[枠を重ねた候補比較](agent-log/2026-12-27-codex-engine-batch2-legend.png)。候補は `art/source/_prototypes/2026-12-27-legend/`、変更前の原本と表示用は `art/source/_archive/2026-12-27-legend/` に保管。
  2026-12-19 の拡張から外したユニバーサル 9 枚は、[原画・付随情報・配信絵・当時の定義](../art/source/_archive/2026-12-19/universal-legends/)を同じ ID で保管している。
  効果はユーザーがゲームデータ管理画面で調整し、それを正式版にする（2026-12-05）。
  - 入手方法（2026-12-06〜）: 各層のボスを倒した報酬に低い確率で出る。決まりは [current-character-class-card-pool-spec.md](current-character-class-card-pool-spec.md) §3.4。
  - セラ専用「緋天一閃」・シオン専用「双龍天翔」・カイン専用「終焉の断頭台」は本人を描いた絵で、データ上の持ち主（`eligibleCharacterIds`）もその本人。
- **使った時の演出**（戦闘、2026-12-05〜）: レジェンダリーカードを使うと、効果が出る前に短い演出が入る。戦闘ごと・同じ名前のカードごとに最初の 1 回だけ。
  - 戦技（斜めの帯と顔絵）・奥義（暗転と立ち絵）とは別物で、主役はカードそのもの。使ったカードが出る場所（画面中央）で、
    カードが金の光の筋・広がる輪・散る粒を背に、ひと回り大きく弾んで戻る。
  - テンポを止めない・必要な情報を隠さないのが決まり: 画面は暗くしない、帯や背景で戦場・HP・手札を覆わない、文字（「LEGENDARY」やカード名）は出さない。
    （最初の版は 2.3 秒の暗転つきカットインだったが、長くて邪魔なので同日に作り直した。）
  - 長さは 0.8 秒が基準（再生速度で縮み、下限 0.55 秒。モーション量オフは動かさず 0.4 秒）。音は専用の組み合わせ（`selectLegendaryCardSound`）。
  - 部品は `src/Client/src/screens/battleScreen/LegendaryCardCutin.tsx`。出すかどうかは `legendaryCardCutinPresentation.ts`（レア度 4 のカードの `PlayCard` の時）。

### 4.5.1 敵カードの枠とイラスト（2026-11-28）

- 敵カード（ID が `enemy_` で始まる。`src/Core/Data/Cards/enemy_*.json`）は、クラス・ユニバーサル・カースとは別の **敵専用の枠**（`cards/frames/affiliations/enemy.png`・`costs/enemy.png`）を使う。
  黒鉄の縁に暗い血の赤、赤く光るひび、赤黒い地、灰色がかった骨色の本文欄。ユニバーサル枠の色を塗り替えて作った（`art-work/frames/make-enemy-frame.mjs`、git 管理外）。
- 敵カードで専用のイラストが無いもの（通常攻撃・通常防御などの共通カードと、敵ごとの専用カードの大半）は、**持ち主の敵のドット絵** を自動で表示する。
  背景の色は、攻撃だけ = 赤、ブロックを得るだけ = 青、両方を含む・どちらも含まない（ミス・強化・弱体化など）= 紫。体が絵の枠に収まるよう拡大する。
- 敵カードのレア度（表示用。報酬・お店・図鑑のカード収集には含めない。`CardDefinition.IsEnemyCard`）:
  - コモン: 基本行動（通常攻撃 `enemy_common_attack`・通常防御 `enemy_common_defend`・ミス `enemy_common_miss`）
  - レア: 汎用の特殊行動（強攻撃 `enemy_common_heavy_attack`・強防御 `enemy_common_heavy_defend`・臨戦態勢 `enemy_common_prepare` = 0 コスト 2 ドロー）
  - エピック: その敵の固有行動（`enemy_<敵>_*`、`enemy_act*_*`）
- 持ち主は表示している画面が渡す（`CardArtOwnerProvider`）: 戦闘中の敵の行動再生、図鑑（エネミー）の行動デッキ。持ち主が分からない画面では従来どおり仮表示（ILLUST）。
- 敵カードに専用のイラスト（`art/source/cards/art/<id>.png`）を置けば、そちらが優先される。

### 4.6 背景の規格と演出（2026-11-28）

第1層「森の祠」（2026-12-28）は両画面で同じ原本と配布先を使う。画像生成で新規に作り、下表の規格に縮小・減色した原本と同名の JSON（`mode: native`）を `art/source/backgrounds/` に置く。
地図は `map/shrine_approach`、戦闘は `battle/shrine_path`・`shrine_cedar`・`shrine_court`、イベントは `events/votive_plaques`・`shrine_bell`。
`node tools/art-pipeline/build-assets.mjs backgrounds/map backgrounds/battle` と `node tools/art-pipeline/build-assets.mjs backgrounds/events --only <ID>` で配布用を更新する。従来の原本と画像は維持する。

| 用途 | 画像 | 比率 | 表示 | 色数 | 演出 |
|---|---|---|---|---|---|
| 戦闘背景 `backgrounds/battle/` | 640×360 | 16:9 | ×2（1280×720） | 96 | 差し込む光、漂う粒、霧、灯り・溶岩のゆらぎ |
| マップ背景 `backgrounds/map/` | 640×360 | 16:9 | ×2 | 96 | 同上（地図の拡大・移動には付いていかない） |
| イベント背景 `backgrounds/events/` | 480×320 | 3:2 | 表示枠に合わせる | 96 | 灯りのゆらぎ、光の筋、漂う粒 |

- 背景の絵（静止画）はそのまま使う。演出は `src/Client/src/components/ambient/` の層を背景の上に重ねる（`AmbientScene`）。
  - 定義は `ambientScenes.ts`（場面 ID: `battle_forest`・`map_act1`・`event_<イベントID>` など）。
  - 座標・大きさは元の絵のドット単位で書く。層は背景の center / cover と同じ範囲・倍率で重なる。
- 演出の種類:
  - 絵そのものは動かさない（元の絵を 1 ドットずつ揺らす方式は見栄えが悪く、2026-11-28 に廃止）。
  - 差し込む光: 筋が数秒〜十数秒でゆっくり明滅する。上端が細く下へ広がり、絵の中の光の差し込み口から、地面の光だまり（平たい楕円の光）へつなげる。
  - 灯り・結晶の光: 火は不規則にゆらぎ、結晶・月・魔法陣はゆっくり呼吸する。
  - 霧: 低い位置を横に流れる。
  - 粒: 1 ドットの四角。舞う塵・花粉、蛍、火の粉、落ち葉（3×2）、きらめき（十字）、しずく（1×2）。
- 控えめにする決まり:
  - 光の明るさは上限 0.3 前後（光の筋は 0.25 以下）。
  - 動くのは粒と霧だけ（数十ドット）。
  - 戦闘ではキャラが立つ地面に演出を置かない。
- モーション設定: off で停止し、粒は出さない。減らす（reduced・OS の動きを減らす）で周期 2 倍。
- 確認画面: 開発環境で `?dev=scenes`（例: http://localhost:5173/?dev=scenes）。
  `ambientScenes.ts` の場面がすべて並び、演出の表示・非表示、モーション設定、実寸（2 倍）を切り替えられる。背景や場面を足すと自動で並ぶ。

## 5. 命名規則

- ファイル名・フォルダ名は **英小文字・数字・アンダースコア**（`a-z0-9_`）。ハイフン・大文字・日本語は使わない。
- `<id>` はゲームデータの ID と同じにする（レリック ID、ポーション ID、敵の imageId、キャラ ID など）。
- 状態アイコンは状態の ID（`strength`, `weak` など）。行動予測は `attack`, `attack_all`, `attack_random`, `block`, `buff`, `debuff`, `heal` など。
- 状態49点は `art/source/icons/status/` に30×30・二値透過の完成版を置く（2026-12-31）。攻勢減少・守勢減少は攻勢・守勢と同じ形の色違い。
  `node tools/art-pipeline/build-assets.mjs icons/status` は `native` で検査し、余白を切らず、縮小・減色も行わない。旧版は [原本と表示用の控え](../art/source/_archive/2026-12-31-icons-status/) に保存。
  見切（`mikiri`）だけは、30×30 のドット単位で描いた SVG（2027-01-02）。`build-assets` は通らないので、`art/source/icons/status/mikiri.svg` を直したら `src/Client/public/assets/icons/status/` へ同じ物を置く。
  PNG に替える時は、原本を `mikiri.png` にして上の手順で作り、`presentation/assets.ts` の `svgStatusIcons` から外す。
  `block`・`on_hit`・`status_unknown` だけは規格の `files` と各JSONで従来の16×16・16色・`pixelize` を維持する。
  戦闘の状態は30px（v2では32px枠の中央）、予告に状態の絵が入るときは32pxに拡大する。両方とも `image-rendering: pixelated`。
- [選定表](agent-log/icon-remake-20261231/manifest.md)の01〜13・15〜22・24〜27・32〜34・36・38・43を採用。
  予告8点・システム17点・地図5点・回復1点は完成版を `native` で使う。地図と回復の例外は同名JSONに指定する。
  `node tools/art-pipeline/build-assets.mjs icons/intent icons/system icons/map icons/scene` で再生成する。[変更前の原本と表示用](../art/source/_archive/2026-12-31-icons-ui/)
- 同じものの別案は作業フォルダ（`art-work/`、git 管理外）に置き、採用したものだけを `art/source/` に入れる。

## 6. 変換と生成の流れ

### 6.1 一括ビルド

```
node tools/art-pipeline/build-assets.mjs          # 全部
node tools/art-pipeline/build-assets.mjs icons/relics   # 種類を指定
```

- 種類ごとの設定（キャンバス・色数・変換方法）は `tools/art-pipeline/asset-rules.mjs` に一覧で持つ。
- 素材ごとの例外（色数を増やす、飛んでいる、身長など）は、元画像の横に `<id>.json` を置いて上書きする。
- 変換方法:
  - `pixelize`: 縮小（面積平均）→ 減色（k-means）→ アルファ二値化。背景・アイコン・カード枠。
  - `actor`: 不透明部分を切り出し → 指定の身長へ縮小 → 128×128 の地面の線（または空中の位置）へ配置 → 減色。
  - `native`: すでに規格どおりのドット絵（PixelLab で生成したもの・手直ししたもの）をそのまま検査して置く。
- ビルドは規格の検査も行う（サイズ・色数・半透明）。違反があれば失敗する。

### 6.2 新しい素材を足す

1. 元画像を `art/source/<種類>/<id>.png` に置く（高解像度の絵でも、規格どおりのドット絵でもよい）。
2. 必要なら `<id>.json` で例外を書く。
3. `node tools/art-pipeline/build-assets.mjs <種類>` を実行する。
4. コードでは `assets.ts` の関数（例: `relicIcon(id)`）で参照する。

### 6.3 変換で見た目が崩れた素材

縮小で潰れたもの（細かい模様のアイコンなど）は PixelLab で規格サイズのドット絵として描き直し、
`art/source/<種類>/<id>.png` を差し替えて `<id>.json` に `{"mode": "native"}` を書く。

## 7. 移行の進め方（2026-11-25 時点）

| 段階 | 内容 | 状態 |
|---|---|---|
| 1 | 規格・フォルダ・命名（この文書）、`assets.ts`、ビルドスクリプト | 済 |
| 2 | 既存画像を `art/source/` へ移し、全種類を一括変換。コードの参照を `assets.ts` に切り替え | 済（約 45MB → 1.6MB） |
| 3 | 変換結果を確認し、崩れたものを PixelLab で描き直す | 済（状態アイコン 3 つ: 混乱・呪縛・動揺。§8） |
| 4 | 戦闘キャラを 128×128 共通キャンバスへ（敵 34 体・味方ユニット・主人公 4 人） | 済（主人公 4 人とも新規格。ミレイユ・ユノ・リラは 2026-11-28 に作り直し: [heroes-rebuild-2026-11-28.md](art/characters/heroes-rebuild-2026-11-28.md)） |
| 5 | セラ専用の戦闘UI、敵の汎用UI を作って組み込む | 済（§8） |
| 6 | 表示側を整数倍表示にそろえる（CSS） | 主要部分は済（背景・戦闘キャラ・操作UI ×2、焚き火 ×4、行動予告・システム・レリック・マップのアイコンを等倍/×2）。ポーション・各画面の細部は未調整 |

### 4.6 カードの背面と山札・墓地・デッキのアイコン（2026-12-02）

- 背面（`cards/back/default.png`）: 夜の藍色の地に金の縁、菱形の格子と金の点、中央に深紅の菱形と金の四方の星。
- 山札（`icons/battle/pile_draw.png`）: 背面がきれいに積まれた束。墓地＝捨札（`pile_discard.png`）: 鉄のごみ箱に、色あせた背面が扇のように突っ込まれている（元の絵の構図を背面で描き直した）。
  デッキ（`icons/system/deck.png`、上部バー）: 背面 2 枚を少しずらして重ねた形。除外（`pile_exhaust.png`）は今までの渦のまま。
- 小さいアイコンは背面を縮めず、同じ配色・同じ紋章で小さく描き直している（`tools/art-pipeline/gen-card-back.mjs`）。

### 4.7 会話・奥義のきれいな立ち絵（2026-12-02）

- 会話の立ち絵と奥義のカットインは、ドット絵の元になった原画（ChatGPT の全身原画を背景抜きしたもの）をなめらかに縮小した絵を出す。
  ドット絵のゲームだが、ここだけは例外（`standing_hd/<立ち絵 ID>.webp`、600×870、表示は等倍・`image-rendering: auto`）。
- 作り方: `node tools/art-pipeline/standing-hd.mjs`。ドット絵の立ち絵（200×290、3 倍表示）と同じ縮尺・同じ足元の位置なので、差し替えても位置は変わらない。
  原画は `art-work/`（git 管理外）または §4.8 の `POSED` に指定した全身原画。出力は `art/source/standing_hd/`（PNG。こちらが正本）。
- **表示用は WebP**（2026-12-12〜）: ドット絵ではない大きな絵（きれいな立ち絵・きれいな顔絵・タイトルロゴ）は、PNG のままだと 1 枚 0.4〜2 MB あり、
  回線の遠い人には読み込みが重い。`node tools/art-pipeline/to-webp.mjs --ffmpeg <ffmpeg>` が `art/source/` の PNG から
  `src/Client/public/assets/` の同じ名前の `.webp` を作る（画質 90・透明度は劣化なし。1 枚 50〜135 KB）。
  立ち絵・顔絵・ロゴを作り直した後は、これも実行する。表示用の場所に PNG は置かない（`presentation/hdAssets.test.ts` が、WebP であること・1 枚 200 KB 未満を確かめる）。
  タイトルロゴは `key-logo.mjs` が緑を抜いた絵（`art/source/ui/title/logo.png`、1414×933）を横 880 に縮めて WebP にする
  （画面では横 440 で出す。舞台は窓に合わせて拡大するので、その 2 倍を持つ）。ドット絵は元から小さいので PNG のまま。
- キャラ別テーマのつかさの会話には `presentation/assets.ts` の `TSUKASA_EXPRESSIONS` を使う。
  [基本24種と照れの追加3種](current-dialogue-spec.md)の計27種。期待の顔は口を小さくした08J＋（`sparkle.png`）に統一する。
  通常は `dialogue/tsukasa.webp`、ほかは `dialogue/tsukasa_<表情>.webp`、代替は通常も含め `dialogue/tsukasa_<表情>.png`。
  [位置合わせ済みの顔](../art/source/dialogue/tsukasa/faces/)は126×126。HD立ち絵の左上から (279, 135) に重ね、ドット版では42×42に縮めて (93, 45) に重ねる。
  `node tools/art-pipeline/tsukasa-dialogue.mjs --ffmpeg <ffmpeg>` で両方を書き出す。切り替え時の色の揺れを防ぐため、HDの共通部分のRGBを5刻みに揃え、顔と合成してから可逆WebPにする。
- その他のHD立ち絵の対応は `presentation/assets.ts` の `HD_STANDING`。
  表情差分は `standing_hd/<id>_<表情>.webp`。従来版のつかさは normal・smile・gentle・wink・surprise・trouble がきれいな絵で、angry はドット絵。
  表情差分の原画は 1 枚ずつ体の位置・大きさが少しずつ違うので、`tools/art-pipeline/align-to.mjs` で顔まわり（髪・リボン）が元の絵に重なる倍率とずれを探して合わせ、
  元の絵と同じ置き方で縮める（表情を切り替えても顔が動かない）。原画は `art-work/tsukasa/expr/`（git 管理外）。
- ミレイユ・ユノ・リラにも作った（会話にはまだ出ていないが、奥義のカットインで使う）。
- 顔絵のきれいな版（`portraits_hd/<id>.webp`、480×640。元の PNG は `art/source/portraits_hd/`）: 旧 UI のキャラ選択・実績（図鑑）と、UI v2 の小さな顔（ヘッダー・席など）で使う（`portraitHd`、無いキャラはドット絵の顔絵）。
  UI v2 のキャラクター選択と図鑑の人物の並びは、顔絵ではなく、立ち絵から顔の周りを出す（2026-12-27〜。全員の写り方をセラにそろえるため。[UI v2 の仕様](current-ui-v2-spec.md) §6.5）。
  `tools/art-pipeline/portrait-hd.mjs` が、ドット絵の顔絵がどの範囲の切り出しかを原画から探し、同じ範囲をなめらかに縮める。
  表示側はきれいな絵に `data-hd` を付け、`image-rendering: auto` で出す（index.css）。
- 戦技・奥義のカットイン（`BattleScreen` の `CharacterSkillCutin`、CSS は `.character-skill-burst`）:
  - 戦技（1.9 秒）: 斜めの帯が閃光とともに一本の線から開き、三筋の閃光が走る。帯の上を光の筋が右から左へ流れ続け、顔絵（ドット絵）が滑り込み、技名は打ち付けるように出て下線が伸びる。
  - 奥義（2.4 秒）: 画面全体を暗くし、回る光の筋と斜めの金の線を背に、きれいな立ち絵が会話と同じ左の位置（足元の高さも同じ）へ滑り込む。右に「奥義」と大きな奥義名。
    きれいな立ち絵が読めなければ顔絵を出す。光の色は主人公ごとの差し色（`HERO_UI_GLOW`）。

### 4.8 新しい画面（UI v2）だけの絵（2026-12-24〜）

元の絵は `art/source/v2/<種類>/`、表示用は `src/Client/public/assets/v2/<種類>/` に置く（旧 UI の絵とは分ける）。

| 種類 | 規格 | 使う所 |
|---|---|---|
| `places/` | 480×320・96 色・不透明 | 画面ごとの背景（メニュー・キャラクター選択・休憩・宝箱・結果など） |
| `chests/kyoshoku.png` | 104×96・64 色・二値透過 | 廃駅の宝箱の外装。足元 (52,88)、継ぎ目 y=54。ふたと錠を動かし、内側・金貨・4段階の光は `v2/fx/chestPaint.ts` で描く |
| `showcase/` | 480×320・96 色・不透明 | 紹介の画面の、主人公ごとの背景（名前はキャラクターの ID） |
| `events/` | 480×320・96 色・不透明 | イベントの背景（名前はイベントの ID。差し替えた絵は後ろに `_2`、地形別は `_shrine`・`_cave`・`_hell`・`_kyoshoku`） |
| `fields/` | 640×360・96 色・不透明 | 戦いの背景（層ごとの、強敵の 3 枚とボスの 3 枚。壁と床の境は、上から 184〜190 行目にそろえる）。「虚飾の廃都」の 4 枚（地図 `neon_capital`、戦場 `curtain_avenue`・`curtain_crossing`・`hub_plaza`）は `tools/art-pipeline/kyoshoku-fields.mjs` がコードで描く（中身は `lib/neon-city.mjs`） |
| `ads/` | 背景の枠と同じ大きさ（30×40・52×68・104×136） | 「帳の塔」の画面に映す、ルージュの広告（`rouge_curtain_small`・`_medium`・`_large`）。同じ道具が、似顔絵（`art/source/v2/ads/rouge_bust*.png`）から書き出す |
| `actors/` | 128×128・48 色 | セレスの旧仮立ち絵。紹介画面も §3.1 の戦闘絵に移行済み |
| `standing/` | 600×870・WebP・背景は透明・200 KB 未満 | きれいな立ち絵。後から加わった 5 人とセレスの分（ほかの 6 人とつかさは、旧 UI と同じ場所の `standing_hd/`） |
| `closeup/` | 900×1305・WebP・背景は透明・300 KB 未満 | 同じ立ち絵の 1.5 倍。戦技・奥義のカットインと、カードパックの袋に使う。13 人分と、つかさの前からの姿（`tsukasa.webp`。チュートリアルの中で使う） |

- **1 枚の絵は、1 つの場面だけで使う。** イベントの絵を、ほかの画面や別のイベントへ使い回さない。合う絵が無い場面は、使い回しで済ませずに不足として報告する。
  今、足りない絵は無い（2026-12-24 に、茨の聖杯と、強敵との戦いの 3 枚が入った）。
- どの場面がどの絵を使うかは `src/Client/src/v2/world/places.ts` と `heroPlaces.ts`、地形別の登録は `presentation/actScenery.ts` と `eventScenery.ts` で決める。場面の一覧と光の粒は [current-ui-v2-spec.md](current-ui-v2-spec.md) §6.2・§6.3。
- 作り方: `node tools/art-pipeline/v2-places.mjs`（原画を規格の大きさへ縮め、減色し、検査する。原画の一部だけを使う絵は、その中の `CROPS` に範囲を書く）。
  `events/forest_shrine`（森の祠）だけは、前からある背景を `node tools/art-pipeline/v2-event-backgrounds.mjs` で組み替えて作る。
  仮の立ち絵は `node tools/art-pipeline/v2-stand.mjs <元の絵> <キャラクターの ID>`。
  きれいな立ち絵（`standing/`・`closeup/`）は `node tools/art-pipeline/v2-standing.mjs`。頭から足まで全部ある絵だけを使う。目・頭のてっぺんとあご・足の位置は `src/Client/src/v2/ui/standing.ts` に書く
  （目と頭の値は、キャラクター選択と図鑑の顔のアイコンの切り出しにも使う。[UI v2 の仕様](current-ui-v2-spec.md) §6.5）。
- 等身の調整（2026-12-26〜）: 描き直した人の置き方と、縮める割合は `tools/art-pipeline/lib/standing-pose.mjs` に書く（`standing-hd.mjs` と `v2-standing.mjs` が同じ物を読む）。

  | キャラ | 内容 | 道具の設定 | 絵 |
  |---|---|---|---|
  | シオン | 低い構えのまま両足を接地。頭207px・背721px、3.48頭身（2026-12-27） | `POSED.striker_shion`（原画 `art/source/v2/actors/striker_shion.png`） | `standing_hd/striker_shion.webp`・`v2/closeup/striker_shion.webp` |
  | リラ | 両足を開く立ち姿に描き直し（頭身 784/229） | `POSED.enhancer_lyra`（原画 `art/source/v2/actors/enhancer_lyra.png`） | `standing_hd/enhancer_lyra.webp`・`v2/closeup/enhancer_lyra.webp` |
  | シルヴィ | 95% | `SHRINK.guardian_sylvie` | `v2/standing/`・`v2/closeup/` の `guardian_sylvie.webp` |
  | セレス | 94% で新しく登録（原画 `art/source/v2/actors/enhancer_ceres.png`。戦闘のドット絵はそのまま） | `SHRINK.enhancer_ceres` | `v2/standing/`・`v2/closeup/` の `enhancer_ceres.webp` |
  | アルル | 92% | `SHRINK.tactician_arle` | `v2/standing/`・`v2/closeup/` の `tactician_arle.webp` |
  | つかさ | 片脚ピースの立ち姿を追加（チュートリアルの外で使う） | `POSED.tutorial_tsukasa`（原画 `art/source/v2/actors/tutorial_tsukasa.png`） | `standing_hd/tutorial_tsukasa.webp`・`v2/closeup/tutorial_tsukasa.webp` |

  シオンは[比較01の全身原画・正本と配布画像](../art/source/_archive/2026-12-27-shion-face-mid/README.md)を使用。通常版の頭頂は y=141、顎は y=348。セラと背をそろえた頭の高さは102.5%（目安±5%）。両靴底の最下行は通常版 y=862、大写し y=1293（不透明度128以上）。[中間版と戻し方](../art/source/_archive/2026-12-27-shion-face-mid116/README.md)。

  12月26日分は、足元の真ん中（300, 864）を動かさずに縮める。配っている WebP は、採用した候補（`art/source/_prototypes/2026-12-26-proportions/`）そのまま。道具で作り直すと、同じ置き方の絵になる（1 px もずれない。画素の差は平均 1.4/255 以下）。
  つかさの前からの絵（`standing_hd/tsukasa*.webp`・`v2/closeup/tsukasa.webp`・`dialogue/tsukasa*.webp`）は変えていない（会話・チュートリアル・旧 UI が使う）。
  採用前の絵・座標と、案ごとの戻し方は `art/source/_archive/2026-12-26-proportions/`（`README.md`・`restore.mjs`）。
  リラ・シルヴィ・アルルの絵は、名前を変えずに置き換えた（絵は、決まった番地では毎回サーバーへ確かめ、共有の URL は起動のたびに変わるので、前の絵は残らない。`src/Client/previewCache.ts`）。
- カードパックの袋・戦闘の板・順番の旗・カードの裏の小さな印は、絵のファイルを持たない。コードがドットで打つ（`src/Client/src/v2/` の `fx/packPaint.ts`・`ui/plates.ts`・`ui/pennants.ts`・`ui/cardBackIcons.ts`）。
- 絵を差し替える時は、名前も変える（端末に残った前の絵と取り違えないため）。

## 8. 制作記録（2026-11-25）

- **描き直した状態アイコン**: 混乱・呪縛・動揺。縮小では暗く潰れていたため、PixelLab で 32×32 の
  「太い輪郭・単純な形」として描き、16×16 へ縮めた（`art-work/icons-regen/gen-status.mjs`、git 管理外）。
  束縛・攪乱・消耗・護衛も試したが、今の変換の方が分かりやすかったので差し替えていない。
  元の変換用画像は `art/source/_archive/icons_status/`。
- **小型の敵**（シラミ・スライム小・コウモリなど 16 ドット）は、表示倍率で見ると形が読めるので描き直していない。
- **セラ専用の戦闘UI**（`ui/heroes/default/`）: 紺の地・銀の縁・赤の差し色・残光の光ライン。
  PixelLab pixflux で規格サイズのまま各 3 案を生成して選んだ（`art-work/ui/gen-ui.mjs`、git 管理外）。2026-12-02 に、全主人公の UI をコードで描いた版（§4）へ置き換えた。
- **敵の汎用UI**（`ui/enemy/`）: 黒い石に深紅の縁。PixelLab は 32×32 相当より小さい面積を描けないので、
  2 倍の大きさで生成して規格サイズへ縮めた。札と行動予告の下地は CSS の border-image で 9 分割表示する
  （文字数で幅が変わっても端の装飾がゆがまない）。
- **セラの立ち絵**（`portraits/default.png`）: キャラ選択・カットイン用。PixelLab pixen の 128×160 を 120×160 に切り詰めた。
  旧キャラ（見習い冒険者）の立ち絵は `art/source/_archive/portraits/`。
  2026-11-27 に戦闘スプライトと同じ原画から作り直した（[striker_sera.md](art/characters/striker_sera.md)）。
- **ミレイユ・ユノ・リラの立ち絵と戦闘スプライト**（2026-11-28）: セラと同じ手順で作り直した。
  ChatGPT の全身原画（約 3.5 頭身）を縮小・減色して戦闘スプライトとアイコンにし、モーションは PixelLab で付けた。
  詳細は [heroes-rebuild-2026-11-28.md](art/characters/heroes-rebuild-2026-11-28.md)。
  前日の PixelLab だけの版（[heroes-rebuild-2026-11-27.md](art/characters/heroes-rebuild-2026-11-27.md)）は、顔つきが違ったため置き換えた。

### ミレイユの顔絵（2026-12-26）

ロング髪の立ち絵と同じ `art/source/_prototypes/2026-12-26-mireille-standing/01-concept02/keyed.png` から `tools/art-pipeline/portrait-hd.mjs` の専用範囲で切り出す。通常の PNG と高精細 WebP を一緒に更新する。差し替え前の原本と配布画像は `art/source/_archive/mireille-portrait-20261226/` に保存。

## 虚飾の廃都（2026-12-31）

[22体の素材表](current-kyoshoku-spec.md)に沿い、採用済みの128角原本と native 指定から stand.png を生成。静止画のみ。広告姿の暫定原本は art/source/backgrounds/kyoshoku/rouge-ad.png、配信用は src/Client/public/assets/backgrounds/kyoshoku/rouge-ad.png。kyoshoku-street（通常・強敵）で使用し、kyoshoku-boss（ルージュを含む）では非表示。

### 街の背景（2026-12-31 描き直し）

- 地図・通常・強敵・ボスの 4 枚と広告 3 枚を `node tools/art-pipeline/kyoshoku-fields.mjs` で描く（原画 `art/source/v2/` と表示用 `src/Client/public/assets/v2/` へ同じ物を書く）。物の色と光を分けて塗り、光をぼかして壁・霧・濡れた路面を照らしてから、96 色へ落とす。同じ入力なら、いつも同じ絵になる。
- 灯りの動きと、塔の画面の乱れた映像は、絵ではなく画面の側の計算で付ける（[UI v2 の仕様](current-ui-v2-spec.md) §6.2）。看板・店の場所を変えたら `src/Client/src/v2/world/cityLights.ts` の `CITY` も直す。広告の画面に掛かる電線は、`places.ts` の `wires` にも同じ値を書く（書かないと、画面の所だけ途切れて見える）。広告の後ろの幕は 4 色（`#c81a86`・`#5e1284`・`#94106e`・`#3e0c66`）だけで塗る（この色を目印に、光の筋を回している。変える時は `worldEngine.ts` の `advert` も直す）。
- 看板の字は光紋だけ。光紋を足す時は、粒・弧・雫・棘で組み、まっすぐな縦横の画の組み合わせ（かな・漢字・ハングル・ローマ字・キリル文字・数字に見える形）を避ける。輪は 3 か所で切る（1 か所だけだと C や G に見える）。
- 前の 3 枚と、名前の字が入っていた広告は `art/source/_archive/2026-12-31-kyoshoku-city/` に残してある。
