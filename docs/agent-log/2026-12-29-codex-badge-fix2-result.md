# バッジ再修正3種の報告（2026-12-29、badge-fix v2）

[選択シート](../../art/source/2026-12-29-character-badges-fix/selection-sheet-fix2.png) ／ [生成原画](../../art/source/2026-12-29-character-badges-fix/sheet-02.png) ／ [6候補](../../art/source/2026-12-29-character-badges-fix/candidates-fix2-40.png) ／ [採用3点](../../art/source/2026-12-29-character-badges-fix/badges-fix2-40.png) ／ [プロンプト全文・切り出し範囲](../../art/source/2026-12-29-character-badges-fix/prompts-fix2.json)

**受け渡しは `tmp/badge-fix-20261229.bundle`。前回3コミットに今回3コミットを積んだ。** 前回版 `679afd38` と比べ、セラ・シルヴィ・アルルだけが変更対象。ユノ09B・テオ10Bと他10種は描画まで一致。統合、push、4173更新は親担当。位相オーラ側、本線の作業ファイル、公開版、開発サーバーの操作なし。

## 指摘への対応と選定

候補番号は今回の `sheet-02.png` 内で付け直した。前回版は [前回シート](../../art/source/2026-12-29-character-badges-fix/selection-sheet-fix.png) に残した。

| 対象 | 採用と修正点 | 見送った案 |
|---|---|---|
| 03 残光剣士セラ `default / flame` | **03A**。右上へ向かう実体の銀の刀と左上へ向かう青い残光の刀を交差。どちらも細い片刃の輪郭、小さな鍔、短い柄でそろえ、残光の弧を交差部に通した。 | 03B は平行にずらした刀。37角で青い軌跡と二振りの間が詰まり、一振りに見えやすい。 |
| 07 軽業傭兵シルヴィ `guardian_sylvie / gale` | **07A**。羽根を左上に寄せ、盾を正面から見た円形にした。外周と鋲は銀、青緑の盾面に右へ開く銀の月。羽根を除く盾は **36×36 px**。底が尖るミレイユと区別できる。 | 07B は立ち絵に近い銀地に青緑の月。37角で銀の縁と中央の鋲が地に溶け込みやすい。07A は数字の外側に明るい月の弧が残る。 |
| 11 錬成術師アルル `tactician_arle / flask` | **11B**。本体 **26×36 px** の縦の丸底フラスコ。首の中と液面、胴の泡で調合を表した。攪拌棒、柄状の突起、斜めに差し込む線、雪の結晶・放射模様はない。 | 11A は首が空で、液面近くの泡が数字に隠れやすい。11B は2桁でも首に泡が残る。 |

- 盾は `src/Client/public/assets/v2/standing/guardian_sylvie.webp` の三日月、周縁の鋲、中央の丸い鋲を参照。前回採用の月と地の配色を残した。
- `vessel` は全種従来どおり。アルルの水しぶき条件 `src/Client/src/v2/battle/stageEffects.ts` の `layers && motion === 'full' && theme().kit.vessel === 'flask'` と `splashSign` に変更なし。

### セラの刀と残光色の根拠

