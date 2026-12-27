# エンジン第2バッチ 受け渡し報告（2026-12-27）

対象は `tmp/engine-20261227b`、基点は `2f84400d7da3b18595e92c12f0796243e7c755fb` に作業開始時の未コミット分を含めたもの。5課題を実装した。実ブラウザでの確認は Playwright の起動制限により未了。全件検査の失敗と切り分け結果は後述。

- テキストは [2026-12-27-codex-engine-batch2-handoff.patch](2026-12-27-codex-engine-batch2-handoff.patch) に65件。新規・差し替えPNGは末尾に73件。パッチ本体のパスは `docs/agent-log/2026-12-27-codex-engine-batch2-handoff.patch`。
- [指示書](2026-12-27-codex-engine-batch2-instruction.md)・[進捗](2026-12-27-codex-engine-batch2-progress.md)・本報告を新規テキストとして収録した。[伝説の比較シート](2026-12-27-codex-engine-batch2-legend.png) もPNGのコピー対象。
- 本体・他ツリー・公開環境には変更なし。再公開、ステージ、コミット、push、5114・5173・4173の停止・再起動なし。ルートと Server の `data-local/dev-overrides/` は作業開始時に存在せず、管理画面から移す差分はない。

## 1. 複数人での商人取引

ソロ・ルーム共通でパーティーが2人以上の時だけ取引を表示する。ソロの同一操作者が扱う仲間と、ルームでCPU操作中の仲間は、相手と金額を見て決済ボタンを押すと成立する。自分の操作する相手からの返答待ちが発生しないようにした。別席の人間は従来どおり承認が必要。人間とCPUが混在する時はどちらに頼むか選べる。

- 在庫は依頼者のもの。「おごる」は本人の残高から支払い、相手が取得。「ねだる」は相手が支払い本人が取得。「削除をねだる」は相手が支払い、本人のデッキ・削除済み枠・次回削除料だけに反映される。
- 既存の reserve に任意の `immediateMemberId` を追加。操作主体は認証したランと操作中メンバー・ルーム席で決め、ソロ判定はサーバーが行う。Server と Core で人数を検査し、自己・不在のID・退店済み・別の人間席への即決・宛先不一致を拒否。品切れ、価格、残高、削除対象、レリック所持、受取人の収納可否を照合。満杯時は廃棄ゾーンと返金なしを示し了承を求める。
- 即時分は既存のラン排他内で予約時と同じ検査から共通の決済まで進み、成功時だけ保存。保留レコードを残さず、同じ在庫・削除枠の同時送信は片方だけ通る。別席の予約、先着支払い、贈答の受諾・辞退、2分の期限、切断・離店・取消時の解除、同期は既存処理を使う。セーブ形式変更なし。

## 2. 開発版の通常12人

`src/Server/appsettings.Development.json` の PlayableIds に `guardian_mireille`、`enhancer_lyra` を追加。共通・Share設定には変更なし。Share環境相当のテストでソロ・ルームともセラ、シオン、カインの3人に限定。つかさはチュートリアル専用のまま。

- 両者とも基本攻撃2、基本防御2、クラス初期札5種6枚の計10枚で全IDが実在。他の初期デッキと同水準で役割に合うため、既存データと数値を試遊用の仮性能として採用。実戦バランスは未確定。
- ミレイユは `guardian_basic_` に続く cover_line、defensive_form、foothold、brace_bridge、return_cut×2。積層装甲で堅持、守護配置でブロックと護衛、鉄壁反攻で全員にブロックを加え本人のブロック分の攻撃を出すことを検査。
- リラは `enhancer_basic_` に続く afterglow_hymn、preparation、self_attunement、morning_note×2、petal_dance。治癒の音色の回復・共鳴、自己調律で味方にも攻勢、調和による全体ブロック、生命交響曲の再生・元気とゲージ消費を検査。
- 開発版の一覧と図鑑で12人の順序、選択可否、デッキを突合し12人でラン開始。2人の初期手札各5枚、クラス報酬3択から1枚を受け取りデッキ11枚をAPIで検査。初期手札と報酬は別ケースで、勝利は試験用の `battle/win` を利用。戦闘中の効果はCoreで個別に確認した。
- 各キャラ20/20/20/3、ユニバーサル10/10/10/1を維持。カードの枚数・分類・効果は変更していないため査定の再生成は不要。顔・高精細顔・立ち絵・戦闘・クローズアップ・紹介素材は両者とも確認した範囲で不足なし。試遊E2Eの一覧に2人を追加した。

## 3. 新しい所持品とイベント

| 区分 | 追加 | 追加後 | 新規分のレア度 |
|---|---:|---:|---|
| レリック | 12 | 65 | Common 5、Rare 5、Epic 2 |
| 薬 | 4 | 19 | Common 1、Rare 2、Epic 1 |
| 薬以外の消耗品 | 4 | 7 | Common 3、Rare 1 |
| イベント | 6 | 35 | common 3、uncommon 2、rare 1 |

すべて既存の効果・条件で表現した。新規分について組込データの名前、ID、レリック・品物の効果とイベントの選択効果の組み合わせを既存分と突合し重複なし。序盤から選択肢が増えるようCommonを多めにし、複数の強い効果は上位に置いた。強さは仮置き。

