# カードプール別イラスト試作の出所と利用条件

2026年12月15日。The Karmic Summoner の確認用試作。ゲームへの組み込みと公開は保留。

## 提出物

- [original/](original/) に選定した生成原本30点をそのまま保存した。すべて 1,448×1,086px のPNG。
- [pixel/](pixel/) は同名の106×80px・不透明64色のPNG。枠や文字は含まない。カードIDで参照できる。今回の新作にはレジェンダリーはない。
- [production.json](production.json) に生成原本・加工後の寸法、容量、SHA-256、絵の狙い、縮小条件、確認シートと掲載順、前回試作の参照先を収録した。区分は新規18点、現行絵の差し替え候補6点、比較案6点。
- [prompts.json](prompts.json) に採用候補30点それぞれの入力画像の順と生成指示全文を保存した。[inventory.json](inventory.json) に全233定義の判定を記録した。
- [確認シート](../../../../docs/agent-log/2026-12-15-card-pool-audit/)には、新作のほか「攻めの呼吸」の前回試作を1点だけ再掲した。再掲分の由来と利用条件は[前回の記録](../2026-12-15-character-card-art/rights.md)に従う。つかさの差分は[初期デッキの記録](../2026-12-15-starter-card-art/rights.md)に従う。

## 生成元

OpenAIの組み込み画像生成を使用。入力画像はプロジェクト内の参照素材のみで、パスとSHA-256は制作台帳の references にある。

| 人物 | 外見の基準 | 体形・配色の参照 |
|---|---|---|
| セラ | `art/source/standing_hd/default.png` | [正式採用v3](../../../../docs/agent-log/2026-12-15-codex-animation-adopt-worklog.md)に対応する `default/stand.png` |
| ミレイユ | `art-work/mireille/concept_02.png` の下ろした長い金髪・白い花・青いリボンを優先 | `guardian_mireille/stand.png` |
| ユノ | `art/source/standing_hd/tactician_yuno.png` | `tactician_yuno/stand.png` |
| リラ | `art/source/standing_hd/enhancer_lyra.png` | `enhancer_lyra/stand.png` |

右列の起点は `src/Client/public/assets/actors/heroes/`。各人の絵は立ち絵・ドットを外見の参考にして、技、背景、光、ポーズを個別に生成した。シオン・セラ由来の共有2点とクラス汎用8点は、人物や衣装が紛れ込まないよう文字指示のみで生成。戦闘コマの転用、画像反転、部品を組み合わせる作画、外部の素材集は使っていない。

## 加工と表示

[前回試作の縮小処理](../2026-12-15-character-card-art/pixelize.mjs)を基に、画面端の縮小率を調整した面積平均、細い色やハイライトの補正、近傍とのコントラスト調整、最大5色を優先する減色を行った。スクリプトの neutral は人物を参照しない絵の配色。生成画像を構成する絵の手描き処理はない。

[pixelize.mjs](pixelize.mjs) は既存の `tools/art-pipeline/png.mjs` と `lib/pixel.mjs` に依存する制作補助。冒頭のコマンドで `tmp/card-pool-audit/rebuilt/pixel/` に出力できる。制作時はV8上で処理し、PNGの圧縮・展開にはfflate（MIT）を使用した。異なる圧縮器ではPNGのバイト列が変わる場合がある。

確認用の静的再構成にだけ、プロジェクトのカード枠、マスク、紋章、台座、宝石、カード名と未強化の効果文、同梱フォント DotGothic16・Silkscreen を使用。フォントは SIL Open Font License 1.1。本文は `src/Client/node_modules/@fontsource/{dotgothic16,silkscreen}/LICENSE`。フォントファイルや外部コードの同梱はない。

## 権利と移植

既存キャラクター、立ち絵、ドット、文面、フレーム、旧原本等の権利と従来の利用条件を維持する。新規生成物は参照したデザインの権利と生成時に適用されるOpenAIサービス契約に従う。独自の再配布ライセンスは設定していない。VRChatワールドでの公開や画像単体の再配布について、個別の許諾は未確認。単体PNGとJSONの対応付けはエンジンから独立しており、ゲーム実行時に生成サービス、V8、ブラウザーや追加ライブラリは必要ない。