- `src/Client/public/assets/standing_hd/default.webp` の右手の刀は銀の細い刃に緋の筋、先で片側が細くなる切っ先、小さな金茶の楕円の鍔、暗い柄に赤の菱巻き。`src/Client/public/assets/actors/heroes/default/battle.png` の待機と斬撃、`src/Client/public/assets/cards/art-full/striker_sera_legend_crimson_heaven.png` の抜き身と軌跡も目視した。40角ではごく緩い反りと細い刃、暖色の小さな鍔、緋の柄巻きを残す。青い方は同じ形を寒色の明暗で表す。元素材の切り貼りなし。
- `src/Client/src/v2/ui/heroThemes.ts` の通常テーマは `gem=scarlet`（`#FFF1E6 / #FFA98C / #F2452F / #9C1730`）、`ink #FF4632`。通常の戦闘絵には赤い筋がある。残光の分身の斬撃は `v2/battle/stageEffects.ts` の `cloneStrike` が `azure` と細い `silver` を重ねる。分身の縁も `v2/styles/battle.css` の `.kv-clone` で左右 `#7CC4FF`、下 `#2F6FE0`、上 `#C9ECFF`。消える粒は `v2/battle/EchoClone.tsx` の `LIGHT = [143, 208, 255]`（`#8FD0FF`）。
- **暫定判断**　刀の残光には分身の斬撃そのものの色を採用。緋と銀・金属の従来の役割だけでは青い斬撃を出せないため、`v2/ui/badges.ts` の `drawBadge` で `flame` かつ通常の主色のときだけ描画色を変更した。影響は通常エナジーとパックの紋（帯37角・中央84角）。全体テーマ、エナジー配線、演出、他のバッジは維持。使い切りは共通の暗いパレットを同じ役割表に適用する。

| 03 通常の役割 | 実際に描画した色（明 → 暗） |
|---|---|
| 残光の刀と尾 `wlcd` | `#F1F7FF / #A8CBFF / #3F7CF7 / #1C3AA6`（`v2/fx/plot.ts` の `TONE.azure` と一致） |
| 実体の銀刃 `WLCD` | `#FFFFFF / #E3EAFF / #A9B7E6 / #5F6DAF`（`second`、`TONE.silver` と一致） |
| 刃の緋の筋・鍔・柄の暖色 `hnm` | `#FFA98C / #F2452F / #9C1730`（通常の緋の明部・主色・暗部） |
| 輪郭 `o` | `#070A1C` |

## 生成と選択シート

組み込み OpenAI ImageGen を **1回、50.819秒**（呼び出し実測）。透過PNG 1536×1024、上段A・下段B、各段左から03・07・11の1シート。個別の再生成なし。アルファが120を超える連結領域から候補を分離し、縮小・役割ごとの減色後に40角で修整した。37角で飛ぶ行と列を考慮して柄と交差部をつなぎ、盾を等比で拡大して羽根を寄せ、泡と液面を整理。使い切り用の別原画は作っていない。

選択シートは648×1492 px。前回採用80角、候補各80角、採用拡大160角と実寸80・40・37角、1桁・2桁・残り0、パック帯、全15種の37角シルエットを掲載。前回は変更前の `drawBadge` から採取。採用は `drawBadge` と `drawKit` の `energy-low`、数字は `digitSheet('white')` の3倍、帯は `paintPackBack` と `paintPackFront`。規定値の「/3」と帯の文字は見本用の組版。実機のスクリーンショットではない。シートを目視し、刀と青い残光、三日月と丸い盾、瓶の首・丸底・泡、いずれの数字も確認した。

## 画素照合

**比較元は前回5種修正後の `679afd38b31a2e2926326ed9bceb1b839d20a4f2`。** 起点 `691b7de6` との比較には前回のユノ・テオも含まれる。着手時に独立管理領域で前回版と追跡ファイルの差分がないこと、`badgePixels.ts` の Git blob が `dacfb029862ce325bd66dd3c57a65ca66b91201a` と一致することを確認。改行をLFにそろえた前回の役割表と、色の変更前の描画結果を退避し、今回の表と描画結果を全座標で比較した。今回の表の blob は `4bebdf7c104c4e9e351c5804cc5c5904a41ace44`。

| 対象 | 役割文字差 | 通常40差 | 残り0の40差 | 37差 | 80差 | 84差 | パック前面差 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 03 セラ | 907 | 948 | 880 | 786 | 3792 | 4216 | 796 |
| 07 シルヴィ | 903 | 903 | 855 | 770 | 3612 | 3998 | 782 |
| 11 アルル | 842 | 842 | 839 | 703 | 3368 | 3741 | 738 |
| 09 ユノ09B | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 10 テオ10B | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| 他10種合計 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

