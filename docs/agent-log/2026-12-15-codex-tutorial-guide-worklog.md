# 2026-12-15　チュートリアルの選択とつかさの案内

[指示書](2026-12-15-codex-tutorial-guide-instruction.md) に基づく。前回の報酬調整 `2359b5891fc26025ae353bc78d3efc022b96339b` の上に、今回のクライアント6ファイルと本記録、確認用画像だけを分離した。作業ツリーの既存変更は取り込んでいない。

## 進行と操作

- 目的の説明から、キャラクター選択、マップ、戦闘、報酬へ進む構成を維持した。練習用の歌言つかさは本人を押して選ぶ。別のキャラクターを押した場合はつかさがもう一度案内する。選択後の「戦闘までスキップ」も残した。
- キャラクター選択、マップ、凡例9種類、レリック、報酬とカード選択、抽選後の案内、終了確認は既存の会話機能を使用。説明を読む間は背後を inert にし、読み終えてから操作する。固定サイズの会話窓、ページ送り、文字送り、ログ、早送り、SKIP確認は既存処理を使用する。立ち絵がレリックの見出しや候補名にかからないよう、練習画面の左側に出す時だけ位置と倍率を調整した。
- 開始マスではアンカー、賢者のレンズ、古びたコインの順に並べる。両端は比較用。押すとつかさが案内し、中央だけを選択・決定できる。開始地点の接続先のうち中央寄りの1マスだけを強敵にして移動を許可する。戦闘後の現在地も同じマス。
- 受け取りは30ゴールド、ヘルスポーション、カード報酬（4枚から1枚）、サモンカードの順。次の行を金枠で示す。途中で閉じても現在地から再開できる。サモンカードは抽選結果を見てから「入手する」「見送る」を選べる。見送った場合も同じ結果を再表示でき、練習を終えられる。サモンカードの情報を取得できない場合は通常カード取得後に終了可能。
- 変更箇所は `screens/tutorial/TutorialGuide.tsx`、`TutorialBattleScreen.tsx` と同CSS、`CharacterPickScreen.tsx`、`ActStartRelicScreen.tsx`、`RewardPopup.tsx`。通常ランとルームで使う画面への追加条件はチュートリアル指定時だけ有効。戦闘台本、AUTO、対象選択、待機、演出、Core、Server、抽選内容・確定順序は変更していない。

## 個別PNG

**実機キャプチャではない。** この環境ではブラウザーを起動できなかったため、実装の台詞、既存の立ち絵・アイコン・背景、画面定義を使って静止画を再構成した。配置、装飾、マップの分岐、HP等の数値は例示で、ブラウザーの描画や動作は未確認。各画像は2560×1440。

- [01-tsukasa-relic.png](2026-12-15-tutorial-guide/01-tsukasa-relic.png)　レリックの説明
- [02-relic-selection.png](2026-12-15-tutorial-guide/02-relic-selection.png)　賢者のレンズ選択中
- [03-elite-route.png](2026-12-15-tutorial-guide/03-elite-route.png)　強敵へ進むルート
- [04-tsukasa-rewards.png](2026-12-15-tutorial-guide/04-tsukasa-rewards.png)　戦闘報酬の説明
- [05-gold.png](2026-12-15-tutorial-guide/05-gold.png)　ゴールド
- [06-potion.png](2026-12-15-tutorial-guide/06-potion.png)　ヘルスポーション
- [07-card-reward.png](2026-12-15-tutorial-guide/07-card-reward.png)　カード報酬
- [08-summon-card.png](2026-12-15-tutorial-guide/08-summon-card.png)　サモンカード

## 確認と素材

- TypeScript 6.0.2 のコンパイラAPIでクライアント本体177ファイルを型検査し、診断0件。既存Viteから変更した6ファイルを取得し、すべてHTTP 200。PNGの寸法、CRC、画像データの展開を確認。テスト、シミュレーションは行っていない。5114と5173のサーバーの起動・停止なし。
- 配布用の素材と依存関係の追加なし。未参照の旧注目枠CSSを削除した。対象6ファイルのLF換算合計は76,686から75,827バイト。配布ビルドの実測はしていない。PNGはドキュメント専用。
- つかさはプロジェクト既存の `art/source/standing_hd/tsukasa_smile.png` と `art/source/portraits_hd/tutorial_tsukasa.png`、背景・アイコン・ノードは `src/Client/public/assets/` の `backgrounds/map`、`icons`、`ui/common`、サモンカードの印は `components/SummonCardIcon.tsx` の自作素材を再利用。既存プロジェクト内の自作・生成素材の利用条件を継承する。配置の描画コードは今回自作。既存フォント DotGothic16 と Silkscreen は SIL Open Font License 1.1（各 `@fontsource` パッケージ内の LICENSE）。外部素材の新規取得なし。
- 本体の `.git` は読み取り専用のため、別管理のGitリポジトリで1コミットにまとめ、`tmp/tutorial-guide-20261215.bundle` に保存する。取り込みはリーダーが行う。pushなし。取り込み後はこの1コミットのrevertで前回仕様に戻せる。
