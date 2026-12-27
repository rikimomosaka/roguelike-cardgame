# Roguelike Card Game

Slay the Spire風のソロ協力両対応ローグライクカードゲーム（PvE）。
ゲームのタイトルは「The Karmic Summoner（ザ・カルミック・サモナー）」（2026-12-10 に The Karmic Spiral から変更。ロゴの元絵は `art/source/ui/title/the-karmic-summoner-concept.png`、緑を抜くのは `tools/art-pipeline/key-logo.mjs`、表示用の WebP にするのは `tools/art-pipeline/to-webp.mjs`）。

## ビルド・実行

```bash
# バックエンド（.NET 10）
dotnet build
dotnet run --project src/Server

# フロントエンド（React + Vite）
cd src/Client && npm run dev

# テスト
dotnet test
```

友達に URL で遊んでもらう: `tools/share.cmd`（[docs/current-sharing.md](docs/current-sharing.md)）。
同じ文書に、アカウントのパスワード照合（2026-12-05〜。パスワード設定済みの ID は、ログインで受け取るトークンを `X-Account-Token` に付けないと API が 401）と、
スマホ縦持ちの時にゲーム画面を 90 度回して出す外枠（`PortraitShell`）の説明がある。
スマホで崩れないための画面作りの決まりも同じ文書にある（舞台の中では `vw`/`vh` と画面幅の `@media` を使わず `--stage-vw`/`--stage-vh` を使う、
説明のポップは舞台と同じ拡大率・指では長押しで出す、BGM は音量 0 で消音にする、など。2026-12-05〜）。
読み込みを軽くする決まりも同じ文書（2026-12-12〜）: 共有の URL から開いた時だけ、絵・音・プログラムを「確認なしで使ってよい」と伝える（`src/Client/previewCache.ts`。この PC の中から開いた時は付けない）。
ドット絵ではない大きな絵（きれいな立ち絵・顔絵・タイトルロゴ）は、表示用だけ WebP（元の PNG は `art/source/`。作り直したら `node tools/art-pipeline/to-webp.mjs --ffmpeg <ffmpeg>`）。
画面ごとの通信の回数と量は `RCG_NET=<名前> npx playwright test network-usage` で測る（本番ビルドを相手にする。ふだんの E2E と CI では飛ばす）。

### テスト実行の注意

- フロントのテスト（`npx vitest run` / `npx playwright test`）は **大文字ドライブのパス（`C:\...`）から**実行する。
  小文字の `c:\...` を作業ディレクトリにすると vitest が二重ロードされ、全ファイルが
  `Cannot read properties of undefined (reading 'config')` で失敗する（コードの問題ではない）。
- Node 25 以降（この PC は 26）では、Node 自身の localStorage が jsdom の物を隠してテストが落ちるので、`src/Client/vitest.config.ts` が
  テストを動かす側の Node にだけ `--no-experimental-webstorage` を渡している（2026-12-12〜。`NODE_OPTIONS` を自分で付ける必要は無い。Node 20 の CI では何も渡さない）。
- push・pull request のたびに GitHub Actions（`.github/workflows/ci.yml`）が、dotnet の全テストとクライアントの型チェック・lint・vitest・本番ビルドを流す（2026-12-05〜）。
  lint はエラー 0 を保つ。E2E（`npx playwright test`、44 本）は CI では試験運用中で、落ちても全体は失敗にならない。画面を変えたら手元でも流す（2026-12-05 に全て通る状態へ直した）。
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
- 遊べるクラスは設定 `Characters:PlayableClasses`（`src/Server/appsettings.json` のストライカー）。[共有版](docs/current-sharing.md)はセラ・シオン・カインの3人。試遊の個別許可 `Characters:PlayableIds` は `appsettings.Development.json` にだけ書く（鉄衛騎士ミレイユ・軽業傭兵シルヴィ・不屈闘体バルド・作戦参謀ユノ・連環道化テオ・錬成術師アルル・調律師リラ・癒光聖女セレス・吸魂妖魔リリス）。開発版は通常12人を選べる。共有版の試遊9人は「準備中」で、
  キャラ選択と図鑑に姿と説明は出るが、選べず、初期デッキは非公開（サーバーが渡さない）。試遊は個別IDで開け、クラス全体を開ける時だけクラスを足す。E2E 用のサーバーは全クラスを開けてある。
- vite の開発サーバーで画面が真っ白になり、コンソールに「does not provide an export named …」と出る時は、ファイルを書き換えている途中を読んだ古い変換結果が残っている。vite を再起動すれば直る（コードの問題ではない）。
- 開発サーバーと Server.Tests は `data-local/dev-overrides/`（git 管理外）の上書きデータを読み込む。
  オーナーの手動調整は正式な変更として扱い、[AGENTS.md](AGENTS.md) の「カードと管理画面」に従って組込データへ取り込む。カードはバージョンを合成し、キャラは定義全体を置き換える。

## 技術スタック