- レリックは戦闘開始時に発動。開始候補5・9・5種は変更せず、予約19種を除く通常46種に含める。所持済みは通常抽選から除外。消耗品はすべて戦闘中の単体指定で、薬は縦2マス、それ以外は1マス。強化IDの末尾は `+`、同じ絵と形で効果を2度適用。薬のイベントの抽選や強化には薬だけを含める。
- イベントは第1〜2幕・全幕・第2〜3幕へ各2件。幕別候補は合計23・30・23件。選択肢は表の2つと無条件で去る1つ。ダメージ+1を最低HP、支払額を最低ゴールドとし、現在の10倍化後の金額に合わせた。瑠璃の窯400G、星紡ぎの機織り台1,400Gは基準額の80〜120%から10G刻みで抽選。寄付300Gと供え物650Gは固定。
- 透過の4列5行のアトラスを余白で分割し、原本20点と32×32の同名アイコン20点を作成。図鑑・商人・報酬が使う共通の画像解決とファイル存在を検査。各イベント専用の原画6点を残し、全景を480×320にした配布版は指定の `src/Client/public/backgrounds/events/` と現行の参照先 `src/Client/public/assets/backgrounds/events/` の両方に同じデータを配置。生成不足・既存背景の転用・出現保留はなし。

### 追加26件

| ID | 名前 | レア度 | 効果・選択肢 | 入手・出現経路 |
|---|---|---|---|---|
| `tide_shell` | 潮騒の貝殻 | Common | 戦闘開始時に自身に耐性1 | 宝箱・商人・レリック獲得イベント |
| `falcon_whistle` | 隼の呼び笛 | Common | 戦闘開始時に自身に洞察1 | 宝箱・商人・レリック獲得イベント |
| `garnet_clasp` | 柘榴石の留め具 | Common | 戦闘開始時に敵全体に手薄1 | 宝箱・商人・レリック獲得イベント |
| `sage_wreath` | 薬草の花冠 | Common | 戦闘開始時に自身に再生1・耐性1 | 宝箱・商人・レリック獲得イベント |
| `azure_sundial` | 蒼晶の日時計 | Common | 戦闘開始時に自身に元気1・反射1 | 宝箱・商人・レリック獲得イベント |
| `sun_antler` | 日輪の枝角 | Rare | 戦闘開始時に自身に攻勢1・守勢1 | 宝箱・商人・レリック獲得イベント |
| `obsidian_knight` | 黒曜の騎士駒 | Rare | 戦闘開始時に自身に守勢1・バリア1 | 宝箱・商人・レリック獲得イベント |
| `frost_cone` | 霜松の実 | Rare | 戦闘開始時に敵全体に萎縮1・毒3 | 宝箱・商人・レリック獲得イベント |
| `sunset_opal` | 夕映えの蛋白石 | Rare | 戦闘開始時に敵全体に火傷4 | 宝箱・商人・レリック獲得イベント |
| `silver_psaltery` | 白銀の竪琴 | Rare | 戦闘開始時に自身に熟練1・元気1 | 宝箱・商人・レリック獲得イベント |
| `dawn_coronet` | 暁翼の宝冠 | Epic | 戦闘開始時に自身に復活12・耐性1 | 宝箱・商人・レリック獲得イベント |
| `night_armillary` | 宵星の天球儀 | Epic | 戦闘開始時に自身に洞察2・バリア1・元気1 | 宝箱・商人・レリック獲得イベント |
| `mist_potion` | 霞のポーション | Common | 味方単体に守勢2 | 戦闘報酬・商人・薬のイベント |
| `flare_potion` | 火翼ポーション | Rare | 味方単体に攻勢1・追撃1 | 戦闘報酬・商人・薬のイベント |
| `dusk_potion` | 薄暮のポーション | Rare | 敵単体に萎縮2・手薄2 | 戦闘報酬・商人・薬のイベント |
| `starlight_potion` | 星灯ポーション | Epic | 味方単体にバリア2・再生4 | 戦闘報酬・商人・薬のイベント |
| `blue_ribbon` | 青絹のリボン | Common | 味方単体に反射2 | 戦闘報酬・商人 |
| `crackle_tube` | 雷鳴筒 | Common | 敵単体に手薄2 | 戦闘報酬・商人 |
| `violet_incense` | 紫紺の香 | Common | 敵単体に萎縮2 | 戦闘報酬・商人 |
| `amber_comb` | 琥珀の蜜房 | Rare | 味方単体に再生3・元気1 | 戦闘報酬・商人 |
| `dew_orchard` | 朝露の果樹園 | common | 肩車をする（HP10回復、最大HP+2） ／ 枝を揺すって収穫を手伝う（4ダメージ、550ゴールド） | 「？」のイベント（第1・2幕） |
| `windmill_hill` | 風車の丘 | common | 軸を押し戻す（5ダメージ、次の2戦で攻撃力+2） ／ 風車の修繕に寄付する（300ゴールド、HP16回復） | 「？」のイベント（第1・2幕） |
| `glass_kiln` | 瑠璃の窯 | uncommon | 雲を閉じ込めた瓶を買う（400ゴールド、霞のポーション） ／ 火床の番を引き受ける（7ダメージ、火翼ポーション） | 「？」のイベント（第1・2・3幕） |
| `tide_stairs` | 潮の階段 | common | 貝に耳を当てる（次の戦闘でドロー+1、守備力+2） ／ 波の下に潜る（9ダメージ、コモンレリックと200ゴールド） | 「？」のイベント（第1・2・3幕） |
| `star_loom` | 星紡ぎの機織り台 | rare | 金糸を買い足して織り上げる（1400ゴールド、エピックレリック） ／ 流れ星の糸を結ぶ（8ダメージ、次の2戦でエナジー+1） | 「？」のイベント（第2・3幕） |
| `ember_ferry` | 火の河の渡し場 | uncommon | 河の神に金貨を捧げる（650ゴールド、最大HP+6、HP8回復） ／ 岩場を駆け抜ける（6ダメージ、次の戦闘で敵全体に萎縮2・手薄1） | 「？」のイベント（第2・3幕） |

