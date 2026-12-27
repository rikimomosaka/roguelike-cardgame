# ガーディアン・タクティシャンのレジェンダリー演出　2026-12-27

**専用 6 枚すべてに演出を追加し、クラス共通 2 枚も強化した。** 変更対象は `src/Client/src/components/ambient/legendaryCardScenes.ts` の `BY_CARD` のみ。作業場所はプロジェクト直下の `tmp/legend-gt-20261227/`。パッチは未適用。

## 対象の数え方

`tmp/cti/src/Core/Core.csproj` が埋め込み、`src/Core/Data/EmbeddedDataLoader.cs` の `LoadCatalog()` が読む `src/Core/Data/Cards/*.json` を正本とした。[enumerate.cjs](../../../legend-gt-20261227/enumerate.cjs) でファイル名に依存せず全 474 件を読み、次の 3 集合が ID 単位で一致することを確認した。

- `poolKinds` に `Legend` を含む 17 件
- `activeVersion` に対応する `versions[].spec.rarity` が 4 の 17 件
- Client の `src/presentation/generated/actor-assets.json` の `cardArtFull` に登録された 17 件

`poolClass` と `eligibleCharacterIds` を `src/Core/Data/Characters/*.json` の ID・クラス・名前と照合した。対象 6 人の専用は各 1 枚。指示書の想定 18 枚との差は、実データでは本人専用が 1 種で、ほかにクラス固定 1 種とユニバーサル固定 1 種があるため。全体で専用 12 種、クラス共通 4 種、ユニバーサル 1 種となる。現行の取得仕様 §3.4 とも一致する。`tmp/cti/data-local/dev-overrides/` は存在しなかった。

`src/Client/src/presentation/assets.ts` の `cardArtFull` と `generated/adopted-art.json` で差し替えを確認し、既定の `character` 表示が使う `src/Client/public/assets/cards/art-full/<ID>.png` を各 112×157 で確認した。原本の存在も照合した。対象の専用 6 枚はテーマ別の全面絵差し替えなし。[対象・共通・参考の一覧](../../../legend-gt-20261227/cards.json)

## 個別の演出

各絵を 4 倍に拡大し、光源と顔の位置を確認した。8 枚とも発光 5 点と粒 3 系統を使う。専用札で既定の光が顔周辺に集まっていたため、絵の中の発光物へ移し、明滅の速度・時間差・粒の軌道を個別に設定した。番号は比較シートと共通。

| 番号 | クラス | 持ち主 | カード名・ID | 絵に合わせた動き |
|---|---|---|---|---|
| 01 | Guardian | 鉄衛騎士ミレイユ | 蒼天の誓い `guardian_mireille_legend_sky_oath` | 右上の稲妻から盾の縁へ青白い閃光をつなぎ、翼の紋章はゆっくり明滅。左の雨、剣の反射、足元の水しぶきは別の周期にした。 |
| 02 | Guardian | 軽業傭兵シルヴィ | 月下の返し `guardian_sylvie_legend_moon_counter` | 月から左の刃へ光を落とし、弧に沿う 2 点を時間差で点灯。右の小盾に弾ける金の粒と、屋根を蹴る足元の火の粉を分けた。 |
| 03 | Guardian | 不屈闘体バルド | 山砕き `guardian_baldo_legend_mountain_breaker` | 拳の下から 2 本の亀裂へ橙の光を伸ばし、両脇から速度の違う火の粉を上げた。上の噴火口、外套の縁、飛石にも火の照り返しを置いた。 |
| 04 | Guardian | クラス共通 | 不落の城塞 `guardian_legend_bastion` | 雷、結界、左右の滝、水面を別々に明滅。結界の十字のきらめきと 2 筋の落水を分けた。 |
| 05 | Tactician | 作戦参謀ユノ | 天を射る `tactician_yuno_legend_pierce_heaven` | 矢の向きに金の光線を重ね、矢先から緑の渦へ光を広げた。左の滝のしずくと右上から谷を横切る葉で風向きを出した。 |
| 06 | Tactician | 連環道化テオ | 空中大回転 `tactician_theo_legend_grand_orbit` | 左右の舞台照明の下で、金の輪の 4 点を約 0.75 秒ずつずらして明滅。赤と青の軌跡に粒を添え、手の下に赤と金の紙吹雪を通した。 |
| 07 | Tactician | 錬成術師アルル | 極彩の一滴 `tactician_arle_legend_prism_drop` | 紅と青の瓶から斜めに流れる薬液の光を、合流点、虹色の一滴、紫の釜の順に伝えた。落ちるしずくと釜の泡は別周期にした。 |
| 08 | Tactician | クラス共通 | 神算鬼謀 `tactician_legend_stratagem` | 三つの星、盤への光線、駒を 0.6 秒ずつずらした。星と盤で粒の動きを変え、雲に微粒子を置き、地上の焚き火に橙の光を合わせた。 |

### 共通札も調整した理由

- **不落の城塞**の従来の 2 点は同周期で上部に集中し、盾の紋章を描いた旧絵に対応していた。現行絵で目立つ稲妻と滝に動きが足りないと判断した。頂部の結界の光は旧絵の盾にも重なる位置に残した。テーマによる出し分けは加えていない。
- **神算鬼謀**は旧 3 点のうち地上の 2 点が現在の焚き火とずれており、盤以外の明滅が弱かった。焚き火の実位置 (80, 136) に集約し、星から盤までの動きを加えた。

