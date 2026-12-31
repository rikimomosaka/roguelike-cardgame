# 清めの塩・絶縁テープ・避雷針の画像追加と所持品の全件監査

2027-01-01　[指示書](2027-01-01-codex-missing-item-art-instruction.md)　作業先 `tmp/items-codex-20270101`　起点 `4389dbdd`

対象3点の原画と配信用アイコンを追加した。**他に画像未設定の消耗品・レリックは0件**。強化版と調合薬を含む132件で参照先、原画、配信用PNG、ビルド後のPNG、HTTP応答を確認した。

実ブラウザでの撮影と、登録済み作業ツリーのコミット・clean化は権限の制約で未完了。画面確認にはReactの出力を使い、受け渡し用のコミットはこの作業ツリー内の `.artifacts/items/history` に作成した。詳細は後述する。

## 生成と配置

内蔵画像生成を**各1回、計3回**使用した。再生成、画像編集の追加呼び出し、他品の生成は行っていない。3枚とも原画は生成時の透過PNG（1254×1254、8ビットRGBA）をそのまま保存した。配信用は32×32のインデックスカラーPNG。不透明色は各24色、透明度は0か255、半透明画素は0。番号は比較シート内の通し番号。

| 番号 | 品名・ID | 図柄の判断 | 不透明画素数 | 配信用サイズ |
| --- | --- | --- | ---: | ---: |
| 01 | 清めの塩 `purifying_salt` | 黄土色の布袋からこぼれる白い塩を主役にした。瓶との見分けを優先した | 509 | 500 B |
| 02 | 絶縁テープ `insulating_tape` | 黒いロールに明るい紙芯、青灰色の反射とほどけた端を残した。稲妻は避雷針だけに使った | 452 | 415 B |
| 03 | 避雷針 `lightning_rod` | 銅の針・球・支柱・台座と青い稲妻。縦長の輪郭を保った | 213 | 379 B |

既存の琥珀の蜜房、青絹のリボン、雷鳴太鼓、蒼晶の日時計などを参照した。原画の寸法は既存品でも異なる。小さな表示で輪郭と明暗の差が残るようにし、配信用の寸法・余白・色数を統一した。光の粒や結晶の細部は縮小で薄くなるため、塩の白い山と袋の形で判別できることを重視した。

### 画像の参照と再生成

- `src/Client/src/presentation/assets.ts` の `potionIcon` と `relicIcon` が既定で `/assets/icons/{potions|relics}/<ID>.png` を引く。消耗品の末尾の `+` は除去される。管理画面の `pictureOf` でも同じ参照を確認した。開発用の上書きは対象品になかった。
- `tools/art-pipeline/asset-rules.mjs` の既存規則は両分類とも `pixelize`、`contain`、余白1px、32×32、24色。原画のディレクトリを走査するため、マニフェスト・別名・個別設定の追加は不要だった。仕様、画面コード、効果・数値・レアリティは変更していない。
- 再生成コマンドは `node tools/art-pipeline/build-assets.mjs icons/potions icons/relics`。今回は関連外の再出力を避けるため、3枚だけを同じ相対配置にした `.artifacts/items/build/` から `node ../../../tools/art-pipeline/build-assets.mjs icons/potions icons/relics` を実行し、3枚だけを反映した。再実行後、原画と配信用の計6ファイルが作業先とバイト単位で一致した。

## 未設定一覧と監査

一時サーバーのカタログを基に、ゲームと管理画面の画像取得関数で各IDを解決した。参照先は重複を除き100パス。強化版を除く104件に画像の共用がある。起点のGitツリーでも大文字・小文字を区別して全100パスの原画と配信用ファイルを照合した。

| 分類 | 監査数 | 起点の未設定一覧 | 追加後の未設定 |
| --- | ---: | --- | ---: |
| 通常の消耗品 | 28 | 清めの塩、絶縁テープ | 0 |
| 消耗品の強化版 | 28 | 清めの塩+、絶縁テープ+（同じ2枚を参照） | 0 |
| 調合薬 | 10 | なし | 0 |
| レリック | 66 | 避雷針 | 0 |