## 4. 本人レジェンダリーの絵

![セレスとリラの旧版・候補01～03を実際のスキル枠と伝説枠で比較](2026-12-27-codex-engine-batch2-legend.png)

| 本人・管理番号・カードID | 原本 | 表示用 | 採用 |
|---|---|---|---|
| セレス「黎明の灯」EXVLS02 `enhancer_ceres_legend_dawn_lamp` | `art/source/cards/art-full/enhancer_ceres_legend_dawn_lamp.png` | `src/Client/public/assets/cards/art-full/enhancer_ceres_legend_dawn_lamp.png` | 01 |
| リラ「銀河の奏で」EXVLS01 `enhancer_lyra_legend_galaxy_song` | `art/source/cards/art-full/enhancer_lyra_legend_galaxy_song.png` | `src/Client/public/assets/cards/art-full/enhancer_lyra_legend_galaxy_song.png` | 03 |

- 旧原画の本人、衣装、小道具、色調は維持し、上に空を広く描いて顔の位置を下げた。元絵を切り取らず全景を112×157に収め、実際の2枚の枠を合成して見える範囲（中央のおおむねy=33〜90）を確認。カードや札の描き込みなし。
- セレス01は両目から顎までが中央に収まり、白百合が青い空から浮き、灯と顔が分かれて読み取れる。リラ03は顔と金の竪琴がともに枠の中で見え、髪と星の流れも残る。両方とも候補PNGと原本・表示用が同一。
- 比較用6枚は `art/source/_prototypes/2026-12-27-legend/` の `ceres1.png`〜`ceres3.png` と `lyra1.png`〜`lyra3.png`。旧版4点は `art/source/_archive/2026-12-27-legend/` の下に上表の各相対パスをそのまま付け、作業前と同じバイト列で保存した。

## 5. 商人在庫生成の軽量化

対象はCoreの `MerchantInventoryGenerator.Generate`。開始時のデータで在庫1回あたり約161µs、21KBの割り当てがあり、全カードの整列と抽選時のリストの複製を削減した。先に対象をクラス・ユニバーサルに振り分け、それぞれ従来の比較規則で安定ソート。抽選時はローカルの候補リストをそのまま消費する。レリックと消耗品も余分なコピーを省いた。

| 同じ組込データでの在庫生成 | 変更前 | 変更後 | 減少率 |
|---|---:|---:|---:|
| 中央値 µs/回 | 161.449 | 57.806 | 64.2% |
| 割り当て B/回 | 21,080 | 12,360 | 41.4% |

- 前後各1回、.NET 10 Release、`DOTNET_TieredCompilation=0`。キャラID順に通常12人を巡回し、`SequentialRng(20261227)` で1,200回の予熱と一致確認後、各6,000回×5区間。時間は Stopwatch、割り当ては GetAllocatedBytesForCurrentThread。各区間のµs/回は前 162.887、155.218、167.785、161.449、156.855、後 58.630、57.486、58.852、57.549、57.806。
- 在庫と生成直後の乱数を毎回記録した1,200組のJSONのSHA-256は両方とも `9e922b4ee70dee6f4b1235b55430bf3b7a016d3f757257aef9c37a713dc1d6f2`。軽量化だけを比較できるよう両側とも追加前のカード474、レリック53、消耗品18で計測した。コンテンツ追加後は抽選母集団が広がる。CPUの評価・探索上限・乱数手順・保存形式・画質・演出は変更していない。
- 再現用は作業ツリーの `tmp/engine-check-20261227b/` に保存。環境変数を上記に設定し、同ディレクトリを起点に `dotnet run -c Release --project bench/Bench.csproj` と `dotnet run -c Release --project bench/Optimized.csproj` を順に実行する。共通の `bench/Program.cs`、参照先 `before/src/Core` と `optimized/src/Core`、結果 `before.log` と `after.log` は受け渡し対象外。

## テストと切り分け

