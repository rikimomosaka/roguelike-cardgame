# 虚飾の廃都の背景と宝箱　作業報告（2026-12-31）

第2層「虚飾の廃都」のレリック選択・宝箱・商人と、出現対象のイベント6件に専用の絵を追加した。内蔵画像生成で背景9枚と宝箱1枚を新規に制作した。実ブラウザでのスクリーンショットと可読性の最終確認は未完了。共有 Git への書き込みも拒否されたため、5コミットをこの作業ツリー内の独立した Git 履歴に保存し、bundle と patch で渡す。

## 受け渡し

- 作業場所は `tmp/kyoshoku-bg-art-20261231`、ブランチ名は `kyoshoku-bg-art-codex-20261231`。以下のパスはこの作業ツリーのルートからの相対パス。
- 起点は `12bf2414a08cdc1fabcc4c6966497a82b07bf953`。範囲は `12bf2414..HEAD`。
- [bundle](../../.artifacts/kyoshoku-bg-art.bundle) は `.artifacts/kyoshoku-bg-art.bundle`、[バイナリを含む format-patch 5通](../../.artifacts/kyoshoku-bg-art.patch) は `.artifacts/kyoshoku-bg-art.patch`。どちらか一方で同じ変更を取り込める。
- **bundle 先端**は下表の5番目、`d4b9cf7f3e4ff2758e8620b6ded0e727c8b04cc2` の直後の本報告コミット（bundle の `HEAD`）。自身のハッシュを報告本文に含めるとハッシュも変わるため、完全な SHA は [`.artifacts/bundle-head.txt`](../../.artifacts/bundle-head.txt) に記録。 `git bundle list-heads .artifacts/kyoshoku-bg-art.bundle HEAD` でも照合できる。
- `tmp/cti/.git/worktrees/kyoshoku-bg-art-20261231` で `index.lock` を作れず、Git への書き込みの権限申請は自動承認処理で `Rejected("approval request failed")` になった。詳細な理由は返らなかった。共有 Git のブランチは起点のままで、通常の `git status` には今回の変更と元から未追跡の指示書が見える。共有側の clean は達成できていない。作業ファイル、共有 Git の権限、既存の指示書を巻き戻したり削除したりしていない。
- 作業専用の `.artifacts/history` は起点までのオブジェクトを参照し、今回のコミットを独立に保持する。確認には作業ツリーのルートで `git --git-dir=.artifacts/history --work-tree=. status --short` を使える。指示書だけはこの独立履歴のローカル除外に指定した。原画・一時検査・引き渡しファイルはコミット対象外。
- 本体への統合、push、4173・公開版の更新は行っていない。予告・帯電・標的・フィールド効果・サーチライト・既存の戦闘背景と広告演出は変更していない。

| 順 | コミット | 内容 |
|---|---|---|
| 1 | `c11e8d74` | 虚飾の廃都のレリック選択を雨上がりの歩道橋にする |
| 2 | `5f560e3f` | 虚飾の廃駅と発光錠の宝箱を地形別の開封演出に追加 |
| 3 | `07c0df50` | 虚飾の商人を薬瓶の光紋が灯る無人屋台に切り替える |
| 4 | `d4b9cf7f` | 虚飾のイベント6件を専用背景と選択肢の配置に接続 |
| 5 | [bundle の HEAD](../../.artifacts/bundle-head.txt) | 虚飾の背景と宝箱の連絡シートと検証結果を記録 |

## 生成素材と割り当て

ゲーム用のパスは `src/Client/public/assets/v2/` 以下。背景は各96色・不透明、宝箱は64色と二値透過のパレット PNG。最終画像で読める文字・数字・実在ロゴは見当たらなかった。外部の画像サービスや有料素材は使用していない。

