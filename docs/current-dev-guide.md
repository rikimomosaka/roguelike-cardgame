# 開発の手引き（ビルド・テストの流し方・用語）

`CLAUDE.md` を目次にした時（2026-12-28）に、そこにあった「ビルド・実行」「テスト実行の注意」「用語の言い換え」を、この文書へ移した。
文はそのままで、リンクの向きと、すぐ古くなる数だけを直してある。作業の進め方とカードの手順は [AGENTS.md](../AGENTS.md)。

## 1. ビルド・実行

```bash
# バックエンド（.NET 10）
dotnet build
dotnet run --project src/Server

# フロントエンド（React + Vite）
cd src/Client && npm run dev

# テスト
dotnet test
```

Core は将来の Udon#（VRChat）移植の対象のまま。移植の試作は、友達への公開が落ち着くまで始めない（2026-12-30 決定）。

ゲームのタイトルは「The Karmic Summoner（ザ・カルミック・サモナー）」（2026-12-10 に The Karmic Spiral から変更。ロゴの元絵は `art/source/ui/title/the-karmic-summoner-concept.png`、緑を抜くのは `tools/art-pipeline/key-logo.mjs`、表示用の WebP にするのは `tools/art-pipeline/to-webp.mjs`）。

友達に URL で遊んでもらう: `tools/share.cmd`（[docs/current-sharing.md](current-sharing.md)）。
同じ文書に、アカウントのパスワード照合（2026-12-05〜。パスワード設定済みの ID は、ログインで受け取るトークンを `X-Account-Token` に付けないと API が 401）と、
スマホの向きの説明がある（新しい画面は本体を横にして遊び、縦持ちの間は「横向きにしてください」の幕を出す。2026-12-29〜。従来の画面は、縦持ちの時にゲーム画面を 90 度回して出す外枠 `PortraitShell`）。
スマホで崩れないための画面作りの決まりも同じ文書にある（舞台の中では `vw`/`vh` と画面幅の `@media` を使わず `--stage-vw`/`--stage-vh` を使う、
説明のポップは舞台と同じ拡大率・指では長押しで出す、BGM は音量 0 で消音にする、など。2026-12-05〜）。
読み込みを軽くする決まりも同じ文書（2026-12-12〜）: 共有の URL から開いた時だけ、絵・音・プログラムを「確認なしで使ってよい」と伝える（`src/Client/previewCache.ts`。この PC の中から開いた時は付けない）。
ドット絵ではない大きな絵（きれいな立ち絵・顔絵・タイトルロゴ）は、表示用だけ WebP（元の PNG は `art/source/`。作り直したら `node tools/art-pipeline/to-webp.mjs --ffmpeg <ffmpeg>`）。
画面ごとの通信の回数と量は `RCG_NET=<名前> npx playwright test network-usage` で測る（本番ビルドを相手にする。ふだんの E2E と CI では飛ばす）。

## 2. 動いているサーバーを止めない（2026-12-28 に明文化）

- オーナーが遊んでいる・友達に公開しているサーバーは、止めない・ポートを取らない: Server **5114**、Vite の開発サーバー **5173**、本番ビルドを出している `vite preview` **4173**（5173 と 4173 は 5114 を使う）。
  友達へ公開している間は、[共有](current-sharing.md)の **5450**・**5451** も同じ。
- 自分の確認は、別のポートと、名前が `.e2e-data` で終わる自分のデータフォルダーで行う（ふだんの E2E は 5115 と 5174 を使い、`src/Client/.e2e-data` に書く）。
  E2E 環境のサーバーは、データの場所のフォルダー名がちょうど `.e2e-data` の時だけ、管理・開発用の入口（`/api/v1/catalog/art` など）を開く（`AdminAccess.Supported`）。
  自分のフォルダーは `<自分の場所>/.e2e-data` の形にする（`x.e2e-data` のような名前だと、開発サーバーの画面が開くたびに 404 を 1 つ受けて、通信の失敗を見張る E2E が落ちる）。