## 受け渡し

以下はすべて `tmp/legend-gt-20261227/` 直下。

| ファイル | 内容 |
|---|---|
| [legendary-guardian-tactician.patch](../../../legend-gt-20261227/legendary-guardian-tactician.patch) | `tmp/cti` 基準の git 形式差分。1 ファイル、130 行追加・9 行削除。 |
| [legendary-guardian.gif](../../../legend-gt-20261227/legendary-guardian.gif) | 01〜04 と 09。540×1246、約 2.63 MB。 |
| [legendary-tactician.gif](../../../legend-gt-20261227/legendary-tactician.gif) | 05〜08 と 09。540×1246、約 2.13 MB。 |
| [legendary-guardian-tactician.png](../../../legend-gt-20261227/legendary-guardian-tactician.png) | 全 8 枚の変更前・変更後を同じ 1.6 秒時点で左右に配置し、末尾に参考 1 枚。738×5346。 |
| [legendary-guardian-tactician.html](../../../legend-gt-20261227/legendary-guardian-tactician.html) | 補助資料。実コンポーネントの出力と CSS、絵を埋め込んだブラウザ用比較。停止と再生が可能。 |
| [progress.md](../../../legend-gt-20261227/progress.md) | 作業経過。 |

**基点と適用確認**　`_baseline/legendaryCardScenes.ts` の SHA-256 は `A7851719C2C5F016E367F076669DDBF66208886560BC55C1FE5BA66BDDC8C118`。最終確認時点の `tmp/cti` の該当ファイルとバイト一致。並行作業による同ファイルの変更は検出されなかった。

- `scratch/apply/` の基点コピーで `git apply --check --verbose --whitespace=error-all` 成功。
- `tmp/cti` 内で同じ検査に成功。チェックのみで、適用していない。
- 別の `scratch/roundtrip/` の基点コピーにのみ実際に適用し、作業版とバイト一致を確認した。

### 描画と未確認範囲

比較の 09 はストライカーの転相拳士シオン「双龍天翔」`striker_shion_legend_two_heavens` の既存演出。専用の変更前はクラス既定、共通の変更前は基点の既存個別定義。すべて絵を切り取らず、文字下の暗幕も同じにした。比較対象を絵と環境演出に絞り、文字・種類枠・外枠・カード共通の斜めの光は載せていない。

サンドボックスで Playwright の Chrome 起動が `spawn EPERM` になり、権限申請も成立しなかった。GIF・PNG は [scenes.cjs](../../../legend-gt-20261227/scenes.cjs) で実際の `AmbientScene.tsx` とシーン定義を React で静的描画し、`Card.tsx` と同じ `card:<ID>` の種から得た位置、色、移動量、周期、負の遅延を使用。[timing.cjs](../../../legend-gt-20261227/timing.cjs) と [render.cjs](../../../legend-gt-20261227/render.cjs) が CSS のキーフレーム、補間、グラデーション、スクリーン合成、粒の影、暗幕を近似する。強度や速度の上乗せはしていない。特に影、境界の丸め、合成、GIF の減色はブラウザ表示と差が出る可能性がある。

GIF は標準速度、各 80 ms × 120 コマで 9.6 秒。粒ごとのばらつきを含む最長周期 8.33 秒をカバーする。全コマをデコードし、先頭と 1.6 秒時点の画素が符号化前の減色済みデータに一致し、全セルで先頭と 5.84 秒時点に変化があることを確認した。HTML は実 CSS をそのまま使い、DOM 上の 9 項目・17 絵・17 演出の構成を検査した。実ブラウザでの表示、ゲーム内の操作、スマホ実機、Playwright E2E は未確認。

## テストと影響範囲

- 作業ツリーの Client で `tsc -b` 成功。対象ファイルの ESLint も成功。
- Vitest は `AmbientScene.test.tsx`、`Card.test.tsx`、`rarity.test.ts`、`LegendaryCardCutin.test.tsx` の 4 ファイル、**54 件すべて成功**。通常の設定読込では Vite の子プロセスが EPERM となったため、元設定を継承する作業用 `vitest.local.ts` で `preserveSymlinks` と作業内キャッシュを指定し、`--configLoader native --pool=threads` で実行した。依存パッケージは読み取り用の一時ジャンクションを使用し、検証後に解除した。
- [verify.cjs](../../../legend-gt-20261227/verify.cjs) で TypeScript 構文、ID 一覧とキーの対応、発光中心・光線起点・粒の発生矩形が 112×157 内にあることを検査した。各絵で目視指定した顔の矩形に発光楕円と光線が重ならず、各粒の 1 周を 1,001 時点でサンプリングして可視の粒本体が通らないことを確認した。粒の影は交差判定に含めていない。
- スクリプト結果は `BY_CARD 14 件、重複 0、専用 6/6、共通 2/2、対象の漏れ 0`。既存のストライカー 4 定義、`enhancer_legend_hymn`、`universal_legend_golden_dawn`、クラス既定、選択関数は基点とバイト一致。エンハンサー専用の追加・変更はない。
- 作業ツリーの `src/Client/src` 783 ファイルを照合し、差は `legendaryCardScenes.ts` のみ。既存のテスト、絵、カードとキャラクターのデータ、Core、Server は変更していない。`tmp/cti` への書き込みは本報告だけ。ステージ・コミット・push は行わず、5114・5173・4173 のサーバーも操作していない。
