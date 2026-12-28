# 第1層の敵のたたき台　作業報告（2026-12-28）

基点は保全後の `master` 先端 `8f838ef92cf6e962129b1f11819a069423baa9e4`。開始時の作業差分はなかった。

**[比較シートで25体を審議する](2026-12-28-act1-enemies-sheet.md)**　／　[番号と名前の一覧画像](2026-12-28-act1-enemies/index.png)　／　[指示書](2026-12-28-codex-act1-enemies-draft.md)

候補25体・固有行動35種・通常抽選20編成を専用ブランチに実装した。旧敵26定義と旧21編成を残し、旧IDのサモンカード、図鑑、履歴、保存済みの遭遇を維持した。採否は全員未決。**本線への取り込み、push、計測後の数値変更は行っていない。**

## 受け渡し

|項目|内容|
|---|---|
|作業ツリー|`C:\Users\Metaverse\AppData\Local\Temp\act1-enemies-20261228`|
|専用Gitリポジトリ|`C:\Users\Metaverse\AppData\Local\Temp\act1-base-20261228.git`|
|ブランチ|`act1-enemies-20261228`|
|先端|`dc8580ad2856c9fa53b6bfe8b11908f312d20af6`|
|本線の提出物|この報告書、比較シート、同名フォルダー内のPNG 26枚だけ。ほかの作業の差分は対象外。|

本線の `.git` へのブランチ登録は書き込み拒否となり、権限申請も `approval request failed` で実行されなかった。作業ツリーの場所は指示書の例から変更した。本線のGitオブジェクトを読み取り専用で参照する専用のベアリポジトリを用意し、そこから同じ基点で `git worktree add` した。本線のブランチ一覧には出ない。**一時領域にあるため、引き渡しが終わるまで上記2か所と基点のリポジトリを保持すること。**

|コミット|まとまり|
|---|---|
|`60875a22`|データ作成前の25体の設計表・遭遇案|
|`a611acb7`|新データ、旧編成の抽選停止、盗賊のイベント、仕様・採番・テスト|
|`3711d5d0`|新規静止画、表示用、寸法、一覧PNG、素材仕様|
|`c6b2cef3`|旧ラン・発見・コレクション・履歴、新候補のサモン経路のテストと仕様|
|`dc8580ad`|審議表に画像と一度の戦闘別計測を反映|

## 候補と遭遇

基点で第1層26定義（A・B・Cをまとめると20種）、通常抽選は弱5・強10・強敵3・ボス3の21編成を確認した。現行のイベント「森の祠」に合わせ、参詣人が残した願いと道具が動物に宿る方向でまとめた。

|区分|新候補|新遭遇|組み合わせ（E番号）|
|---|---:|---:|---|
|弱い敵|8|5|01、02、03＋04、05＋06、07＋08|
|強い敵|10|9|09、10、11、12、13＋14、15＋16、17＋18、13＋17、14＋15＋18|
|強敵|4|3|19、20、21＋22|
|ボス|3|3|23、24、25|

- 行動はすべて既存の共通探索を使う。各10枚、ドローとエナジーは通常1・強敵とボス2。固有行動の種類は通常1・強敵2・ボス3。既存の臨戦態勢のみ0コスト。各アタックとブロックは `selfAttack` と `selfDefense` を参照し、説明文は効果から生成される。旧表の共通カードの配分は個性に応じて変え、E01は固有の単体5を10枚とした。
- 「盗賊の待ち伏せ」は旧敵を直接指定していたため、刃物と銭袋を持つE09の `enc_s_tithe` に接続した。旧イベントの選択肢、支払い、効果量は維持した。旧ホブゴブリンを使うチュートリアルは変更していない。
- 敵が相手にカースを入れられるのは山札・捨札のみ。味方になるとこの効果は働かない。封印と停滞も相手の能力によっては意味を持たない。併せ持つ攻撃・弱体・ブロックを審議表に記した。
- 未実装の別案は、召喚優先の「香追いの猟犬」（対象指定と予告、2〜3人日）、片方の撃破に即応する「片割れの狛犬」（撃破時条件と処理順、2〜4人日）、静・動を必ず交互に出す「潮刻の振り子」（行動順の保証と保存、2〜3人日）。概算は実装と検証を含む。
- 第2・3層、地図設定、人数補正、主人公のカードや能力値、CPU、戦闘処理、アニメーションは変更していない。作業開始時に本線直下の `data-local/dev-overrides/` は存在せず、組込版で検証した。

## 絵

PixelLabはこの作業場所で利用設定を確認できなかった。内蔵画像生成（imagegen）が使用できたので、透過の新規絵を1体ずつ計25枚生成した。流用0、欠品0。外部素材・アニメーションはない。

