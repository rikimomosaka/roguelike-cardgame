# 比較6件の採用決定と、絵の中の札の精査　2026年12月15日

[指示書](2026-12-15-codex-card-adopt-decisions-instruction.md) ／ [前回の比較PNG](2026-12-15-card-compare6.png) ／ [採用一覧](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/adoption.json) ／ [精査台帳](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/inventory.json)

日本時間12時47分ごろ着手。所要約17分。**採用決定は比較6件のみ。今回描き直した20点は試作で、ゲームへの組み込みは行っていない。** 従来の試作、配布中の画像、旧原本は保存した。

## スマートフォン用の確認画像

- [カ　カイン10点](2026-12-15-card-adopt-decisions/cain.png)　1,112×7,428px。初期4、固有5、レジェンダリー1。
- [技　セラ・シオン・ユノ・敵・クラス汎用各2点](2026-12-15-card-adopt-decisions/skills.png)　1,112×7,232px。末尾の「奔流の構え」は不採用の比較案に対する修正。

各段の左にカード、右に単体の拡大と原寸を配置した。通常は5倍、全面用は4倍で、全面用の原寸のみ左下に置いた。**現行枠に合わせた初期状態の静的再構成であり、ゲーム実画面は未確認。** 既存の種別マスク・プレート・所属装飾・宝石・コスト台座を使い、顔や効果と枠の位置を確認した。実画面では文字幅、改行、光沢、マスク境界、動的なバッジなどが異なる可能性がある。「終焉の断頭台」は初稿で鎌が上端に重なり、仮面の下に鎌を移して再生成した。全面絵を使い、中央に仮面と鎖の切断光を収めた。

## オーナー決定と採用一覧

[前回の比較記録](2026-12-15-codex-card-compare6-worklog.md)と同じ順序。採用先の単体PNGにリンクした。現行・比較案の計12ファイルを比較コミットのツリーとバイト単位で照合。全ハッシュは[採用一覧](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/adoption.json)に記録した。

| 名前 | 管理番号 | 採用 | 参照する単体絵 | SHA-256先頭12桁 | 現行比 B |
|---|---|---|---|---|---:|
| 百裂打ち | S2KEA01 | **比較案** | [striker_epic_hundred_blows.png](../../art/source/_prototypes/2026-12-15-card-pool-audit/pixel/striker_epic_hundred_blows.png) | `3ef397bf037f` | -1,086 |
| 燕返し | S1KRA01 | **現行維持** | [striker_sera_ext_swallow_return.png](../../src/Client/public/assets/cards/art/striker_sera_ext_swallow_return.png) | `91f850ea0e3e` | 0 |
| 静の太刀 | SXWCA03 | **比較案** | [striker_phase_calm_blade.png](../../art/source/_prototypes/2026-12-15-card-pool-audit/pixel/striker_phase_calm_blade.png) | `b71983931c9f` | -527 |
| 奔流の構え | SXWCS05 | **現行維持** | [striker_phase_motion_form.png](../../src/Client/public/assets/cards/art/striker_phase_motion_form.png) | `ce703c7722fe` | 0 |
| 鎮めの一喝 | SXWCS06 | **現行維持** | [striker_phase_quelling_shout.png](../../src/Client/public/assets/cards/art/striker_phase_quelling_shout.png) | `6bc0860dc14b` | 0 |
| 刃風 | SXWRA03 | **比較案** | [striker_sera_ext_blade_gale.png](../../art/source/_prototypes/2026-12-15-card-pool-audit/pixel/striker_sera_ext_blade_gale.png) | `17d924ae7e7d` | +248 |

**燕返し、奔流の構え、鎮めの一喝は現行を維持し、前回試作・比較案・今回の試作のいずれでも置き換えない。** 「奔流の構え」は不採用の比較案にだけ札があり、その版も精査対象のため描き直した。採用する現行の赤い激流に札はない。今回のファイルを同名で一括上書きしない。

## 精査範囲と数え方

| 提出版 | 精査 | 該当 | 予防 | 非該当 |
|---|---:|---:|---:|---:|
| セラ初期デッキ | 7 | 0 | 0 | 7 |
| シオン・カイン・つかさ初期デッキ | 22 | 3 | 1 | 18 |
| キャラクター再生成（固定33、持ち主・召喚先65） | 98 | 10 | 1 | 87 |
| プール精査（修正・新規24、比較案6） | 30 | 5 | 0 | 25 |
| **計** | **157** | **18** | **2** | **137** |

過去4回の提出台帳を起点に、生成原画とドット絵を対にして全点を目視で調べ、両ファイルのSHA-256を台帳と照合した。構図の指示文も確認し、小さい紙片や光は原画を拡大して再判定した。157点は142 ID、絵違いを識別するキー154種。「百裂打ち」「燕返し」「研ぎ澄まし」は同じキーの異なる試作を両方調べた。比較用シートに再掲した同じ画像は一度だけ数えた。

