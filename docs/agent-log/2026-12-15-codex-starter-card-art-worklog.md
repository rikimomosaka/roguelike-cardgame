# シオン・カイン・つかさの初期デッキ用イラスト試作　2026年12月15日

[制作指示](2026-12-15-codex-starter-card-art-instruction.md) に基づくオーナー確認用の試作。3人で36枚、キャラごとに同名の重複をまとめて22点。カードIDは全体で18種。「攻撃の基本」「防御の基本」は3人それぞれ別の絵。ゲームへの採用は保留。

## 初期デッキと確認画像

`src/Core/Data/Characters/<hero>.json` の deck を先頭から読んで初出順に集約した。カード名、コスト、種別、レアリティは `src/Core/Data/Cards/<id>.json` の activeVersion と保存済みカタログ `tmp/treward-cards.json` を照合した。確認用PNGでは同じ行の左に初期状態のカード、右に単体絵の5倍と原寸を配置した。**静的再構成**であり、実画面での表示確認は未実施。

### 転相拳士シオン v1　7種・10枚

[確認用PNG](2026-12-15-starter-card-art/shion-starter-deck.png)　`striker_shion`

| カード | 枚数 | 画面設計と効果の見せ方 |
|---|---:|---|
| [寸勁](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/striker_basic_inch_strike.png) | 1 | 稽古場の斜光の中で、横顔に寄せた青い拳の先だけを金色に光らせた。小さな打点から円が広がり、短い間合いを示す。 |
| [攻撃の基本](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/universal_basic_attack__striker_shion.png) | 2 | 晴れた石庭を背に、赤い拳を画面左手前に大きく出す。白い風の線を引いて、まっすぐな一撃を見せる。 |
| [防御の基本](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/universal_basic_defense__striker_shion.png) | 2 | 石造りの回廊で前腕を交差。正面からの胸像で、衝撃を受け止める青い弧と交点の白い光を際立たせる。 |
| [静の型](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/striker_basic_calm_form.png) | 1 | 月夜の湖で目を閉じ、片手を立てる。横に広がる波紋と両手の間で静止した一滴に視線を集める。 |
| [動の型](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/striker_basic_motion_form.png) | 1 | 夕焼けの屋根を駆ける全身を斜め下から捉えた。引いた赤い拳、伸ばした青い手、炎と帯で加速を示す。 |
| [崩拳](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/striker_basic_crushing_fist.png) | 2 | 岩場を見下ろし、体重を落として地に拳を打つ。橙色の亀裂と飛び石で衝撃を広げる。 |
| [双掌打](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/striker_basic_twin_palm.png) | 1 | 夜の山を背に両掌を手前に突き出す。赤と青の二つの発光点を左右に並べ、終撃の二連打を示す。 |

### 断絶鎌魔カイン v1　7種・10枚

[確認用PNG](2026-12-15-starter-card-art/cain-starter-deck.png)　`striker_cain`

| カード | 枚数 | 画面設計と効果の見せ方 |
|---|---:|---|
| [断頭](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/striker_basic_beheading.png) | 1 | 日食の逆光を背に飛び下りる仮面をあおりで強調。裂ける鎖と縦の閃光を鎌の一点で交差させ、終撃を印象づける。 |
| [攻撃の基本](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/universal_basic_attack__striker_cain.png) | 2 | 松明が照らす石門から身を乗り出す半身像。手前の刃に赤い弧を一本走らせて単体への一振りを示す。 |
| [防御の基本](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/universal_basic_defense__striker_cain.png) | 2 | 雨に煙る鉄門の前で両腕を交差。鎖と枷を手前に張り、冷たい火花で防ぐ硬さを出す。 |
| [刈り払い](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/striker_basic_reaping_sweep.png) | 1 | 満月の麦畑で大きく踏み込み、全身をひねる。朱の楕円と風に舞う黒片で広い攻撃範囲と「断絶」を示す。 |
| [罪科の刃](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/striker_basic_blade_of_guilt.png) | 2 | 赤い礼拝堂で仮面と差し出した黒札に寄った。燃え落ちる札の火と刃の赤熱を重ね、代償を示す。 |
| [怨嗟の帳](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/striker_basic_grudge_veil.png) | 1 | 月下の廃墟で片手に黒い札を浮かべる。体を引いた姿勢を紫の帳で包み、防御と手札に来る「断絶」を同時に見せる。 |
| [死出の構え](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/striker_basic_deathly_stance.png) | 1 | 青緑の霧が流れる石壇をやや上から捉えた。鎌を立てて膝を落とし、金の札を一枚引く手に光を当てる。 |