- 原本は専用作業ツリーの `art/source/actors/enemies/<内部ID>.png` と同名JSON。生成画像は既存の `tools/art-pipeline/png.mjs` と `lib/pixel.mjs` で切り出し、面積縮小、減色、配置を行った。規格化前の出力は画像生成ツールの保存先に残した。
- `node tools/art-pipeline/build-assets.mjs actors/enemies` で59体をビルドし、旧画像の差分はゼロ。新25体の原本・表示用は128×128、32色以内、二値透過。接地は下端123、横中心64。E02・05・13は浮遊し、絵の中心を72付近に置いた。
- 25枚の表示用PNGを番号付きで複製し、番号・区分・名前を付けて一覧を合成した。最大は一覧の83,189バイト。25体を一覧で目視確認し、両作業ツリーで比較シートと26枚の画像の一致を検査した。生成文は末尾に記載した。

## セーブ互換と勧め

|方式|利点|費用・注意点|
|---|---|---|
|**(a) 定義を残す。今回実装し、採否決定後も当面推奨**|旧サモンの見た目、技、HP、追加効果、発見済みIDを保てる。セーブ形式の変更がない。|旧敵・行動・絵を保持する。図鑑とサモンの材料にも残り、新規ランから発見しにくい旧敵の扱いを後で決める必要がある。|
|(b) 読み込む時に新IDへ移す|採用後に図鑑や定義を整理できる。|獲得済みの性能と絵が変わる。複数の旧敵が同一候補に合流する。HPの換算と取得順、履歴の意味、教材の参照を守る必要がある。|

(a) は旧21編成に既存の `eventOnly: true` を付け、新規の通常抽選から外した。引退のための独自フラグやAIは増やしていない。**既存ランの保存済みの抽選列は入れ替わらず、その層では旧編成が続く。** 戦闘中の保存は遭遇IDに基づき再度開始できる。サーバーのメモリにだけあるターン途中の状態・乱数を永続化する変更はしていない。

### (b) を選ぶ場合の対応案

同じ区分と召喚時の役割を優先した仮案。内部IDはまだ一つも読み替えていない。

|旧ID|新候補|対応理由|
|---|---|---|
|`bandit`|E09 縁切りの関銭盗 `tithe_hook`|同じイベントの関銭取り|
|`big_slime`|E12 年輪の水遣り爺 `sap_gardener`|単体で長く残る役|
|`blue_orc`|E11 鏡割りの青鷺 `split_heron`|単体戦の防御と打撃|
|`cave_bat_a`|E05 封蝋の文蛾 `wax_moth`|眩暈と飛行|
|`cave_bat_b`|E02 三針カワセミ `pin_kingfisher`|飛行と連撃|
|`dark_cultist`|E04 団栗の拍子取り `acorn_drummer`|攻勢を伸ばす役|
|`dire_wolf`|E17 白蘭の刈り手 `orchid_reaper`|組の連撃役|
|`goblin_a`|E18 逆風の風車雛 `vane_chick`|小型の攪乱役|
|`goblin_b`|E14 紫晶の噛み鍬 `amethyst_stag`|組の防御役|
|`goblin_c`|E16 福汲み茶釜狸 `ladle_tanuki`|組の支援役|
|`guardian_golem`|E25 結願門アラネ `root_gate`|大型の防御と後半の圧力|
|`hobgoblin`|E19 弦角の白面鹿 `harp_hart`|単独の強敵。教材は移行対象外|
|`iron_golem_a`|E22 月旗の刃狼 `night_wolf`|組の攻撃役|
|`iron_golem_b`|E22 月旗の刃狼 `night_wolf`|組の連撃役|
|`iron_golem_c`|E21 日輪の盾狐 `day_fox`|組の防御役|
|`jaw_worm`|E01 刻み鈴の野兎 `votive_hare`|単独で出る基礎練習役|
|`louse_red`|E07 返り棘の踊り子 `briar_dancer`|小型の反撃役|
|`mushroom_a`|E13 送り灯の空鯉 `lantern_carp`|継続的に削る役|
|`mushroom_b`|E15 折鍵の巡礼 `key_pilgrim`|行動を狭める役|
|`ogre`|E16 福汲み茶釜狸 `ladle_tanuki`|長く残る相棒|
|`red_orc`|E10 熾窯の猪 `kiln_boar`|単独の高打点役|
|`six_ghost`|E24 忘名妃シルハ `lost_registrar`|忘却を山札へ入れるボス|
|`sleeping_dragon`|E20 積読の墨担ぎ `ink_porter`|単独の強敵。休眠は引き継げない|
|`slime_acid_s`|E06 露ふくれ茸蛙 `dew_toad`|毒で削る小型|
|`slime_king`|E23 三誓の輪獅子 `vow_lion`|単体の大技を持つボス|
|`slime_spike_s`|E03 願挽きの臼亀 `mill_tortoise`|小型の守り役|