- 他10種は01味方汎用、02敵汎用、04シオン、05カイン、06ミレイユ、08バルド、12リラ、13セレス、14リリス、15つかさ。対象外12種は役割文字19,200個すべてと全サイズのRGBAが一致。パックの地は全員一致し、前面の差は対象3人の37角の紋と右下2ドットの影の範囲内。37・40・80・84角それぞれで15通りのシルエット。
- 全6候補のPNGと採用3種のPNGを役割表からの描画と照合。選択シートの前回80角、各候補80角、採用160・80・40・37角も全画素が一致した。検証用の作業ファイルはこのツリー内の `tmp/badgework/v2/` に置き、bundle 対象外とした。

| 採用 | 40角の色数 | 40角の余白（左・上・右・下） | 塗り40角 | 塗り37角 | 塗り84角 |
|---|---:|---|---:|---:|---:|
| 03A | 12 | 1・2・1・2 | 49.56% | 48.72% | 50.16% |
| 07A | 10 | 1・2・1・2 | 69.38% | 68.22% | 69.97% |
| 11B | 9 | 2・2・2・2 | 42.75% | 43.32% | 42.94% |

塗りは輪郭込みの不透明座標数。透明度は0か255、上下左右で透明に接する画素はすべて `#070A1C`、中央の数字の下に透けなし。寸法は40角の左上を (0, 0) とし両端を含めた。

1. セラの4近傍での連結成分は輪郭込み・輪郭除外のどちらも各サイズ **1個**。輪郭を外すと37角482画素、40角567画素、80角2,268画素、84角2,543画素。
2. シルヴィは左上の羽根を含む区画（x < 12 かつ y < 15）を除外して測定。盾の端は x=3〜38、y=2〜37。中央の行と列でも **36×36**。羽根込みの幅38は盾の幅に算入していない。
3. アルルは外の泡4個を除く最大の4近傍連結成分608画素を測定。瓶は x=7〜32、y=2〜37 の **26×36**。首の内外に攪拌棒なし。

## テスト

`src/Client` の大文字ドライブのパスで実行。Node 26.15.0、Vitest 4.1.4。既存の依存を使用。

```powershell
npx.cmd vitest run src/v2/ui/heroKit.test.ts src/v2/fx/paint.test.ts src/v2/battle/Controls.test.tsx src/v2/run/packDesign.test.ts --configLoader native --pool threads
npx.cmd tsc -b
npx.cmd eslint src/v2/ui/badgePixels.ts src/v2/ui/badges.ts src/v2/ui/heroKit.test.ts src/v2/fx/paint.test.ts
```

- 初回125件成功、1件失敗。パックの検査値で該当3人の前面だけ差が出た。上記の範囲確認後に3行を更新。最終 **4ファイル126件すべて成功**（3.48秒）。jsdom の `HTMLCanvasElement.getContext()` 未実装の警告あり。画素は描画関数から直接検査した。
- `tsc -b`、変更4ファイルの ESLint、独立Git管理領域の `git diff --check` は終了0。Git の次回チェックアウト時の改行変換予告あり。
- 指示書に従い E2E、長時間計測、全件テスト、サーバー起動、実機確認は未実施。開発・公開ポートの操作なし。

## 今回の変更ファイル（10点）

- `art/source/2026-12-29-character-badges-fix/` に `sheet-02.png`、`prompts-fix2.json`、`candidates-fix2-40.png`、`badges-fix2-40.png`、`selection-sheet-fix2.png` を新規追加。前回素材はそのまま。
- `src/Client/src/v2/ui/badgePixels.ts` の3種と原画・意匠コメント。
- `src/Client/src/v2/ui/badges.ts` のセラ通常時のバッジ色。変更理由と色は上記。
- `src/Client/src/v2/ui/heroKit.test.ts` に残光色と縦横比の検査を追加。`energy-alt` の検査には変更なし。
- `src/Client/src/v2/fx/paint.test.ts` の前面検査値3行。
- `docs/agent-log/2026-12-29-codex-badge-fix2-result.md`（本書）。前回と今回の指示書は元の未追跡状態を維持。