- **Core**: C# .NET 10 クラスライブラリ（純粋ゲームロジック、将来Udon#移植対象）
- **Server**: ASP.NET Core 10 Web API + SignalR（リアルタイム同期）
- **Client**: React 19 + TypeScript + Vite
- **テスト**: xUnit

## プロジェクト構成

```
roguelike-cardgame/
├── src/
│   ├── Core/              # 純粋ゲームロジック（UI・通信に依存しない）
│   │   ├── Cards/         # カード定義・効果
│   │   ├── Battle/        # バトルシステム（フェーズ進行、ダメージ計算）
│   │   ├── Map/           # マップ・階層進行
│   │   ├── Player/        # プレイヤー状態（HP、デッキ、ゴールド等）
│   │   └── Enemy/         # 敵定義・AI行動
│   ├── Server/            # ASP.NET Core API + SignalR ハブ
│   │   ├── Hubs/          # SignalR ハブ（リアルタイム通信）
│   │   └── Services/      # ルーム管理、ゲームセッション等
│   └── Client/            # React + TypeScript（Vite）
├── tests/
│   ├── Core.Tests/        # ゲームロジックのユニットテスト
│   └── Server.Tests/      # APIテスト
└── docs/                  # 仕様書
```

## 設計方針

- **Core は完全に独立**: Server/Client への依存なし。将来の Udon# 移植を見据え、純粋なC#ロジックのみ
- **Server は薄く**: Core のロジックを呼び出すだけ。ゲームルールは Core に集約
- **テストファースト**: Core のロジックは xUnit でテスト可能な設計

## 進行中の仕様変更（必読）

- **敵AIのカード化・キャラクター能力値システム**（2026-11-23 開始、一部実装）:
  - 実装済みの現行仕様: [docs/current-enemy-card-ai-spec.md](docs/current-enemy-card-ai-spec.md)
  - 全体方針・残り段階・未決事項: [docs/proposed-enemy-card-ai-and-character-stats.md](docs/proposed-enemy-card-ai-and-character-stats.md)
  - 敵34体は全てカード制御（`deck`）。デッキは旧Moveから自動生成した初期値で、手動調整する前提。敵用カードは `Data/Cards/enemy_*.json`（Token）。
  - 敵のカード選択は、味方の CPU と同じターン内探索（`CpuTurnSearch`。下の「CPU のターン内探索」）を使い、敵専用AIを新設・複製しない。
  - 敵の行動予測: ターン開始時に敵の行動を一度実際に行い、戦場効果は反映せず `PlannedEffects` に記録して頭上に表示。敵行動時はその記録を「非攻撃 → 攻撃」の順に再現実行する。ドロー等の手札系だけ予約時に即時。プレイヤー側の予約時即時処理は変更しない。
  - 攻撃力・守備力は攻勢・守勢とは別の能力値（敵・味方・プレイヤーが初期値 `attack`/`defense` を持ち、図鑑に載せる）。カードは `amountSource: "selfAttack"/"selfDefense"` で参照し、そこに攻勢・守勢が加わる。敵の予約では実行時の値を使う。
  - カードの文では攻撃力を A、守備力を D と書く（2026-12-08〜）: 図鑑は「(自身のA×1.3)アタック」、マップは「5(自身のA)アタック」、戦闘のカード面は数だけ（カーソルを合わせると括弧つき）。
  - 倍率は `amountScalePercent`（例: 強攻撃=150）。初期デッキの「攻撃の基本」「防御の基本」も能力値参照。
  - 敵の計画行動は味方CPUと同じ行動記録としてジャーナルに残り、敵の「行動」ボタンから再生できる（開発確認用）。
  - 行動力（エナジー）に上限は設けない。敵の単体攻撃対象は現行ルール（最小Slot）。
  - 登場時行動（`openingActions`）は通常デッキと独立し、戦闘開始時の処理がすべて終わった後・プレイヤーの操作の直前に、敵 → 味方の順で使う（攻撃も可。使ったカードはどの山にも入らない）。
  - 行動デッキは原則 10 枚・ドロー = エナジー・行動カードは 1 コスト（0 コストは臨戦態勢だけ）・固有行動は雑魚 1／強敵 2／ボス 3 種（2026-11-28）。
  - 呼び出すモンスター・キャラクター（召喚ユニット）も敵・使用キャラと同じく能力値とデッキを持つ（2026-12-04 決定）。手札・エナジーを持たない味方は作らない（デッキの無いユニットはデータの検査で弾く）。ポーションはすべて対象を取る。
  - 提案書 §5 の未決事項は、ユーザーの回答なしに仕様化しない。実装した部分は `current-*` 仕様書へ移す。
