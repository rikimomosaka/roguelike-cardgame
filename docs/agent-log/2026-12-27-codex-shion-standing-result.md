# 転相拳士シオンの立ち絵描き直し（2026-12-27）

[依頼書](2026-12-27-codex-shion-standing-instruction.md) ／ [進捗](2026-12-27-codex-shion-standing-progress.md) ／ [採用原画](../../art/source/v2/actors/striker_shion.png) ／ [生成指示と再生成手順](../../art/source/_prototypes/2026-12-27-shion-standing/README.md) ／ [旧版と復元手順](../../art/source/_archive/2026-12-27-shion-standing/README.md)

内蔵 imagegen で全身を **1回生成し、候補01を採用**。腰を落とし、画面左の赤い拳を引いて右の青い掌を出す構え、左右の髪色・瞳の色、白い上衣、帯と脚絆を保った。旧版より脚を左右に開き、両方の靴底を接地線にそろえた。頭の大きさはセラと背をそろえると **129.6% → 102.5%**。型・lint・関連 Vitest 275件合格。**実ブラウザーでの確認と、リーダー管理の三段階パッチの本体統合後の確認は未了**。

| 比較シート | 確認内容 |
|---|---|
| [01 旧版・新版・セラ](../../art/source/_prototypes/2026-12-27-shion-standing/01-shion-comparison.png) | セラと同じ背で、頭の大きさ・構え・両足を比較 |
| [02 仲間との並びと顔](../../art/source/_prototypes/2026-12-27-shion-standing/02-shion-party-icons.png) | 本体の倍率でセラ・シオン・ミレイユ・リラ・カイン。選択と図鑑の76px枠、チームの36・52px枠を2倍で掲載 |

比較は配布 WebP を復号した静止画。01 の番号は旧版00、採用01、セラ02。生成原画1041×1510は切り取らずそのまま保管し、生成ファイルと SHA-256 の一致を確認した。顔の貼り込みや部位の移動はしていない。

## 計測と反映

600×870 の左上を原点とする。頭頂は跳ね毛を除く髪の上端、頭の高さは頭頂から顎、背は頭頂から共通接地線 y=862 まで。両靴底は左右それぞれ不透明度128以上の最下行。

| 項目 | 旧版 | 採用01 |
|---|---:|---:|
| 跳ね毛の先 crown | 135 | 108 |
| 頭頂・顎 head | 165・418 | 141・348 |
| 頭の高さ | 253px | 207px |
| 背 | 697px | 721px |
| 頭身 | 2.75 | 3.48 |
| 目の中心 eyes | (299, 357) | (312, 297) |
| 靴底 y 左・右 | 788・863 | 862・862 |
| 影の中心・足幅 foot / stance | 294・400 | 294・516 |
| 選択と図鑑の iconShift | −0.15 | −0.10 |

- 本体の通常画像は 600×870、76,558 バイト。大写しは 900×1305、122,682 バイト。両方とも復号後の全画素のαが変換前と一致。大写しの接地行は左右1293、跳ね毛の先は162。通常版は左右 x=8〜592 に収まり、帯も切れていない。
- 表紙・メニュー・選択・待合・図鑑・持ち物は共通の立ち絵を使用。戦技・奥義・カードパックは同じ原画から作った大写しと実測値を使う。選択・図鑑は頭の高さ50.81%、目の高さ48.19%。小アイコンでは頭61px、目の中心は枠中央から右0.5px・上0.5pxを維持した。
- 従来UIではシオンの目が絵の中で60px上がったため、会話と奥義共通の持ち上げを84pxから24pxに変更。従来UIの静的な顔絵・ドット版、戦闘用128pxの絵と `battle/heads.ts`、カードの絵は独立した素材で今回の差し替え対象外。通常のシオンの会話・奥義は `standing_hd` を使う。

## 暫定判断と三段階案の受け渡し

基点は本体 `tmp/cti` の master `2f84400d7da3b18595e92c12f0796243e7c755fb` と着手時の未コミット分。戦闘モーションDの完了報告を確認して着手した。10時52分時点の本体は頭3対背1の方式。依頼書どおり方式を変えず、式の値1.04989に合わせてシオンだけ **1.05** を登録した。表示上の背は757.05pxでセラの98.2%。選択アイコンは頭の中心が枠の中央に近づくよう横補正を決定。頭身の回帰テストにはセラと同じ背で頭の高さ±5%を暫定採用した。

別ツリー `tmp/standing-20261227` は読み取りのみ。本体内の一時コピーに下の登録行を反映し、第1段階でセラと同じ背771px、倍率 **771 / 721 = 1.0693481276**、両アイコンの配置が本体と一致することを確認した。本体へのパッチ適用はリーダーの統合順に従う。統合時は次の3点に注意する。

1. 三段階版の `STANDING_TIER.striker_shion = 1` と倍率の自動計算を採用する。手動の1.05は持ち込まない。旧絵の計測値と「描き直す予定」のコメントを残さず、`STANDS` に次の1行を保つ。
   ```ts
   striker_shion: own('standing_hd', 'striker_shion', 108, [312, 297], [141, 348], 294, 516, -0.10),
   ```
