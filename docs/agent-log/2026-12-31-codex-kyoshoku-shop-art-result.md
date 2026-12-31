# 虚飾の廃都　商店背景の作り直し（2026-12-31）

第2層「虚飾の廃都」の商店に、歯車の目を看板にした機械店員の雑貨店を採用した。商人の台詞、会話の表示、売買ロジック、地形の判定は変更していない。

**未完了の項目**　ブラウザでの実画面撮影と、共有 Git の作業ブランチへの記録。連絡シートの下段は配置の再構成図。引き渡し用の4コミットはこの作業ツリー内の独立した Git 履歴に記録した。

- [連絡シート](kyoshoku-shop-art-20261231/sheet.png)　`docs/agent-log/kyoshoku-shop-art-20261231/sheet.png`（2232×2168）。上段は旧背景、採用 C、不採用 A・B。下段は第2層と第1層の PC・スマホ横の配置比較。
- [ローカル確認用 HTML](../../.artifacts/kyoshoku-shop-preview.html)　`.artifacts/kyoshoku-shop-preview.html`。ブラウザで開くと、実際の画面部品で同じ4条件を表示する。画像・フォント・カタログを同梱した閲覧用。サーバーやログインは不要。操作やセーブは行わない。台詞は起点のまま。

## 差し替えと暫定判断

- 旧画像は `src/Client/public/assets/v2/places/shop_kyoshoku.png`。右上の発光するフラスコと、棚を占める青い薬瓶によって薬屋に見えた。旧版は [保管先](../../art/source/_archive/2026-12-31-kyoshoku-shop/shop_kyoshoku.png) にそのまま移した。起点の旧画像との Git オブジェクト ID の一致を確認した。
- 新画像は [shop_kyoshoku_junk.png](../../src/Client/public/assets/v2/places/shop_kyoshoku_junk.png)。`src/Client/public/assets/v2/places/` 内の 480×320、96色、不透明のパレット PNG（65,926 バイト）。端末に旧画像が残っていても区別できるように改名した。場所 ID は `shop_kyoshoku` のまま。
- 現行の `presentation/actScenery.ts` の `mapConcept` と `v2/run/scenePlace.ts` を通り、第2層で地図の `patternId` が `kyoshoku` の場合にだけ使う。第1層、パターンなし・旧・未知の第2層、第3層は `spice_market.png` のまま。香辛料市場のファイルは起点と同一。旧セーブの判定はテストデータで確認し、実際の保存ファイルには触れていない。
- 実行時の変更は `v2/world/places.ts` の該当背景だけ。焦点は [0.90, 0.19]、消失点は [0.49, 0.65]。PC の配置比較で棚の下線が店員の目に近かったため、上端からの表示位置を調整した。中央と左は暗い路地にし、既存の減光 24%、灯りとにじみの設定を維持した。現行仕様は `docs/current-ui-v2-spec.md` §6.2 を更新。

## 生成と選定

組み込みの画像生成で店専用の原画を3枚作った。外部の画像サービスや課金は使っていない。3枚とも 1536×1024。既存の `tools/art-pipeline` の `resizeArea`、`quantize`、`writePng` で全体を縮小・減色した。原画の切り取り、反転、既存背景の流用は行っていない。

| 案 | 選定理由 |
|---|---|
| C 採用 | 右の小さな店に、機械の義手、ケーブル、歯車、回路基板、紫水晶、金の仮面、鍵、モーター、施錠箱、蓋付きの壺が集まる。薬瓶は描かれていない。看板は真鍮の歯車と光る目だけ。読める文字、数字、実在のロゴは原画と縮小後の目視で見当たらなかった。外套の機械店員は右端の棚の陰に小さく置き、目だけを控えめに光らせた。 |
| A 不採用 | 赤い天幕と義手が明瞭。陳列が中央まで広がり、カードの裏に基板と仮面が隠れやすい。 |
| B 不採用 | 歯車付きの鍵と小型店員。看板の位置が高く、義手も商品札に重なりやすい。 |

原画は `art/source/v2/.artifacts/kyoshoku-shop-20261231/` の `C.png`（採用）、`A.png`・`B.png`（不採用）。[全生成指示](../../.artifacts/kyoshoku-shop/prompts.txt)、変換用 `prepare.mjs`、3枚の縮小版は `.artifacts/kyoshoku-shop/`。いずれも作業ツリー限定で、配布用の Git 履歴に原画や不採用画像の単体ファイルは含めていない。

## 検査結果