- 動いている Server と出力先がぶつかる時は `dotnet test tests/Server.Tests --artifacts-path <自分のフォルダー>` のように、出力先を分ける。
- 動いているファイル（5173 が出している `src/Client/src`）を書き換える作業は、別の作業ツリーで作って確かめてから、取り込みの指示がある時にまとめて入れる。

## 3. テスト実行の注意

- フロントのテスト（`npx vitest run` / `npx playwright test`）は **大文字ドライブのパス（`C:\...`）から**実行する。
  小文字の `c:\...` を作業ディレクトリにすると vitest が二重ロードされ、全ファイルが
  `Cannot read properties of undefined (reading 'config')` で失敗する（コードの問題ではない）。
- Node 25 以降（この PC は 26）では、Node 自身の localStorage が jsdom の物を隠してテストが落ちるので、`src/Client/vitest.config.ts` が
  テストを動かす側の Node にだけ `--no-experimental-webstorage` を渡している（2026-12-12〜。`NODE_OPTIONS` を自分で付ける必要は無い。Node 20 の CI では何も渡さない）。
- push・pull request のたびに GitHub Actions（`.github/workflows/ci.yml`）が、dotnet の全テストとクライアントの型チェック・lint・vitest・本番ビルドを流す（2026-12-05〜）。
  lint はエラー 0 を保つ。画面を変えたら関係する E2E を手元でも流す。
  CI の E2E は 2 つのジョブに分けてある（2026-12-30〜）: `e2e-core`（必須の 8 件。上限 15 分）と `e2e-trial`（残り。落ちても・時間切れでも全体は失敗にしない。上限 45 分・再試行 0）。
  `docs/agent-log/**` だけのコミットでは CI を流さない（`paths-ignore`）。
  `src/Client/test-results/`（Playwright の結果置き場）に残ったテストは、vitest が拾わない（`vitest.config.ts` の `exclude`。2026-12-30〜）。
  統合のたびにリポジトリ直下で `.\tools\e2e-core.cmd` を 1 回流す（`tools/e2e-core.txt` の 8 件は CI でも必須、残りは試験運用）。
  結果は `docs/agent-log/<日付>-e2e-core-result.md`（同日は最新の 1 回）、全文ログと画像は `.artifacts/e2e-core/` に残る。
  必須の 8 件のうち、図鑑とキャラクター選択の並びは、新しい画面の `ui-v2-roster.e2e.ts` で確かめる（2026-12-28〜。全員が決まった順に巻かなくても見える・誰を選んでも右の頁が同じ枠に収まる）。
  従来の画面（`?ui=v1`）の `character-layout.e2e.ts` は 12-26 から落ちたままなので必須から外し、試験運用の側に残した（従来の図鑑で 3 人目の立ち絵が初めから 10% 見えるはずが 2.4%。従来の画面の並びは直していない）。
  E2E で動きの量を変える時は `src/Client/e2e/motion.ts` を使う（動きの量はゲーム内の設定だけで決まり、`page.emulateMedia({ reducedMotion })` では変わらない）。
- ランを最初から結果画面まで自動で歩く確認（2026-12-06〜）: `RCG_WALK=all npx playwright test run-walk`（ストライカー 3 人。名前を書けば 1 人。1 人 10 分ほど掛かるので、ふだんの E2E と CI では飛ばす）。
  戦闘・報酬・イベント・休憩・商人・マップを通して、画面のエラー・サーバーの 5xx・進めなくなる所を探す。大きな変更の後に流す。
  `RCG_WALK=party` で 3 人を 1 つのランで動かす（名前を `+` でつなぐと、その人たちのラン）。`RCG_WALK=room` はルームのラン（2 つのブラウザ・別々のアカウントで 1 人 1 キャラ）。