札や紙・金属・光でできた札状の物体が見える18点を該当とした。**追加で「刈り払い」「怨嗟」の2点を予防的に描き直し、計20点。** 「反復計画」の地図と丸い駒、「残光の舞」の双錐形の立体結晶は非該当。初期デッキを含む既存配布絵全体の再監査は今回の範囲外。

| PNG内の位置 | 新しい単体絵 | 区分 | 判定 | 以前の描写 | 新しい構図 |
|---|---|---|---|---|---|
| カ1 | [刈り払い](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_basic_reaping_sweep.png) | 初期 | 予防 | 月の手前を飛ぶ黒い小片。縁の裂けた布にも見えるが、原指示が呪いの羊皮紙。 | 満月の麦畑を横になぎ、穂が赤い弧に沿ってしなる。 |
| カ2 | [罪科の刃](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_basic_blade_of_guilt.png) | 初期 | 該当 | 手に持った黒い札の縁が赤く燃える。 | 刃に触れた掌から紅い火が燃え移る。 |
| カ3 | [怨嗟の帳](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_basic_grudge_veil.png) | 初期 | 該当 | 上げた掌の上に紫の縁の黒札。 | 両腕を広げ、紫の怨霊を外套のようにまとって身を護る。 |
| カ4 | [死出の構え](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_basic_deathly_stance.png) | 初期 | 該当 | 右手に光る札、周囲に複数の黒い紙片。 | 円形の床に片膝をつき、暗い霧の中から金色の鬼火を拾う。 |
| カ5 | [断罪](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_cain_condemnation.png) | 固有 | 該当 | 砕けた鐘の手前を飛ぶ黒い長方形の紙。 | 鐘楼を見下ろす視点で、割れた鐘と二重の軌跡を響かせる。 |
| カ6 | [呪詛の護り](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_cain_curse_ward.png) | 固有 | 該当 | 紫の障壁に燃えかけの黒い短冊。 | 膝をつき、掌から半球状の紫の結界を張る。 |
| カ7 | [怨念の鎖](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_cain_grudge_chains.png) | 固有 | 該当 | 鎖から下がる赤縁の黒札が2枚。 | 両拳で鎖を張り、左右の鎖に赤い炎を一つずつ灯す。 |
| カ8 | [連座](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_cain_joint_guilt.png) | 固有 | 該当 | 交差する斬光で黒い札が真っ二つになる。 | 斜めに踏み込み、二度の赤い斬光を胸の前で交差させる。 |
| カ9 | [冥府送り](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_cain_netherworld.png) | 固有 | 該当 | 冥府の門の前に金色の札3枚と黒い紙片。 | 冥府の渦へ黒い霧を送り、三つの青緑の魂を呼び戻す。 |
| カ10 | [終焉の断頭台](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_cain_legend_final_guillotine.png) | レジェンダリー | 該当 | スペードのある燃える黒札が掌や空に浮く。 | 日食を背に鎌を振り下ろし、縦に走る閃光で太い鎖を断つ。 |
| 技1 | [攻めの呼吸](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_common_offensive_breath.png) | 固有 | 該当 | 吐息に沿って光る金色の四角い札。 | 高台で胸に手を当て、吐息が刀身の赤い光につながる。 |
| 技2 | [型写し](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_epic_form_copy.png) | 固有 | 該当 | 交差した刃の両脇に紫の札2枚。 | 抜いた刀の軌道を紫の光の刃が追い、交点に星が瞬く。 |
| 技3 | [転息](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_shion_breath_shift.png) | 固有 | 該当 | 赤青の気が交わる中心に金縁の長方形。 | 赤と青の気が掌の間で入れ替わり、金色の渦を結ぶ。 |
| 技4 | [静動一如](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_shion_still_motion.png) | 固有 | 該当 | 青い手甲の横に尾を引く白い短冊状の光。 | 月下で座し、静かな水面から赤と青の炎が同時に立ち上る。 |
| 技5 | [夜明けの策](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/tactician_rare_dawn_scheme.png) | 固有 | 該当 | 指で扇状に広げた金色の札2枚。 | 朝焼けを背に、指先から二筋の偵察光を峠へ走らせる。 |
| 技6 | [計略回収](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/tactician_epic_recover_scheme.png) | 固有 | 該当 | 光の糸が縁付きの長方形を引き寄せる。 | 緑の糸で消えかけた光球を引き寄せ、もう一方の腕で結界を張る。 |
| 技7 | [臨戦態勢](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/enemy_common_prepare.png) | 敵の代替案 | 該当 | 両耳の上に葉の印の金札が2枚。 | 森の朝、踏み込む狼の両肩に金色の風が巻く。 |
| 技8 | [怨嗟](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/enemy_six_ghost_grudge.png) | 敵の代替案 | 予防 | 開いた本と周囲のばらけた古紙。本のページだが、光る小片が浮き、床の紙も縮小すると札に見え得る。 | 古い図書塔の井戸から、紫の怨嗟とともに六つの霊があふれ出す。 |
| 技9 | [研ぎ澄まし](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_phase_honing.png) | クラス汎用 | 該当 | 金枠と菱の印のある金属札2枚が砥石に触れる。 | 鍛冶場の回転砥石に二本の剣先が触れ、二筋の火花が飛ぶ。 |
| 技10 | [奔流の構え](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixel/striker_phase_motion_form.png) | クラス汎用 | 該当 | 波の内側に金縁の札1枚。比較案だけにあり、現行の赤い激流にはない。 | 水門を越える琥珀色の波と大きく巻き上がる白い飛沫。比較案のみ。 |

