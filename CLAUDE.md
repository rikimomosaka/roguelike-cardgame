# The Karmic Summoner（Roguelike Card Game）

ソロ・協力の両方で遊べるローグライクカードゲーム（PvE）。この文書は **目次** で、決まりの中身と経緯は `docs/current-*.md`（現行仕様の正本）にある。
作業の進め方とカード・管理画面の手順は [AGENTS.md](AGENTS.md)、ビルド・テスト・用語の細かい注意は [docs/current-dev-guide.md](docs/current-dev-guide.md)。

## 構成とビルド

- **Core**（`src/Core`）: C# .NET 10 の純粋なゲームロジック。Server・Client に依存しない（将来の Udon# 移植対象）。ASP.NET Core・ネットワーク関連の `using` は禁止。
- **Server**（`src/Server`）: ASP.NET Core 10 Web API + SignalR。薄く保ち、ゲームのルールは Core に置く。
- **Client**（`src/Client`）: React 19 + TypeScript + Vite。画面を変える時は `src/Client/src/v2/`（新しい画面）を直す。
- **テスト**: `tests/Core.Tests`・`tests/Server.Tests`（xUnit）、画面は Vitest と Playwright。Core のロジックはテストから書ける形にする。
- C# は record を積極的に使う（不変データ）。コメントは日本語でよい。

```bash
dotnet build                      # バックエンド（.NET 10）
dotnet run --project src/Server   # Server（5114）
cd src/Client && npm run dev      # 画面（5173）
dotnet test                       # .NET のテスト（作業中は --filter で関係範囲に絞る）
```

## 必ず守る決まり

1. **動いているサーバーを止めない・ポートを取らない**（Server 5114、Vite 5173、本番ビルドの preview 4173、公開中の 5450・5451）。
   自分の確認は、別のポートと、名前が `.e2e-data` で終わる自分のデータフォルダーで行う。出力先がぶつかる時は `dotnet test … --artifacts-path <自分のフォルダー>`。
2. **フロントのテストは大文字ドライブのパス（`C:\...`）から流す**（`src/Client` で `npx vitest run <対象>`・`npx playwright test <対象>`）。小文字の `c:\...` からだと全ファイルが落ちる（コードの問題ではない）。
3. **テストは関係範囲に絞り、全件は最後に 1 回。** lint はエラー 0 を保つ。画面を変えたら関係する E2E も流す（E2E は 5115・5174 を使う。中断したら残ったプロセスを片付ける）。
   統合のたびにリポジトリ直下で `.\tools\e2e-core.cmd` を 1 回流す（`tools/e2e-core.txt` の 8 件は CI でも必須、残りは試験運用。結果の置き場所は[開発の手引き](docs/current-dev-guide.md) §3）。
   大きな変更の後は、ランを通しで歩く確認（`RCG_WALK=all npx playwright test run-walk`）。テストがソースや CSS を読む時は、改行を LF にそろえてから比べる。
4. **カードを足した・消した・レアリティやタイプを変えた後は `node tools/card-codes.mjs`**（管理番号と一覧表を作り直す。しないと Core のテストが落ちる）。
   効果や枚数を変えた後は査定一覧も作り直す（`node tools/card-value-audit.mjs > docs/card-value-audit.md`）。
5. **用語**（表示名だけ。内部の ID はそのまま）: 攻勢・守勢・萎縮・手薄・堅陣・アーツ・強敵・ゲージ・登場時行動・カース。
   古い名前（筋力・敏捷・脱力・脆弱・パワー・エリート・コンボゲージ・先制行動・呪い）は使わない。位相が無くなることは「解除」。
   文章で出る所（カードや能力の説明・会話・知らせ）は正式な用語で書く。頭上に浮かぶ文字などは省略した書き方でよい（「盾 -3」など）。
6. **仕様書**: `docs/current-*.md` が正本、`proposed-*.md` は未承認・未実装の提案、`docs/archive/` は過去の記録。
   仕様を変えたら、対応する現行仕様書・一覧・テストを一緒に直す。提案書の未決事項は、オーナーの回答なしに仕様にしない。
7. **オーナーの手動調整は正式な変更**: 開発サーバーと Server.Tests は `data-local/dev-overrides/`（git 管理外）を読む。取り込み方は [AGENTS.md](AGENTS.md) の「カードと管理画面」。
8. **画面**: 何も付けずに開くと新しい画面（v2）、従来の画面は `?ui=v1` の時だけ。2 つの画面のプログラムと CSS は別の束に分けたままにする（`src/Client/skinBundles.ts`）。
   舞台の中では `vw`/`vh` と画面幅の `@media` を使わず `--stage-vw`/`--stage-vh` を使う。
