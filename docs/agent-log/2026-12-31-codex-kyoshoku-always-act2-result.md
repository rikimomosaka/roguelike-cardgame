# 第2層の行き先を虚飾の廃都に固定（2026-12-31）

第1層のボス報酬後と開発用の「層をスキップ」の両方で、ランのシードを問わず虚飾の廃都へ進む。すでに仮置きの第2層にいる場合は、そのまま再開する。第1層で保存したランにも、次に第2層へ進む時点で今回の決定が適用される。

## 原因と変更点

- `ActTransition.AdvanceAct` がランのシードの最下位ビットで行き先を分けていた。偶数の行き先は仮置きの第2層だった。「潮の天文台」は未実装の提案。
- 行き先を決める奇偶判定を削除した。第2層の `SecondActPatternId` は `kyoshoku` になり、序盤・後半・強敵・ボスの4列すべてに `enc_city_*` の編成が入る。雷雨とサーチライトの割り当ては従来どおり行とシードで変わる。
- 通常進行とスキップはどちらも `RunStartService.AdvanceAct` を通る。`EncounterQueue.Initialize`、`MapDtoMapper`、Client の `inKyoshoku` も調べ、独立した奇偶判定がないことを確認した。第3層では廃都のパターンと場が消える。
- 廃都・パーティラン・敵編成の現行仕様と開発の手引きを更新した。過去の報告書、提案書、敵定義、セーブ形式は変更していない。

## 旧セーブと暫定判断

- 廃都の編成が1件もないカタログでだけ、従来の第2層を初期化する処理を残した。組込カタログには廃都の17編成がある。
- `ActTransitionTests` では場のある編成を除いたカタログで仮置きの第2層を作成し、JSON への保存・復元を通した。パターンが空のままで、場がなく、4列の順序が同じことを確認した。復元後に現行カタログで通常戦に入り、保存列の先頭の旧編成が出ることも確認した。
- 既存の `NormalBattleTests.Legacy_save_restores_visits_and_original_reward_group_before_moving_formations` も合格。v12 からの復元、戦闘再開、報酬区分、次の通常戦を確認した。実ユーザーのセーブは使用していない。
- 管理画面の保存しない試し戦闘は実ランの層遷移とは別のため、指定編成や試遊用の抽選は変更していない。

## テスト

| 範囲 | 合格 | 失敗 | スキップ | 合計 |
|---|---:|---:|---:|---:|
| Core 関連 | 36 | 0 | 0 | 36 |
| Server 関連 | 25 | 0 | 0 | 25 |
| Core 全件 | 3,748 | 0 | 0 | 3,748 |
| Server 全件 | 860 | 0 | 2 | 862 |

修正前の実装で新しい期待値を試すと Core 4件、Server 2件が失敗した。修正後は関連61件の合格を確認し、最後に `dotnet test RoguelikeCardGame.slnx --no-restore -m:1` で全件を1回実行した。関連分は全件の内数。スキップは既存の `NonBattleMoveTests` の Event と Treasure の2件。

- Core はシード 0、1、2、`ulong.MaxValue - 1`、`ulong.MaxValue` で廃都への遷移と場に合う敵を確認した。
- Server は通常のボス報酬後（58）、スキップ（58・59）、保存後の再取得、ルームのゲスト側を確認した。Share・Production はボス報酬からの進行が409、スキップが404のまま。
- Client に変更がないため型検査・lint・Vitest は未実施。実画面は未確認。必須 E2E は指示どおり統合後に親担当が実施する。サーバーの停止・再起動、4173 と Share 版の更新、統合、push は行っていない。

## マスター実画面確認項目

1. 反映後の開発版で第1層の地図から「層をスキップ（開発用）」を選ぶ。実ランに保存されるため、確認用のランを使う。ネオンの街の地図と出発点「無人改札」を確認する。
2. 出発点でレリックを選び、通常戦で廃都の敵と雷雨またはサーチライトを確認する。「続きから」でも同じ廃都に戻る。
3. 通常の第1層ボス報酬後も廃都へ進めること、仮置きの第2層の旧セーブがあれば元の層で続けられることを確認する。

## コミットと受け渡し

起点は `a252a528b666f2766e03342555e0acc85a0ccc62`。指定の作業ツリー `tmp/kyoshoku-always-20261231` 内で作業した。以下のパスはこのツリーの直下からの相対パス。

| 順 | コミット | 内容 |
|---|---|---|
| 1 | `e4704553bd846750d6ef22cef6522b10c6624d7d` | Core の遷移と Core・Server の回帰テスト |
| 2 | `2ee8f1b8db174dbd0259b7ff90ddba58998f0524` | 現行仕様と開発手順 |
| 3 | bundle の `HEAD`（`2ee8f1b8` の直後） | この報告書 |

- 報告書は `docs/agent-log/2026-12-31-codex-kyoshoku-always-act2-result.md`。
- bundle は `.artifacts/kyoshoku-always/kyoshoku-always-act2.bundle`。先端は報告書を含む第3コミット。完全な ID は同じフォルダーの `bundle-head.txt` に記録し、`git bundle list-heads .artifacts/kyoshoku-always/kyoshoku-always-act2.bundle` でも確認できる。
- 同じ3コミットの format-patch は `.artifacts/kyoshoku-always/kyoshoku-always-act2.patch`。どちらも `a252a528..HEAD` を収録している。取り込みには片方だけを使う。
- テストの出力は `.artifacts/kyoshoku-always/` の `targeted.log`、`full.log`、`full/*.trx`。

元の作業ツリーの Git インデックスがサンドボックスの書き込み範囲外にあり、`git add` は `index.lock` 作成時に拒否された。権限申請も通らなかったため、このツリー内の `.artifacts/kyoshoku-always/commits.git` に同じ起点・ブランチ名（`kyoshoku-always-codex-20261231`）の受け渡し用 Git 管理領域を作った。親の作業ファイルは変更していない。受け渡し先端と作業ファイルは一致し、元から未追跡の指示書は除外した。元のブランチ参照は起点のままで、通常の `git status` では実装と仕様の9ファイルが変更、報告書が未追跡と表示される。統合には上記の bundle または patch を使用する。
