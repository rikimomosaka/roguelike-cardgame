# シオン立ち絵の顔サイズ調整（2026-12-27）

[比較シートを開く](../../art/source/_prototypes/2026-12-27-shion-face-mid/shion-face-mid.png) ／ [採用原画](../../art/source/v2/actors/striker_shion.png) ／ [生成指示・再出力手順](../../art/source/_prototypes/2026-12-27-shion-face-mid/README.md) ／ [調整前の4点と復元手順](../../art/source/_archive/2026-12-27-shion-face-mid/README.md) ／ [進捗](2026-12-27-codex-shion-face-mid-progress.md) ／ [指示書](2026-12-27-codex-shion-face-mid-instruction.md)

**全身を3回生成し、候補03を採用した。** 背は721pxのまま、頭を207pxから235pxに変更。セラと背をそろえた頭の高さは **116.3%**。旧版と調整前の中間値116.05%に近く、指定の112〜118%に収まる。画面左の赤い拳を引き、右の青い掌を出す構えと両足接地を維持した。型・lint・関連Vitest 302件合格。実ブラウザー確認は環境制限で未実施。

## 採用判断と計測

内蔵 imagegen で透過の全身を生成。候補01は約111%、候補02は約120%だったため、この2枚を参照して候補03を生成した。3枚とも1041×1510の原画をそのまま保存し、生成元とのSHA-256一致を確認。左右反転や部位の移動・拡大・貼り込み、原画の切り取りはしていない。比較シートの列番号02が採用候補03に当たる。

| 600×870での値 | 00 旧版 | 01 調整前 | 02 採用版 | 03 セラ |
|---|---:|---:|---:|---:|
| crown | 135 | 108 | 102 | 29 |
| head（頭頂・顎） | 165・418 | 141・348 | 141・376 | 91・307 |
| 頭の高さ | 253px | 207px | 235px | 216px |
| 背 | 697px | 721px | 721px | 771px |
| 頭身 | 2.75 | 3.48 | 3.07 | 3.57 |
| 同じ背での頭のセラ比 | 129.6% | 102.5% | **116.3%** | 100% |
| eyes | (299, 357) | (312, 297) | (322, 316) | (362, 254) |
| foot / stance | 294 / 400 | 294 / 516 | 296 / 517 | 337 / 340 |
| iconShift | −0.15 | −0.10 | −0.10 | 0 |

- 背は跳ね毛を除く頭頂から共通接地線 y=862 まで。セラ比は `(235 / 721) / (216 / 771)`。原画では頭頂を (513, 193) に置き、共通の `renderPosed` で全身を等比縮小した。回転なし。靴の外端 x=38〜554（不透明度128以上）の中心と両端を含む幅を影に使った。
- 両靴底は不透明度128以上の最下行で、通常版が左862・右862、大写しが左1293・右1293。通常版で不透明度が0を超える範囲は x=13〜587、跳ね毛は y=102 から。大写しでは x=20〜880、y=153 から。どちらも帯・髪・靴が収まった。
- 旧UIの会話・奥義は目が19px下がった分、持ち上げを24pxから43pxに変更した。画面上の目の高さは `316 − 43 = 297 − 24 = 357 − 84`。会話仕様書に残っていた初版の84pxも更新した。
- 表紙・メニュー・選択・図鑑・待合・持ち物などは同じ通常版を参照する。戦技・奥義・パックは大写しと共通の計測値を使用する。戦闘用128pxのドット絵と `battle/heads.ts`、独立した顔絵、カード絵は変更していない。

## アイコンと暫定判断

[比較シート](../../art/source/_prototypes/2026-12-27-shion-face-mid/shion-face-mid.png)は配布WebPを復号し、上段で頭頂と接地線をそろえ、下段で実装の `iconBox` と `seatBox` を使って枠を2倍表示した。UIの実画面は未確認。

- 選択・図鑑の内側76px枠では頭の高さ50.81%（38.62px）、両目の中心は上から48.19%（36.62px）、左から55.35%（42.07px）。髪の左右端 x=159〜434 で余白は左約15.3px・右約15.4px、跳ね毛の上は約1.46px。左右差が0.1px未満のため `iconShift = -0.10` を据え置いた。
- 小アイコンは全枠で頭61px、目の中心は枠中央から右0.5px・上0.5px。36px枠で (18.5, 17.5)、52px枠で (26.5, 25.5)。既存仕様どおり頭全体は枠より大きく、髪の一部が枠外に出る。両目は全サイズで収まる。瞳の外端を概ね x=274〜369 として、最小の地図ピン32pxでも左右に約4.0px・3.3px残る。
- 指定の36・52pxに加え、CSSの通常・コンパクト両方を確認した。地図ピン32・44px、待合36・42px、チーム48・52px、隊の札36・44px。小アイコンは横補正を使わない。

## 復元・検証

基点は本体 `tmp/cti` の master `2f84400d7da3b18595e92c12f0796243e7c755fb` と着手時の未コミット分。調整前の原画・正本・通常WebP・大写しWebPは差し替え前に `art/source/_archive/2026-12-27-shion-face-mid/` へ同じパス構成で退避し、4点のSHA-256を照合した。復元時は同梱READMEに従い4点を戻し、シオンの配置・計測行、持ち上げ、頭の比率テストと仕様書を戻す。129.6%版の `2026-12-27-shion-standing/` は変更なし。