以下は既存の画像共用。別名の参照先まで検査して欠落から除外した。いずれも `icons/relics/` のPNGを使う。

| ID | 参照する画像 |
| --- | --- |
| `quick_leaf` | `iron_feather.png` |
| `ward_token` | `honeycomb_stone.png` |
| `spark_candy` | `nice_acorn.png` |
| `wide_backpack` | `big_bag.png` |
| `tall_backpack` | `magic_pouch.png` |
| `big_bag` | `scholar_lens.png` |
| `magic_pouch` | `fate_silver_coin.png` |

全132件で原画と配信用の存在・ファイル名、PNG復号、32×32、半透明なし、不透明画素20超、管理画面との参照一致、HTTP 200、応答と `public`・`dist` のバイト一致を検査した。全件明細は `.artifacts/items/audit.json` に収録した。

## 表示の確認範囲

実際のReactコンポーネントに一時サーバーのカタログと検査用の所持・陳列・報酬状態を渡した。Vitestとjsdomで、該当箇所の `img` が対象の画像URLを持つことを検査した。図鑑は発見済みの状態でタブと品名を選択した。

| 場所 | 確認した内容 |
| --- | --- |
| 図鑑 | 現行版の一覧と選択時の拡大、従来版の消耗品・レリックタブで3点 |
| バックパック・所持欄 | 清めの塩と絶縁テープ、上部の所持レリック・レリック一覧・従来版の所持欄に避雷針 |
| 商店・取引 | 現行版と従来版の商品、味方への取引で3点 |
| 報酬・入手 | 現行版と従来版の報酬で消耗品各1種と避雷針、入手表示で3点、レリック選択と宝箱で避雷針 |
| 戦闘・記録 | 戦闘中の持ち物、投射、行動記録で消耗品2点、旅の記録で3点 |
| 管理画面 | 画像一覧のタイルと発見済みのプレビューで3点 |

**実ブラウザのスクリーンショットは未取得。** Playwrightの子プロセス起動が `spawn EPERM` で止まり、単独のChromiumもプロセス間通信のアクセス拒否で起動できなかった。権限を広げる再試行は自動承認審査で拒否された。表示された理由は `approval request failed` のみ。利用可能なブラウザ接続もなかった。