### 歌言つかさ v7　8種・16枚

[確認用PNG](2026-12-15-starter-card-art/tsukasa-starter-deck.png)　`tutorial_tsukasa`

| カード | 枚数 | 画面設計と効果の見せ方 |
|---|---:|---|
| [小突き](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/universal_common_jab__tutorial_tsukasa.png) | 2 | 宵の屋台を背にウインク。遠近を強めた指先が小さな星に触れ、細い輪が広がる一瞬を描いた。 |
| [攻撃の基本](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/universal_basic_attack__tutorial_tsukasa.png) | 3 | 夕陽の差す天幕の下で拳を斜めに振り上げ、金星を飛ばす。桃色の尾を引かせて勢いを出す。 |
| [重い一撃](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/universal_common_heavy_strike__tutorial_tsukasa.png) | 2 | 夕空の舞台で膝をたたんで跳び、両手を組む。大きな琥珀の星と横に走る衝撃波を全身と並べ、重さを示す。 |
| [防御の基本](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/universal_basic_defense__tutorial_tsukasa.png) | 4 | 深緑のガラス窓を背に胸元で青緑のハートを包む。正面から見せ、手から広がる柔らかな光のドームを描く。 |
| [牽制](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/universal_rare_deterrence__tutorial_tsukasa.png) | 1 | 紫の舞台幕に斜めの照明。口元に指を立てた顔に寄り、小さくなる水色の音波と暗い音符で萎縮を示す。 |
| [突破口](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/universal_epic_breakthrough__tutorial_tsukasa.png) | 1 | 夜明け前の空を背に歌い、掌を突き出す。金の音符と閃光が紫の結晶を両側に割り、守りに隙を作る。 |
| [身構え](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/universal_common_brace__tutorial_tsukasa.png) | 2 | 木漏れ日の庭で足を開き、腰を低くして両拳を頬のそばへ。全身と両足を囲む金の輪で安定を見せる。 |
| [即応](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/universal_common_immediate_response__tutorial_tsukasa.png) | 1 | 夜の舞台の交差照明の下で耳に手を当て、反対の掌で光を受ける。斜めの寄りと短い音の波形で反応の速さを出す。 |

## 制作と保存

- [原本](../../art/source/_prototypes/2026-12-15-starter-card-art/original/) と [単体PNG](../../art/source/_prototypes/2026-12-15-starter-card-art/pixel/) を分離。原本は各1,448×1,086px。立ち絵と [採用版](2026-12-15-codex-animation-adopt-worklog.md) の stand.png を外見の基準にして、OpenAIの組み込み画像生成で背景・人物・光を一枚ずつ新規に生成した。反転、戦闘のコマの流用、コードでの人物の部品描画は行っていない。
- シオンは画面左の髪と瞳が赤、右が青。腕の交差を考慮し、本人の右手が赤、左手が青になるよう「寸勁」と「防御の基本」を調整。カインは象牙色の仮面と橙色の目を軸に、「断頭」と「刈り払い」を描き直した。
- つかさはv7の約3.4頭身を基準に、明るい肌、短く丸い髪、結び目を覆う大きなリボン、画面右のピンを維持した。全身では跳躍や膝を曲げる姿勢を含み、頭身は作画時の目安。「攻撃の基本」「重い一撃」「防御の基本」「牽制」「突破口」「身構え」は拳の動き、星やハート、口元、結晶、足元の読み取りやすさを見て再生成した。
- [生成指示と修正指示](../../art/source/_prototypes/2026-12-15-starter-card-art/prompts.json)、[制作情報](../../art/source/_prototypes/2026-12-15-starter-card-art/production.json)、[出所・ライセンス](../../art/source/_prototypes/2026-12-15-starter-card-art/rights.md) を原本と別に保存した。制作情報に元デッキの順序、カードIDと画像の対応、現行ファイル、SHA-256、容量、縮小設定を収録。ゲームエンジンに依存しないPNGとJSONで保持し、画像単体の再配布とVRChatでの公開に関する個別許諾は未確認。
- [ドット化処理](../../art/source/_prototypes/2026-12-15-starter-card-art/pixelize.mjs) はセラの方式を引き継いだ。窓に合わせて縮小位置と外周の標本幅を調整し、面積平均、赤青・橙・ピンクの占有率に応じた補正、反射光の保持、四近傍の鮮鋭化、64色への減色を実施。各人物で最大5色を固定し、使われなかった色の枠は他の代表色に回した。
- リポジトリ直下から `node art/source/_prototypes/2026-12-15-starter-card-art/pixelize.mjs` で `tmp/starter-card-art/rebuilt/` に再出力できる設計。今回はNodeの起動が失敗したためV8で加工本体と既存のPNG入出力・減色を実行し、圧縮・展開にはfflateを使用。Node起動での再生成は未確認で、圧縮後のバイト数が変わる可能性がある。

