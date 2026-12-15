# カインの札演出撤廃と戦技「業招き」瘴気案　2026年12月15日

[指示書](2026-12-15-codex-cain-miasma-instruction.md) ／ [等速比較GIF](2026-12-15-cain-miasma/comparison.gif) ／ [戦技の透過シート](2026-12-15-cain-miasma/tactical.png) ／ [カード一覧PNG](2026-12-15-cain-miasma/cards.png)

日本時間13時05分49秒ごろ開始。引き渡しまで約13分。**オーナー確認用の試作。正式採用版とゲームの配布物は変更していない。**

## カード20点の精査

初期デッキ7種（基本攻防の本人差分を含む）、固有6、カイン由来の共有6、レジェンダリー1。現行固定絵133点を通覧し、本人が描かれた絵に対象外のものがないか確認した。カイン20点は配布版・原本・過去の試作・制作指示と照合した。業招きで加わる「断絶」`curse_severance` も確認し、切れた鎖のみで本人や札がないため20点の外に置いた。

- 現行で札を確認できたのは**冥府送りと終焉の断頭台**。共有の**贄斬り**は縮小画像だけでは紙片を識別しにくいが、[元の生成指示](../../tools/art-pipeline/gen-striker-pool-art.mjs)に燃える札が明記されていたため今回新たに描き直した。鎖の切断点と赤い斬光を中央に置き、割れ目から紫の瘴気を立ち上げた。共有枠のため本人は出していない。
- [前回の精査](2026-12-15-codex-card-adopt-decisions-worklog.md)でカイン本人の絵10点は修正済み。上記の冥府送り・終焉の断頭台の2点、旧試作でのみ札のあった7点、予防対応1点を含む。原画とドット絵のハッシュを照合し、札の操作を思わせる描写が残っていないことを確認。再生成せず前回案をそのまま掲載した。
- 以上で一覧は11点。残り9点に該当描写なし。「攻撃の基本」「防御の基本」は `__striker_cain` の絵だけをカイン用として扱い、他キャラの差分に適用しない。次回も札、護符、金属札、カード状の発光、札を引き寄せる演出を使わない。

| PNG順 | カード名 | ID | 枠 | 札の有無 | 判断と対応 |
|---|---|---|---|---|---|
| 1 | [贄斬り](../../art/source/_prototypes/2026-12-15-cain-miasma/pixel/striker_cain_ext_offering_slash.png) | `striker_cain_ext_offering_slash` | 共有 | 現行の原指示にあり・今回新規 | 祭壇の下に散る小片は縮小後には不鮮明。原指示が燃える札なので、丸い祭壇の鎖を断ち、紫の瘴気が漏れる構図に一新。共有枠のため人物なし。 |
| 2 | [刈り払い](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_basic_reaping_sweep.png) | `striker_basic_reaping_sweep` | 初期 | 旧試作で予防対応 | 月前の飛片は布にも見えるが、旧指示が羊皮紙。麦穂と赤い弧に変更。 |
| 3 | [罪科の刃](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_basic_blade_of_guilt.png) | `striker_basic_blade_of_guilt` | 初期 | 旧試作のみ | 手の黒札を掌から刃に移る呪火に変更。 |
| 4 | [怨嗟の帳](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_basic_grudge_veil.png) | `striker_basic_grudge_veil` | 初期 | 旧試作のみ | 掌の黒札を両腕と外套を巡る紫の霊炎に変更。 |
| 5 | [死出の構え](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_basic_deathly_stance.png) | `striker_basic_deathly_stance` | 初期 | 旧試作のみ | 金札・紙片を円陣と丸い鬼火に変更。現行の青い灯は水辺の鬼火。 |
| 6 | [断罪](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_cain_condemnation.png) | `striker_cain_condemnation` | 固有 | 旧試作のみ | 鐘前の長方形の黒い紙を除去し、割れた鐘と二重の軌跡に変更。現行は飛石。 |
| 7 | [呪詛の護り](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_cain_curse_ward.png) | `striker_cain_curse_ward` | 固有 | 旧試作のみ | 短冊状の黒札を掌からの結界と波紋に変更。 |
| 8 | [怨念の鎖](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_cain_grudge_chains.png) | `striker_cain_grudge_chains` | 固有 | 旧試作のみ | 鎖の黒札2枚を両拳に灯る赤い炎に変更。 |
| 9 | [連座](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_cain_joint_guilt.png) | `striker_cain_joint_guilt` | 固有 | 旧試作のみ | 中央で裂ける黒札を交差する斬光と火花に変更。 |
| 10 | [冥府送り](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_cain_netherworld.png) | `striker_cain_netherworld` | 固有 | 現行と旧試作 | 門に吸われる札を黒い霧と戻る3つの魂に変更。 |
| 11 | [終焉の断頭台](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_cain_legend_final_guillotine.png) | `striker_cain_legend_final_guillotine` | 伝説 | 現行と旧試作 | 燃える札を日食の下で鎖を断つ落光に変更。全面絵。 |
| — | 断頭 | `striker_basic_beheading` | 初期 | 現行・試作ともなし | 石畳で鎌を振り下ろす。札なし。 |
| — | 血刃 | `striker_cain_ext_blood_edge` | 共有 | 現行になし | 刃と赤い軌跡、黒い羽根。 |
| — | 葬送 | `striker_cain_ext_funeral_march` | 共有 | 現行になし | 墓地に並ぶ灯火と赤い軌跡。 |
| — | 墓標 | `striker_cain_ext_gravestone` | 共有 | 現行になし | 月下の墓石と鎌。 |
| — | 業の盾 | `striker_cain_ext_karma_guard` | 共有 | 現行になし | 門に張った鉄鎖と枷。 |
| — | 咎人の祈り | `striker_cain_ext_sinners_prayer` | 共有 | 現行になし | 光の差す祭壇の仮面。 |
| — | 首狩り | `striker_cain_headhunt` | 固有 | 現行・試作ともなし | 月夜の鎌と弧状の斬光。 |
| — | 攻撃の基本 | `universal_basic_attack` | 初期 | 現行・試作ともなし | カイン用差分。鎌の一振り。 |
| — | 防御の基本 | `universal_basic_defense` | 初期 | 現行・試作ともなし | カイン用差分。柄や両腕と鎖で身を守る。 |