9. **戦闘の入口**: 単体アタックの対象を変える所は `BattleEngine.SelectEnemyTarget`、カードの効果を実行し始める所は `CardTargetRules.BeginAllyCard` を必ず通す。
   CPU がカードを使う場面（AUTO・席を外した人・召喚ユニット・敵）は、全部同じターン内探索を使う。敵専用の AI・キャラごとの専用ロジックは作らない。
10. **データの書き方**: 特性・戦技・奥義の説明は効果のデータから自動で作る（手書きの説明を書かない）。手札・エナジーを持たない味方は作らない。
11. **作らない物（決定済み）**: 位相を踏み倒す効果／レジェンダリー以外の、残光を得るアタック／タクティシャン以外の、連環を付与するカード／
    「断絶」を除外・山札の一番上へ加える札／「月影の呼吸」の喪失を外す変更。
12. **素材**: 音は自作の合成音だけ（公開リポジトリなので、再配布を禁じる音源を入れない）。絵の原本は `art/source/` に置き、差し替え前の物は `_archive/` に残す。

## 仕様の目次（`docs/`）

| 分野 | 現行仕様 |
|---|---|
| 開発と公開 | [開発の手引き](docs/current-dev-guide.md)（ビルド・テストの注意・用語）、[共有](docs/current-sharing.md)（友達に URL で遊んでもらう・パスワード・スマホの決まり・版の印と画面が落ちた時の受け皿） |
| 画面 | [新しい画面 v2](docs/current-ui-v2-spec.md)、[従来の画面と戦闘操作](docs/current-battle-ui-theme-spec.md)（金縁・星環・AUTO・コンボ表示）、[バックパック](docs/current-backpack-spec.md)、[会話ウインドウ](docs/current-dialogue-spec.md)、[チュートリアル](docs/current-tutorial-spec.md)、[データ管理画面](docs/current-content-workbench-spec.md)（特性・戦技・奥義の書き方も） |
| 戦闘 | [状態変化・攻撃の対象](docs/current-battle-status-spec.md)、[攻撃の蓄積とヒット](docs/current-attack-resolution-spec.md)、[ダメージの出所とヒット時効果](docs/current-combat-source-and-trigger-spec.md)、[位相・双究・刻印](docs/current-phase-spec.md)、[コンボ](docs/current-combo-spec.md)、[ゲージと戦技・奥義](docs/current-gauge-spec.md)、[エナジー](docs/current-energy-spec.md)、[コスト](docs/current-card-cost-spec.md) |
| CPU と敵 | [CPU のターン内探索](docs/current-cpu-card-play-policy.md)、[カード制御の敵と能力値](docs/current-enemy-card-ai-spec.md)、[参加者別の戦闘・CPU の味方・行動の再生](docs/current-participant-cpu-replay-spec.md) |
| カード | [キーワード能力・効果の条件](docs/current-class-card-abilities-spec.md)、[数値の基準と査定](docs/current-card-value-baseline.md)（[査定一覧](docs/card-value-audit.md)）、[管理番号と枠の定数](docs/current-card-code-spec.md)（[一覧表](docs/current-card-pool-list.md)。道具が作る）、[取得規則とレジェンダリー](docs/current-character-class-card-pool-spec.md)、[キャラクターとカードの一覧](docs/current-characters-and-class-cards.md)、[サモンカード](docs/current-summon-card-spec.md) |
| ラン | [イベント](docs/current-events.md)、[レリック・ポーション・ランダムイベント](docs/current-relic-potion-event-catalog.md)、[ゴールドと商人](docs/current-gold-spec.md) |
| 協力プレイ | [パーティのラン](docs/current-party-run-foundation-spec.md)（1 人で複数キャラ・ランの保存）、[ルームで集まる協力プレイ](docs/current-multiplayer-room-spec.md) |
| 絵と音 | [画像素材の規格](docs/current-art-asset-spec.md)、[ビジュアルアート](docs/current-visual-art-spec.md)、[カードフレーム](docs/current-card-frame-system.md)、[音](docs/current-audio-spec.md) |

- 提案（未承認）: [敵のカード AI と能力値の残り](docs/proposed-enemy-card-ai-and-character-stats.md)、[ストライカーの構成](docs/proposed-striker-roster.md)、[マルチプレイの設計と経緯](docs/proposed-multiplayer.md)、[チュートリアルの台本](docs/proposed-tutorial-script.md)。
- 経緯の置き場所: 2026-12-28 より前にこの文書にあった「進行中の仕様変更」の要点は、各仕様書の終わりの「付録: CLAUDE.md にあった要点と経緯」に移してある。
- 作業の記録は `docs/agent-log/`（指示書と報告書）。GIF・ログ・大きな画像は `.artifacts/` に置き、報告書には場所だけを書く。