| ファイル | 寸法（px） | 割り当てと構図 | v2の選択肢 |
|---|---|---|---|
| `places/relic_kyoshoku.png` | 480×320 | はじまりのレリック。光るクラゲと雨上がりの歩道橋。中央下は暗い路面 | 中央 |
| `places/treasure_kyoshoku.png` | 480×320 | 宝箱マスと開封後の報酬。廃駅のホーム、左手に箱を置ける床 | 右に報酬 |
| `chests/kyoshoku.png` | 104×96 | 廃都の宝箱。青紫の金属筐体、発光する菱形の錠、左右のケーブル | 全ティア |
| `places/shop_kyoshoku.png` | 480×320 | 商人。薬瓶の光紋を右に寄せた無人屋台 | 商品と価格は従来どおり |
| `events/crossroads_signpost_kyoshoku.png` | 480×320 | 分かれ道の道標。高架下の三叉路と錆びた道標 | 左 |
| `events/blessing_fountain_kyoshoku.png` | 480×320 | 祝福の泉。給水施設から流れる発光水 | 右 |
| `events/forgotten_forge_kyoshoku.png` | 480×320 | 忘れられた鍛冶場。機械腕と赤い炉 | 左 |
| `events/moonlit_garden_kyoshoku.png` | 480×320 | 月夜の庭園。屋上温室に残る銀の果実と黄金の根 | 左 |
| `events/sealed_vault_kyoshoku.png` | 480×320 | 封印された宝物庫。地下配管の奥の鎖で封じた金庫扉 | 右 |
| `events/star_loom_kyoshoku.png` | 480×320 | 星紡ぎの機織り台。電波塔の屋上で星の糸を織る台 | 左 |

原画は `art/source/v2/.artifacts/kyoshoku-20261231/` 以下に表と同じ相対名で保存した。背景9枚は各1536×1024、宝箱は1484×1060。全体を既存の `tools/art-pipeline` の面積平均で縮小・減色した。宝箱は全体を88×75にして (8,19) に配置し、足元を (52,88)、ふたの継ぎ目を y=54 に合わせた。元絵の切り取り・反転は行っていない。生成指示は `.artifacts/prompts.txt`、変換処理は `.artifacts/place.mjs` と `.artifacts/chest.mjs` にある。

## 実装と暫定判断

1. **層の区別**　既存の `presentation/actScenery.ts` の `mapConcept(run, map)` で、第2層かつ `map.patternId === KYOSHOKU_PATTERN` の時に廃都の項目を選ぶ。戦闘外の場面なので編成や敵からは推定しない。パターンなし・未知・旧第2層は従来の `reef`、洞窟の宝箱、`spice_market` を保つ。森の祠と第3層の判定も維持した。
2. **宝箱**　既存のティアは報酬の希少度に応じて銀・水晶・紫・金の光と跳ねる回数が変わる方式。筐体は1枚とし、既存の `chestPose` と1段520 msの拍を使って、ふた・錠・内部の光を `paintChest` で描画する。錠は開封時に10ドット下がる。金貨、二度押しのスキップ、演出の軽減・停止、再表示の判定は共通。外装を読み込めない時は基本形で開けられる。
3. **イベント**　第2層に出る30件から、本文の具体物を機械都市に置いても意味が通る6件を選んだ。各IDに専用の1枚を登録し、主題と反対側に選択肢を置く。地形別の既存48枚（祠6、洞窟22、地獄20）は維持し、廃都の残り24件は各イベント自身の従来絵を保った。他イベントへの流用はない。イベントの出現条件・本文・報酬に変更なし。
4. **表示経路**　v2 は `scenePlace`、宝箱・イベントの先読み、イベント報酬、選択肢、`RunScreen` からの地図の受け渡しを更新。イベントは旧画面と管理画面の表示経路も同じ登録を参照する。レリックと商人の暗さは従来の24%減光、宝箱は減光なし。現行仕様は `docs/current-art-asset-spec.md`、`docs/current-events.md`、`docs/current-ui-v2-spec.md` に反映した。

## 確認結果

