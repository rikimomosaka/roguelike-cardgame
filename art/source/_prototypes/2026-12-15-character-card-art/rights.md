# キャラクターを描いた既存カード用イラストの出所と利用条件

2026年12月15日。The Karmic Summoner の採用前試作。ゲームに組み込んだ素材はない。

## 参照元と原本

[戦闘アニメーション採用記録](../../../../docs/agent-log/2026-12-15-codex-animation-adopt-worklog.md)と[現行アート仕様 §4.5](../../../../docs/current-art-asset-spec.md)を参照した。制作に使った47ファイルのパス、寸法、SHA-256 は [production.json](production.json) の references に、各絵ごとの参照順と指示文は [prompts.json](prompts.json) に記録した。

- セラは v3（6bc0a2e8）、シオンとカインは v1（d807aa3a）を基準にした。各自の `art/source/standing_hd/<id>.png` と、正式採用した待機姿の `src/Client/public/assets/actors/heroes/<id>/stand.png` を外見の参照に使用した。
- ミレイユは `art-work/mireille/concept_02.png` の下ろした長い金髪、白い花と青いリボンを優先し、ドットの立ち姿を併用。ユノとリラは standing_hd と各自の stand.png。つかさの試作済み差分は変更していない。
- 敵34体とウィスプは同じプロジェクトの `src/Client/public/assets/actors/{enemies,units}/<imageId>/stand.png` を参照。背景や技も含めて新たに生成した。無名の人物6点、燕、森の影はテキスト指示から生成した。
- 旧カード原本は `art/source/cards/art/` と `art/source/cards/art-full/` に保持した。[inventory.json](inventory.json) には現行配布用PNGと旧原本の照合用ハッシュ、カード定義ごとの判定を記録した。過去の試作もそのまま保持した。

## 制作工程

OpenAI の組み込み画像生成で、カードごとに独立した一枚絵を生成した。「防御の基本」のミレイユ版、「終焉の断頭台」「双龍天翔」は各初稿を入力に同じ機能で構図を調整した。prompts.json の initialSha256 と edit が調整元の照合値と追加指示。採用候補となった最終生成PNGを加工前のまま原本として保管した。戦闘コマの切り抜き、画像の左右反転、部品描画による作画、外部素材集の利用はない。

| 保存先 | 内容 |
|---|---|
| `original/` と `pixel/` | 固定絵33点。原画は通常30点が1,448×1,086、全面3点が1,060×1,484。 |
| `owner/original/` と `owner/pixel/` | 持ち主・召喚先の表示に対する別案65点。原画は1,448×1,086。 |
| [pixelize.mjs](pixelize.mjs) | 同一の縮小・減色処理を再現するスクリプト。リポジトリ直下で実行すると `tmp/character-card-art/rebuilt/` 以下だけに出力する。 |

画像の中央と外周で縮小率を調整し、面積平均で縮小した。色の占有率と局所コントラストを使って目や髪などの色を補い、最大5色を優先して不透明64色のインデックスPNGに減色した。窓用は106×80px、全面用は112×157px。production.json の sampling に幅、左端、上端、コントラスト補正強度を記録した。枠や文字は単体絵に含めていない。

プロジェクト内の初期デッキ試作と `tools/art-pipeline/png.mjs`、`lib/pixel.mjs` を使用。制作時はV8で動かし、PNG圧縮・展開に fflate（MIT）を使用した。Node 用の再出力スクリプトでは圧縮方式によりPNGのバイト列が異なる場合がある。静的な確認シートには現行のカード枠、種別、マスク、紋章、コスト台座、宝石、および DotGothic16 と Silkscreen（SIL Open Font License 1.1）を使用した。フォントのライセンス本文は `src/Client/node_modules/@fontsource/{dotgothic16,silkscreen}/LICENSE`。外部ライブラリやフォントファイルを成果物に同梱していない。

## 利用範囲

キャラクター、立ち絵、既存のドット、文面、枠等には従来の権利関係と利用条件が引き続き適用される。生成画像は元デザインの権利と生成時のOpenAIサービス契約に従う。個別のオープンライセンスは設定していない。VRChatでの公開や素材単体の再配布に関する個別の許諾は未確認。

将来の移植には単体PNGと production.json の id、key、actor、full を利用できる。hero は配色処理の指定であり、monster には無名の武人も含まれる。共通行動の絵は id と actor を組にして識別する。実行時に生成サービスやWebブラウザー、新規ライブラリへの依存はない。