ビルド・ログは `tmp/engine-check-20261227b/` 下に隔離し、.NET は `--artifacts-path` と `-m:1` を使用。テストプロセスだけWindows EventLog出力を無効化。Clientは `src/Client` で `npx vitest run --configLoader native --pool=threads --maxWorkers=4` を使用した。全件は各1回、個別確認とは件数が重なる。

| 範囲 | 結果 |
|---|---|
| dotnet test 全件、Core | 3,320件全件成功。CpuSearchContentSmokeTests、カタログ、戦闘、クラス・汎用プール、報酬、イベント、所持品、商人、保存を含む |
| dotnet test 全件、Server | 743件中740成功、1失敗、既存2スキップ。下記の保存先分離後に該当クラス2件成功 |
| Vitest 全件 | 243ファイル中241成功、2失敗。3,109件中3,105成功、1失敗、3スキップ。下記の個別確認で35件と5件成功 |
| 関連確認 | 商人・ルーム・試遊・図鑑・データ・取得経路などでServer 121成功。修正後の重点確認はCore 33、Server 19成功。Vitestは19ファイル337成功、最終の重点4ファイル46成功 |
| 静的検査 | `npx tsc -b`、変更したTS/TSX計9ファイルのESLint、`node tools/card-codes.mjs --check` 成功 |
| Playwright | character-layout、character-trial、merchant、party-run、room-run の5ファイル14件を列挙。実行0件。隔離した5296・5297を指定した起動で `spawn EPERM`。権限を付けた再試行は自動承認処理で `approval request failed` となり実行されず、詳細理由の通知なし。追加試行なし。5115・5296・5297に待受の残存なし |

1. Server全件で `MapGeneratorDiTests.IDungeonMapGenerator_Resolves` がテスト用キー保存時の File.Move でアクセス拒否。プロセス内の `DataStorage__RootDirectory` を `tmp/engine-check-20261227b/di-local` に限定して該当クラスを再検査し2/2成功。既存スキップは `NonBattleMoveTests` のイベント・宝箱各1件。
2. `V2App.test.tsx` のhostLeft通知で接続モックが呼ばれる前に参照され、全件時に1件失敗。ファイル単独では無変更で35/35成功。並列時だけの失敗の根本原因は未確定。
3. `skinBundles.test.ts` では本番ビルド前にViteの設定読込が `spawn EPERM` で止まり3件スキップ。作業用 `isolate.mts` で設定を直接読み込み、テスト中のbuildだけ `configFile: false` と `preserveSymlinks: true` を与えて5/5成功。リポジトリのビルド設定や検査内容は変えていない。標準の設定読込経路は未確認。
4. 途中の検査で旧ロック状態を前提にしたテスト、テスト用の人数上限1、リラのゲージの期待値、対象範囲の型、薬15件の固定値を修正した。開発版のロック検査はShare環境で維持。複製時に欠けていた依存内のdistはローカルキャッシュとロックファイルを照合し、tmp内でオフラインインストールした不足分を補完した。依存定義・ロックファイルの変更なし。

## 表示側の変更と実画面での確認点

- 競合注意箇所は `src/Client/src/v2/run/MerchantLayer.tsx` と `src/Client/src/screens/MapScreen.tsx`。取引を渡す人数条件と操作メンバーの指定のみ。`src/Client/src/components/MerchantTrade.tsx` に即決相手・支払者・満杯確認を集約。`src/Client/src/api/merchant.ts` は追加引数の送信、`src/Client/src/components/ambient/ambientScenes.ts` は専用背景6件の登録。残りのClientテキストはテスト4本。商人の `MerchantScreen.tsx`、`v2/styles/run.css`、他のCSS、共通フレーム、表示側の軽量化には手を加えていない。
- **マスター実画面確認** ① ソロ1人で取引が出ないこと、2人で操作メンバーを替え三種の即決と残高・削除料・満杯時の了承を確認。② ルームで人間への依頼は承認待ちになり、CPUには即決できること。③ 開発版12人の選択と図鑑、2人の戦技・奥義と報酬。④ 商人・図鑑・報酬で新アイコンと薬の強化表示、6背景と各選択肢の可否。⑤ 伝説2枚の両目と顎が実機の通常・拡大表示で収まること。新旧UI両方、特に狭い画面で相手選択を確認。
- 素材不足は見つからなかった。実機確認、長期的なバランス評価、CI、本体統合と公開は実施していない。探索上限・重みの比較は行っていない。

## 適用確認と取り込み時の注意

1. 開始時のSHA-256一覧は `tmp/engine-check-20261227b/baseline.json`（8,497ファイル、一覧自体のSHA-256は `ede87946411763b604ad6d851a4a225ad4a31a27140c32b2aec1260b56220b17`）。既存の未コミット変更を含む実ファイルから差分を作った。GitのHEADとの差分をそのまま使わない。
2. 指示書はこの複製には開始時から存在したため元のハッシュを照合し、配布時だけ新規扱いとした。検証先には残り8,496件を複製。UTF-8・LFのテキストパッチに対し `git apply --check` と `git apply` をインデックスを使わずに行い、テキスト65件をSHA-256照合した。受け側に同名の指示書が既にある場合は内容の一致を確認し、その1件だけ `--exclude` で外す。
3. 末尾一覧からPNGをコピーし全73件をSHA-256照合。内訳は所持品40、イベント18、採用4、退避4、候補6、比較1。差し替え対象4件は受け側の旧データが対応する退避版と同一かを確認してから扱う。他の新規PNGも衝突時に別の絵を上書きしない。
4. 検証先の既存未変更分も含め8,594件を照合し一致。パッチ自身は検証先に含めない。依存物、ローカルデータ、ビルド出力、ログ、計測や検証用のtmp配下は配布しない。