## コミットと親への受け渡し

作業ツリーは `C:\Users\Metaverse\projects\roguelike-cardgame\tmp\badge-fix-20261229`。通常の worktree で前回 bundle の検査・オブジェクト読み込み後、前回先端をインデックスへ反映する `git read-tree` が `index.lock` の作成時に Permission denied。権限付き再試行も自動承認で `Rejected("approval request failed")`。追加理由の表示なし。通常のブランチ先端は起点のまま、作業ファイルには前回分を含む差分が残る。以後は指示書どおり既存の `tmp/badgework/commit-store` で `badge-fix-20261229` に追加した。

| 順 | コミット | 内容 |
|---|---|---|
| 起点 | `691b7de6f2761301aef85b0bf34297d8e9d153d2` | bundle の前提 |
| 前回1 | `a71fbed294f45fdc248bc9a279da06078a1730e0` | 5種の原画と比較 |
| 前回2 | `a69ca61ba35f65ad3d54a5af4df30fa505ad448b` | 5種の実装・検査 |
| 前回3 | `679afd38b31a2e2926326ed9bceb1b839d20a4f2` | 前回報告。今回の画素比較元 |
| 今回1 | `d3cdf280e7533ad10784fcc089bbee47dec7d385` | 再修正の生成原画・候補・選択シート等5点 |
| 今回2 | `6c7a76ebcd201e4e52b17d3c714364f18e08cba4` | 画素・セラの色・検査4点 |
| 今回3 | bundle の `refs/heads/badge-fix-20261229` 先端 | この報告書 |

報告コミット自身のハッシュはコミット後に確定する。bundle 内の報告書では次の `list-heads` で照合し、作業ツリーの報告書には検証後の先端値を追記する。

親は起点を含む統合用 master で、作業ブランチと区別できる別名を使って取得する。前回分も含むので前回の bundle を重ねて取り込む必要はない。

```powershell
$bundle = 'C:\Users\Metaverse\projects\roguelike-cardgame\tmp\badge-fix-20261229\tmp\badge-fix-20261229.bundle'
git bundle verify $bundle
git bundle list-heads $bundle
git fetch $bundle refs/heads/badge-fix-20261229:refs/heads/badge-fix-20261229-v2-import
git log --oneline 691b7de6..badge-fix-20261229-v2-import
git diff --stat 679afd38..badge-fix-20261229-v2-import
git merge --no-ff badge-fix-20261229-v2-import
```

- 位相オーラと競合し得るのは主に `v2/ui/heroKit.test.ts`。セラの連結・色、盾と瓶の縦横比、オーラ側の転相・使い切り検査を両立させる。オーラ側もバッジ描画やパックに触れた場合のみ `ui/badges.ts` と `fx/paint.test.ts` の前面値を照合する。別ツリーを参照していないため競合は予測。こちらは `pixelKit.ts`、`heroThemes.ts`、Controls、BattleView、CSS を変更していない。
- 統合後は親側で上記対象テストとリポジトリ直下の `.\tools\e2e-core.cmd` を実施。再修正の実装だけを戻す場合は `6c7a76eb` の revert で前回5種の状態に戻せる。

## マスターの実画面確認項目

1. PCと横向きスマホで、1桁・2桁・残り0と揺れの最中も、セラの二振りの切っ先と柄が判別でき、青が実際の残光の分身・斬撃と合うか。
2. 本人・混合パックの37角と立ち絵が出る前の84角で、三日月と円い盾がミレイユの盾と区別できるか。アルルの瓶の首と丸底、泡が読めるか。
3. アルルの水しぶきが通常どおり出るか。位相オーラとの統合後、シオンの位相切替・解除・残り0でオーラと本体色が意図どおりか。