- テストがソースファイルや CSS を読む時は、改行を LF にそろえてから比べる（Windows の新しい checkout では CRLF になり、手元だけ通るテストになる）。
- 開発サーバーでは、`test` アカウントの図鑑だけ最初から全部開いて見える（全カードを実物で確認するため。`src/Server/appsettings.Development.json` の `Bestiary:FullyUnlockedAccountIds`。保存してある記録は書き換えない。友達に遊んでもらう共有用のサーバーには効かない。2026-12-05〜）。
- カードのテストプレイ（2026-12-05〜）: 開発サーバーの `test` アカウントだけ、メインメニュー右下に「テストプレイ」が出る（設定 `Playtest:AccountIds`。`*` で全員）。押すと、設定 `Playtest`（`src/Server/appsettings.Development.json`）の
  キャラクターと初期デッキでランを最初から始める（今は歌言つかさ + つかさの初期デッキ + レジェンダリー全部 + サモンカード 3 枚。進行中のランは上書き）。
  `Deck` にはカード ID のほか `@character`（そのキャラの初期デッキ）・`@legendary`（レジェンダリー全部）を書ける。試したいカードが変わったらここを書き換える。共有用のサーバーには出ない。
  テストプレイのランだけ、サモンカードが落ちる確率を `Playtest:SummonDropPercent` で置き換えられる（今は 100 = 必ず落ちる。確認用の一時的な設定。2026-12-10〜）。
- 場面へ飛ぶ（2026-12-30〜）: 管理画面のプレビューの「場面へ飛ぶ（開発用・保存しない）」で、編成・主人公・ターン・HP・敵のゲージを選び、試し戦闘をそのターンから始める（終焉の王の 9 ターン目など）。決まりは[データ管理画面](current-content-workbench-spec.md)の「場面へ飛ぶ」。
- 遊べるクラスは設定 `Characters:PlayableClasses`（`src/Server/appsettings.json` のストライカー）。[共有版](current-sharing.md)はセラ・シオン・カインの3人。試遊の個別許可 `Characters:PlayableIds` は `appsettings.Development.json` にだけ書く（鉄衛騎士ミレイユ・軽業傭兵シルヴィ・不屈闘体バルド・作戦参謀ユノ・連環道化テオ・錬成術師アルル・調律師リラ・癒光聖女セレス・吸魂妖魔リリス）。開発版は通常12人を選べる。共有版の試遊9人は「準備中」で、
  キャラ選択と図鑑に姿と説明は出るが、選べず、初期デッキは非公開（サーバーが渡さない）。試遊は個別IDで開け、クラス全体を開ける時だけクラスを足す。E2E 用のサーバーは全クラスを開けてある。
- vite の開発サーバーで画面が真っ白になり、コンソールに「does not provide an export named …」と出る時は、ファイルを書き換えている途中を読んだ古い変換結果が残っている。vite を再起動すれば直る（コードの問題ではない）。
- 開発サーバーと Server.Tests は `data-local/dev-overrides/`（git 管理外）の上書きデータを読み込む。
  オーナーの手動調整は正式な変更として扱い、[AGENTS.md](../AGENTS.md) の「カードと管理画面」に従って組込データへ取り込む。カードはバージョンを合成し、キャラは定義全体を置き換える。

### 第1層の切替と確認

- Development と E2E のみ、Server の設定 `Run:FirstActPattern`（環境変数 `Run__FirstActPattern`）を `legacy` にして起動し、新しい旅を始めると従来版になる。未指定または `wa-forest-shrine` は森の祠。切替後も「続きから」では保存したパターンを使う。Share と Production の新規ランは常に森の祠。
- 確認には専用の空きポートと専用フォルダー配下の `.e2e-data` を使う。既存のサーバーを再起動しない。Playwright では `RCG_E2E_API_PORT` と `RCG_E2E_CLIENT_PORT` で指定できる。
- 両パターンの抽選・保存を `EncounterQueueTests`、`EventPoolTests`、`RunStartServiceTests`、`PlaytestRunTests` で、背景・接地を `runLogic.test.ts`、`WorldMap.test.tsx`、`world.test.ts`、`ui-v2.e2e.ts` で確認する。

## 4. 用語の言い換え