[初期デッキの現行制作指示](../../tools/art-pipeline/card-art-prompts.mjs) ／ [レジェンダリーの現行制作指示](../../tools/art-pipeline/gen-legendary-art.mjs) ／ [全20点の参照ファイルとハッシュ](../../art/source/_prototypes/2026-12-15-cain-miasma/production.json)

[カード確認用PNG](2026-12-15-cain-miasma/cards.png)は1,112×8,124px。枠・種別プレート・所属装飾・コスト・名前・初期効果文を重ねた**静的再構成**。ゲーム画面での確認はしていない。名称、種別、レアリティ、コスト、管理番号は有効版の定義と照合。文字組み、光沢、各種バッジなどはゲーム内で差が出る可能性がある。通常10点は106×80px、終焉の断頭台は全面112×157px、いずれも不透明64色。原寸と拡大2,503,728画素、枠付きの不透明部分3,115,560画素を照合。欠落文字なし。

## 「業招き」の比較方法

[現行v1](../../art/source/actors/heroes/striker_cain/battle.json)の `tactical`、0始まり7行目だけが対象。左は札のある現行、右は瘴気案。全身を同じ背景・接地線・2倍表示で比較する。**1回16コマ×50msで現行と同じ800ms、時間変更なし。** GIFは先に待機300ms、その後に戦技800ms、最後に待機900ms。前後を合わせてv1の待機1周期となり、2.00秒で無限ループする。ゲーム側のカットイン、画面移動、音、速度設定は含めていない。

| 戦技内の時間 | コマ（1始まり） | 内容 |
|---|---|---|
| 0〜150ms | 1〜3 | 待機から鎌を立て、右側に細い瘴気が現れる。 |
| 150〜350ms | 4〜7 | 掌を差し出して持ち上げ、上下の煙が掌に渦を巻く。 |
| 350〜500ms | 8〜10 | 指を握り、紫の核を手に収めて胸へ引き寄せる。 |
| 500〜650ms | 11〜13 | 現行の効果開始時刻で胸に到達。手前と背後の煙が外套と胴を包む。 |
| 650〜800ms | 14〜16 | 煙を収め、鎌と足を待機に戻す。 |

[スプライトシート](2026-12-15-cain-miasma/tactical.png)は透過512×512px。左上から4列×4行、1コマ128×128px。全コマとも足元は0始まり123行目。先頭と末尾は待機の先頭と同一。新規の全身姿勢は鎌を含めて上端33行目を基本とし、待機は34行目。瘴気の上端は最も高いとき26行目。顔の貼り込み、反転、人物のコード作画なし。ポーズごとに外套や鎌の細部には小差がある。

保存後にGIFを復号し、23画像、無限ループ、最短50ms、戦技16コマすべての切替時刻と左右の人物・演出および共通背景を照合した。連続する同じ待機画像は表示時間を合算。シートとも一致。現行の8列配布画像と16列原本の125コマも照合し、試算用の差し替え後は**戦技以外の109コマがすべて一致**。アイドル、静止、攻撃3種、防御、スキル、奥義、被弾、ダウンは不変。実機・ゲーム内再生は未確認。

## 生成と配布容量

[出所・利用条件・加工方法と移植時の配置](../../art/source/_prototypes/2026-12-15-cain-miasma/rights.md) ／ [個別指示と加工値](../../art/source/_prototypes/2026-12-15-cain-miasma/production.json)

OpenAI組み込み画像生成で全身9姿勢、瘴気9種、贄斬りの専用原画を制作。v1の移行姿勢と新規姿勢を同じ方法でドット化し、生成した煙を縮小・減色して手前と背後に合成した。表示用PNGには演出を含めてあり、生成サービスやブラウザーへの実行時依存はない。

| 対象 | 現行 B | 試算 B | 差分 B |
|---|---:|---:|---:|
| カインの配布用 battle.png | 145,670 | 162,395 | +16,725 |
| 配布用 stand.png | 2,799 | 2,799 | 0 |
| 贄斬り | 5,185 | 5,147 | −38 |
| **今回の新作だけを適用した場合** | | | **+16,687** |

[既存の配布用画像生成処理](../../tools/art-pipeline/build-assets.mjs)の重複除去をメモリ上で適用。現行の battle.png は配布ファイルとバイト単位で一致した。試算版も1,024×1,408pxで透過以外81色。コマ参照番号が変わるがメタデータの文字数は同じ。PNG圧縮はfflateで、他の圧縮方法ではバイト数が変わり得る。前回案を含む一覧11点もすべて採用した場合、絵の現行比は+8,395 B、戦技を含めると+25,120 B。今回の**実際の配布増加は0 B**。確認用3ファイルの合計は1,033,676 Bで配布外。

## 保存

本体の `.git` は読み取り専用。前回の `f17cde28fe5ef07e5645eae625e84d9ebad98007` を親とし、今回の追加分だけを `tmp/cain-miasma-20261215.bundle` に保存。ブランチ `cain-miasma-20261215`。pushなし。既存素材、コード、仕様、定義に変更なし。テスト・シミュレーション・開発サーバー起動は行っていない。