## 生成指示の控え

内蔵の画像生成を使用。伝説は旧原画を参照し、下記の共通文中で人物と番号に対応する部分を置換。背景6枚は1件ずつ、所持品は透過アトラス1枚を生成した。

```text
Identity-preserving redraw, original JRPG game illustration. Match the provided reference image exactly in character, palette, costume, props, expressive face, 3.5 heads tall chibi proportions, and polished jewel-like Japanese pixel art style. Single full bleed vertical illustration aspect 112:157. CRITICAL framing change: camera pulled back with a large expanse of beautiful open sky above her. Top 25% ONLY sky and clouds, no part of her head there. Place center of her entire face at x=50%, y={Y} from top of illustration, keep both eyes, chin, head and hair ornament between y=25% and y=54%. Full figure {pose}, feet near bottom. {hero} Strong outlines, rich pixel clusters readable at 112x157. No cards, paper, text, runes, borders, panels or UI. Preserve art direction.

ceres {hero} = Ceres, wavy pink hair, green eyes, white lily in hair, white hooded veil and ivory robe with gold embroidery, holding radiant golden lamp at her right. Dawn above the deep blue sea, white lilies, ribbons of gold light.
lyra {hero} = Lyra, wavy lavender hair, amethyst eyes, deep purple bard dress and boots, holding golden hand lyre, spiral of luminous violet stardust and stars over an indigo lake with mountains and sunset.
01 {Y} = 39% / {pose} = floats in a graceful slight turn
02 {Y} = 42% / {pose} = floats looking serenely toward viewer
03 {Y} = 40% / {pose} = floats with wind billowing through her hair

Single 3:2 landscape background, edge to edge without frame. {scene} Beautiful original Japanese fantasy RPG event environment, hand-crafted pixel art, bold shapes, richly shaded clusters of pixels, atmospheric perspective, layered foreground and background, luminous color accents and moody deep shadows, evocative of a 32-bit game scene at 480x320. Strong focal point near center. No people, no words, no symbols or interface, no borders, no cards.

dew_orchard {scene} = Orchard of giant dew pears glowing gold on mossy branches, a wicker basket and a tiny ladder, morning mist.
windmill_hill {scene} = White windmill atop a breezy hill in a field of rye at sunset, flour sacks and wheat sheaves in foreground.
glass_kiln {scene} = Azure glassblower's furnace in a stone workshop, colorful flasks catching orange firelight, long blowpipe.
tide_stairs {scene} = Flooded marble stairway to a ruined sea temple, a silver conch on the steps, turquoise waves, dramatic sky.
star_loom {scene} = An enchanted ornate golden weaving loom weaving starlight into blue cloth inside a roofless tower above clouds, violet night.
ember_ferry {scene} = A solitary black skiff moored near a brass pier on a river of lava in a basalt gorge, glowing red lanterns.

Transparent RPG inventory sprite atlas, exactly FOUR columns by FIVE rows (20 objects total) evenly spaced on a portrait canvas aspect 4:5. One isolated highly readable JRPG pixel art sprite centered in each equal square cell, objects occupy 72% of each square, transparent margins on every side. Clear dark navy outline, luminous saturated colors, crisp highlights. No shadows outside sprites, NO tiles, no words, no borders. Order by row left to right:
Row 1: turquoise seashell, silver eagle whistle, red garnet brooch, green herb wreath.
Row 2: blue crystal sundial, golden antler, black obsidian chess knight, silver snowy pinecone.
Row 3: blazing orange opal, silver lyre with blue strings, winged gold crown, violet celestial globe on a gold stand.
Row 4: four distinct corked potion bottles (turquoise teardrop shaped, red double bulb, dark purple round with spikes, golden star shaped).
Row 5: blue silk ribbon, red firecracker, purple incense stick in small gold bowl, golden honeycomb.
All 20 centered and fully visible.
```

## テキスト変更ファイル一覧（65件）

既存 36 件