- **用語の言い換え**（2026-12-08 決定）: ほかのゲームと重なる用語を変えた。表示名だけで、内部の ID（`strength`・`dexterity`・`weak`・`vulnerable`・`defensiveStance`・`CardType.Power`・`Elite`）はそのまま。
  攻勢（旧: 筋力）・守勢（旧: 敏捷）・萎縮（旧: 脱力）・手薄（旧: 脆弱）・堅陣（旧: 守勢 = ブロックで完全に防ぐとゲージを得る状態）・アーツ（旧: パワー = カードの種類）・強敵／強敵との戦闘（旧: エリート）。
  ゲージ（旧: コンボゲージ。現在コンボ・最大コンボと混同するという声で 2026-12-09 に変更。内部の ID `gainComboGauge`・`comboGaugeCost` はそのまま）。
  登場時行動（旧: 先制行動。敵だけでなく、呼んだユニットも出た時に使うため 2026-12-09 に変更。内部の ID `openingActions` はそのまま）。
  古い名前は使わない（`docs/archive/` と `docs/superpowers/` の古い文書には残っている）。エナジー・レリック・ブロック・アタック・スキル・毒などは変えない。
  エフェクトのように出る文字（頭上に浮かぶ文字・印など）は、正式な用語にこだわらず省略した書き方でよい（金縁・星環の「単体予約 +6」「盾 -3」「HP -12」は正式。2026-12-13 決定）。
  文章・テキストで出る所（カードや能力の説明・説明のポップ・会話・知らせの文など）は、正式な用語で書く（「盾」のような省略を文章に持ち込まない）。

## 地図で層をスキップする（開発用、2026-12-31〜）

Development サーバーにつないだ v2 の「新しい旅」か「続きから」で第1・2層の地図を開く。出発点を押す前から「層をスキップ（開発用）」→「次の層へ進む」で次の出発点に移動し、**実ランに保存**する。「やめる」なら変更しない。ボスの報酬は出ず、撃破やクリアも記録しない。全員の HP が戻り、出発点を押すと次の層のレリックを選べる。

- 第1層から進むと、ボス報酬後と同じく、どのシードでも第2層は[虚飾の廃都](current-kyoshoku-spec.md)になる。すでに仮置きの第2層にいる旧セーブはそのまま続く。廃都を確認するには第1層の地図からスキップする。
- ルームではホストだけが操作でき、全員が移動する。未受取や選択が残る間、商人・休憩・イベントなどの場面が保存されている間は使えない。地図を覗いたり、窓だけ閉じたりしても出ない。
- Vite 開発サーバーと、[スマホ確認用の声付きビルド](current-sharing.md)で表示する。スマホ用（4173）の更新は `tools/phone4173.ps1 -UpdateOnly` で行う（ビルド時と preview 起動時の両方に `VITE_RCG_TUTORIAL_VOICE=1` が要るため。素のビルドを dist へ出すとボタンが消える）。Share では指定しない。

## 「虚飾の廃都」の画面を見る（2026-12-31〜）

開発サーバーで `?dev=ruins` を開く（場面の一覧が出る）。中身と決まりは[新しい画面の仕様](current-ui-v2-spec.md) §10。

## 第1層の比較（2026-12-30）

戦闘比較は RCG_SIM_OVERRIDES=none、RCG_SIM_RUNS=8、RCG_SHRINE_ALL=1、RCG_SHRINE_OUT に出力先の絶対パスを指定して Release の Core.Tests で Shrine_battle_rows を実行する。RCG_SIM_CHARACTERS を空にすると初期は通常12人、育成はストライカー3人のボス戦だけ。各行の Capped は決着せず40ターンに達した場合。Finishers は終撃数、Ultimates は奥義回数、EchoCards は残光による再実行カード枚数。人数別は RCG_PARTY_OUT に別の出力先を指定し、Party_balance_rows を同じフィルターに加える。

通しランは下記に RCG_WALK_STRIKERS_ACT1=1 を指定するとストライカー3人だけを第1層終了時まで測る。テストごとに専用のシェルで変数を設定し、全件テストには引き継がない。

## 画面なしでソロの成長と突破率を測る（2027-01-01）

リポジトリ直下から実行する。出力先は毎回新しくする。Web ホスト、通信、アカウント、実セーブは使わない。