移行時は固定サモンの前例と同じ読み込み境界で `SummonCardId.TryParse` → 召喚元の変換 → `Encode` とし、文字列の一括置換を避ける。満タンは `hf` のまま、負傷は最大HP比で換算し切り上げて1〜新最大HPに収める案。レアリティ・コスト・追加効果と並びを保つ。旧遭遇IDと教材は旧定義を保ち、戦闘中の個体を書き換えない。

確認の見当は旧26IDすべての満タン・負傷・追加効果あり、既に移行済みのIDを二度読んでも変わらないこと、ラン本体と各メンバーのデッキ・未受領の報酬・図鑑・履歴の最終デッキと持ち帰り分、合流時の発見記録の集合化とコレクションの重複保持、戦闘開始・召喚・HP書き戻し・休憩・帰還。旧定義の削除可否は保存済み遭遇と教材の参照がなくなってから判断する。

## 確認結果と未確認の範囲

|確認|結果|
|---|---|
|採番・カタログ|`node tools/card-codes.mjs`、同 `--check` が成功。総数509枚、敵行動99枚のうち新規35枚。UTF-8で `card-value-audit.mjs` も再生成し、査定一覧は日付だけが変わった。|
|Coreの対象確認|初回のデータ検査でバリア付与の喪失が必要と判明。E14・E21を修正後、カタログ・整合性・図鑑・自動文・`CpuSearchContentSmokeTests` 等403件合格。追加のサモン・遭遇・報酬・教材・管理番号の対象51件も合格。重複を含むため合算しない。|
|新サモン|25体すべてで実際の報酬抽選（テスト用に落下率100%）・受け取り・カード使用・召喚元とHPの確認を行った。HP書き戻しの単体テストでは残りHPを最大値−1、勝利済みの状態にして `BattleEngine.Finalize` に渡し、同じカードのHPだけが変わることを確認した。|
|旧サモン|旧IDを残すランを直列化して復元。旧遭遇の戦闘を開始し、残り30のジョウ・ワームを呼べた。発見済み2種、コレクションの同じカード2枚、履歴の最終デッキと持ち帰り分も専用テストで確認。|
|公開版の旧データ|専用の `.artifacts/legacy.e2e-data` へJSONだけを複製。ラン2件、図鑑5件、履歴9件を読み込み、抽選列、発見記録、サモンIDの照合が成功。写しには戦闘中のランも持ち帰り済みコレクションもなかったため、上記の合成テストで補った。写しのJSONは確認後に削除した。元の保存先には書き込んでいない。|
|実サーバーでのE2E|専用Server 15329とVite 15330、保存先 `.artifacts/play.e2e-data`。ClientのTypeScriptのAPI関数をNodeから呼び、Viteのプロキシを通してアカウント作成・試遊ラン・レリック選択・移動・E01戦・E01召喚・AUTO勝利・戦闘確定・サモン報酬受領・再取得まで成功。新25体の敵一覧、サモン文とPNG、固有35枚の自動生成文も取得できた。専用プロセスは終了済み。5114・5173・4173・5115は使っていない。|
|ブラウザー|専用設定で `npx playwright test summon-card` を試みたが、子プロセスの起動が `spawn EPERM`。通常のVite起動でも同じエラーが出たため、既存のVite APIにポートと転送先を直接渡して起動した。権限申請は送信できず、ブラウザー接続先も使えず、Chromeの操作は未承認。実画面、クリック操作、演出、レイアウトは未確認。HTTPのE2EとCore・Serverのテストで代替した。|
|全件確認 **1回**|`dotnet test --no-restore -m:1 -c Release`。Core 3,499合格・1失敗、Server 746合格・4失敗・既存2スキップ。MSBuild並列数1での復元は事前にローカルキャッシュを使用。全件一括の結果は失敗。下記の個別再確認で失敗は全て解消した。|
|Core再確認|E23「赦しの三声」の倍率35%が10%刻みの規則に違反したため、計測前に各30%へ修正。採番・査定も再確認。倍率、カタログ、全新遭遇のストライカー完走、探索、サモン等208件が合格。|
|Server再確認|失敗4件は `BattleFinalizeFailureTests` で障害を模擬した際のWindowsイベントログ書き込み拒否。権限申請は送信できず、再確認のプロセスだけ `Logging__EventLog__LogLevel__Default=None` にして、該当4件を含む図鑑・履歴・サモン・カタログ等63件合格。製品のログ設定は未変更。スキップは既存の `NonBattleMoveTests` のイベントと宝箱。|
|差分|`git diff --check 8f838ef9 HEAD` は問題なし。専用ツリーの追跡対象と未追跡の差分なし。|

