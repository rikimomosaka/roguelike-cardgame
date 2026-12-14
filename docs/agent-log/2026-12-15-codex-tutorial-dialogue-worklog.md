# 2026-12-15　サモンカードの表示とチュートリアルの会話・終了案内

[指示書](2026-12-15-codex-tutorial-dialogue-instruction.md) に沿って前回のチュートリアル調整 `c699e8b1241b3fddf19c57d7ed1238e8579bd56a` に積み重ねた。対象5ファイルは着手時にこの親コミットと一致することを改行正規化後に確認した。

## 修正

- `screens/RewardPopup.tsx` では「表示」を押すと報酬行が消えるが、その行のツールチップを管理するフックは残っていた。マウスが行を離れた通知やフォーカスが外れた通知が来なくても消えるよう、ウインドウを開く操作でプレビューを直接閉じ、内容も無効にした。戻った直後もカーソルが行の外で動くまで再表示しない。ソロ・ルーム・練習で共用する。抽選、入手要求、確定順序は変えていない。
- `dialogue/Dialogue.css` で右側の反転規則から歌言つかさを除外した。左右の配置が変わっても髪飾りは原画の向きのまま。他の話者の向きは維持した。
- `dialogue/scripts/tutorialBattle.ts` と `screens/tutorial/TutorialGuide.tsx` に指定の全14段落を反映した。「縦はブロック」を含め原文を維持した。段落ごとに既存の会話を送り、初回の抽選完了後は選択方法、体力と持ち帰りの注意点を順に読む。文字送り、会話ログ、固定サイズ、改ページ、スキップの処理は共通のまま。
- `screens/TutorialBattleScreen.css` で、抽選結果の説明中はカードと名前に重なりにくい右側につかさを配置し、本文の文字サイズを保って左右の余白を調整した。
- 「入手する」「見送る」の両方でつかさが「閉じる」を案内する。見送った場合は同じ結果を再確認できる。見直し用の「表示」は強調を解除し、「閉じる」とマップ下中央の「練習を終える」を同じ幅と金枠で強調する。完了時は中断用の「終了」を並べない。全報酬取得後は現在地で空の報酬を再度開かせない。受取途中の再開や、サモンカード情報を取得できない時の既存の終了条件は維持した。

## 確認用画像

ブラウザーを起動できなかったため、以下は既存の画像素材と画面定義、指定台詞を使った**静止画の再構成**。実機のスクリーンショットではない。画面配置、装飾、ステータス値、経路は例示。実際のマウス操作、演出、文字の折り返しは未確認。各画像は2560×1440の個別PNG。

- [01-summon-reward.png](2026-12-15-tutorial-dialogue/01-summon-reward.png)　サモンカード表示前の報酬
- [02-tsukasa-choice.png](2026-12-15-tutorial-dialogue/02-tsukasa-choice.png)　つかさの選択説明
- [03-tsukasa-collection.png](2026-12-15-tutorial-dialogue/03-tsukasa-collection.png)　体力と持ち帰りの注意点
- [04-summon-result.png](2026-12-15-tutorial-dialogue/04-summon-result.png)　抽選結果と入手・見送りのボタン
- [05-pass-and-close.png](2026-12-15-tutorial-dialogue/05-pass-and-close.png)　見送り後の再表示と閉じる操作
- [06-take-and-close.png](2026-12-15-tutorial-dialogue/06-take-and-close.png)　入手後の閉じる操作
- [07-tsukasa-finish.png](2026-12-15-tutorial-dialogue/07-tsukasa-finish.png)　つかさの練習終了案内
- [08-finish-practice.png](2026-12-15-tutorial-dialogue/08-finish-practice.png)　中央下の完了ボタン

## 確認範囲・出所

- 指示書のコードブロックを空行で区切り、14段落すべてが改行を含めてソース中に各1回一致。TypeScript 6.0.2 コンパイラAPIでクライアント本体177ファイルの診断0件。既存Viteで変更5ファイルの変換結果がHTTP 200。画像8枚の寸法、CRC、画像データの展開を確認。テスト・シミュレーションは実施していない。5114・5173の停止・占有なし。
- ゲームの素材と依存関係の追加なし。PNGはドキュメント専用。配布ビルドのサイズは未計測。Core、Server、戦闘の操作や進行、AUTO、CPU、バランス、数値は変更していない。
- 既存のプロジェクト内自作・生成素材を元の利用条件で再利用。立ち絵は `art/source/standing_hd/tsukasa_wink.png`、顔は `art/source/portraits_hd/tutorial_tsukasa.png`、ゲーム素材は `src/Client/public/assets/` の `actors/enemies/hobgoblin/stand.png`、`cards/frames`、`icons`、`ui/common`、`backgrounds/map`。枠と配置は既存のUI定義に沿って自作描画。フォントは既存の DotGothic16 と Silkscreen（SIL Open Font License 1.1、各 `@fontsource` パッケージの LICENSE）。外部素材の追加なし。
- 本体の `.git` は読み取り専用。今回の5ファイル、本記録とPNG8枚だけを別管理のGitリポジトリで1コミットに分離し、`tmp/tutorial-dialogue-20261215.bundle` に保存する。取り込みはリーダーが担当。pushなし。取り込み後はこのコミットのrevertで前回の状態に戻せる。