2. `StandingHero.test.tsx` と `standing.test.ts` の倍率に関する箇所は三段階版を使う。今回の独立した `shionStanding.test.mjs` は残す。現行仕様書のシオンの計測値も保つ。
3. 統合後に `npx vitest run shionStanding standing.test StandingHero SeatFace HeroIcon Cutins` を再実行し、次の実画面確認を行う。

## 確認結果

| 確認 | 結果 |
|---|---|
| 正本再生成・退避 | 正本の別出力と SHA-256 一致。旧正本・通常 WebP・大写し WebP は退避時に3点とも元ファイルと一致 |
| `npx tsc -b --pretty false`、`npm run lint` | ともに終了コード0 |
| 関連 Vitest | 17ファイル275件合格。jsdom で Canvas の getContext 未実装の警告あり。描画そのものは比較シートで別途確認 |
| `npx playwright test character-layout.e2e.ts ui-v2-together.e2e.ts` | `--list` で2ファイル3件。実行は `spawn EPERM` で開始できず0件。自動承認処理が権限付き再試行を拒否（`approval request failed`、詳細理由なし）。代替ブラウザーの接続先は利用不可、Chrome の画面操作も未許可 |
| 大写し生成 | `v2-standing.mjs striker_shion` の Chrome 起動も同じ制限で失敗し、権限申請も同じ理由で拒否。共通の `renderPosed` で1.5倍に直接描画し、FFmpeg の libwebp 品質88で変換。通常版は品質90 |
| 範囲 | 変更対象の `git diff --check` 合格。ゲームロジック変更なし。全件・.NET・本番ビルド・再配信は実施せず |

Vitest の実行場所は `src/Client`。

```powershell
npx.cmd vitest run --configLoader native --pool=threads --maxWorkers=4 src/v2/ui/standing.test.ts src/v2/ui/StandingHero.test.tsx src/v2/ui/HeroIcon.test.tsx src/v2/ui/SeatFace.test.tsx src/v2/ui/PartyStrip.test.tsx src/v2/battle/Cutins.test.tsx src/v2/run/packDesign.test.ts src/v2/screens/SelectScreen.test.tsx src/v2/screens/LobbyScreen.test.tsx src/v2/screens/codex src/presentation/hdAssets.test.ts src/presentation/adoptedArt.test.ts src/presentation/playableCharacterVisuals.test.ts src/dialogue/Dialogue.test.tsx src/screens/BattleScreen.skill.test.tsx src/v2/ui/shionStanding.test.mjs
```

5114・5173・4173は停止・再起動していない。最後に3ポートとも待受を確認。5114のPIDは観測中に変化した。5115・5174にテストの待受なし。ステージ、コミット、push、他ツリーへの書き込みなし。

## マスターの実画面確認項目

- 選択・図鑑・待合でセラと並べ、頭の大きさ、構えの低さ、両靴底と影の位置、左右の帯と窓の重なりを見る。特にスマホ幅で確認する。
- 選択と図鑑の顔、チーム列、地図のピン、待合の小アイコンで両目の高さと左右の余白を見る。
- 戦技「転身」の帯に両目が入り、奥義「両極拳」とカードパックで顔が文字に隠れないこと、旧UIの会話と奥義で目の高さが保たれることを見る。

## 今回の変更ファイル

- `art/source/v2/actors/striker_shion.png`
- `art/source/standing_hd/striker_shion.png`
- `src/Client/public/assets/standing_hd/striker_shion.webp`
- `src/Client/public/assets/v2/closeup/striker_shion.webp`
- `tools/art-pipeline/lib/standing-pose.mjs`
- `tools/art-pipeline/standing-hd.mjs`
- `tools/art-pipeline/v2-standing.mjs`
- `src/Client/src/dialogue/stage.ts`
- `src/Client/src/v2/ui/standing.ts`
- `src/Client/src/v2/ui/standing.test.ts`
- `src/Client/src/v2/ui/StandingHero.test.tsx`
- `src/Client/src/v2/ui/shionStanding.test.mjs`
- `docs/current-art-asset-spec.md`
- `docs/current-ui-v2-spec.md`
- `art/source/_archive/2026-12-27-shion-standing/README.md`
- `art/source/_archive/2026-12-27-shion-standing/art/source/standing_hd/striker_shion.png`
- `art/source/_archive/2026-12-27-shion-standing/src/Client/public/assets/standing_hd/striker_shion.webp`
- `art/source/_archive/2026-12-27-shion-standing/src/Client/public/assets/v2/closeup/striker_shion.webp`
- `art/source/_prototypes/2026-12-27-shion-standing/README.md`
- `art/source/_prototypes/2026-12-27-shion-standing/01-shion-comparison.png`
- `art/source/_prototypes/2026-12-27-shion-standing/02-shion-party-icons.png`
- `docs/agent-log/2026-12-27-codex-shion-standing-progress.md`
- `docs/agent-log/2026-12-27-codex-shion-standing-result.md`

作業用の復号画像・計測と比較用スクリプト・三段階案の確認用コピーは Git 管理外の `tmp/shion-check/` に隔離した。上記以外の作業中の差分とローカルデータは受け渡し対象外。
