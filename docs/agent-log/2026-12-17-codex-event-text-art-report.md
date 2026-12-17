# 「一戦の英雄譚」の文章・専用イラストとキーワード説明の修正

2026年12月17日　Codex

「一戦の英雄譚」に専用のイラストを1枚描き起こし、金の栞に触れると挿絵の騎士が振り向く場面にしました。騎士が力を貸すのは一戦だけだと、栞を引き抜いたときの台詞で伝えます。選択肢と報酬、カードの消滅条件は変えていません。

## 実画面

[![金の栞と挿絵の騎士が見える「一戦の英雄譚」の選択画面](./2026-12-17-event-text-art/01-event.png)](./2026-12-17-event-text-art/01-event.png)

| [栞を引き抜いた後](./2026-12-17-event-text-art/02-event-result.png) | [「神算鬼謀」の喪失・消耗の説明](./2026-12-17-event-text-art/03-keywords.png) |
|---|---|
| ![騎士の台詞と選択結果](./2026-12-17-event-text-art/02-event-result.png) | ![同じカードに付く喪失と消耗の説明](./2026-12-17-event-text-art/03-keywords.png) |

専用のセーブを作り、開発用のイベント管理画面から「一戦の英雄譚」を発生させました。Client の本番ビルドを Chrome Headless Shell と Playwright で操作し、1920×1080 の PNG で撮影しました。「栞を引き抜く」で入手した「神算鬼謀」を収納し、バックパックを開き直して両方の用語を確認しました。デッキは受け取り前と同じ10枚でした。

## 変更した文章

**イベント開始時**

> 誰もいない書庫で、古い本の頁がひとりでにめくれている。金の栞に指をかけると、挿絵の騎士がこちらを振り向いた。

**「栞を引き抜く」を選んだ後**

> 頁がぴたりと止まり、耳もとで低い声がした。「一戦だけ、力を貸そう」

**キーワード説明**

指摘の「バックパックに残したカードは持ち越せる。」は、画面で「喪失」の下に並ぶ「消耗」の説明に含まれていました。この一文を削除し、両方の説明が以下のとおり表示されることをテストで確認しました。

| 用語 | 修正後の表示 |
|---|---|
| 喪失 | このカードを除外する。 |
| 消耗 | バトル終了時に消滅する。 |

## 専用イラスト

組み込みの画像生成ツール `image_gen` で、参照画像を使わずに新規生成しました。月明かりが差す書庫の中央に、挿絵の騎士、金の栞、ひとりでにめくれる頁を配置しました。旧背景のろうそくに合わせていた光と粒子を、窓と本の位置に合わせ直しました。

- 原画（1536×1024）を `art/source/backgrounds/events/heroic_chronicle.png` に保存しました。
- `node tools/art-pipeline/build-assets.mjs backgrounds/events --only heroic_chronicle` で表示用画像（480×320、96色）を `src/Client/public/assets/backgrounds/events/heroic_chronicle.png` に出力しました。原画と表示用画像それぞれで、他のイベント画像との重複がないことを確認しました。

<details>
<summary>生成に使用したプロンプト全文</summary>

```text
Use case: illustration-story. Generate a completely original, full-bleed 3:2 landscape pixel art illustration for a Japanese fantasy RPG. The story is the chronicle of a forgotten hero, in a deserted moonlit archive.
Focal point: one magnificent, very thick, open book of old ivory parchment on a dark wooden reading desk, lying obliquely, seen from a little above, with a deep oxblood binding and ornate, worn brass corner clasps. A single very distinct shimmering gold ribbon bookmark with a diamond-shaped golden tip lies down the center fold across the near edge. A few loose pages are magically turning by themselves in a graceful curl. Warm amber light spills from the pages, gold sparks trail upward. On the left-hand page, a small ink illustration of a lone knight with a billowing cape raising a sword in battle. No actual people in the room.
Composition is critical: pull back to a medium-wide view. Keep the ENTIRE open book and the gold bookmark in the middle horizontal strip, from 30% to 62% down the frame, center slightly right, spanning half the picture width. Silhouette the turning pages clearly. The bottom third is deep shadow, just the desk front and unlit wood, with a shadowy pile of old leather volumes in one far foreground corner. Behind, receding oak shelves packed with ancient books and cool shafts of turquoise moonlight from a high arched window on the left contrasting with the warm luminous tome. Atmospheric, magical, quiet. Dark midnight blue, teal, walnut, burnished gold. Strong readable silhouette and rich depth.
Style: beautifully hand-placed, finely detailed 2D pixel art at the scale of a 480 pixel-wide RPG background. Crisp pixel clusters, stepped outlines, restrained dithering, dramatic colored lighting, no grain or visual noise. No typography, readable text, letters, symbols, UI, border, logo, vignette or watermark. Fill all edges.
```

</details>

## 検証結果

| 項目 | 結果 |
|---|---|
| Client | TypeScript `tsc -b --force`、変更した3ファイルの ESLint、Vite 本番ビルドに合格 |
| Vitest | 関連5ファイル92件に合格。全126ファイル1,182件も合格 |
| .NET 10 | ビルド成功。Core 2,962件、Server 639件に合格。失敗0件。既存の `NonBattleMoveTests` 2件はスキップ |
| サーバー | 5114（PID 333636）と5173（PID 267452）は停止せず、作業後も同じプロセスで HTTP 200 を確認。撮影用の5197〜5199とブラウザは終了 |

.NET の初回並列ビルドが診断なしで終了したため、`-m:1 -p:UseSharedCompilation=false` で再実行しました。NuGet の脆弱性情報を取得できない警告（NU1900）、既存の `CpuSearchContentSmokeTests.cs` の CS8602、Vite 設定の拡張子なしの import とチャンクサイズの警告がありました。テストは Windows イベントログへの出力を無効にし、Vite と Vitest では既存の `tmp/bp-no-drive-map.cjs` を使用しました。

## 受け渡し

[差分 bundle](../../tmp/event-text-art-20261217.bundle) の基点は `bc92bd588ed02cba54e900698bc99fad8ce91b02` です。元のリポジトリの Git 管理領域は読み取り専用のため、`tmp/eventtext17` に独立した作業用リポジトリを作りました。ブランチ `codex/event-text-art-20261217` に修正（`0ac19a9a`）と本報告・実画面3枚をコミットしました。元の作業ツリーには報告と実画面を配置しました。master へのコミット、リモートへの push、稼働中の開発版への反映は行っていません。

## 所要時間と使用量の増分

- 日本時間 19時35分13秒から19時45分31秒までの約10分18秒です。セッション記録の最終集計時点までで、報告の末尾記入と最終コミット、梱包・照合は含みません。
- Codex の週間使用率は 28.0% から 28.0% で、表示上の増分は **0.0 ポイント** です。アカウント全体の丸め値です。
- このセッションの増分は入力 4,153,588 トークン（うちキャッシュ 4,051,455、キャッシュを除く入力 102,133）、出力 15,902、合計 4,169,490 です。各呼び出しで再入力された分を含みます。画像生成は1回です。