- **位相（静・動）・双究・カードの後付け能力**（2026-11-26 実装）: [docs/current-phase-spec.md](docs/current-phase-spec.md)。
  位相の倍率（2026-12-10 改訂）: 静は自身のアタック 0.5 倍・ブロック 1.5 倍、動はアタック 1.5 倍・ブロック 0.5 倍（切り捨て）。受けるダメージそのものには掛けない。
  位相がある間、頭上のアタックの予告とブロックの数字は倍率を入れた値を位相の色（静 = 青、動 = 赤）で出す。攻撃を受けた後の残り・持ち越したブロックにはもう一度掛けない。位相が無くなることは「解除」と書く。静のターン終了の双究付与は転相拳士シオン（`striker_shion`）の特性。
  位相を踏み倒す効果（動のまま非アタックを使える等）は作らない。
  刻印（2026-11-30 改訂）: 刻印したキーワード・効果はカードの発動後に消える（双究そのものは消えない。元から双究を持つカードも作れる）。効果の刻印はカードの効果の後に実行。ドローを刻印する側のカードは 1 ターン 1 回。ラン中の刻印はデッキに残り毎バトル最初から付く（イベント効果 `engraveCard`）。
- **ユノ・テオ・リリスの試遊**（2026-12-21）: [仮デッキと能力](docs/current-characters-and-class-cards.md)、[判定順](docs/current-battle-status-spec.md#ユノテオリリスの試遊)。
  戦技・奥義の候補不足は Core の `SkillEffectRestriction` で手動・AUTO・画面をそろえる。伏策のコピーの喪失は個体に残す。ワイルドは刻印を含め使用時に判定。回復はヒットごとの実HP減少で計算する。
  変更時は `CharacterTrialTests`、`CharacterTrialApiTests`、`BattleScreen.skill`、`character-trial.e2e.ts` を確認する。
- **キャラクター・カードの現行一覧**: [docs/current-characters-and-class-cards.md](docs/current-characters-and-class-cards.md)（組込データから作成）。
  キーワード能力（乗勢・終撃・再演・伏策など）は [docs/current-class-card-abilities-spec.md](docs/current-class-card-abilities-spec.md)。
- **断絶鎌魔カイン**（`striker_cain`、3 人目のストライカー、2026-12-06 実装）: 特性「現在コンボが 0 の時、手札のコスト −1。カースが除外された時、ゲージ +1」（2026-12-12 に「カードが除外された時」から変更。特性の発動条件 `OnCurseExiled`）。
  キーワード「代償」（手札をランダムに 1 枚除外。カースがあればそれから。手札がそれ 1 枚ならデメリットなし。`sacrifice` を N 個並べると「代償N」= N 枚除外）、カース「断絶」（コスト 1・使った時にゲージ −1・喪失・除外された時に現在コンボを 0 にする。除外の効果は、使っても、代償などで除外されても発動。2026-12-08 に弱めた。前はコスト 2・使った時に 1 枚引く）、奥義はバフ「執行」（ある間、除外の枚数だけ攻勢が上がる。ターン終了時に 1 減る）、除外の数で伸びるフィニッシュ札（初期デッキと各レアリティに置く）。
  「断絶」を加える先: 山札・捨札はデメリット、手札はコンボの部品（強い札向け）。除外・山札の一番上へ加える札は作らない（2026-12-06 決定）。
  一覧は [docs/current-characters-and-class-cards.md](docs/current-characters-and-class-cards.md)、代償などの決まりは [docs/current-class-card-abilities-spec.md](docs/current-class-card-abilities-spec.md)、絵の作り方は [docs/art/characters/striker_cain.md](docs/art/characters/striker_cain.md)。
  管理画面で調整した最大 HP 66、攻撃力 6、守備力 4、エナジー 4、ドロー 4 を組込データに反映済み。カードの絵は 2026-12-06 に PixelLab で作り直した。モーションは全部 PixelLab 製（防御・詠唱・被弾は 2026-12-06 に、行き先の姿を先に描く方法で大きく動くよう作り直した）。正式名称は「カース」（「呪い」と書かない）。
- **効果の条件・カード自身の発動タイミング・初動／霧散**（2026-12-08 実装）: [docs/current-class-card-abilities-spec.md](docs/current-class-card-abilities-spec.md) §2・§3・§4。
  効果に `condition`（対象や自身の状態異常・HP の %・ほかの手札／除外／捨札の枚数・このターン何枚目か）を付けると、満たした時だけ実行する。
  カード自身の発動タイミングは「除外された時」に加えて「引いた時」「効果で捨てられた時」「ターン終了時に手札にあると」（`OnSelfDrawn`・`OnSelfDiscarded`・`OnSelfTurnEndInHand`）。
  キーワード「初動」（`innate` = 最初の手札に来る）・「霧散」（`ethereal` = ターン終了時に手札にあると除外。敵の行動デッキでも、使わなかったカードは除外される）。使えないカードはコストを「なし」にする（前からある）。
  どれもデータ管理画面で選べる。鈍痛は `OnSelfTurnEndInHand` を使う。「とどめ」（この効果で倒したら）は作っていない（アタックは後でまとめて解決するため）。
- **特性・戦技・奥義の説明は自動**（2026-12-09〜）: キャラクターの特性・戦技・奥義は、カードと同じ効果のデータで書き、説明は効果から作る（Core の `CharacterAbilityTextFormatter`。図鑑・キャラ選択・戦闘・データ管理画面のプレビューが同じ文）。
  手書きの説明（`traitDescription`・`trait.description`・`skills[].description`）はキャラクターのデータに書かない（テストで弾く）。効果の条件（`condition`）は特性・戦技・奥義の効果でも効く。
  決まりは [docs/current-content-workbench-spec.md](docs/current-content-workbench-spec.md) の「キャラクターの特性・戦技・奥義」。
  常時の効果は `trait.passives`（条件を満たす間ずっと効く。今は手札のコスト増減。カインの「現在コンボが 0 なら、手札のコスト −1」はこれ）。
  特性の発動条件はカード・レリックと同じ 6 種（戦闘開始時・ターン終了時・カード使用時・被ダメージ時・敵撃破時・カードを効果で捨てた時）も選べる。
  効果の条件に「現在コンボが N 以下／以上」（`comboAtMost`・`comboAtLeast`）がある。セラの `saveComboAttacks` は枚数・種類を選べる。
- **ストライカーのキャラ構成・カードプール**（2026-11-27 相談開始、未承認）: [docs/proposed-striker-roster.md](docs/proposed-striker-roster.md)。カードは当面設計だけ。
- **カードの管理番号と枠の定数**（2026-12-05〜）: [docs/current-card-code-spec.md](docs/current-card-code-spec.md)。カードは内部の ID（今までどおり）のほかに管理番号（例 `SXWCA01` = 所属 3 文字 + レアリティ + タイプ + 連番 2 桁）を持つ。
  カードを足した・消した・レアリティやタイプを変えた後は `node tools/card-codes.mjs` を実行する（番号と一覧表 [docs/current-card-pool-list.md](docs/current-card-pool-list.md) を作り直す。しないと Core のテストが落ちる）。
  コモン・レア・エピックの目標は選択キャラごとに各 20 種、ユニバーサルは別枠で各 10 種。[取得規則](docs/current-character-class-card-pool-spec.md)を参照。4クラスとも汎用 11・共有 7・本人専用 2。つかさはチュートリアル専用で、共有・専用の報酬枠は作らない。連環を付与するカードはタクティシャンに限る。
  「攻撃の基本」「防御の基本」は全クラス共通のユニバーサルの 2 枚（`universal_basic_attack`・`universal_basic_defense`、番号 `UXD`。2026-12-05 にクラスごとの 8 枚をまとめた。絵は遊ぶキャラごとの絵違い。古いセーブの ID は読み込む時に読み替える）。通常の初期デッキは基本2種各2枚と固有5種6枚。
- **チュートリアル**（2026-12-01〜、実装中）: 台本 [docs/proposed-tutorial-script.md](docs/proposed-tutorial-script.md)（データは `src/Client/src/dialogue/scripts/tutorialBattle.ts`）。
  案内役は歌言つかさ（`tutorial_tsukasa`、非表示のチュートリアル専用ストライカー）。デッキはユニバーサルのカードだけで組む（特定のキャラのカードを使わない）。ポーションの使い方も教える（2026-12-05〜）。実装順: ①戦闘キャラ（済）②会話ウインドウ（済）③チュートリアルの戦闘 ④入口・済みの記録（どちらも済、[docs/current-tutorial-spec.md](docs/current-tutorial-spec.md)）。
  会話ウインドウは [docs/current-dialogue-spec.md](docs/current-dialogue-spec.md)（`useDialogue().play` でどの画面からでも出す。確認は `?dev=dialogue`）。立ち絵は `art/source/standing/`（表情差分は仮置き）。
- **エナジー**: ターン開始時は規定値まで回復（足し算ではない、2026-11-27〜）。[docs/current-energy-spec.md](docs/current-energy-spec.md)。
- **イベント**（2026-11-29 拡張）: 効果・条件・保留選択・多段・確率・戦闘開始は [docs/current-events.md](docs/current-events.md)。
  ラン中の能力値補正（`RunState.StatBonuses`）と次の戦闘への持ち越し（`PendingBattleEffects`）は戦闘開始時に適用する。
- **カードの数値の基準**（2026-11-30 決定）: 標準キャラは攻撃力5・守備力4・ドロー5・エナジー3・HP80。固定はアタック7×コスト／ブロック6×コスト（0コストは4／3）、可変はコスト倍（0コストは×0.5）。カードの値の倍率計算は切り上げ。
  [docs/current-card-value-baseline.md](docs/current-card-value-baseline.md)。査定一覧は `node tools/card-value-audit.mjs > docs/card-value-audit.md`。
  査定の考え方（2026-12-13 改訂）: 除外はデッキを薄くする得がある（選んで除外 +1／枚・手札を全て除外 +2・代償 N = −1×N・代償ではないランダム除外は 1 枚 −1／複数は 0）、
  捨てるのは純粋な損（ランダム −1・選んで −0.5）、喪失は −1、ドローは枚数が増えるほど重い（1 枚 3・2 枚 7・3 枚 12・以降 1 枚ごとに +5）。
  終撃は査定で 0 点のまま、終撃つきのカードは火力で予算の −25% 以内を目安にする（初期デッキのカードは控えめ。2026-12-13 にストライカーの決着斬り・双掌打・刃風・断頭・断罪・葬送を上げた。ほかのクラスはまだ）。
  査定の計算は `src/Client/src/cardValue/cardValue.ts` の 1 か所だけ（2026-12-13〜。査定一覧のツールと、ゲームデータ管理画面のカードのプレビューに出る査定「点数 / 予算・ずれ・内訳」が同じ物を使う。点数の表を変える時はそこを直す。ツールは Node 22.18 以降）。
- **残光を得るカードの決まりとストライカー 3 人の調整**（2026-12-12）: アタックで残光を得られるのはレジェンダリーだけ（今は緋天一閃。それ以外のアタックに残光付与を付けるとテスト `AfterimageCardDesignTests` が落ちる）。
  残光はスキル・アーツで得る（攻めの呼吸・残像の型・月影の呼吸・残光連携・朧残光・残光の舞）。決まりは [docs/current-card-value-baseline.md](docs/current-card-value-baseline.md) §6.5。
  残像の型・月影の呼吸・残光連携の数値は 2026-12-13 に残光 1 = 8 点の査定へ合わせた（残像の型の残光は乗勢 3 の時だけ・残光連携はドローなし）。
  朧残光と月影の呼吸は役割を分けた（2026-12-13）: 朧残光 = 使い回せる守りの残光（1 コスト・ブロック 3 + 残光 1・喪失なし・強化でブロック 5）、
  月影の呼吸 = 1 回きりの回転（1 コスト・残光 1 + 1 枚引く + 喪失・強化で 2 枚引く・強化後も喪失・1 ターン 1 回）。月影の呼吸の喪失は外さない（ドローを使い回せると強すぎるため）。
  同じ日に、シオンの戦技「転身」に位相ごとのバフ（静で使うと攻勢 1・動で使うと守勢 1。位相は使った時の物で見る）、奥義「両極拳」のブロックを 14 に、
  セラ・シオンの専用カード 2 枚ずつに「1枚引く」（攻めの呼吸・乱れ咲き／転息・双気掌。どれも 1 ターン 1 回）を足した。2026-12-19 に「攻めの呼吸」を 1 コスト・1 枚引く・乗勢 3 で残光 1（強化後は乗勢 2）に変更した。
- **レジェンダリーカード**（2026-12-05〜）: 全面の絵・外の縁だけの枠・光の演出・使った時のカットイン。[docs/current-art-asset-spec.md](docs/current-art-asset-spec.md) §4.5.2。
  今は 17 枚（各クラス + ユニバーサル + 通常12人の専用）。効果はユーザーがゲームデータ管理画面で調整したものを正式版にする。
  入手（2026-12-06〜）: 各層のボス報酬で、カード 1 枠ごとに 5% で出る（報酬表の `legendaryPercent`）。候補はクラス + ユニバーサル + そのキャラ専用。
  用途は `Legend`（通常の報酬・商人・イベントには出ない）。決まりは [docs/current-character-class-card-pool-spec.md](docs/current-character-class-card-pool-spec.md) §3.4。
  レジェンダリーは型破りでよい: 強さの歯止めの決まり（ドローは 1 ターン 1 回、バリア・復活は喪失つき）を掛けない（`CardContentPolicyValidator`。エンジンが動かせない書き方を弾く検査は掛かる）。
- **マルチプレイ**（2026-12-06 設計を承認、2026-12-07 にルームで集まる協力プレイまで実装）: 設計と経緯は [docs/proposed-multiplayer.md](docs/proposed-multiplayer.md)。
  実装済みの決まりは [docs/current-party-run-foundation-spec.md](docs/current-party-run-foundation-spec.md)（1〜4 人のパーティ: 戦闘の開始・終了、敗北、人数による敵の補正 `Data/Party/scaling.json`、
  戦闘の外をメンバーごとに進める `PartyNodeFlow`、マップに効く物の共有、CPU が動かす主人公、手動／CPU の切り替え、メンバー指定の API（`?memberId=`）、メンバーを切り替える画面。ランの保存は v12。金額変更時は[ゴールドの仕様](docs/current-gold-spec.md)を参照し、商人・イベント・報酬・旧セーブを確認する）。
  何人まで選べるかは設定 `Party:MaxMembers`（既定 1。開発サーバーと E2E は 4。共有用のサーバーは 1 のまま）。
  画面は「今見ているメンバー／操作中のキャラの中身を直下へ写した状態」で動く（戦闘の外は `party/partyView.ts`、戦闘は `battleScreen/partyControl.ts`）。
  確認は `npx playwright test party-run`、通しは `RCG_WALK=party npx playwright test run-walk`（ストライカー 3 人。30 分ほど）。
  **ルームで集まる協力プレイ**（2026-12-07〜）: [docs/current-multiplayer-room-spec.md](docs/current-multiplayer-room-spec.md)。番号（6 桁）で集まり、1 人 1 キャラで 1 つのランを遊ぶ（2〜4 人。ソロの「1 人で複数キャラ」とは別の入口）。
  使えるかは設定 `Rooms:Enabled`（既定は閉じる。開発サーバーと E2E、共有用のサーバー（`appsettings.Share.json`。2026-12-10 に開けた）で開けてある）。
  ルームのランはホストの別枠（`{ホスト}~room`）に保存し、画面はランの API に `X-Run-Slot: room` を付ける。メンバーはサーバーが席で決める（`?memberId=` は見ない）。
  通信は SignalR（`/hubs/room`）で、「変わった」の合図だけを流して画面が取り直す（`RoomChanged`・`RunChanged`・`BattleChanged`・`Pinned`・`RoomClosed`）。
  戦闘は自分の席のキャラに固定で、ほかの人の行動は行動の記録を取って流す（`battleScreen/roomBattle.ts`）。
  ほかの人のカード・ポーション・戦技を流している間は自分の操作を止めず、押されたら再生を打ち切って最新の状態へ進め、その操作を先に通す（打ち切った分は流し直さない。
  操作を止めるのはターンの解決を流している間だけ。操作の入口は `yieldRemotePlayback` を呼ぶ。2026-12-13〜）。操作できない間は、READY のボタンの上に「待機中」と理由が出て、手札が灰色になる（ルームだけ。仕様書の §7.2）。ほかの人のカード・ポーションが自分のキャラに効いたら「○○ の「△△」を受けた」をすぐ出す。
  商人ではソロ・ルームとも2人以上で取引できる。ねだりは他の全員に提示、贈答は相手を指定し、ソロでもキャラを切り替えて承認する。即時決済はルームでCPUを指定した場合だけ。削除は本人負担のみ。予約・代理支払い・贈答は[ゴールドと商人](docs/current-gold-spec.md)を参照。変更時は `MerchantTradeTests`、`MerchantLayer` と `MerchantScreen` を確認する。
  マップでは、押した位置がキャラの顔のピンで伝わり、右ボタンを押したまま動かすと自分の席の色で線を引ける（ルートの相談用。「ペン」で左ボタン・指でも。2026-12-08〜）。
  メンバーの一覧は画面の左に縦に並び、押すとその人のデッキ・レリック・ポーションが見られる（マップと戦闘で同じ部品 `room/RoomMemberList`・同じ位置・同じ大きさ。行と窓の大きさは決め打ちで、長い名前は字幅を詰める）。
  戦闘の「行動」は、押した状態からもう一度押すと戻る。「AUTO」は 1 ターンだけ（このターンの残りを CPU が使って READY まで済ませ、操作は手動のまま。使ったカードは 1 枚ずつ再生する。
  READY を外せば自分で続けられる。CPU が動かし続けるのは席を外した人だけ。API は `battle/auto-play`。2026-12-07 改訂）。READY を押した後のボタンの字は「解除」。
  切断・放置したゲストは CPU が代わり（`Rooms:DisconnectGraceSeconds`・`IdleSeconds`）、戻れば自分の操作に戻る。ホストが `HostGraceSeconds` 戻らないとランは終わる（見張りは `RoomWatchdog`）。
  確認は `npx playwright test room-run`（2 つのブラウザ）、通しは `RCG_WALK=room npx playwright test run-walk`。画面の部品は `src/Client/src/room/`。
  決定済み（2026-12-06）: 全員が同じ次のマスを押して待機したら進む／イベントは各自が選び一斉に確定／マップに効く物は誰か 1 人が起こせば全員に起きる／
  ホスト切断は猶予の後ラン終了、ゲスト切断は CPU が代わりいつでも戻れる。
- **音**（2026-12-13 に「水晶と鼓動」へ全面入れ替え）: [docs/current-audio-spec.md](docs/current-audio-spec.md)。BGM・効果音・操作音は、全部このゲーム用に書いた合成音（サウンド第 3 段階の B 案。オーナーが試聴して採用）。
  録音の音源は配らない: 配るのは譜面と音色の `src/Client/public/audio/crystal-b.js`（約 15 KB）だけで、ブラウザーの中の Worker が必要な音をその場で合成する。
  2026-12-06 の CC0 の音源（7.27 MB）と権利表は削除した。割り当ては `audio/audioManifest.ts`（`crystal:<ID>`）。曲は 5 つ（メニュー・マップ・商人・戦闘・ボス。強敵は登場の音 + 戦闘の曲）。
  音は初回オフで、スイッチ（「音 オン／オフ」）がログイン・メインメニュー・設定に常に出る（端末ごとに保存。前の隠し操作は無くした）。
  オフの間・音量 0 の間は、音のための通信も Worker も AudioContext も始めない。アタックは「振り始め」と「着弾」（全部防いだ・一部防いだ・ダメージ）を分けて鳴らす。音が鳴り終わるのを待つ処理は作らない。
  戦闘演出の「華やか／従来」と音の設定は独立。追加の光から効果音を重ねず、AUTOの演出を省略したら未発音の戦闘音にも中断を反映する。
  試聴ページと原本・出どころは `tools/audio/phase3/`（A 案は聴き比べ用に残してあるだけ）、ゲームの中の試聴は `?dev=audio`。素材は自作の合成だけ（公開リポジトリなので、再配布を禁じる音源は入れない）。
- **用語の言い換え**（2026-12-08 決定）: ほかのゲームと重なる用語を変えた。表示名だけで、内部の ID（`strength`・`dexterity`・`weak`・`vulnerable`・`defensiveStance`・`CardType.Power`・`Elite`）はそのまま。
  攻勢（旧: 筋力）・守勢（旧: 敏捷）・萎縮（旧: 脱力）・手薄（旧: 脆弱）・堅陣（旧: 守勢 = ブロックで完全に防ぐとゲージを得る状態）・アーツ（旧: パワー = カードの種類）・強敵／強敵との戦闘（旧: エリート）。
  ゲージ（旧: コンボゲージ。現在コンボ・最大コンボと混同するという声で 2026-12-09 に変更。内部の ID `gainComboGauge`・`comboGaugeCost` はそのまま）。
  登場時行動（旧: 先制行動。敵だけでなく、呼んだユニットも出た時に使うため 2026-12-09 に変更。内部の ID `openingActions` はそのまま）。
  古い名前は使わない（`docs/archive/` と `docs/superpowers/` の古い文書には残っている）。エナジー・レリック・ブロック・アタック・スキル・毒などは変えない。
  エフェクトのように出る文字（頭上に浮かぶ文字・印など）は、正式な用語にこだわらず省略した書き方でよい（金縁・星環の「単体予約 +6」「盾 -3」「HP -12」は正式。2026-12-13 決定）。
  文章・テキストで出る所（カードや能力の説明・説明のポップ・会話・知らせの文など）は、正式な用語で書く（「盾」のような省略を文章に持ち込まない）。
- **金縁UIと戦闘演出**（2026-12-14 改訂）。[現行仕様](docs/current-battle-ui-theme-spec.md)を参照。「設定」→「表示・演出設定」の3項目をブラウザーごとに保存する。
  「画面・カード枠」は金縁／従来、「戦闘UI」は金縁（高速）／星環（高速）／従来、「戦闘演出」は華やか／従来。各項目の先頭が既定。外観を戻すときは3項目とも「従来」にする。
  `battleTheme` は `gilded`、`night`、`classic`。旧保存値 `astral` は金縁に移行する。高速2種の配置は `BattleAstral.css` の `[data-battle-layout="fan"]`、金縁の上部紋章などは `BattleGilded.css`、全画面とカード枠は `styles/Gilded.css` に分ける。
  手札の並びと移動時間は `battleScreen/handPresentation.ts` に集約する。中央への移動は高速180ms、従来360ms。手札一覧ボタンは全テーマで廃止。戦闘演出の追加は「華やか」かつモーション量「標準」のときだけ。
- **ソロAUTO**。通常戦闘で主人公が1人なら召喚ユニットがいてもREADYの上に表示。既存の `battle/auto-play` で1ターンの残りを進める。パーティ・ルームは参加者別の操作を維持する。
  ターン解決の再生中はAUTOを予約し、実行前に最新の状態を確認する。「演出を省略」は確定済みの結果へ進む。送信済みの命令は取り消さない。ほかの人の再生中の入力と待機理由の表示を維持する。
- **コンボ表示**。高速2種では使用可能でコンボが続く手札を二重縁と菱形で強調する。元コストや軽減の有無から個別の継続可否を推測しない。現在値を中央に保ち、最大値と次の元コスト（または「任意」）は下段に置く。
- **位相と対象選択**。味方・敵・召喚ユニットとも、静は青、動は赤。対象選択中も位相の輪郭を残し、足元の輪の左右に金の弧を出す。位相がなければ黄色の輪郭。
- **サモンカード**（2026-12-09 実装）: [docs/current-summon-card-spec.md](docs/current-summon-card-spec.md)。倒した敵が、その敵を味方として呼べるカードを落とす（報酬の別枠。受け取らなくてもよい）。
  中身（誰を呼ぶか・レアリティ・コスト・残り HP・追加効果）はカードの ID に書く（`summon.jaw_worm.r2.c1.hf.own_strength_1`）。データのファイルは無く、`DataCatalog.Cards` が引かれた時に定義を作る。
  画面は `/catalog/summon-cards` の材料と ID から 1 枚にする（`api/summonCards.ts`）。抽選の数値は全部 `Data/Summons/summon-config.json`（どれも仮。試遊で調整）。
  報酬の画面では「サモンカード」とだけ出て「表示」を押すと、落とした敵 → レアリティ → コスト → 追加効果の順に 1 つずつ決まる演出が出る（運がよいほど派手。出そろってから入手するか見送るかを選ぶ。2026-12-10〜）。
  1 枚につき 30% で昇格の演出になる: まず本当より低いレアリティ（と、それに合う基本コスト・少ない追加効果）を見せ、全部出た後に本当の結果へ書き換える（必ずレアリティが上がる。追加効果の中身は偽らない。隠すだけ）。
  召喚の枠は 1 人 1 つ（1 人のランでも）。既に自分の召喚がいれば追加効果だけ起きる。HP はカードが持ち（戦闘の後に書き戻す・休憩で 30% 回復）、倒れたらカードはデッキから消える。強化・削除・変化はできない。
  層のボスの報酬の画面で「帰還する」を選べる（結果は途中帰還 = `RunProgress.Returned`）。クリア・途中帰還の時だけ、デッキのサモンカードをアカウントのコレクション（図鑑の「コレクション」タブ）へ持ち帰る
  （同じ物も 1 枚ずつ・HP は満タン。敗北・あきらめた時は持ち帰れない）。次のランへ持ち込む仕組み・商人やイベントでの入手はまだ無い。
  確認は `npx playwright test summon-card`（E2E 用のサーバーは開発用の設定を読まないので、テストプレイのデッキは `playwright.config.ts` の `Playtest__Deck__N` で渡す）。
- **CPU のターン内探索**（2026-12-13〜）: [docs/current-cpu-card-play-policy.md](docs/current-cpu-card-play-policy.md)。CPU がカードを使う場面（主人公の AUTO・席を外した人・CPU のメンバー・召喚ユニット・敵・シミュレーション）は、
  全部同じ探索（`src/Core/Battle/Engine/Cpu/`）を使う。状態を実際に進めてターン終了まで先読みし、「勝ち切る > 被ダメージを減らす > 与ダメージ」で比べる（「使わない」も選ぶ。戦技・奥義も同じ探索の中）。
  キャラごとの専用ロジックは作らない（位相・残光・終撃・コンボ軽減・カースは、共通の評価で扱う）。
  単体アタックの対象は、手動も CPU も 1 キャラにつき 1 ターンに 1 体（2026-12-16〜。対象を変えると予約済みの分も付いてくる・倒れたら残りは無駄。
  決まりはエンジンの `BattleEngine.SelectEnemyTarget` が持つ。対象を変える入口を足す時は、必ずここを通す）。
  残光の再実行のように後から改めて始まる攻撃は、始まる時に対象がもういなければ別の敵へ当たる（正しい挙動。潰さない。
  [docs/current-battle-status-spec.md](docs/current-battle-status-spec.md) の「攻撃の対象」）。
  カード 1 枚の中の対象指定は、いつも同じ 1 体（2026-12-16 決定。アタックが別の敵へ向かうなら、同じカードの弱体・位相・条件・刻印もその敵に付く。敵のカードの弱体は、その行動のアタックと同じ味方に付く）。
  対象はカードの実行を始める時に 1 回だけ決める（`CardTargetRules`）。カードの効果を実行する入口を足す時は、始める所で `CardTargetRules.BeginAllyCard` を呼ぶ。
  山札の順番と本番の乱数は知らない前提（探索の入口は本番の乱数を受け取らない。ランダムな効果は 4 回の標本の平均。引いたら計画し直す）。
  上限は 1 回の計画 600 ノード・1 キャラ 1 ターン 2,400 ノード・計画の呼び出し 1 回 1,000 ms（`CpuSearchLimits`。味方が 3 体を超えると人数に合わせて減らす）。超えたら今までの貪欲法（`CpuCardPlayPolicy`）で残りを決める。
  探索の不具合（想定外の例外・エンジンが受け付けない手）でも戦闘は止めず、貪欲法へ切り替えてサーバーのログに警告を出す（分類名 `RoguelikeCardGame.CpuSearch`。時間切れは情報として出る。
  テストとシミュレーションでは握りつぶさずに失敗にする。全カード・全キャラ・全レリック・呼べる全ユニットを探索に通すテストが `CpuSearchContentSmokeTests`）。
  シミュレーションは `DOTNET_gcServer=1 RCG_SIM_OUT=<書き出し先> dotnet test tests/Core.Tests -c Release --filter StrikerBattleSimulation`（`RCG_SIM_CPU=greedy` で探索を使わない貪欲法と比べる。カード寄与の表は `RCG_SIM_CARDS_OUT`。前後の数字は仕様書の §12）、
  計算時間の実測は `RCG_CPU_BENCH_OUT=<書き出し先> dotnet test tests/Core.Tests -c Release --filter CpuSearchBenchmark`。
- `docs/current-*.md` が現行仕様の正本。`proposed-*.md` は未承認・未実装の提案。
  初期設計や実装済みの提案は `docs/archive/` に移してある（経緯の記録。現行仕様としては読まない）。

## コーディング規約

- C# は record を積極利用（不変データ）
- 日本語コメントOK
- Core 内では ASP.NET Core やネットワーク関連の using 禁止

- **新しい画面（UI v2「ドットファンタジー」、2026-12-24 から既定）**: [docs/current-ui-v2-spec.md](docs/current-ui-v2-spec.md)。何も付けずに開くと新しい画面。旧 UI は、URL に `?ui=v1` を付けた時だけ（`?dev=` の開発用の画面は旧 UI のまま）。画面を変える時は `src/Client/src/v2/` を直す。2 つの画面のプログラムと CSS は別の束に分ける（`src/Client/skinBundles.ts`）。旧 UI の E2E は `/?ui=v1` で開く。