```powershell
dotnet build tools/BalanceRunner -c Release --artifacts-path .artifacts/build -m:1
dotnet .artifacts/build/bin/BalanceRunner/release/BalanceRunner.dll --out .artifacts/balance/a --workers 8 --characters default --policies Skip,Random,Highest --runs 1 --seed 7919
dotnet test tests/BalanceRunner.Tests -c Release --artifacts-path .artifacts/build -m:1
```

- キャラを省略すると通常12人。方針は上記3種が既定。各組で指定数の共通種（初項に104729ずつ加算）を使う。組込データと通常AUTOの探索量を使い、時間制限だけを外す。選び方とイベントの乱数は下記の基準に合わせる。商人も毎回方針に提示し、基準3種は退店を選ぶ。
- `manifest.json` は開始前の条件と出発表。`runs.jsonl` の各行は1出発で、層 n の突破数は `clearedActs >= n` の件数。累積は全行数、条件付きは `reachedAct >= n` の件数で割る。40ターン未決の `capped` は突破に含めない。`error` や `stalled` を含むバッチ（終了コード1）は原因を確認する。設定や出力先のエラーは終了コード2。
- `battles.jsonl` と `decisions.jsonl` は `jobId` とラン内の `order` で照合する。並列でファイルの行順は変わる。層末と次層の状態は `runs.jsonl` の `checkpoints`、増減は `steps` にある。戦闘中の上限超過回復量は Core から取得できず `null`。形式と方針登録は[基盤の報告](agent-log/2027-01-01-codex-balance-foundation-result.md)を参照。`enemyTurns` は敵の体数×ターン、`enemyHeldTurns` はそのうち計画の後に手札を残していた分（2027-01-02〜）。
- 対照実験（2027-01-02〜）: `--overrides <フォルダー>` は、組込データの一部だけを差し替えて同じ種で走らせる。形は `data-local/dev-overrides` と同じで、使えるのは `cards`・`relics`・`potions`・`enemies`・`units`・`encounters`・`characters`（カードは版を合成、ほかは定義全体を置き換え）。読めないファイル・知らない ID・ほかのフォルダーがあれば始めない。`manifest.json` の `overridesSha256` と `overrideFiles` に残る（`dataSha256` は組込データの指紋のまま）。
  Sera・Roster 系の方針は組込データの査定 JSON で選ぶので、コストを変えたカードや新しいカードは差し替えでは測れない（組込データを直して査定を作り直す）。
  較正の指紋は組込データだけを見るので、差し替えで測る間は係数を採り直さなくてよい。組込データへ取り込むと、較正つきの方針は始まらなくなる（採り直す）。
  2027-01-02 のプール調整と[初期札のコスト調整](agent-log/2027-01-02-codex-initial-deck-cost-result.md)を取り込んだら、`node tools/card-value-audit.mjs --json <出力先>` で素点を更新する。統合段階の最後に12人分を `Roster` で再較正してから `Roster3` で比較する。変更前の `Roster2` の値は[比較用](agent-log/2027-01-02-codex-pool-data-result.md)に残す。
- 2027-01-02の[層・枠別の調整](agent-log/2027-01-02-codex-enemy-leveling-result.md)後は査定JSONを作り直す。初期札は Initial（種20270102）、通常ランは種20270201で、同層・同枠の編成別に敗北率と戦闘前後のHP差を比べる。組込データ変更後の較正は統合時に行い、方針が異なる場合は記録する。
  2027-01-02 の[見切とシルヴィの調整](agent-log/2027-01-02-codex-mikiri-sylvie-result.md)、[軽業とアルルの特性調整](agent-log/2027-01-02-codex-keigyo-result.md)、プール調整と[初期札のコスト調整](agent-log/2027-01-02-codex-initial-deck-cost-result.md)を取り込んだら、`node tools/card-value-audit.mjs --json <出力先>` で素点を更新する。統合段階の最後に12人分を `Roster` で再較正してから `Roster3` で比較する。変更前の `Roster2` の値は[比較用](agent-log/2027-01-02-codex-pool-data-result.md)に残す。
