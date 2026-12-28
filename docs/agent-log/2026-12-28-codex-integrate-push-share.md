# 統合・push 指示書（2026-12-28、v1・送信済み）

担当: チャッピー（Codex）。作業ツリーは本線 `tmp/cti`（master、先端 `96c23f88`、status 空を確認済み）。
マスター判断: 敵25体全採用、和風一層目パターン、判断待ちは全て推奨で許可。敵アニメーションは最後（テストプレイ後）で、今回は1枚絵のまま。アニメ作業はしない。

## 1. 統合（統合ごとにコミット）

- Claude patch 4本: `.artifacts/claude-share-20261228/01-e2e-core-roster.patch` 〜 `04-report.patch`（各 `.message.txt` 付き）。
  本体で `git apply --check` 全て成功確認済み。順に `git apply --index` して message でコミット。
- wa-act1 ブランチ: `wa-act1-20261228`（基点 `96c23f88`、最終 `11912d54`、7コミット）。
  master へ取り込む（cherry-pick で7コミットを順に、または merge。線形になる cherry-pick を推奨）。
- 競合が出たら意味を保って解決し、報告に競合ファイルと解決内容を書く。
  特に `docs/agent-log/2026-12-28-e2e-core-result.md` は両方が触る可能性がある。
  最終形: 必須E2E一覧に `ui-v2-roster` が入り、`docs/current-sharing.md` の公開手順が存在すること。
- この指示書ファイル自体も最後の報告コミットに含める。

## 2. 統合後テスト

- .NET 全件を最後に1回（Core+Server）。Client は関係範囲（可能なら全件）、型チェック、lint、本番ビルド。
- 必須E2E 8件（`tools\e2e-core.cmd` 相当）を1回流し、8/8 を確認する。失敗したら原因を切り分け、今回の統合起因なら直して再実行。
- 実画面: 専用ポートで新規ランが和風パターン（森の祠）で始まること、版の印（バージョン表示）を確認する。スクショはこの節目のみ。
- 5114/5173/4173/公開版（5450/5451）は止めない。再起動と公開更新はリーダー側で行う。

## 3. push（大容量2件を除いて積み直し）

現状（リーダー確認済み）:
- origin = `https://github.com/rikimomosaka/roguelike-cardgame.git`
- fetch 済み。リモート master 実先端は `1bb23eed`（手元の古い記録 `bce56e43` ではない）。
  統合前 master は origin より47件先行で、origin は master の祖先（force push 不要）。
- 大容量2件: `28ec3d1d`（約209MB）と `ebdc71e9`（約520MB）。中身は `art/source/_prototypes` と `art/source/_archive` のみ。
  その上に13件（`8f838ef9`〜`96c23f88`）＋今回の統合分が積まれる。上の13件は `art/` を触っていない。

手順（Claude推奨・マスター許可済み）:
1. 保持用ブランチを作る: `master-before-drop-20261228`（積み直し前の master 先端）、
   `art-originals-20261228`（`ebdc71e9`）。原画は削除しない。ローカルにこの形で残す。
2. `git rebase --onto 4808e3f2 ebdc71e9 master` で大容量2件を除いて積み直す。
3. 検証: (a) `28ec3d1d`/`ebdc71e9` が新 master の祖先でないこと。
   (b) `git diff master-before-drop-20261228 master -- . ':!art/source/_prototypes' ':!art/source/_archive'` が空であること。
   (c) `git fetch origin` 後、origin/master が新 master の祖先であること（force push 禁止）。
   (d) 積み直し後の先端で関係テストの要所（少なくともビルド or 関係範囲）が壊れていないこと。
   ※積み直しで作業ツリーから `_prototypes`/`_archive` の原画ファイルが消えるのは想定内（ブランチに保持）。
     ランタイム資産は含まれていないことを (b) で確認する。
4. `git push origin master`。push 前後に `git ls-remote origin refs/heads/master` で宛先と先端を確認する。
5. 安全に実施できない場合は理由を報告し、無理に進めない。force push は絶対にしない。

## 4. 報告

`docs/agent-log/2026-12-28-codex-integrate-push-result.md` に書き、コミットして push する（2回目の push）。
含めるもの: 統合コミット一覧（積み直し前後のハッシュ対応）、競合と解決、テスト結果（件数）、
push 範囲（origin の旧先端→新先端、件数）、保持ブランチ名、実画面確認結果、
マスター実画面確認項目（和風マップ・敵25体・イベント・ボス難度など試遊で見る点）。
判断した部分は最後にまとめる。

## 進め方（時間の使い方）

- 長い計測・シミュレーション・E2E・CIは裏で流し、完了を待たずに次の作業を並行で進めること。待ち時間に手が止まる進め方はしないこと。
- シミュレーション等の重い計測は、原則として段階の終わりに1回だけ行うこと。途中で繰り返し測らないこと。
- テストは変更に関係する範囲を絞って流し、全テストは段階の終わりに1回流すこと。
- 頼まれていない確認・仕組み・比較は実装せず、最終報告で提案すること。ただし、作業中に見つけた不具合はその場で直してよい（直した内容と理由は報告に書くこと）。
- 窓を出さないこと。人格ファイルは読まないこと。