| 項目 | 結果 |
|---|---|
| Client 型検査・lint | `npx tsc -b`、`npm run lint` ともに成功 |
| 関係 Vitest | `npx vitest run --configLoader native --pool threads --maxWorkers=3` に下記の対象を指定。**16ファイル305件成功**。jsdom の Canvas 未実装の警告あり |
| 画像の実データ | 10点の寸法、色数、透過、原画の寸法を検査。新宝箱の開閉時の錠・脚・光と、全イベント定義からの到達・非重複を確認 |
| 追加のローカル比較 | 起点の `chestPaint.ts` と現行の既存5外装を全4ティア、0〜3,000 msの30 ms刻み、待機と開封の各状態で比較。**4,040組すべてのピクセルが一致**。画像仕様と合わせて一時 Vitest 2件成功 |
| 開発用データでの表示 | 18場面 × PC 1280×720・スマホ横844×390の計36通りを一時 Vitest 1件で確認。jsdom で本物の `RunScreen` と `WorldCanvas` をマウントし、背景の URL と Vite から取得した画像のバイト列、宝箱の開閉、値札12個、選択肢の位置を確認。ブラウザ描画の検査は含まない |
| 確認用HTML | Vite でビルド。埋め込みスクリプトの構文と全18場面の背景・画面のマウントを jsdom で確認。上記305件とは別集計 |
| Server / Core | コード変更なし。全件テストは依頼に従い省略。確認用の Server は出力先を分離してビルド成功、警告・エラー0件 |
| Playwright・実画面 | **未完了**。`npx playwright test ui-v2.e2e.ts` はプロセス起動時の `EPERM` で実行0件。ヘッドレスブラウザもプロセス間通信のアクセス拒否等で撮影できず、権限申請は自動承認処理で `Rejected("approval request failed")`。実ブラウザ・実機での可読性、WebGLの光、動きは未確認 |
| 作業環境 | 専用の Server 53161、Vite 53162 で開発用の架空ランと公開カタログを使用。終了時に両方を停止し、待ち受けの解放を確認した。5114・5173・4173は使用も停止もしていない。統合作業と統合時の E2E core は未実施 |

対象は `src/Client/src/` 以下の `v2/fx/{chestDesign,luck}`、`v2/run/{Chest,RewardLayer,runLogic,ActStartLayer,MerchantLayer,EventLayer,RunScreen,RunScreen.party,WorldMap}`、`v2/world/world`、`screens/{EventScreen,MapScreen,MapScreen.party,MapScreen.room}` の各テスト。

## 連絡シートとマスター確認項目

両シートとも左がPC、右がスマホ横。実画面のスクリーンショットは取得できなかった。ゲームの `computeStageLayout` と `cropOf` による表示範囲、背景の減光、`paintChest` の出力を使った再構成図で、UI・WebGL照明・レリックや金貨の演出は含まない。

- [レリック・宝箱・商人と従来の箱の比較](2026-12-31-codex-kyoshoku-bg-art-places.png)　`docs/agent-log/2026-12-31-codex-kyoshoku-bg-art-places.png`
- [イベント6件と選択肢の位置](2026-12-31-codex-kyoshoku-bg-art-events.png)　`docs/agent-log/2026-12-31-codex-kyoshoku-bg-art-events.png`

[表示確認用HTML](../../.artifacts/kyoshoku-preview.html)（`.artifacts/kyoshoku-preview.html`、ローカル限定）には画面部品・画像・カタログ・確認用の仮データをまとめた。上部で場面と画面幅を切り替えられる。保存や購入は行わない。開発サーバーの起動は不要。ブラウザでの動作は未確認。

- [ ] PCとスマホ横で、レリック3択の名前・効果・決定ボタンが夜景に埋もれない。
- [ ] 箱の足元が床につき、開封時に錠とふたが動く。報酬の表示、二度押し、軽減・停止、戻って再表示した場合も確認する。
- [ ] 商人のカード・価格・所持金が読めて、右の光紋が商品や金額と紛れない。
- [ ] イベント6件で主題が選択肢に隠れず、選択後と報酬時も同じ景色が続く。
- [ ] 森の祠、旧第2層、第3層で従来の選択背景・箱・商人・イベントが表示される。
