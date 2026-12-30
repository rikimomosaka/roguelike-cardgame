# チャッピー指示書 v1（2026-12-31、開発用「層をスキップ」）

送信状態: 送信済み（2026-12-31、タスクスケジューラ経由で codex exec 投入）。
作業ツリー: `tmp/dev-skip-20261231`（branch `dev-skip-codex-20261231`、起点 `c643fb25`）。
統合・push・4173更新・公開版更新は親（ミユ）が行う。あなたは bundle/patch 引き渡しまで。
並行して Claude が虚飾の廃都マップ背景を作り直している。競合回避のため、あなたは Core/Server/DTO＋マップ画面の最小UIに絞り、背景アセット・背景描画コード（WorldMap の背景まわり、places.ts の背景選択等）には触らないこと。

## マスター原文

マスター指示（2026-12-31 06:33）の一部:
「毎回一層から始まるので二層のチェックが進まない。開発環境ではマップの好きなところで層をスキップ(任意の場所で層クリア)できるようにしてほしい」

目的は二層（虚飾の廃都／潮の天文台）の実画面チェックを進めること。一層マップから即二層へ行けることが最重要。

## 暫定推奨（判断に迷ったらこの形で進め、止まらない。報告書に明記）

### サーバー（既存 DebugController の前例に合わせる）

- `POST /api/v1/debug/skip-act` を `src/Server/Controllers/DebugController.cs` に追加。
  - `_env.IsDevelopment()` でなければ 404（既存 damage/event/battle と同じ）。公開版・Share・Production では絶対に使えないこと。
  - アカウントは既存と同じヘッダー方式（TryAcc / OwnerExistsAsync）。
  - 進行中ランがなければ 409。最終層（CurrentAct >= RunConstants.MaxAct=3）では 409 で安全に無効（帰還等の別処理は作らない）。
  - マップ画面の状態でのみ可: ActiveBattle / ActiveReward / ActiveMerchant / ActiveEvent / ActiveRestPending / ActiveActStartRelicChoice のいずれかがある間は 409（報酬・未受取を黙って捨てない）。「マップの好きなところ」= 任意のノード・任意のタイミングで、場面の途中ではない状態。
  - 遷移は通常経路に寄せる: RunsController.PostRewardProceed のボス報酬→次層と同じ手順（RehydrateMap 旧/新、ResolveUnknownsForAct、RunRngSeed.Derive(..., ActTransition) で RNG、ActTransition.AdvanceAct）を再利用する。重複が気になるなら共通ヘルパーへ切り出して両方から使う（挙動は変えない）。
    - これにより回復（全回復）、次層抽選（虚飾の廃都/潮の天文台は AdvanceAct 内の seed 判定）、遭遇キュー初期化、JourneyLog 追記、層開始レリック選択（開始マス入場時）は通常通り。
    - ボス報酬は付与しない。ボス撃破扱い・履歴のクリア記録は付けない（開発用スキップであることが分かる形。報告書に明記）。
  - 協力プレイ: AdvanceAct の既存ガード（ホスト以外の未決メンバーがいれば例外）に従い、その場合は 409 で理由を返す。ルーム接続中の他クライアントへの同期が debug 経路で通知できない場合は、その旨と再読み込みで揃うことを報告書に明記（壊れないことが条件。必要ならルーム中は 409 に倒してよいが、その判断も明記）。
  - 保存して RunSnapshotDto を返す（既存 debug と同じ）。

### クライアント（最小UI）

- マップ画面（`src/Client/src/v2/run/RunScreen.tsx`）に小さなボタン「層をスキップ（開発用）」を出す。
  - 表示条件: 開発ゲート内 かつ 戦闘中でない かつ 場面レイヤー（報酬/商人/イベント/休憩/レリック）が開いていない かつ 移動演出中でない かつ 現在層 < 3。地図を覗いている（peek）時も出さない。
  - 開発ゲート: `import.meta.env.DEV || import.meta.env.VITE_RCG_TUTORIAL_VOICE === '1'`（voice.ts と同じ形）。理由: 4173 スマホ確認用は本番ビルド＋声フラグ（VITE_RCG_TUTORIAL_VOICE=1）で、そこで使えるのが目的。公開（share）ビルドはこのフラグを付けないので出ない。
  - 誤操作防止に確認を1回挟む（既存の確認UIがあればそれ、なければ window.confirm で可）。文言例「現在の層をクリア扱いにして次の層へ進みますか？（開発用）」。手間は最小に。
  - 実行は既存の `perform()` 経由で snapshot を受け取り、既存の層越え演出（crossAct）がそのまま効く形にする。API 関数は `src/Client/src/api/debug.ts` に追加（例 skipActForDebug）。
  - 公開ビルドにボタン文言・endpoint 文字列が残らないこと。定数ゲートで tree-shake される形にし、必要なら動的 import を使う。`src/Client/skinBundles.test.ts` の本番ビルド検査に「層をスキップ」「skip-act」が含まれないことを追加して担保する。
  - ボタンの置き場所はマップ操作を邪魔しない隅。既存の kv-btn 系クラスを流用し、新規CSSは最小限。背景描画コードには触らない。

### テスト

- Server: `tests/Server.Tests/Controllers/DebugControllerTests.cs` に追加。
  - Development で一層→二層へ進む（CurrentAct=2、開始ノード、HP全回復、Active* が空）。
  - 二層→三層も進む。最終層では 409 で状態不変。
  - Production/Share 相当（IsDevelopment でない環境）では 404。
  - 戦闘中・報酬中など場面の途中では 409 で状態不変。
  - 進行中ランなしは 409。
- Client: debug.ts の API テスト追加（既存 debug.test.ts の形）、skinBundles 本番ビルドに文言/endpoint が無いこと。可能なら RunScreen の表示条件の単体テスト（既存テストの形に合わせ、無理に大きなテストは書かない）。
- 実画面/自動確認: 一層マップからボタンで二層へ行けることを、可能な範囲で E2E か実画面（自分の作業ツリーの dev サーバー、ポートは 5114/5173/4173 を占有しない空きポート）で確認。Playwright が使えない場合はその旨を明記し、API＋単体テストで代替。
- 段階終わりに Core/Server 全件、Client 型検査/lint/関係 Vitest、必須 E2E 可能な範囲。件数を報告書に書く。

## 進め方・引き渡し

- 論理単位でコミットを分ける（例: サーバー＋テスト / クライアント＋テスト / 報告書）。
- 本体（tmp/cti）統合・push・4173 はしない。未追跡 docs/agent-log 等の他人のファイルに触らない。
- 報告書 `docs/agent-log/2026-12-31-codex-dev-layer-skip-result.md`（UTF-8）: 変更点、コミット一覧、bundle 先端、テスト件数、使い方（どの画面で何を押すか）、暫定判断（ボス報酬なし・最終層無効・場面途中不可・協力プレイ扱い・開発ゲートの形）、マスター実画面確認項目。
- bundle（`git bundle create` で起点 c643fb25..HEAD）と patch（format-patch）を作成し、置き場所を報告書に書く。bundle が権限等で作れない場合は patch のみで理由を明記。
- 作業ツリーは clean にして終える（報告書・bundle/patch の置き場所は報告書内に明記。bundle/patch 自体はコミットしない）。
- 開発サーバー 5114/5173/4173 を止めない・占有しない。窓を大量に出さない。
- 判断に迷う点は暫定推奨で進め止まらない。