代わりに、上記のReact出力とビルドしたCSS・画像を埋め込んだ静的HTML、およびそのDOMとCSSを [Takumi](https://www.npmjs.com/package/takumi-js) で描画した1280×720の参考PNGを保存した。音・動きは無効、背景は画面側の代替表示を使用した。装飾枠、文字組み、スクロール位置、効果などに実ブラウザとの差があり得る。所持数・価格などは検査用の値。実プレイでの取得・操作やアニメーションは未確認。

- `.artifacts/item-art-comparison.png` は1200×1020。新規3点と既存6点を名前・番号・ID付きで等倍と4倍で並べた。
- `.artifacts/items/views/` に `codex-purifying_salt`、`codex-insulating_tape`、`codex-lightning_rod`、`backpack`、`merchant`、`reward-purifying_salt`、`reward-insulating_tape` のHTMLとPNGを保存した。各HTMLには対応する配信用PNGが入っていることを確認した。
- `.artifacts/2027-01-01-codex-missing-item-art-views.zip` に上記7組、比較シート、全件監査、生成時の入力全文、説明を同梱した。

## テスト結果

| 検査 | 結果 |
| --- | --- |
| Core　`PotionJsonLoaderTests`、`RelicJsonLoaderTests`、`ActStartRelicPoolsTests`、`AuthoringInventoryTests`、`PotionUpgradeTests` | 48件合格 |
| Server　`AdminInventoryTests`、`AdminInventoryStageTests`、`CatalogControllerTests` | 30件合格。初回の並列ビルドで問題が出たため、出力を分けて `-m:1 -nr:false -p:UseSharedCompilation=false` で再実行 |
| Client　バックパック・管理・商人・報酬・図鑑・戦闘・レリック取得関連のVitest | 14ファイル、261件合格。子プロセス制限のため `--configLoader native --pool threads --maxWorkers=4` を使用 |
| この作業用のVitest　全件監査とReact表示 | 24件合格。検査コードは `.artifacts/items/item-visual.local.test.tsx`、記録は `.artifacts/items/paths.log` に退避 |
| Client　`npx tsc -b`、`npm run lint`、`npm run build` | 合格。Viteの将来の設定読込方式と500 kB超のチャンクに関する警告あり |
| Playwright　素材・図鑑・商人 | `--list` で3ファイル4件を確認。実行は上記の起動制限でテスト開始前に停止 |

通常のVitestとビルドも初回は子プロセス起動の制約を受け、権限追加は同じ自動審査で拒否された。ビルドでは、Viteの任意のネットワークドライブ列挙（`net use`）が同期的に `EPERM` となる場合だけ、Vite側の通常の失敗処理へ渡す一時処理を `.artifacts/items/local-paths.cjs` から読み込んだ。製品の設定や依存関係には追加していない。統合やルール変更を行わないため、全件テストと統合用 `e2e-core` は未実施。

## 変更・追加ファイル

| 区分 | パス |
| --- | --- |
| 原画 | `art/source/icons/potions/purifying_salt.png` |
| 原画 | `art/source/icons/potions/insulating_tape.png` |
| 原画 | `art/source/icons/relics/lightning_rod.png` |
| 配信用 | `src/Client/public/assets/icons/potions/purifying_salt.png` |
| 配信用 | `src/Client/public/assets/icons/potions/insulating_tape.png` |
| 配信用 | `src/Client/public/assets/icons/relics/lightning_rod.png` |
| 回帰検査 | `src/Client/e2e/content-assets.e2e.ts` のカタログとPNG復号の検査対象に3 IDを追加 |
| 依頼記録 | `docs/agent-log/2027-01-01-codex-missing-item-art-instruction.md`（開始時に未追跡だった指示書を内容変更なしで収録） |
| 報告 | `docs/agent-log/2027-01-01-codex-missing-item-art-result.md` |

## 受け渡し・暫定判断

登録済み作業ツリーでは `git add` が `cti/.git/worktrees/items-codex-20270101/index.lock` の作成時にアクセス拒否となった。権限付きの再試行も自動承認審査で拒否され、表示は `approval request failed` のみで詳細理由は示されなかった。共有Gitの権限や作業ツリーの接続先は変更していない。

このため同じ作業ディレクトリを参照する受け渡し専用のGit履歴を `.artifacts/items/history` に作り、起点 `4389dbdd` から素材、回帰検査、指示書と報告書の3コミットに分けた。**登録済みブランチは起点のまま。通常の `git status --short` では上記9ファイル（変更1・未追跡8）が残る。** 受け渡し用の履歴と実ファイルの照合には `git --git-dir=.artifacts/items/history --work-tree=. status --short` を用いる。

- `.artifacts/2027-01-01-codex-missing-item-art.bundle` は起点からの差分。ブランチ名は `items-codex-20270101`。
- `.artifacts/2027-01-01-codex-missing-item-art.patch` は同じ範囲のバイナリ込みの `git format-patch` 形式。bundleとpatchは同じ変更のため、取り込みにはどちらか一方を使う。
- 検証では別の一時Gitで `git bundle verify` と展開、起点のインデックスへの `git apply --cached --check` と適用を行い、生成されたツリーと受け渡し用HEADを照合する。

確認専用のローカルServerとVite（25251、25252）は終了し、待受けが残っていないことを確認した。5114・5173・4173、公開版、master、リモートには変更なし。背景合成、電線、休憩所背景、敵・キャラクター素材、ローカル調整データも変更していない。

## マスター実画面確認項目

1. 図鑑の発見済み一覧と拡大で、塩が瓶と混同しないか、絶縁テープの穴と端が暗い棚でも読めるか、避雷針の針と稲妻が欠けないかを見る。
2. 商店・報酬・バックパック・戦闘の小さい枠で、消耗品の通常版と強化版に同じ絵が出るか、避雷針が所持欄でも見えるかを確認する。
3. 管理画面の画像一覧・プレビューと入手時の動きで、欠け、にじみ、代替画像への置き換わりがないかを見る。
