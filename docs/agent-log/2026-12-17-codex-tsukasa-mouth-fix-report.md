# 歌言つかさ「期待」08J＋の口元修正報告

2026年12月17日（日本時間）

**口を小さくした08J＋から、画面左の口角の外側に残っていた旧輪郭を消し、基本8番の「期待」`sparkle` に採用しました。** 台詞と表情IDの対応はそのままです。

[確認用PNG 1枚を開く](2026-12-17-tsukasa-mouth-fix/sparkle.png)　左側に修正前後の口元（上段はHD 8倍、下段はドット24倍）、右側に採用後の全身（HD等倍、ドット3倍）を並べました。比較元は修正前の口小さめ版です。

## 採用素材と表情一覧

- [位置合わせ済みの顔](../../art/source/dialogue/tsukasa/faces/sparkle.png)は、旧 `sparkle_small` の線が残った17画素だけを周囲の肌色に合わせました。口自体の形・大きさ・位置、星の瞳、眉、頬の赤み、ピースの手は変えていません。
- 既存の `tools/art-pipeline/tsukasa-dialogue.mjs` で[HD WebP](../../src/Client/public/assets/dialogue/tsukasa_sparkle.webp)と[ドットPNG](../../src/Client/public/assets/dialogue/tsukasa_sparkle.png)を書き出し、大きな口の旧08Jを置き換えました。重複した `sparkle_small` は表情一覧・位置合わせ済みの顔・配信用2枚から削除しました。前回の生成原本と審議記録は資料として保存しています。
- キャラ別テーマは**基本24種＋照れ3種の計27種**です。`?dev=dialogue` は `adopted-art.json` の表情一覧からボタン名と通し番号を作るため、同じ一覧の更新で「表情（27種）」になります。25〜27番は照れ19G・19I・19Jです。従来版の7種は変更していません。
- [会話仕様](../current-dialogue-spec.md)と[素材仕様 §4.7](../current-art-asset-spec.md)を更新しました。関連テストは、表情数・順番・配信素材と、期待のHD読込失敗時に同じ表情のドット絵を使い、次の照れでHDに戻ることを確認する内容に更新しました。

## 画像の確認

配信用ファイルを復号し、HDとドットを拡大して両方の口角と口の下を確認しました。「期待」の旧輪郭は消えています。しょんぼり `squeeze` と照れ `blush_g`・`blush_i`・`blush_j` に同様の残りは見つかりませんでした。期待以外の26表情は再出力した52ファイルがすべて既存ファイルとバイト単位で一致しました。

| 検査項目 | HD WebP | ドットPNG |
|---|---|---|
| 画像数と寸法 | 27枚、600×870 | 27枚、200×290 |
| 修正前の小さい口から変わった画素 | 17画素、X 322〜327、Y 227〜235 | 2画素、(108, 76) と (107, 77) |
| 全27表情に共通する可視範囲 | X 60〜540、Y 54〜863 | X 20〜179、Y 18〜287 |
| 通常顔との差が出た可視範囲 | X 281〜403、Y 137〜260 | X 94〜134、Y 45〜85 |
| 通常顔と比べて顔の外で色が異なる可視画素 | 0 | 0 |
| 基準の全身と透明度が異なる画素 | 0 | 0 |
| 配信容量 | 4,124,816 B | 239,141 B |

座標は左上が (0, 0) で、両端を含みます。全身の位置ずれはありません。HDは全27枚で (279, 135) からの126×126画素が対応する顔PNGと一致し、ドット版は (93, 45) からの42×42画素を使用しています。前回と同じく表情間の色比較では完全に透明な画素のRGBを除外しました。修正前後の「期待」の比較では、透明部分を含む全画素を照合しました。配信容量は合計4,363,957 Bで、変更前から163,120 B減りました。

## 自己確認と受け渡し

- Client の `tsc -b --force`、変更したテスト2ファイルのESLint、`git diff --cached --check` が通りました。指示どおりテストは実行していません。開発画面の件数と順番は参照元のデータと表示コードで確認しました。
- 開発サーバーは起動したままです。5114（PID 355696）と5173（PID 354932）の待ち受けを作業開始時と同じプロセスで確認しました。
- [差分bundle](../../tmp/tsukasa-mouth-fix-20261217.bundle) のブランチは `codex/tsukasa-mouth-fix-20261217`、基点は `79f12a2a2ba7492f5d0262c598522cd0bb94064f` です。素材・仕様・関連テスト・確認用PNGは `52ebd3f6` に収録し、本報告も同梱しました。
- 元の `.git` は読み取り専用のため、`tmp/tsukasa-mouth-fix-20261217.git` を別のGit管理領域として同じ作業フォルダを参照しました。元のリポジトリからは未コミットの変更として見えます。`master` への直接コミットやpushはありません。

## 所要時間と使用量の増分

- 23時46分25秒から23時54分28秒の集計まで **8分03秒**。以降の報告保存、bundle作成・最終照合は集計外です。
- 週間使用率の表示は **32% → 32%（増分0ポイント）** でした。アカウント単位で丸められた値です。
- セッション初回記録から集計時点までの増分は **1,918,031トークン**（15,137 → 1,933,168）。増分の内訳は入力1,903,677（うちキャッシュ1,832,792）、出力14,354です。内蔵の `image_gen` を1回使用しました。

<details>
<summary>口元の補修に使った画像編集指示の全文</summary>

入力は修正前の口小さめ版の顔を8倍に拡大した画像です。生成結果を126×126に縮小し、残った線に沿って肌色の17画素だけを採用しました。

> Use case: precise-object-edit. Image 1 is the edit target, an enlarged pixel-aligned crop of a game portrait. Remove the stray short diagonal gray-brown stroke just OUTSIDE the upper-left corner of the pink open mouth, near x=370 y=758 on this 1008 by 1008 image. It is a detached duplicate outline from a larger mouth. Replace it and any stray ghost outline just below the mouth with clean continuous pale peach skin, matching the very subtle neighboring skin gradient. Keep the small open mouth itself exactly the same size, outline, shape, color and position. Keep the identical tight square crop, pixel grid and tilt. Preserve both starry eyes, bangs, eyebrows, nose dot, blush marks, chin and everything else exactly. No text, no extra lines or embellishment.

</details>