- 差し替えのフォルダーは `node tools/balance-report/make-overrides.mjs --out <新しいフォルダー> <変更>...` で作る。例: `--set characters/tactician_yuno "maxHp*1.15"`、`--set enemies/act:3:Boss "hp*0.85"`、`--deck <キャラ> <元のカード> <替えるカード>`、`--card <カード> v1`、`--git <版> characters/<ID>`。書き方の全部はファイルの先頭。
- 2 つの計測の差は `node tools/balance-report/compare.mjs <基準のフォルダー> <変更後のフォルダー> --out <報告.md>` で、同じキャラ・同じ種の出発どうしを突き合わせて出す（1 つの計測に方針は 1 つ。出発がそろわない・失敗したランがあれば止まる）。12 人の基準と 1 人だけの計測を比べる時は `--characters <ID>` を付ける。
  種やラン数が違う計測どうしは `--independent` を付ける（組にしない差と z。対の比較より幅が広く、間に変わった物の合計しか分からない。同じ種の出発が混ざっていれば止まる）。
- 1 つの計測の表は `node tools/balance-report/report.mjs <フォルダー> --out <報告.md>`。先頭に全員の突破率、キャラごとに「負けた・止まった戦闘」（終焉の王の敗北が 10 ターン目なら時間制限 = 火力不足）が出る。
- `--enemy-weights hero` は、敵の点の付け方を 2027-01-02 より前に戻す比較用（既定は `enemy`。[CPU のカード使用ルール](current-cpu-card-play-policy.md) §5.5）。

- 戦闘AUTOの次ターン比較は既定で無効（対比較で改善を確認できなかったため、コードは残す）。別プロセスで `$env:RCG_CPU_PLAN_D="0"` と `"1"` を切り替え、同じ出発表で出力先を分ける。`manifest.json` の `cpu.nextTurnLookahead` を確認する。各戦闘の `battle` に味方・敵の計画回数 `allyPlans`・`enemyPlans`、発動・比較完了・選択変更の回数 `lookaheadAttempts`・`lookaheads`・`changedPlans` も出る。`skills` と同じ添字の `skillTurns` が主人公の技の使用ターン。[案Dの計測手順と結果](agent-log/2027-01-02-codex-auto-plan-d-result.md)。

## ランの突破率を測る（3-5）

リポジトリ直下の PowerShell で実行する。出力なしの通常テストでは長い計測を省略する。

```powershell
New-Item -ItemType Directory -Force .artifacts
$env:DOTNET_gcServer = "1"
$env:RCG_WALK_OUT = "$PWD/.artifacts/walk"
$env:RCG_WALK_RUNS = "4"
dotnet test tests/Server.Tests -m:1 -c Release --filter RunBaselineTests
Remove-Item Env:RCG_WALK_OUT, Env:RCG_WALK_RUNS
```

- `RunBaselineTests` は組込データで通常12人、3方針、共通の種 `7919 + i * 104729`（i は0から指定回数未満、地図生成失敗時は1ずつ加算）を最大4並列で歩かせる。本番の開始・移動・戦闘・報酬・層移動を使い、保存先をメモリー内の空実装に替える。探索の時間上限だけを外し、例外は計測失敗とする。40ターンで未決なら打ち切りとして敗北と区別し、突破には含めない。
- Skip は報酬カードを見送り、Random は同じ種から独立に等確率、Highest は最高レアリティ（同率は先頭）。全方針で金・レリックと収まる薬は受領し、サモンは見送る。休憩はHP60%未満なら回復、ほかは末尾から最初に強化できる札を強化（候補なしなら回復）。見えている強敵がボスまで最少の道、同数なら次ノードIDの小さい方。商人は素通り。層開始は先頭、イベントは条件を満たす末尾、追加選択は先頭。イベント乱数はノードと用途で固定し、実操作の選択ごとの種の違いは省略。アルルの調合は全薬発見済みとする。
- `.md` の各層の到達率と突破率は全出発を分母にする。枚数は到達者の層終了時（中間ボスは報酬後、敗北はその時点）。`.jsonl` は到達層ごとの実シードと結果。簡易方針による下限の目安として読む。