| 項目 | 結果 |
|---|---|
| Client | `src/Client` で `npx tsc -b`、`npm run lint` ともに成功。 |
| Vitest | `npx vitest run --configLoader native --pool threads --maxWorkers=3` に下記6ファイルを指定。**167件成功、失敗0件**。jsdom の Canvas 未実装の警告あり。 |
| 背景と画像 | 商店7条件の選択、各背景の存在・専用利用、新画像の寸法を確認。看板左上と店員の顔の右下を 1280×720、1280×1024、844×390、667×375、800×360 の舞台に投影し、札の右側かつ会話欄より上にあることを検査。3候補とも96色、全153,600画素が不透明。 |
| 専用環境 | 作業用 Server のビルドは警告・エラーとも0件。Server 54161、Vite 54162、専用の `.artifacts/kyoshoku-shop/e2e/.e2e-data` を使用。通常の Vite 設定の読み込みが `EPERM` になったため、確認用の Vite 設定で起動した。両ポートは終了後に解放を確認した。 |
| 画面部品の検査 | 開発用 `ruinsPreview` に確認用の商店マスと在庫を与え、実際の `RunScreen`・`WorldCanvas` を jsdom で検査。第2層と第1層それぞれ PC 1280×720・スマホ横 844×390 で背景 URL、Vite 配信画像と実ファイルの一致、商品札5枚、価格11個、会話欄、通常・コンパクトの切替を確認。確認用 HTML の4枠も再度 jsdom で読み込み、埋め込んだ背景と値札を照合した。 |
| Playwright・撮影 | **実行0件、実画面のスクリーンショット未取得**。`npx playwright test ui-v2.e2e.ts merchant.e2e.ts` とブラウザの起動は `spawn EPERM`。権限申請は自動承認処理が `Rejected("approval request failed")` で拒否し、詳細な理由は返らなかった。ブラウザ接続先も使えず、別のヘッドレス撮影も初期化できなかった。連絡シートの再構成図は DOM の内容、素材、CSS の寸法、表示位置と減光から作った概算。実ブラウザの文字組み、動き、WebGL の照明、実機の可読性は未確認。 |
| Core・Server | 変更なし。指示に従い両者の全件テストは省略した。本体統合を行っていないため統合時の E2E core も未実施。 |

Vitest 対象は `src/Client/src/v2/` 以下の `run/runLogic.test.ts`、`world/world.test.ts`、`run/MerchantLayer.test.tsx`、`run/RunScreen.test.tsx`、`run/RunScreen.party.test.tsx`、`run/WorldMap.test.tsx`。

## コミットと受け渡し

作業場所は `tmp/kyoshoku-shop-art-20261231`、ブランチ名は `kyoshoku-shop-art-codex-20261231`。起点は `8a2ba88b0e7e0116c0c736f40ed098c958416239`。下記は作業ツリー直下からの相対パス。

| 順 | コミット | 内容 |
|---|---|---|
| 1 | `082ac36a` | 旧画像の保管、新画像の登録、現行仕様 |
| 2 | `a1c33beb` | 出し分け、寸法、店員と看板の位置の検査 |
| 3 | `ddfd5c7a` | 棚の下線と店員の目の位置調整、横長の検査追加 |
| 4 | [bundle の先端](../../.artifacts/bundle-head.txt) | 連絡シートと本報告書 |

- [bundle](../../.artifacts/kyoshoku-shop-art.bundle) は `.artifacts/kyoshoku-shop-art.bundle`、[バイナリを含む format-patch](../../.artifacts/kyoshoku-shop-art.patch) は `.artifacts/kyoshoku-shop-art.patch`。どちらも `8a2ba88b..HEAD`。引き渡しファイル自体はコミットしていない。
- bundle 先端は `ddfd5c7a910ead430052ee6bedc12a1ed5709dd5` の直後の本報告コミット。自分自身のハッシュは同じコミット内に固定できないため、完全な SHA は `.artifacts/bundle-head.txt` に保存。`git bundle list-heads .artifacts/kyoshoku-shop-art.bundle HEAD` でも照合できる。
- 指定ツリーの `index.lock` が書き込み拒否になり、`git mv` と `git add` の権限申請は自動承認処理が `Rejected("approval request failed")` で拒否した。共有 Git のブランチは起点のまま。共有側の通常の `git status` には今回の変更と元から未追跡だった指示書が残り、clean は未達。指示書の編集・削除、共有 Git の設定変更は行っていない。
- 前回の背景作業に合わせて、作業ツリー内の `.artifacts/history` に起点までのオブジェクトを参照する独立した履歴を作った。確認は `git --git-dir=.artifacts/history --work-tree=. status --short`。この履歴だけで元から未追跡の指示書をローカル除外した。全コミットと配布物をこの作業場所に限定した。
- 本体への統合、push、5114・5173・4173 と公開版の更新は行っていない。並行担当の台詞や別のアイコン作業にも変更なし。

## マスターの実画面確認項目

- [ ] 第2層の商店に入った時、歯車の目と機械の店員が見え、機械部品とレリックの店に見える。
- [ ] PC とスマホ横でカード・価格・所持金・会話欄・ボタンが読める。品に触れて用語欄が開閉した時も操作を妨げない。
- [ ] 看板や店員の目が発光しても値札と紛れない。会話欄を閉じた時や地図から戻った時も表示が正しい。
- [ ] 第1層の森の祠、旧第2層セーブ、第3層は従来の香辛料市場。
