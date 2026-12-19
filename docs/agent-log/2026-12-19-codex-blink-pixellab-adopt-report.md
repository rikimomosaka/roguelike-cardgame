# シオン・ミレイユのまばたき修正と新規レリック画像の保管

2026年12月19日 JST　基点 `master 18dc0e04`　素材・仕様・テストのコミット `79e08d45e7bf6812febfbe76a8d79688617a9f4f`

**戦闘画像の変更はシオンとミレイユの目元だけ。新規レリック60点は[予備素材](../../art/source/_prototypes/2026-12-16-pixellab-relics/)として保存した。** ゲームのレリック定義、既存アイコン、報酬、UIへの追加や差し替えはない。型検査、ビルド、関連テスト94件が合格した。開発サーバーの再起動とブラウザーE2Eは権限制限で未完了。

## まばたきと競合の扱い

両bundleの前提は `77699750`。検証後、`tmp/blink-spec-20261216.bundle`（先端 `1def0b68`）から下表の2人だけを取り込んだ。原本は `art/source/actors/heroes/<id>/`、配信先は `src/Client/public/assets/actors/heroes/<id>/`。各人を `node tools/art-pipeline/build-assets.mjs actors/heroes --only <id>` で再生成した。コマ番号は0始まり。

| キャラ | 原本の対象 | 配信画像の差分 |
| --- | --- | --- |
| シオン `striker_shion` | `battle.png` の待機8、静止1 | `battle.png` の共有セル4で眉に見える線を除き、まぶたを整えた。33画素 |
| ミレイユ `guardian_mireille` | `idle.png` の待機6、`blink.png` | `idle.png` の待機6と `still.png` で、まぶたの上の短い線を除いた。各5画素 |

- **採用範囲に素材の競合なし。** [差し替え前の原本と配信画像6枚](../../art/source/_archive/2026-12-16-blink-spec/actors/heroes/)はすべて `18dc0e04` とバイト単位で一致した。配信画像は `public-` 付き。採用した原本3枚と配信画像3枚はbundleと一致し、寸法と全画素のアルファ値を維持した。再生成時に圧縮だけが変化したシオンの `stand.png` は画素一致を確認して現行ファイルを維持した。
- **リラ**は半目に見えるため今回の対象外。**つかさ**はbundleの基点以降にシートが変わっており、現行のG blink2版を維持した。両者の旧原本、比較用の混在画像や旧報告も取り込んでいない。セラ・カイン・ユノには元から画像差分がない。モーション定義と再生時間は全員変更なし。
- [素材仕様 §3](../current-art-asset-spec.md)、[ビジュアル仕様](../current-visual-art-spec.md)、[位相仕様 §5](../current-phase-spec.md)に共通規則を反映した。閉じかけと開きかけを含め、まばたき・閉眼中は眉毛も口も描かない。カインは仮面の目のあかりを暗くする。素材仕様の見出しが現行版で更新されていたため、12月19日版の本文を残して共通規則だけを追記した。

## PixelLabの予備素材

`tmp/pixellab-icons-20261216.bundle`（先端 `3bed620b`、素材 `dc039abc`）の台帳で `kind=reserve` かつ `category=relics` に該当する081〜140だけを選択。現行のレリック53 IDと重複なし。**分類が曖昧で保留した素材は0件。**

- 保管先は `art/source/_prototypes/2026-12-16-pixellab-relics/`。下表は [relics/](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/) 内の全ファイル。元の `icons.png` の `native` 座標から切り出し、32×32、半透明なし、24色以内、絵柄の重複なし、元のマスとのRGBA完全一致を確認した。名称とIDは仮案。
- [catalog.json](../../art/source/_prototypes/2026-12-16-pixellab-relics/catalog.json) に生成元、元シート内の矩形（左上のX・Y、幅、高さ）、番号、名前、採用した候補のプロンプト全文、seed、生成日時（UTC）、使用回数を記録した。生成元はPixelLab API v2の `create-image-pixflux`。背景なし、参照画像なし。
- [pixellab-originals.zip](../../art/source/_prototypes/2026-12-16-pixellab-relics/pixellab-originals.zip) は採用分の加工前PNG60枚だけを収録。`generation.file` がZIP内のファイル名。展開して元のZIPと全件バイト一致を確認した。
- 除外したのは既存80点（レリック51、ポーション15、通貨2、道具・小物12）、新規ポーション50、アイテム80、通貨50、未採用の別案80。ほかの分類を含む一括アトラス、比較表、元の全件ZIPも収録していない。