| 確認 | 結果 |
|---|---|
| 画像出力 | 正本の別出力とSHA-256一致。前回同様、FFmpegのlibwebpで通常600×870を品質90（84,658バイト）、原画から直接1.5倍描画した大写し900×1305を品質88（137,666バイト）で圧縮。復号後のαが両方とも全画素で圧縮前と一致 |
| 縮尺 | 着手時との差は `standing.ts` のシオン計測行だけ。段階1、`STANDING_TIER`、`tierTall`、倍率式、他の登録値、`standing.test.ts` と `StandingHero.test.tsx` は変更なし。倍率771/721、表示上の背771pxを維持 |
| 頭の比率 | 旧テストの±5%はセラに近い大きさを狙った前回の基準。今回は旧版と調整前の中間が目標なので `shionStanding.test.mjs` の該当テストだけを112〜118%（両端含む）に更新 |
| `npx tsc -b --pretty false` / `npm run lint` | ともに終了コード0 |
| 関連Vitest | 前回の範囲に `RunScreen.party.test.tsx` を追加。18ファイル302件合格。jsdomのCanvas getContext未実装警告あり |
| `npx playwright test character-layout.e2e.ts ui-v2-together.e2e.ts` | `--list` は2ファイル3件。実行は `spawn EPERM` で開始できず0件。権限付き再試行は自動承認処理で拒否（`approval request failed`、詳細理由なし）。代替のブラウザー接続先も利用できず、Chromeの画面操作は未許可。配布画像の画素検査と比較シートで代替 |
| 差分・稼働 | 対象の `git diff --check` 合格。未追跡のテキストも個別検査。5114・5173・4173は停止・再起動せず待受確認。5115・5174にテストの待受なし |

Vitestの実行場所は `src/Client`。

```powershell
npx.cmd vitest run --configLoader native --pool=threads --maxWorkers=4 src/v2/ui/standing.test.ts src/v2/ui/StandingHero.test.tsx src/v2/ui/HeroIcon.test.tsx src/v2/ui/SeatFace.test.tsx src/v2/ui/PartyStrip.test.tsx src/v2/battle/Cutins.test.tsx src/v2/run/packDesign.test.ts src/v2/screens/SelectScreen.test.tsx src/v2/screens/LobbyScreen.test.tsx src/v2/screens/codex src/presentation/hdAssets.test.ts src/presentation/adoptedArt.test.ts src/presentation/playableCharacterVisuals.test.ts src/dialogue/Dialogue.test.tsx src/screens/BattleScreen.skill.test.tsx src/v2/ui/shionStanding.test.mjs src/v2/run/RunScreen.party.test.tsx
```

全件テスト、.NET、本番ビルド、スマホ配信更新は実施していない。別ツリーへの書き込み、ステージ、コミット、pushなし。作業用の計測・比較スクリプト、復号画像、着手時の比較用コピーは本体内のGit管理外 `tmp/shion-mid/` に分離した。

## マスターの実画面確認項目

1. 統合後の選択・図鑑・待合でセラと並べ、頭の大きさ、低い構え、両靴底と影、帯と窓の重なりを見る。スマホ幅も確認する。
2. 選択・図鑑で跳ね毛の上端、チーム・地図ピン・待合で赤と青の両目と左右の余白を確認する。
3. 戦技「転身」の帯、奥義「両極拳」、カードパックで両目と文字の位置を確認する。旧UIの会話と奥義で目の高さを確認する。

## 変更・追加ファイル

- `art/source/v2/actors/striker_shion.png`
- `art/source/standing_hd/striker_shion.png`
- `src/Client/public/assets/standing_hd/striker_shion.webp`
- `src/Client/public/assets/v2/closeup/striker_shion.webp`
- `tools/art-pipeline/lib/standing-pose.mjs`
- `src/Client/src/v2/ui/standing.ts`
- `src/Client/src/dialogue/stage.ts`
- `src/Client/src/v2/ui/shionStanding.test.mjs`
- `docs/current-art-asset-spec.md`
- `docs/current-ui-v2-spec.md`
- `docs/current-dialogue-spec.md`
- `art/source/_archive/2026-12-27-shion-face-mid/README.md`
- `art/source/_archive/2026-12-27-shion-face-mid/art/source/v2/actors/striker_shion.png`
- `art/source/_archive/2026-12-27-shion-face-mid/art/source/standing_hd/striker_shion.png`
- `art/source/_archive/2026-12-27-shion-face-mid/src/Client/public/assets/standing_hd/striker_shion.webp`
- `art/source/_archive/2026-12-27-shion-face-mid/src/Client/public/assets/v2/closeup/striker_shion.webp`
- `art/source/_prototypes/2026-12-27-shion-face-mid/README.md`
- `art/source/_prototypes/2026-12-27-shion-face-mid/candidate-01.png`
- `art/source/_prototypes/2026-12-27-shion-face-mid/candidate-02.png`
- `art/source/_prototypes/2026-12-27-shion-face-mid/candidate-03.png`
- `art/source/_prototypes/2026-12-27-shion-face-mid/shion-face-mid.png`
- `docs/agent-log/2026-12-27-codex-shion-face-mid-progress.md`
- `docs/agent-log/2026-12-27-codex-shion-face-mid-result.md`