「臨戦態勢」はダイア・ウルフ、「怨嗟」はシックスゴーストを想定した別案。敵の自動表示や他の使用者の絵は変更していない。

## 今後の生成ルール

**カードイラストの世界にはカードを登場させない。** 紙札、金属札、護符、無地の短冊、枠付きの長方形の光、背景に漂う札や燃え残りも含めて避ける。枚数や手札の移動を描きたい場合は、技の軌跡、光球、波紋、炎、風などで表現する。生成指示に禁止条件を入れ、原画、縮小後、枠付きで順に確認する。

初期・固有枠は本人を描く。共有は本人の姿を出さず技のイメージ、武器・衣装の一部まで。クラス汎用では特定キャラの印や固有色の取り合わせを避ける。全員とも左右反転で流用しない。ミレイユは `art-work/mireille/concept_02.png` の髪型。つかさは左右非対称の髪飾り、色白、約3.4頭身、リボンに大半が隠れる髪型を守る。

つかさの「小突き」「重い一撃」「牽制」「突破口」「身構え」「即応」はつかさ使用時だけ専用試作を使う前提。他のランでは元の汎用絵を維持する。「攻撃の基本」「防御の基本」の絵と枠の差分は従来どおり別管理。今回つかさ、ミレイユ、共有枠の再制作はない。

## 制作・確認・容量

[出所・利用条件](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/rights.md) ／ [生成指示](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/prompts.json) ／ [制作台帳](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/production.json) ／ [ドット化](../../art/source/_prototypes/2026-12-15-card-adopt-decisions/pixelize.mjs)

OpenAIの画像生成に立ち絵と採用済みドットを外見の参考として与え、技ごとにポーズ・背景・エフェクトを新規設計した。戦闘コマの転用なし。面積平均、局所コントラスト補正、減色を行い、不透明64色の通常19点と全面1点を作成。原画20点は生成出力と一致し、各絵に札が残っていないことを確認した。単体絵に枠や文字を焼き込んでいない。

カード名、管理番号、レアリティ、種別、コストを定義の有効版と照合した。未強化の効果文は既存出力 `tmp/treward-cards.json` と [CardDesc.tsx](../../src/Client/src/components/CardDesc.tsx) の用語を使用。保存したシートと単体PNGを読み戻し、原寸と拡大4,488,048画素、枠付きの不透明部分5,664,261画素を照合した。欠落文字なし。

| 内容 | バイト数 |
|---|---:|
| **今回の配布差分** | **0 B** |
| 保存した生成原画20点 | 42,997,495 B |
| ドット絵20点（不採用の比較案を含む） | 102,402 B |
| 確認用PNG 2枚 | 1,229,343 B |
| 6件の決定を適用した場合の現行比 | −1,365 B |
| 今回の未決定19点を採用した場合の現行比 | +31,862 B |
| 上記6件と19点を両方適用した場合の現行比 | +30,497 B |

PNGファイル本体の合計。19点の試作は96,567 B。対応する旧試作92,838 Bに対して+3,729 B。配布中の固定絵15点64,705 Bを差し替え、未収録のユノ2点を追加すると+20,872 B。さらに敵の別案2点を新設すると+10,990 B。現行維持の「奔流の構え」の試作5,835 Bはすべての適用試算から除いた。

## 引き渡し

本体の `.git` は読み取り専用。前回の比較コミット `7b9f2b586878d4440525ff5517107f0268f7bfe1` を親として、新規試作、確認画像、記録だけを `tmp/card-adopt-decisions-20261215.bundle` に収録。ブランチ `card-adopt-decisions-20261215`。pushなし。ゲームのコード、定義、既存素材の変更なし。テスト、シミュレーション、開発サーバー起動は行っていない。