```text
AGENTS.md
CLAUDE.md
docs/current-art-asset-spec.md
docs/current-backpack-spec.md
docs/current-character-class-card-pool-spec.md
docs/current-characters-and-class-cards.md
docs/current-events.md
docs/current-gold-spec.md
docs/current-multiplayer-room-spec.md
docs/current-party-run-foundation-spec.md
docs/current-relic-potion-event-catalog.md
docs/current-sharing.md
docs/current-ui-v2-spec.md
src/Client/e2e/character-trial.e2e.ts
src/Client/src/api/merchant.test.ts
src/Client/src/api/merchant.ts
src/Client/src/components/MerchantTrade.tsx
src/Client/src/components/ambient/ambientScenes.ts
src/Client/src/presentation/adoptedArt.test.ts
src/Client/src/screens/MapScreen.tsx
src/Client/src/v2/run/MerchantLayer.test.tsx
src/Client/src/v2/run/MerchantLayer.tsx
src/Core/Merchant/MerchantInventoryGenerator.cs
src/Core/Merchant/MerchantTrades.cs
src/Server/Controllers/MerchantController.cs
src/Server/Dtos/MerchantTradeDto.cs
src/Server/appsettings.Development.json
tests/Core.Tests/Battle/Engine/CharacterTrialTests.cs
tests/Core.Tests/Data/EmbeddedDataLoaderTests.cs
tests/Core.Tests/Events/EventExpansionTests.cs
tests/Core.Tests/Run/BackpackTests.cs
tests/Server.Tests/Controllers/AdminInventoryStageTests.cs
tests/Server.Tests/Controllers/CharacterTrialApiTests.cs
tests/Server.Tests/Controllers/GuardianTrialApiTests.cs
tests/Server.Tests/Controllers/MerchantTradeTests.cs
tests/Server.Tests/Controllers/PlaytestRunTests.cs
```

新規 29 件（指示書を含む）

```text
docs/agent-log/2026-12-27-codex-engine-batch2-instruction.md
docs/agent-log/2026-12-27-codex-engine-batch2-progress.md
docs/agent-log/2026-12-27-codex-engine-batch2-result.md
src/Core/Data/Events/dew_orchard.json
src/Core/Data/Events/ember_ferry.json
src/Core/Data/Events/glass_kiln.json
src/Core/Data/Events/star_loom.json
src/Core/Data/Events/tide_stairs.json
src/Core/Data/Events/windmill_hill.json
src/Core/Data/Potions/amber_comb.json
src/Core/Data/Potions/blue_ribbon.json
src/Core/Data/Potions/crackle_tube.json
src/Core/Data/Potions/dusk_potion.json
src/Core/Data/Potions/flare_potion.json
src/Core/Data/Potions/mist_potion.json
src/Core/Data/Potions/starlight_potion.json
src/Core/Data/Potions/violet_incense.json
src/Core/Data/Relics/azure_sundial.json
src/Core/Data/Relics/dawn_coronet.json
src/Core/Data/Relics/falcon_whistle.json
src/Core/Data/Relics/frost_cone.json
src/Core/Data/Relics/garnet_clasp.json
src/Core/Data/Relics/night_armillary.json
src/Core/Data/Relics/obsidian_knight.json
src/Core/Data/Relics/sage_wreath.json
src/Core/Data/Relics/silver_psaltery.json
src/Core/Data/Relics/sun_antler.json
src/Core/Data/Relics/sunset_opal.json
src/Core/Data/Relics/tide_shell.json
```

## PNG のコピー一覧（73件）

SHA-256、半角空白2つ、ツリールート基準の相対パス。原本・配布用・候補・比較・旧版を同じ相対パスへコピーする。