| 元番号 | 仮称 | PNG | 原本名 |
| ---: | --- | --- | --- |
| 081 | 月庭の竪琴 | [moon_harp.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/moon_harp.png) | `b016.png` |
| 082 | 月喰い蛾 | [night_moth.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/night_moth.png) | `a082.png` |
| 083 | 夢渡りの輪 | [dream_catcher.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/dream_catcher.png) | `a083.png` |
| 084 | 棘の花冠 | [rose_crown.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/rose_crown.png) | `a084.png` |
| 085 | 妖精の長靴 | [fairy_boot.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/fairy_boot.png) | `a085.png` |
| 086 | 夜番のフクロウ | [owl_clock.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/owl_clock.png) | `a086.png` |
| 087 | 星読みの遠眼鏡 | [star_scope.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/star_scope.png) | `a087.png` |
| 088 | 蒼月の灯 | [hollow_lantern.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/hollow_lantern.png) | `a088.png` |
| 089 | 社の狐面 | [fox_mask.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/fox_mask.png) | `a089.png` |
| 090 | 銀風の横笛 | [silver_flute.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/silver_flute.png) | `c021.png` |
| 091 | 炉心の鼓動 | [furnace_heart.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/furnace_heart.png) | `a091.png` |
| 092 | 炉守りの火種 | [forge_ember.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/forge_ember.png) | `a092.png` |
| 093 | 太陽の歯車 | [sun_cog.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/sun_cog.png) | `a093.png` |
| 094 | からくりの腕 | [brass_arm.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/brass_arm.png) | `a094.png` |
| 095 | 溶岩るつぼ | [smelting_pot.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/smelting_pot.png) | `a095.png` |
| 096 | 炭鉱のカナリア | [coal_canary.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/coal_canary.png) | `a096.png` |
| 097 | 灰踏みの鉄靴 | [crucible_boot.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/crucible_boot.png) | `a097.png` |
| 098 | 鍛冶師の前掛け | [forge_apron.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/forge_apron.png) | `c017.png` |
| 099 | 嵐のふいご | [wind_bellows.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/wind_bellows.png) | `c018.png` |
| 100 | 黒曜の雄羊 | [obsidian_ram.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/obsidian_ram.png) | `a100.png` |
| 101 | ささやく巻貝 | [whisper_shell.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/whisper_shell.png) | `a101.png` |
| 102 | 湖底の真珠 | [lake_pearl.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/lake_pearl.png) | `a102.png` |
| 103 | 潮騒の冠 | [tidal_crown.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/tidal_crown.png) | `a103.png` |
| 104 | 星海クラゲ | [blue_jelly.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/blue_jelly.png) | `a104.png` |
| 105 | 雨待ちの長靴 | [rain_boots.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/rain_boots.png) | `a105.png` |
| 106 | 幸運の浮き | [fisher_lure.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/fisher_lure.png) | `a106.png` |
| 107 | 霧海の瓶詰船 | [mist_bottle.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/mist_bottle.png) | `a107.png` |
| 108 | 氷晶の薔薇 | [ice_rose.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/ice_rose.png) | `a108.png` |
| 109 | 翡翠の亀 | [turtle_brooch.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/turtle_brooch.png) | `b018.png` |
| 110 | 水底の鐘 | [drowned_bell.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/drowned_bell.png) | `a110.png` |
| 111 | 旅する宿屋 | [snail_home.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/snail_home.png) | `a111.png` |
| 112 | 切り株の精 | [wood_spirit.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/wood_spirit.png) | `a112.png` |
| 113 | 森王の角 | [deer_antler.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/deer_antler.png) | `a113.png` |
| 114 | 緑銅の松ぼっくり | [pine_jewel.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/pine_jewel.png) | `a114.png` |
| 115 | 森番の蜜壺 | [honey_jar.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/honey_jar.png) | `a115.png` |
| 116 | 眠りヤマネ | [sleeping_mouse.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/sleeping_mouse.png) | `a116.png` |
| 117 | 森番のパチンコ | [seed_sling.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/seed_sling.png) | `c019.png` |
| 118 | 追い風の風車 | [wind_pinwheel.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/wind_pinwheel.png) | `a118.png` |
| 119 | 銀糸の蜘蛛 | [spider_silk.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/spider_silk.png) | `a119.png` |
| 120 | 古代シダの化石 | [fern_fossil.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/fern_fossil.png) | `c022.png` |
| 121 | 星雲の水晶球 | [oracle_orb.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/oracle_orb.png) | `a121.png` |
| 122 | 勝負師の輪 | [loaded_wheel.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/loaded_wheel.png) | `a122.png` |
| 123 | 福呼びの蹄鉄 | [lucky_horse.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/lucky_horse.png) | `c020.png` |
| 124 | 禁書の羽根ペン | [raven_quill.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/raven_quill.png) | `a124.png` |
| 125 | 反響の角笛 | [echo_horn.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/echo_horn.png) | `a125.png` |
| 126 | 道化の王冠 | [false_crown.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/false_crown.png) | `a126.png` |
| 127 | 継ぎ目の仮面 | [broken_mask.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/broken_mask.png) | `b019.png` |
| 128 | 商人の算盤 | [ledger_abacus.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/ledger_abacus.png) | `a128.png` |
| 129 | 青い鳥の籠 | [bluebird_cage.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/bluebird_cage.png) | `a129.png` |
| 130 | 時計師の義眼 | [clockwork_eye.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/clockwork_eye.png) | `a130.png` |
| 131 | 墓守の蝋燭 | [grave_candle.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/grave_candle.png) | `a131.png` |
| 132 | 亡者の酒杯 | [ivory_cup.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/ivory_cup.png) | `a132.png` |
| 133 | 宵闇の外套 | [bat_cloak.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/bat_cloak.png) | `a133.png` |
| 134 | 亡霊の握り石 | [bone_hand.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/bone_hand.png) | `a134.png` |
| 135 | 亡霊の鎖 | [phantom_chain.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/phantom_chain.png) | `b020.png` |
| 136 | 冥府の百合 | [black_lily.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/black_lily.png) | `a136.png` |
| 137 | 門番の角兜 | [keeper_helm.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/keeper_helm.png) | `a137.png` |
| 138 | 腹ペコの小箱 | [hollow_coffer.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/hollow_coffer.png) | `a138.png` |
| 139 | 火の鳥の尾羽 | [phoenix_plume.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/phoenix_plume.png) | `a139.png` |
| 140 | 暁の香炉 | [dawn_censer.png](../../art/source/_prototypes/2026-12-16-pixellab-relics/relics/dawn_censer.png) | `a140.png` |