## カード表示と確認範囲

- `CharacterPickScreen.tsx`、`CardArtOwner.tsx`、`DeckListModal.tsx`、`Card.tsx`、`CardDesc.tsx` と対応CSSの初期表示を参照。既存の額縁、攻撃とスキルのマスク・プレート、コスト台座、四隅、16%の紋章、宝石、銅・銀・金の縁を使用。シオン・カインは基本2種を含め朱赤のストライカー枠。つかさは基本2種もユニバーサル枠。初期状態のため強化・刻印バッジは非表示。能力値を渡さないデッキ一覧の「(自身のA)」「(自身のD)」を使用した。
- 文字はクライアント同梱の DotGothic16 と Silkscreen。ブラウザーの字間、輪郭、角丸、陰影には差が生じ得る。ChromeとEdgeは起動直後に終了し、Playwrightはこの環境の承認設定により利用できなかった。実機・ブラウザーでの表示確認は未実施。開発サーバーは起動していない。テスト・シミュレーションも実行していない。
- 22点は原本同士・ドット絵同士でそれぞれ異なるSHA-256。保存後のPNGを読み直し、単体絵がすべて106×80px・不透明・64色であることを確認。3点の静的画像を目視し、原寸と5倍部分の全4,850,560画素を単体PNGと照合した。既存原本22枚、配布画像22枚、参照6枚はセラ試作のコミットと同一。ゲームコード、数値、文言、CPU、サーバー処理は変更していない。

## 配布容量

単位はバイト。PNG自体の実測値。今回は試作のみで `src/Client/public` は4,769,633 Bのまま、配布増は **0 B**。

| 主人公 | 差し替え対象の現行画像 | 差し替え用 | 新しい専用絵 | 試作の合計 | 採用時の増加見込み |
|---|---:|---:|---:|---:|---:|
| シオン | 22,465 | 31,438 | 0 | 31,438 | +8,973 |
| カイン | 20,875 | 32,813 | 0 | 32,813 | +11,938 |
| つかさ | 7,028 | 9,424 | 25,089 | 34,513 | +27,485 |
| 合計 | 50,368 | 73,675 | 25,089 | 98,764 | **+48,396** |

現行の参照先22枚は合計80,416 B。このうち「小突き」「重い一撃」「牽制」「突破口」「身構え」「即応」の共通絵30,048 Bは残す。採用する場合、ほかの16枚を置換して、つかさ用6枚を `<cardId>__tutorial_tsukasa.png` として追加し、専用画像の参照先に登録する想定。上の見積もりはPNGのみで、登録データやビルド・転送圧縮の差は含まない。配布対象外の原画22枚は45,412,154 B、確認用PNG3枚は1,245,207 B。

## 引き渡し

2026年12月15日11時04分15秒（日本時間）に着手。制作と照合、記録、引き渡しで約19分。通常の `.git` は読み取り専用のため、作業用Gitでセラ試作 `2d2ab2f6` の上に今回のファイルだけを積み、`tmp/starter-card-art-20261215.bundle` で引き渡す。未取り込みの場合は `tmp/sera-card-art-20261215.bundle` が先に必要。pushなし。
