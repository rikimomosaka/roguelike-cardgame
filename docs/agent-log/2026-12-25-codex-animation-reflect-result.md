# 新キャラ9人の戦闘アニメーション反映結果（2026-12-25）

[指示書](2026-12-25-codex-animation-reflect.md)に沿って、`tmp/cpu`（基点 `ba3311c0`）の未コミットのアニメーション差分を `tmp/cti`（`master`、`74448a74`）に取り込み、スマホ配信 **4173 を更新した**。9人の11動作とリテイク3人分を反映した。配信ファイルと再生順は検証済み。実ブラウザーでの目視は未実施。

## 実画面での確認手順

1. スマホでいつもの `http://<このPCのTailscaleの番地>:4173/` を再読み込みする。新しい画面の「設定」→「動きと文字」→「画面の動き」で「標準」を選ぶ。開きっぱなしの画面は再読み込みまで前のプログラムを使う。
2. セーブに触れずに見るには、表紙かメニューで30秒操作せずに待つ。紹介画面で主人公が順に登場する。開始順は毎回同じとは限らない。セレスは待機から詠唱と防御に移り、待機に戻る。画面に触れると紹介が終わる。
3. 戦闘で見るには、進行中の旅がない試遊用アカウントで「新しい旅」→「軽業傭兵シルヴィ」→「ゲームを開始する」。出発地点でレリックを選んで「これを持っていく」を押し、次の戦闘マスへ進む。キャラクター選択では全身の立ち絵が出るので、ドット絵の確認は戦闘で行う。
4. 待機中の呼吸とまばたき、口のない顔を確認する。「防御の基本」で盾を構え、「攻撃の基本」を予約して READY を押すと、攻撃を繰り出して待機に戻る。戦技「半歩の間合い」では小盾を残して引く。バルドで試す場合は、敵の攻撃を受けたときに両足を踏みしめて膝を曲げる姿を見る。

4173 のキャラクター一覧 API で、対象のうちシルヴィ・バルド・ユノ・テオ・アルル・リリスの6人が選択可能と確認した。ミレイユとリラは準備中。セレスは紹介に登場し、能力・デッキ・選択枠は未実装。公開設定は維持した。

全員の比較には[9人×11動作の一覧](../../art/source/_prototypes/2026-12-25-animation-parity/lineup.png)、[等速再生のAPNG](../../art/source/_prototypes/2026-12-25-animation-parity/motion.png)、[リテイク前後](../../art/source/_prototypes/2026-12-25-animation-retake/comparison.png)を参照。これらは制作時の素材確認用画像で、実画面の録画・スクリーンショットは含まない。

## 統合内容

- [戦闘原本](../../art/source/actors/heroes/)と[配布画像](../../src/Client/public/assets/actors/heroes/)、[再生表](../../src/Client/src/presentation/generated/actor-assets.json)を更新。待機・閉眼・攻撃3種・防御・詠唱・戦技・奥義・被弾・ダウンを収録した。ミレイユは髪を下ろした修正版、シルヴィは全コマ口なし、リラは左右の瞳の反射とまぶたの高さを調整した版、バルドは被弾のリテイク版を採用した。
- セレスも `battle.json` から生成し、UI v2 と従来画面で本人のシートを参照できるようにした。統合時に UI v2 の紹介画面に残っていたセレス用の旧仮画像指定を外し、読込失敗時も本人の `stand.png` にそろえた。
- [旧配布画像50点](../../art/source/_archive/battle-before-20261225/)は置換前に本体と照合した。カード再合成では退避した旧コマを使う。試作原画、修正・リテイク前の原本も保存した。[素材仕様・再生成手順](../current-art-asset-spec.md#31-採用済み戦闘シート2026-12-25)、[表示規格](../current-visual-art-spec.md)、[キャラ一覧](../current-characters-and-class-cards.md)、[UI v2 仕様](../current-ui-v2-spec.md)を更新した。
- 戦闘CPU 3バッチとのファイル競合はなく、アニメーションの取り込み漏れはない。CPUは依頼の対象から分けて `tmp/cpu` に残した。本体側の立ち絵・地図のペンに関する変更を保持した。Core・Server・ローカル調整・セーブは変更していない。ステージ、コミット、push は行っていない。

## 検証と配信

| 項目 | 結果 |
|---|---|
| 素材 | 9人に `node tools/art-pipeline/build-assets.mjs actors/heroes --only <id>` を実行し、配布18画像と再生表が統合元と一致。再生表は9人の寸法・動作以外に差分なし。閉眼の中央1コマを保持するため、原本1人127コマに対して再生順は125コマ。ビルドしたシートを再生順に読み戻し、計1,125コマと立ち姿9枚が原本とRGBA一致。バルドは被弾8コマで足元の8行が待機先頭と一致。先行4人を含む13人×11動作のコマ数・異なる絵の下限・接地も検査した。 |
| Client | `tsc -b`、変更したE2Eの単独型検査、変更したTS・TSXのESLint、`git diff --check` が成功。通常の `npm run build` は型検査後のVite設定読込で `spawn EPERM`。相対import 2件に拡張子を補った一時設定で `vite build --configLoader native` が成功。500 kB超のチャンク警告あり。 |
| Vitest | `--configLoader native --pool threads` で UI v2・表示・戦闘など1,759件合格。うち [Sprite](../../src/Client/src/v2/battle/Sprite.test.tsx) で9人全員の11動作の画像とコマ送りを検査。`skinBundles` の内部ビルドが同じ権限エラーで2件未実行となったため、内部ビルドも native にした一時コピーで4件全て合格。別途、従来画面の戦闘・キャラ選択など41ファイル469件合格（重複あり）。jsdom の Canvas 未実装メッセージあり。一時設定とテストコピーは削除済み。 |
| .NET | `dotnet build --artifacts-path tmp/reflect/dotnet` 成功、警告・エラー0。Core の CharacterFoundationJsonTests・CharacterTrialTests・GuardianTrialTests が41件、Server の CharacterTrialApiTests・GuardianTrialApiTests が5件合格。 |
| 4173 | [配信手順](../current-sharing.md)に従い `tmp/reflect/dist` にビルド。差分のJS 4本・PNG 18枚を先に、最後に `index.html` をコピーした。旧ファイルは保持。ビルド全922ファイルが配信先と一致し、HTTPでもトップ・JS 4本・CSS 2本・PNG 18枚の計25件が200かつ内容一致。新しい入口は `index-Bz7UH_ql.js`。旧入口も取得可能。5114・5173・4173 は作業前と同じプロセスで稼働。 |

## 未確認と制約

`src/Client` で `npx playwright test content-assets character-trial guardian-trial combat-turn 'ui-v2\.e2e' ui-v2-touch` を実行したが、**spawn EPERM** で起動前に停止した。`--list` で6ファイル22件を確認。5115・5174 の待受は残っていない。

Playwright・通常ビルド・画面分離テスト・配信用画像の置換について、権限を変更する承認要求は `approval request failed` で成立しなかった。配信は旧画像を退避して通常コピーで完了した。ブラウザー接続機能も利用できず、Chrome の操作は許可されなかった。実機・ブラウザーでのコマ送り、頭上表示や他の演出との重なり、倍速・控えめ時の見え方は未確認。全件テストと対戦シミュレーションは実施していない。