テスト中に見つけた修正は上記2種のカード規則、通常抽選のテストと第1層シミュレーションでの `eventOnly` 除外、カタログ件数更新。既存の全層の探索テストは旧編成も引き続き走る。新規テストでは同じ内容でも参照が異なる不変配列を比較していたため、配列の要素同士を比較するように直した。

### 今の数値での手応え

**1バッチ480戦で439勝、平均3.57ターン、平均損失16.45 HP、40ターン打ち切り0件。** 3人×20編成×共通の8シード。単独・初期デッキ・HP満タン・強化なし・持込なしで、敗北の残りHPは0とした。実際の道中の成長は含まない。遭遇ごとの3人分は[比較シート末尾](2026-12-28-act1-enemies-sheet.md#遭遇案)にある。

|区分|勝数／試行数|平均ターン|平均損失HP|
|---|---:|---:|---:|
|弱い敵|120／120|2.08|1.80|
|強い敵|216／216|3.16|8.62|
|強敵|72／72|4.39|18.00|
|ボス|31／72|6.47|62.79|

「門前の見張り」は強い敵ながら平均20.5 HPを失い、強敵「日と月の門番」の14.1 HPを上回った。ボスはセラ0／24、シオン23／24、カイン8／24。現段階では強さだけで採否を決めず、次段階で育成を含めた難度を見ることを勧める。再調整・再計測はしていない。

既存の `CpuBatchSimulation.cs` の固定8条件にはこの組み合わせがない。臨時のpartialテストで `FirstActEncounters()` と3人を組み合わせ、既存の `BattleRow` を本番の2,400ノード条件だけで使用した。シードは `7919 + i × 104729`（iは0〜7）。既定どおり時間制限なし、探索エラーは例外。結果を `node tools/cpu-batch-summary.mjs .artifacts/act1.jsonl` で集計し、同じJSONLから遭遇別のターンとHP差を算出した。計測用の一時ファイルは製品・テストに加えていない。作業ツリー内の `.artifacts/` に `CpuBatchDraft.used.cs`、`act1.jsonl`、`batch-summary.txt`、`stats.mjs`、`stats.json` がある。

## 採否決定後の取り込み手順

1. **今回の作業では実行していない。** 親側で別作業ツリーに取り込む。専用リポジトリは一時領域にあるため、保管が必要なら先にローカル参照を確保する。本線の未追跡の審議表や書き込んだ判定欄を上書きしないよう、その写しも手元に残す。
2. 取り込み先のGitで次のようにローカルから参照する。全候補を確認する場合は取得した先端から別作業ツリーを作れる。

```powershell
git fetch 'C:\Users\Metaverse\AppData\Local\Temp\act1-base-20261228.git' refs/heads/act1-enemies-20261228:refs/heads/review-act1-enemies
git diff --stat 8f838ef9 review-act1-enemies
```

3. 採用分に絞る時は比較シートの番号と内部IDで、敵、同じ接頭辞の固有カード、登場時行動、関係する遭遇、原本と表示用を一緒に選ぶ。編成から一部を外す際は各区分の抽選数、合計HP、E09のイベント、E21・22の組を再確認する。旧IDの定義は維持する。
4. 競合しやすいのは `current-card-pool-list.md`、`card-value-audit.md`、`actor-assets.json` とカタログ件数・遭遇テスト。取り込み先の他作業を残して、採番・一覧・査定・素材を再生成する。組込版と管理画面の上書きに相違がないか確かめ、カタログ・探索・サモン・図鑑・報酬・教材・実画面を確認する。

<details>
<summary>基点との差分全218ファイル</summary>

```text
art/source/actors/enemies/acorn_drummer.json
art/source/actors/enemies/acorn_drummer.png
art/source/actors/enemies/amethyst_stag.json
art/source/actors/enemies/amethyst_stag.png
art/source/actors/enemies/briar_dancer.json
art/source/actors/enemies/briar_dancer.png
art/source/actors/enemies/day_fox.json
art/source/actors/enemies/day_fox.png
art/source/actors/enemies/dew_toad.json
art/source/actors/enemies/dew_toad.png
art/source/actors/enemies/harp_hart.json
art/source/actors/enemies/harp_hart.png
art/source/actors/enemies/ink_porter.json
art/source/actors/enemies/ink_porter.png
art/source/actors/enemies/key_pilgrim.json
art/source/actors/enemies/key_pilgrim.png
art/source/actors/enemies/kiln_boar.json
art/source/actors/enemies/kiln_boar.png
art/source/actors/enemies/ladle_tanuki.json
art/source/actors/enemies/ladle_tanuki.png
art/source/actors/enemies/lantern_carp.json
art/source/actors/enemies/lantern_carp.png
art/source/actors/enemies/lost_registrar.json
art/source/actors/enemies/lost_registrar.png
art/source/actors/enemies/mill_tortoise.json
art/source/actors/enemies/mill_tortoise.png
art/source/actors/enemies/moon_dormouse.json
art/source/actors/enemies/moon_dormouse.png
art/source/actors/enemies/night_wolf.json
art/source/actors/enemies/night_wolf.png
art/source/actors/enemies/orchid_reaper.json
art/source/actors/enemies/orchid_reaper.png
art/source/actors/enemies/pin_kingfisher.json
art/source/actors/enemies/pin_kingfisher.png
art/source/actors/enemies/root_gate.json
art/source/actors/enemies/root_gate.png
art/source/actors/enemies/sap_gardener.json
art/source/actors/enemies/sap_gardener.png
art/source/actors/enemies/split_heron.json
art/source/actors/enemies/split_heron.png
art/source/actors/enemies/tithe_hook.json
art/source/actors/enemies/tithe_hook.png
art/source/actors/enemies/vane_chick.json
art/source/actors/enemies/vane_chick.png
art/source/actors/enemies/votive_hare.json
art/source/actors/enemies/votive_hare.png
art/source/actors/enemies/vow_lion.json
art/source/actors/enemies/vow_lion.png
art/source/actors/enemies/wax_moth.json
art/source/actors/enemies/wax_moth.png
docs/agent-log/2026-12-28-act1-enemies-sheet.md
docs/agent-log/2026-12-28-act1-enemies/E01-votive_hare.png
docs/agent-log/2026-12-28-act1-enemies/E02-pin_kingfisher.png
docs/agent-log/2026-12-28-act1-enemies/E03-mill_tortoise.png
docs/agent-log/2026-12-28-act1-enemies/E04-acorn_drummer.png
docs/agent-log/2026-12-28-act1-enemies/E05-wax_moth.png
docs/agent-log/2026-12-28-act1-enemies/E06-dew_toad.png
docs/agent-log/2026-12-28-act1-enemies/E07-briar_dancer.png
docs/agent-log/2026-12-28-act1-enemies/E08-moon_dormouse.png
docs/agent-log/2026-12-28-act1-enemies/E09-tithe_hook.png
docs/agent-log/2026-12-28-act1-enemies/E10-kiln_boar.png
docs/agent-log/2026-12-28-act1-enemies/E11-split_heron.png
docs/agent-log/2026-12-28-act1-enemies/E12-sap_gardener.png
docs/agent-log/2026-12-28-act1-enemies/E13-lantern_carp.png
docs/agent-log/2026-12-28-act1-enemies/E14-amethyst_stag.png
docs/agent-log/2026-12-28-act1-enemies/E15-key_pilgrim.png
docs/agent-log/2026-12-28-act1-enemies/E16-ladle_tanuki.png
docs/agent-log/2026-12-28-act1-enemies/E17-orchid_reaper.png
docs/agent-log/2026-12-28-act1-enemies/E18-vane_chick.png
docs/agent-log/2026-12-28-act1-enemies/E19-harp_hart.png
docs/agent-log/2026-12-28-act1-enemies/E20-ink_porter.png
docs/agent-log/2026-12-28-act1-enemies/E21-day_fox.png
docs/agent-log/2026-12-28-act1-enemies/E22-night_wolf.png
docs/agent-log/2026-12-28-act1-enemies/E23-vow_lion.png
docs/agent-log/2026-12-28-act1-enemies/E24-lost_registrar.png
docs/agent-log/2026-12-28-act1-enemies/E25-root_gate.png
docs/agent-log/2026-12-28-act1-enemies/index.png
docs/card-value-audit.md
docs/current-art-asset-spec.md
docs/current-card-code-spec.md
docs/current-card-pool-list.md
docs/current-enemy-card-ai-spec.md
docs/current-events.md
docs/current-summon-card-spec.md
docs/current-visual-art-spec.md
src/Client/public/assets/actors/enemies/acorn_drummer/stand.png
src/Client/public/assets/actors/enemies/amethyst_stag/stand.png
src/Client/public/assets/actors/enemies/briar_dancer/stand.png
src/Client/public/assets/actors/enemies/day_fox/stand.png
src/Client/public/assets/actors/enemies/dew_toad/stand.png
src/Client/public/assets/actors/enemies/harp_hart/stand.png
src/Client/public/assets/actors/enemies/ink_porter/stand.png
src/Client/public/assets/actors/enemies/key_pilgrim/stand.png
src/Client/public/assets/actors/enemies/kiln_boar/stand.png
src/Client/public/assets/actors/enemies/ladle_tanuki/stand.png
src/Client/public/assets/actors/enemies/lantern_carp/stand.png
src/Client/public/assets/actors/enemies/lost_registrar/stand.png
src/Client/public/assets/actors/enemies/mill_tortoise/stand.png
src/Client/public/assets/actors/enemies/moon_dormouse/stand.png
src/Client/public/assets/actors/enemies/night_wolf/stand.png
src/Client/public/assets/actors/enemies/orchid_reaper/stand.png
src/Client/public/assets/actors/enemies/pin_kingfisher/stand.png
src/Client/public/assets/actors/enemies/root_gate/stand.png
src/Client/public/assets/actors/enemies/sap_gardener/stand.png
src/Client/public/assets/actors/enemies/split_heron/stand.png
src/Client/public/assets/actors/enemies/tithe_hook/stand.png
src/Client/public/assets/actors/enemies/vane_chick/stand.png
src/Client/public/assets/actors/enemies/votive_hare/stand.png
src/Client/public/assets/actors/enemies/vow_lion/stand.png
src/Client/public/assets/actors/enemies/wax_moth/stand.png
src/Client/src/presentation/generated/actor-assets.json
src/Core/Data/Cards/enemy_acorn_drummer_march.json
src/Core/Data/Cards/enemy_amethyst_stag_molt.json
src/Core/Data/Cards/enemy_briar_dancer_thorn.json
src/Core/Data/Cards/enemy_day_fox_rim.json
src/Core/Data/Cards/enemy_day_fox_sun.json
src/Core/Data/Cards/enemy_dew_toad_bubble.json
src/Core/Data/Cards/enemy_harp_hart_note.json
src/Core/Data/Cards/enemy_harp_hart_tune.json
src/Core/Data/Cards/enemy_ink_porter_margin.json
src/Core/Data/Cards/enemy_ink_porter_quill.json
src/Core/Data/Cards/enemy_key_pilgrim_lock.json
src/Core/Data/Cards/enemy_kiln_boar_cinder.json
src/Core/Data/Cards/enemy_ladle_tanuki_serve.json
src/Core/Data/Cards/enemy_lantern_carp_embers.json
src/Core/Data/Cards/enemy_lost_registrar_erase.json
src/Core/Data/Cards/enemy_lost_registrar_ledger.json
src/Core/Data/Cards/enemy_lost_registrar_seal.json
src/Core/Data/Cards/enemy_mill_tortoise_grind.json
src/Core/Data/Cards/enemy_moon_dormouse_startle.json
src/Core/Data/Cards/enemy_night_wolf_banner.json
src/Core/Data/Cards/enemy_night_wolf_fang.json
src/Core/Data/Cards/enemy_orchid_reaper_reap.json
src/Core/Data/Cards/enemy_pin_kingfisher_needles.json
src/Core/Data/Cards/enemy_root_gate_fall.json
src/Core/Data/Cards/enemy_root_gate_knock.json
src/Core/Data/Cards/enemy_root_gate_root.json
src/Core/Data/Cards/enemy_sap_gardener_water.json
src/Core/Data/Cards/enemy_split_heron_cleave.json
src/Core/Data/Cards/enemy_tithe_hook_tithe.json
src/Core/Data/Cards/enemy_vane_chick_gust.json
src/Core/Data/Cards/enemy_votive_hare_beat.json
src/Core/Data/Cards/enemy_vow_lion_absolve.json
src/Core/Data/Cards/enemy_vow_lion_judge.json
src/Core/Data/Cards/enemy_vow_lion_oath.json
src/Core/Data/Cards/enemy_wax_moth_stamp.json
src/Core/Data/Encounters/enc_b_gate.json
src/Core/Data/Encounters/enc_b_guardian.json
src/Core/Data/Encounters/enc_b_oaths.json
src/Core/Data/Encounters/enc_b_registry.json
src/Core/Data/Encounters/enc_b_six_ghost.json
src/Core/Data/Encounters/enc_b_slime_king.json
src/Core/Data/Encounters/enc_e_dragon.json
src/Core/Data/Encounters/enc_e_eclipse.json
src/Core/Data/Encounters/enc_e_golems.json
src/Core/Data/Encounters/enc_e_harp.json
src/Core/Data/Encounters/enc_e_hobgoblin.json
src/Core/Data/Encounters/enc_e_quill.json
src/Core/Data/Encounters/enc_s_bandit.json
src/Core/Data/Encounters/enc_s_big_slime.json
src/Core/Data/Encounters/enc_s_blue_orc.json
src/Core/Data/Encounters/enc_s_cave_bats3.json
src/Core/Data/Encounters/enc_s_crystal.json
src/Core/Data/Encounters/enc_s_goblin_gang.json
src/Core/Data/Encounters/enc_s_kiln.json
src/Core/Data/Encounters/enc_s_mushrooms.json
src/Core/Data/Encounters/enc_s_red_orc.json
src/Core/Data/Encounters/enc_s_river.json
src/Core/Data/Encounters/enc_s_shards.json
src/Core/Data/Encounters/enc_s_slime_rush.json
src/Core/Data/Encounters/enc_s_teahouse.json
src/Core/Data/Encounters/enc_s_thugs.json
src/Core/Data/Encounters/enc_s_tithe.json
src/Core/Data/Encounters/enc_s_vigil.json
src/Core/Data/Encounters/enc_s_watering.json
src/Core/Data/Encounters/enc_s_wildlife.json
src/Core/Data/Encounters/enc_s_wind.json
src/Core/Data/Encounters/enc_w_beat.json
src/Core/Data/Encounters/enc_w_cave_bats.json
src/Core/Data/Encounters/enc_w_dark_cultist.json
src/Core/Data/Encounters/enc_w_dew.json
src/Core/Data/Encounters/enc_w_drum.json
src/Core/Data/Encounters/enc_w_jaw_worm.json
src/Core/Data/Encounters/enc_w_louse_pair.json
src/Core/Data/Encounters/enc_w_needles.json
src/Core/Data/Encounters/enc_w_nest.json
src/Core/Data/Encounters/enc_w_small_slimes.json
src/Core/Data/Enemies/acorn_drummer.json
src/Core/Data/Enemies/amethyst_stag.json
src/Core/Data/Enemies/briar_dancer.json
src/Core/Data/Enemies/day_fox.json
src/Core/Data/Enemies/dew_toad.json
src/Core/Data/Enemies/harp_hart.json
src/Core/Data/Enemies/ink_porter.json
src/Core/Data/Enemies/key_pilgrim.json
src/Core/Data/Enemies/kiln_boar.json
src/Core/Data/Enemies/ladle_tanuki.json
src/Core/Data/Enemies/lantern_carp.json
src/Core/Data/Enemies/lost_registrar.json
src/Core/Data/Enemies/mill_tortoise.json
src/Core/Data/Enemies/moon_dormouse.json
src/Core/Data/Enemies/night_wolf.json
src/Core/Data/Enemies/orchid_reaper.json
src/Core/Data/Enemies/pin_kingfisher.json
src/Core/Data/Enemies/root_gate.json
src/Core/Data/Enemies/sap_gardener.json
src/Core/Data/Enemies/split_heron.json
src/Core/Data/Enemies/tithe_hook.json
src/Core/Data/Enemies/vane_chick.json
src/Core/Data/Enemies/votive_hare.json
src/Core/Data/Enemies/vow_lion.json
src/Core/Data/Enemies/wax_moth.json
src/Core/Data/Events/bandit_ambush.json
tests/Core.Tests/Battle/EncounterQueueTests.cs
tests/Core.Tests/Battle/Engine/StrikerBattleSimulationTests.cs
tests/Core.Tests/Data/EmbeddedDataLoaderTests.cs
tests/Core.Tests/Summons/SummonBattleTests.cs
tests/Server.Tests/Services/FileHistoryRepositoryTests.cs
```

</details>

<details>
<summary>画像生成の共通文と各1枚の指定文</summary>

内蔵imagegenで透過を指定し、共通文の末尾に各行の番号を除いた本文を続けた。

```text
Original fantasy JRPG pixel-art enemy for The Karmic Summoner. Single isolated full-body sprite facing screen LEFT, 3/4 side view battle pose, chunky hand placed 16-bit pixel clusters at native 88x88 resolution, dark indigo one-pixel outline, crisp stepped highlights, high contrast 24-color palette, no gradients. Haunted mossy shrine in a forest is the theme, but NO scenery, NO floor, NO cast shadow, no particles, no text, no frame. Square transparent PNG, leave clear margins all around, compact readable silhouette. Subject:

E01  A little russet bell hare with huge tall ears, a heavy polished golden temple bell for its body, red braided rope, two dark hopping paws and a tiny clapper. Bright aqua eyes.
E02  An airborne tiny navy kingfisher with a fan of needle-like amber tail feathers and three glinting silver needles held in its beak. Short wings teal and cream.
E03  A squat tortoise with a mossy circular stone mill wheel as a huge shell and a jade head, ochre stone legs. Vermilion rope passes through the millstone.
E04  A spring onion-faced red forest imp peeking out of a big hollow brown acorn helmet. Carries a miniature stump drum and mallet. Yellow eyes.
E05  A fluttering lilac paper moth with folded cream parchment wings, deep plum ink splatters, a red sealing wax eye on each wing, short curled black antennae.
E06  A bouncy lime green frog with a crooked red mushroom cap and a translucent turquoise throat bubble, golden frog eyes and navy markings.
E07  A scarlet wild rose fairy, thorny dark bramble legs and rose bloom skirt, holding two huge hooked thorns like knives, tiny black face and yellow eyes.
E08  A round sky-blue fluffy dormouse with closed eyes, its huge striped tail curled around a luminous crescent-shaped seed, little gold anklets. Sleeping.
E09  A lean male forest highwayman and toll collector wearing a teal hood and a half mask of bone, short curved copper sickle sword in one hand and enormous pouch of coins at waist. Menacing.
E10  A hulking brown boar carrying a smoking red brick charcoal kiln built into its back, blazing orange tusks shaped like pokers, sturdy black legs.
E11  A heron stalks on tall stilt legs, wears the halves of a cracked silver mirror as blade shaped wings and has a long indigo neck, a vermilion eye.
E12  A moss-green elderly forest spirit with huge beard made of roots, a bonsai growing on its head and heavy wooden watering can, short legs, standing upright.
E13  A skeletal floating coral-red and gold koi fish made of paper lanterns lit with inner fire. Big staring white eye, ribbon tail. Fin tips burning.
E14  An amethyst mineral stag beetle with oversized translucent pincers and a segmented charcoal body plated in brass. Aggressive low stance.
E15  A thin ghostly pilgrim in saffron yellow cloak, face hidden under wide straw hat, carrying a bamboo pole with a broken silver key and red knots.
E16  A chubby rotund blue ceramic teapot tanuki with a ceramic belly and striped tail, brandishing a wooden ladle, small white steam curl from the head.
E17  A white orchid mantis wearing many folded petals as bladed forearms, yellow eyes, long mint green body, ready to pounce. Pink petal accents.
E18  A small living wooden windmill with running bird feet, four big golden fan blades on its head, red silk scarf and a mad turquoise grinning mask.
E19  Elite enemy. A tall majestic dark elk with a white mask-like face. Huge antlers holding an intricate web of golden harp strings, auburn mantle, golden hooves.
E20  Elite enemy. Towering hunched purple cloaked archivist spirit under a giant stack of bound books on its back. Ink-black feather quill shaped like a spear, glowing cyan eye.
E21  Elite enemy. A lithe fox fencer on two legs in white and orange shrine attire with a large red round shield marked with a sun, bright white tail and gold trim.
E22  Elite enemy. A black and turquoise spectral wolf crouching with an enormous curved blue crescent blade from its head and a tattered lunar banner on its back.
E23  Major boss of the forest. Massive seated white lion deity with a huge carved circular golden wheel halo, three vermilion plumed golden masks decorating its royal mane, golden clawed limbs, glowing eye. Towering imposing presence.
E24  Major boss. Regal queen of forgotten names, a floating masked female wraith with violet robes cascading in long strips of parchment, immense white feather calligraphy brush scepter. Glowing turquoise hair, golden headdress and many red sealed scrolls. Ominous.
E25  Major boss. Huge ancient living sacred gate tree, with a dark hollow face and glowing ember eyes under a curved red shrine arch. Massive twisted root fists, crown of dense green foliage, cascading fat golden sacred rope with hanging white paper charms, squat rooted legs.
```

</details>

## 判断を補った点とマスター判断待ち

- **審議方法**　比較シートの各「判定・メモ」に採用／作り直し／保留を記入する。番号を残し、名前・絵・行動のうち残したい部分を添える。数値調整は採否の後とした。
- **名前と世界観**　既存の森の祠を軸に、道具と動物の和名を中心とした。E20「積読の墨担ぎ」の軽い語感、E24・25だけを固有名付きにする方向、E09の人間を異形の中に残すかは判断待ち。名前は今回の創作で、第1層の旧定義と候補内の完全一致はない。他作品すべてとの照合はしていない。
- **行動と互換**　E01の固定打点、カースの投入先、旧抽選列の維持と教材の例外、初期デッキ各8シードは今回の判断。採用後も旧サモンは当面そのまま動かす案を勧める。
- **簡易アニメーション案**　採用した敵だけに、まず待機2〜4コマ、攻撃の予備動作と戻り、被弾1コマを付ける。浮遊3体は上下動、ボスは輪・巻物・枝などを動かす。足元と影の基準を固定し、召喚時も同じ素材を反転して使う。今回の成果物は静止画のみ。