## 検証結果

| 確認 | 結果 |
| --- | --- |
| Client | `tsc -b --force`、変更したE2Eの個別型検査、テスト2ファイルのESLint、`npm run build` 合格。Viteの設定ファイル内の拡張子と500 kB超のチャンクに関する警告あり |
| Vitest | 6ファイル57件合格。対象は `actorVisualManifest`、`idlePhase`、`motionPresentation`、`PhaseMarks`、`adoptedArt`、`useRelicCatalog`。ストライカー3人の閉眼コマが待機1周に1回現れる検査を追加 |
| .NET | `dotnet build --artifacts-path tmp/adopt-blink-1219/build -m:1 --disable-build-servers` 成功。NuGetの脆弱性情報取得失敗（NU1900）と既存のCS8602あり |
| xUnit | Coreの `RelicDefinitionTests`、`RelicJsonLoaderTests`、`DataCatalogTests` 計23件、Serverの `CatalogControllerTests` 14件合格 |
| Playwright | [素材テスト](../../src/Client/e2e/content-assets.e2e.ts)に閉眼シートの検査を追加。`npx.cmd playwright test e2e/content-assets.e2e.ts` は `spawn EPERM` で開始前に停止。再実行の承認要求が失敗し、ブラウザー接続も許可されず、実画面は未確認。5115に待ち受けなし |
| Git | `git diff --check` 合格。無関係な未追跡ファイルは対象外 |

WindowsでViteのドライブ照会に権限エラーが出たため、検証時だけ既存の `tmp/bp-no-drive-map.cjs` を使用し、Vitestは `--pool=threads --maxWorkers=4` で実行した。全件テストと長時間対戦は実施していない。

## 開発サーバーと受け渡し

- **再起動は未実施。** Windowsの開発用タスクの参照はアクセス拒否。再起動と別ポートでの常駐確認の承認要求も失敗した。既存の5114（PID 77804）と5173（PID 333248）は停止せず維持した。
- 19:42:44と19:43:34に独立したプロセスで各HTTP接続を閉じて確認した。5173のトップと両ポートの公開カタログはHTTP 200。カード249種、レリック53種の応答は直接・Vite経由でバイト一致し、IDは組込定義と一致した。5173から7人の待機・閉眼・攻撃・被弾に使うPNG16枚を読み、`public` と本番ビルド `dist` の両方とバイト一致した。これは既存プロセスの確認であり、再起動後の常駐や実行バイナリのコミットまでは未確認。
- 元の作業フォルダーの `.git` が読み取り専用で、書き込み承認を取得できなかった。コミットとpushには同じ基点から作った `tmp/blink-pixellab-adopt-20261219.git` の `master` を使用。元のローカル `master` は `18dc0e04` のまま、作業フォルダーには取り込み済みと同じ差分が残る。

## 所要時間と使用量

19:35:24開始、19:45:05集計。所要9分41秒。Codexの週間使用率は最初の記録44%から44.0%で、表示上の増分は0.0ポイント。このセッションの累計は入力5,136,308トークン（うちキャッシュ5,013,984）、出力17,727、合計5,154,035。集計後の報告書保存、push、最終照合と返信は含まない。PixelLabの追加生成は0回。