```text
bc982a429a958d8ce1658ccdbe21c5f02d511f507a94ce45d9d9f008ec1f822c  art/source/_archive/2026-12-27-legend/art/source/cards/art-full/enhancer_ceres_legend_dawn_lamp.png
2b7e468f6626726cfca2a60d3070f951aec3ad0e8902bd8fea3357d67b7bb1f7  art/source/_archive/2026-12-27-legend/art/source/cards/art-full/enhancer_lyra_legend_galaxy_song.png
bc982a429a958d8ce1658ccdbe21c5f02d511f507a94ce45d9d9f008ec1f822c  art/source/_archive/2026-12-27-legend/src/Client/public/assets/cards/art-full/enhancer_ceres_legend_dawn_lamp.png
2b7e468f6626726cfca2a60d3070f951aec3ad0e8902bd8fea3357d67b7bb1f7  art/source/_archive/2026-12-27-legend/src/Client/public/assets/cards/art-full/enhancer_lyra_legend_galaxy_song.png
d0dc969222d59cb080e9e75dd865630abff6be067fbed1571480868515414969  art/source/_prototypes/2026-12-27-legend/ceres1.png
dcbcb47e3882ca3d456387c1ae9b7ec6a0afccde67d16583a8d59f784377895c  art/source/_prototypes/2026-12-27-legend/ceres2.png
f502b74ede12016d9796e75d70101839173df2c1a28f70a5ac2d3641d8b898af  art/source/_prototypes/2026-12-27-legend/ceres3.png
d35fb913a135bb19e24ab60fb2d319646ea16148363cbf608a04b58ba0bd876c  art/source/_prototypes/2026-12-27-legend/lyra1.png
99015a8bf95e85ed2af98001039bfa02b4da3143701a2b3d4754463f20790b24  art/source/_prototypes/2026-12-27-legend/lyra2.png
045a5356ee157103b0bd15c69b1540e2d081cdf929d3c91de57d041901d39968  art/source/_prototypes/2026-12-27-legend/lyra3.png
9684b29bc72c903cd860be86dbfdacc2e0c5ab3bc4656e6ff5687813281f2d49  art/source/backgrounds/events/dew_orchard.png
84cf3ba2be9b8b41ee66e185bdbb41a67fe6cef10977c0d80a56948bba0b329b  art/source/backgrounds/events/ember_ferry.png
a0c9a60dbc2c59a647641cad50a05719136486fd5696b23a9ac65b8f523fd10c  art/source/backgrounds/events/glass_kiln.png
87071353e8b83d221d52bc8d0b3bd2aff2ab38f56bd22f2512ad36e3d29c8cb2  art/source/backgrounds/events/star_loom.png
ac50d639777537252752df73b5882a6476c61d73aab88ca4c271a9a36159d764  art/source/backgrounds/events/tide_stairs.png
ed18e5d2af2c70f8196509d0b09a1fc386c5181ee2ba5ea761dcca0f783ff8ac  art/source/backgrounds/events/windmill_hill.png
d0dc969222d59cb080e9e75dd865630abff6be067fbed1571480868515414969  art/source/cards/art-full/enhancer_ceres_legend_dawn_lamp.png
045a5356ee157103b0bd15c69b1540e2d081cdf929d3c91de57d041901d39968  art/source/cards/art-full/enhancer_lyra_legend_galaxy_song.png
49c1aeaa2a0d8b7257a379eb2fc0882326226aa4f2b4719f1431c389f8ea0f30  art/source/icons/potions/amber_comb.png
f5076f19775a2e1fd4062b8296520d5e26ecff1eb8b7ce5676e97b64846e5e02  art/source/icons/potions/blue_ribbon.png
3357b32d473b75281bc0820337a5e76cc04733281b1c459a0a65b700846694d9  art/source/icons/potions/crackle_tube.png
3271a69e6f9c74114e14b5fb66e38a8ac4754c9928705d37c4f38f4736615df6  art/source/icons/potions/dusk_potion.png
66e864c9296a3aedc8926d241501b75d2655b8aae546e65503eaccbe05ea38a9  art/source/icons/potions/flare_potion.png
06576fbc209f18fc6ce2e96c13b5b228ea41d9258cf3c2ad83fef34076a279bb  art/source/icons/potions/mist_potion.png
4b4866745faec700254d741287e0de2b57ac1929e9af51df7a3cd378cea0d16e  art/source/icons/potions/starlight_potion.png
70b5c7fc86a2b6bea6bc11407732dfdf694af095778d47d21beae2a95f6b7739  art/source/icons/potions/violet_incense.png
7addbb96ac56bd588d0c26cbc610cae1ffaa5f68856bc160eda218981b43ffe9  art/source/icons/relics/azure_sundial.png
b6831ddd084d44ab1a091a043bedc5f53cdfd70909b67b5905072803aedb31f1  art/source/icons/relics/dawn_coronet.png
8831424b175c07ad3833df50155bf5cdb398c9506036c193564483eac5a4810c  art/source/icons/relics/falcon_whistle.png
442f8528f0367101f5d6b460decfd2d28ef02cedf504d32a4878bf5f93e03a42  art/source/icons/relics/frost_cone.png
3ff7b6ce5f62819d3de4777cb2d3e890b589efdce1cbb264efc43ce0c65041b0  art/source/icons/relics/garnet_clasp.png
828cdc30b5c4a050ff0edbbb1860c4d591481f58d75bf72445a9373fe9a60ae0  art/source/icons/relics/night_armillary.png
d5e9354118f8c6b403fcf13b2de51e464cfe4b28f6c9b33e51306f34207bb92d  art/source/icons/relics/obsidian_knight.png
b44623bed8c124d0945d3b2523ab1cc9cf98620e03e7c17665d6a1c416e5eb6a  art/source/icons/relics/sage_wreath.png
8c96d05b6984de7f791dff04f3e253faff20acc881f023a15224084f3f5b2966  art/source/icons/relics/silver_psaltery.png
6a5bfc8a30f38decb156d55faf558a9eb14fb34012b6d60ad01ebb21e5ff805a  art/source/icons/relics/sun_antler.png
9449b13d3462ec35dde5283c0e8e19151ca02745e685a15d82a814985aeadc31  art/source/icons/relics/sunset_opal.png
4918e74cda2fa8c3b390ec5d6c5d739474954a7dd36c0d353d31cea632af7aad  art/source/icons/relics/tide_shell.png
78c3a8925c92d419fb9b576f69f3a57eea7573aca7518442e641dc871c2a75e9  docs/agent-log/2026-12-27-codex-engine-batch2-legend.png
3335b8acd80c354ad81ed06787c878f72ebca5d410efa2ca0bd1d8455ac99e89  src/Client/public/assets/backgrounds/events/dew_orchard.png
049568aa108d7b898f4984e93e63f5a5acfe0cfcf7626d68c22ee5516460a664  src/Client/public/assets/backgrounds/events/ember_ferry.png
0558522125044c6edeb66c415bcf13256ca648483f9ab2e8a64987722ad597bc  src/Client/public/assets/backgrounds/events/glass_kiln.png
5925b6eea5aa8b457521d849064fff657c5422eda0e0532f1a8fd4f9e2b8ef1b  src/Client/public/assets/backgrounds/events/star_loom.png
bbb57c0974615112a77ca4a5b3c98b04b0c44fefbb5e55ec4fb74bfad25eb018  src/Client/public/assets/backgrounds/events/tide_stairs.png
e937ba6411915506782c69a167536f0959786c18f50b0946fc179964cfcc8c83  src/Client/public/assets/backgrounds/events/windmill_hill.png
d0dc969222d59cb080e9e75dd865630abff6be067fbed1571480868515414969  src/Client/public/assets/cards/art-full/enhancer_ceres_legend_dawn_lamp.png
045a5356ee157103b0bd15c69b1540e2d081cdf929d3c91de57d041901d39968  src/Client/public/assets/cards/art-full/enhancer_lyra_legend_galaxy_song.png
66edf6af301ed56b6a7bb71e9d4f45861de0c291bf77a40bc6320bf693dd31a4  src/Client/public/assets/icons/potions/amber_comb.png
2af334a5031cdbaeb2aa7c50c59e3f4a0072779bb1990c34395f79b4777547e4  src/Client/public/assets/icons/potions/blue_ribbon.png
c2d2019a72c19231b9416cae72757d91d50c17da6f3b1880c1b10dd7e9a73509  src/Client/public/assets/icons/potions/crackle_tube.png
1728571403c9820af763e4e4931ea8cd65befefefe69114464b71b93ef9bd36d  src/Client/public/assets/icons/potions/dusk_potion.png
6c63b2c11fd65b051349f284c73796616803806a81ce4ea8e1cb98f0dad691f6  src/Client/public/assets/icons/potions/flare_potion.png
bc9f20509552c8ffce3147ea0b70f42ff5b2b43be0fd33adb1f347416f82d5ec  src/Client/public/assets/icons/potions/mist_potion.png
0ade9f746de5cf221a54cd2a46259596dc47ab15adbb01c1374dc4ce3ed7992a  src/Client/public/assets/icons/potions/starlight_potion.png
3780b5d7ebad0d626df5eee0fda7732b300c2a98f325e02436b0c549544a1f5d  src/Client/public/assets/icons/potions/violet_incense.png
81c2fbe02a74b8408238edbb72f5269890be57b75d26cfd681137774aa1f8aa5  src/Client/public/assets/icons/relics/azure_sundial.png
613baa7a2b9f87e2e9fd95bbadab33b2ceb03d3d6126cfefca88a49aa4254892  src/Client/public/assets/icons/relics/dawn_coronet.png
cb29754aa9f85d173d64eb5554565a28b04ced2cd48aa62e9d087a1dbb18c8be  src/Client/public/assets/icons/relics/falcon_whistle.png
01fc09e75e53bbb6fa40172724439b68c5c270f3e76f882b0841ef1557fada62  src/Client/public/assets/icons/relics/frost_cone.png
ffa265aa6988bbbfd27218ea2177675811fa706090bd2f63bb093834a2538f13  src/Client/public/assets/icons/relics/garnet_clasp.png
7b9a24d7d92771fd957f85b11f653e4da5b38109d37dab6c1accae020d420818  src/Client/public/assets/icons/relics/night_armillary.png
59dde20d80e39efb8a250f7c8429d90d4ee7ea19fedfd1df51c69b5f09964425  src/Client/public/assets/icons/relics/obsidian_knight.png
ad33ebb066b0b712eeb83f957601e762cd0b0b5b8cdc4e459f3110385332169f  src/Client/public/assets/icons/relics/sage_wreath.png
8ca8eccf2d91dfc2fedd99b6679e6112d63bd0b8a088b61faf7cc752b71b0d1c  src/Client/public/assets/icons/relics/silver_psaltery.png
d455964fd5f146c0191df28444d78867f69996a77fc43dc99a016e6fd1f6ef64  src/Client/public/assets/icons/relics/sun_antler.png
967eb2fce222719f92be302e42dd109a1e64ec9059fcdfa4e9771dc3dd8de7d4  src/Client/public/assets/icons/relics/sunset_opal.png
f2bde84452cee2a09bac3ff0b1060430fbb58f6600b89a4f5fcbdb25b3adc6d7  src/Client/public/assets/icons/relics/tide_shell.png
3335b8acd80c354ad81ed06787c878f72ebca5d410efa2ca0bd1d8455ac99e89  src/Client/public/backgrounds/events/dew_orchard.png
049568aa108d7b898f4984e93e63f5a5acfe0cfcf7626d68c22ee5516460a664  src/Client/public/backgrounds/events/ember_ferry.png
0558522125044c6edeb66c415bcf13256ca648483f9ab2e8a64987722ad597bc  src/Client/public/backgrounds/events/glass_kiln.png
5925b6eea5aa8b457521d849064fff657c5422eda0e0532f1a8fd4f9e2b8ef1b  src/Client/public/backgrounds/events/star_loom.png
bbb57c0974615112a77ca4a5b3c98b04b0c44fefbb5e55ec4fb74bfad25eb018  src/Client/public/backgrounds/events/tide_stairs.png
e937ba6411915506782c69a167536f0959786c18f50b0946fc179964cfcc8c83  src/Client/public/backgrounds/events/windmill_hill.png
```
