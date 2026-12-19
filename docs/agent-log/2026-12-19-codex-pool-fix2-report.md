# ストライカーの報酬と図鑑の是正

2026-12-19 JST　基点 `master 90ecac7b`　実装 `fd0d63a4`

**セラ・シオン・カインの3人とも、通常報酬は各レア度20種、ボスのレジェンダリー候補は3種。** つかさ専用6種を保管し、ストライカー汎用6種を新設した。ストライカーで連環を付与するカードは0種。ユニバーサルのレジェンダリーは「黄金の夜明け」だけになった。

[スマホ用の選択表を開く（01〜09、PNG 1枚）](2026-12-19-pool-fix2/01-striker.png)　[旧名と原画の保管先](../../art/source/_archive/2026-12-19/pool-fix2/README.md)　[カード一覧](../current-card-pool-list.md)　[査定結果](../card-value-audit.md)

**開発環境への反映には Server の再起動が必要。** 起動中の 5114 の公開カタログは旧ユニバーサル9種・つかさ6種を含み、新汎用は0種だった。修正後の Server を使う統合テストでは、図鑑とカタログの両方から旧IDが消えている。既存の開発サーバーは停止していない。

## 1. 20種の枠に収めるための判断

基点では、つかさ専用6種は既にプレイアブル3人の抽選対象外だった。専用を消して汎用を各2種加えるだけだと、3人とも各22種になる。そこで**既存汎用からも各2種を入れ替えた**。入れ替える6種の指定はなかったため、初期デッキやイベントの固定参照がなく、手元のセーブでも使われていないものから選んだ。前回の手動調整5種の効果は維持した。

| 選択表 | レア度 | 保管したつかさ専用 | 入れ替えた既存汎用 | 新しい汎用 | 管理番号 |
|---|---|---|---|---|---|
| 01 | コモン | 一拍目 | 受け身 | 隼の急襲 | `SXWCA05` |
| 02 | コモン | カウントイン | 備えの型 | 朝露の活力 | `SXWCS06` |
| 03 | レア | 裏拍旋回 | 逆巻き | 双瀑 | `SXWRA06` |
| 04 | レア | リフレイン | 焼き締め | 返り風 | `SXWRS04` |
| 05 | エピック | 流星ライブ | 落峰 | 氷嵐 | `SXWEA05` |
| 06 | エピック | 喝采の虹 | 鉄の契り | 進軍の角笛 | `SXWES04` |

コモンは防御系スキル2種を攻撃1種・補助1種に替えたため、汎用のアタックが1種増え、スキルが1種減った。レアとエピックは先の拡張から同じ種別を1種ずつ選んだ。01〜03・05・06はつかさ版の効果を継承し、04は連環を外した。管理番号の再生成で、対象外の既存6種は番号だけが変わった。

| 対象 | コモン | レア | エピック | レジェンダリー |
|---|---:|---:|---:|---:|
| 残光剣士セラ | 20 | 20 | 20 | 3 |
| 転相拳士シオン | 20 | 20 | 20 | 3 |
| 断絶鎌魔カイン | 20 | 20 | 20 | 3 |
| 歌言つかさ（非表示の開発用ラン） | 18 | 18 | 18 | 2 |
| ユニバーサル別枠 | 10 | 10 | 10 | 1 |

- 3人の通常報酬は各レア度とも汎用11＋共有7（セラ3・シオン2・カイン2）＋本人専用2。ボス候補は「黄金の夜明け」「天下無双」に各人の「緋天一閃」「双龍天翔」「終焉の断頭台」のいずれかを加えた3種。ユニバーサルの1種はこの3種に含めた。
- つかさは共有・専用ともに0種。開発用ランでは汎用と共有の計18種が残る。集計表には実数を表示し、非表示キャラは目標との差の計算から除外した。チュートリアルのユニバーサル固定デッキは変更していない。
- 組込定義は255種から249種。通常報酬は各46種（ストライカー全員分24、他3クラス各4、ユニバーサル10）で計138種。初期・強化版・別絵は報酬数に重ねていない。全体のレジェンダリーは8種。

## 2. 効果と査定

スキルは通常・強化とも1ターン1回。乗勢はそのターンの最大コンボを参照する。点数とずれは管理画面と同じ計算で、表のずれは丸め後の表示値。

| 番号・カード | コスト | 通常 | 強化時の変更 | 通常点／予算 | ずれ |
|---|---:|---|---|---:|---:|
| 01 隼の急襲 | 1 | ワイルド。単体5アタック | 7アタック | 7／7 | 0% |
| 02 朝露の活力 | 1 | 1枚引き、自身に元気1 | 乗勢2で2ブロックを追加 | 7／7 | 0% |
| 03 双瀑 | 2 | 単体6アタック×2。乗勢3でエナジー+1 | 8アタック×2 | 16.8／17.5 | −4% |
| 04 返り風 | 1 | スーパーワイルド。捨札から1枚選んで手札へ。乗勢3で1枚引く | ドローの条件を解除 | 8.5／8.8 | −3% |
| 05 氷嵐 | 3 | 全体17アタック。乗勢3でさらに全体11 | 全体22、追加13 | 30／31.5 | −5% |
| 06 進軍の角笛 | 2 | 味方全体に元気1。2枚引く。乗勢2でエナジー+1 | 3枚引く | 19.9／21 | −5% |
| 07 攻めの呼吸 | 1 | 1枚引く。乗勢3で自身に残光1 | 乗勢2で発動 | 7／7 | 0% |
| 08 水切り | 0 | ワイルド。1枚引く | スーパーワイルド | 5／5 | 0% |
| 09 陣太鼓 | 1 | 自身に元気1。乗勢3で味方全体に耐性1。1枚引く | 耐性の条件を解除 | 10／10.5 | −5% |

**07 攻めの呼吸**（セラ専用 `S1PCS01`）は双究の刻印を外し、終撃までつないだ攻撃列を残光で再実行できるようにした。旧版は0コストで6／4点（+50%）。新版は1コストでドロー3点＋残光8点×乗勢3の係数0.5＝7点。強化後は8.6点。査定式は変えていない。戦闘テストでは終撃後の現在コンボ0、最大コンボ3から「攻めの呼吸」を使い、5＋13＋12の攻撃が2回で計60ダメージになり、残光が消費されることを確認した。

## 3. 連環の洗い出し

基点のストライカーで連環（`comboCarryover`）があったのはリフレイン・水切り・陣太鼓の3種。04と08は同じターン内のコンボをつなぎ、09は味方の耐性を補う。通常・強化の両方から連環を外した。

組込249定義の全バージョンを検索し、有効版では通常・強化の効果、複数の状態変化、刻印内の効果もテストした。**現在連環を付与するカードは次のタクティシャン3種だけ**。

| 名称 | ID | 通常・強化共通 |
|---|---|---|
| 反復計画 | `tactician_basic_recursive_plan` | 自身に連環1 |
| 夜明けの策 | `tactician_rare_dawn_scheme` | 伏策で自身に連環1 |
| 時を束ねる | `tactician_epic_bind_time` | 自身に連環2 |

旧版のみ該当するのは「連環の計」`tactician_rare_chain_plan` の v1 と「合図」`tactician_rare_signal` の v1。現行はそれぞれ v2、v3 で付与なし。カード外ではユノの戦技「継戦指揮」が連環1を付与する。奥義「連環毒計」の効果は毒付与。いずれも今回変更していない。

## 4. 図鑑・カタログと旧ラン

ユニバーサルの旧9種は、不死鳥の羽化、世界樹の庇護、星辰の巡り、黒日蝕、星を打つ炉、永久氷晶、双龍の祝福、審判の天秤、逆さ砂時計。基点には `6e7a70af` で組込定義と配信画像を外した変更が既に入っていた。[原本など36ファイル](../../art/source/_archive/2026-12-19/universal-legends/)はそのまま保管している。

- 旧9種と今回の旧12種を `RetiredCards.ArchivedPoolIds` に集約した。図鑑は保存済みの発見IDからこの21種を除いて返す。旧21種と「黄金の夜明け」を登録したテスト用アカウントで、図鑑の発見済み一覧・全件一覧・カードカタログの応答と、元の発見記録が維持されることを検証した。
- 旧ランのストライカー12種は上の対応表に沿って同レア度の新汎用へ読み替える。パーティーのデッキ、戦闘中の手札、提示中の報酬、商人、強化フラグを検査した。既存汎用を持っていた場合は効果も変わる。将来、つかさの旧名・絵を使う際は、移行処理と衝突しない別IDと新効果を使う。
- 旧レジェンダリー9種は対応する後継がないため、他カードへの自動変換を加えていない。手元の `data-local/saves/` に旧21種のIDはなかった。別環境で旧レジェンダリーを所持したままのランの再開は未検証。
- `data-local/dev-overrides/` のファイルは0件。着手前に対象の有効版を確認した。ローカルの記録、管理画面の調整データ、開発用アカウントには変更を加えていない。

## 5. 絵と確認画像

[選択表](2026-12-19-pool-fix2/01-striker.png)は944×2689の縦長1枚。01〜06は新規の汎用で、人影・身体の一部・固有装備・衣装・カードを描かず、隼、露、滝、風、氷、角笛を題材にした。07は月下の竹林で口を閉じて構えるセラ。顔の周囲に炎や息の演出を置かず、剣に残光を添えた。08・09は効果のみ変更し、絵は従来どおり。

旧つかさ6種・旧汎用6種の定義と原画・出典・配布画像、セラの旧原画・出典・配布画像の計51ファイルは、基点の Git オブジェクトと全件一致。セラの別絵テーマは維持した。

## 6. 実行結果と未確認範囲

| 確認 | 結果 |
|---|---|
| 変更箇所に絞った節目のテスト | Core 86件、Server 22件、Client 77件合格 |
| Core 関連範囲 | 941件合格、失敗・スキップ0。カタログ、取得、商人、旧ラン、戦闘、残光、回収、`CpuSearchContentSmokeTests` を含む |
| Server 関連範囲 | 154件合格、失敗0、既存スキップ2件。図鑑・カタログ、報酬・商人、テストプレイ、管理画面、協力プレイ、チュートリアルを含む |
| Client 関連範囲 | Vitest 6ファイル78件合格。採用画像、査定、管理画面、図鑑のリスト・画面・API。対象の ESLint、`tsc -b`、Vite 本番ビルド成功 |
| 一覧・査定 | `node tools/card-codes.mjs` を実行し `--check` 合格。準備中3クラスの通常報酬と初期デッキ計6枠には既存の不足がある。Node 26.15.0 で査定172種を再生成し、再出力とバイト一致 |
| 画像 | 生成スクリプトの構文検査、カード枠内プレビューと選択表の目視確認。9種の原画と配布版・ビルド版の画素が一致。旧21種の画像は配布・ビルド先に残存なし。5173で配信中の新規・差し替え7枚もファイルと一致 |

節目と最終確認の件数には重複がある。関連範囲を広げた際に旧総数144種の期待値が残っていたため、内訳も含めて修正し再実行した。Server の既存スキップは `NonBattleMoveTests` の `Event_Move_CreatesActiveReward_WithoutCards` と `Treasure_Move_CreatesActiveReward_WithoutCards`。Core では既存の `CpuSearchContentSmokeTests.cs:228` の CS8602、Vite ではチャンクサイズ等の警告が出た。

**ブラウザーでの実機表示は未確認。** Playwright で `achievements-undiscovered`、`mobile-layout`、今回の図鑑確認を試みたが、ワーカー起動時の `spawn EPERM` で実行前に停止した。補助の分離サーバー起動も自動承認審査で実行ポリシーにより拒否され、ブラウザー操作の許可も得られなかった。5115・5186に待ち受けの残存なし。指示どおり対象を絞り、全件テスト、長時間対戦、CI待ちは行っていない。

<details>
<summary>最終確認の対象とコマンド</summary>

.NET は初回に復元済みの専用出力先を使用した。

```powershell
dotnet test tests/Core.Tests --artifacts-path tmp/pool-fix2/Core -m:1 --disable-build-servers -p:NuGetAudit=false --no-restore --filter "FullyQualifiedName~.Data.|FullyQualifiedName~.Cards.|FullyQualifiedName~.Rewards.|FullyQualifiedName~.Merchant.|FullyQualifiedName~LegendaryConsumableEventTests|FullyQualifiedName~StrikerPoolCardTests|FullyQualifiedName~RewardRecoveryCardTests|FullyQualifiedName~BattlePartyHandOverTests|FullyQualifiedName~Afterimage|FullyQualifiedName~BattleEnginePlayCard|FullyQualifiedName~BattleEngineCardAbilityRuntimeTests|FullyQualifiedName~CpuSearchContentSmokeTests|FullyQualifiedName~GeneratedCardPoolInheritanceTests|FullyQualifiedName~FourClassVerticalSliceTests|FullyQualifiedName~RunStateSerializer|FullyQualifiedName~CardTargetUnityTests|FullyQualifiedName~ComboResetTests"
dotnet test tests/Server.Tests --artifacts-path tmp/pool-fix2/Server -m:1 --disable-build-servers -p:NuGetAudit=false --no-restore --filter "FullyQualifiedName~Bestiary|FullyQualifiedName~Catalog|FullyQualifiedName~Reward|FullyQualifiedName~Merchant|FullyQualifiedName~Playtest|FullyQualifiedName~GeneratedCardPool|FullyQualifiedName~DevCards|FullyQualifiedName~DevCardWriter|FullyQualifiedName~DevOverride|FullyQualifiedName~PartyRun|FullyQualifiedName~RoomRun|FullyQualifiedName~Tutorial"
```

Client は `src/Client` で実行した。作業環境ではドライブ割り当て照会が拒否されるため、Node の起動時にローカルの補助設定で照会を省いた。配布物とリポジトリの設定には含めていない。

```powershell
npx.cmd vitest run src/presentation/adoptedArt.test.ts src/cardValue/cardValue.test.ts src/screens/dev/CardValuePanel.test.tsx src/screens/bestiaryCardList.test.ts src/screens/AchievementsScreen.test.tsx src/api/bestiary.test.ts --pool=threads
npx.cmd eslint src/presentation/adoptedArt.test.ts
npx.cmd tsc -b
npx.cmd vite build --outDir ../../tmp/pool-fix2/web
```

</details>

## 7. 受け渡し

- 基点は `master 90ecac7b73d697d27b774791dc2767a70d0cad4d`。実装コミットは `fd0d63a40528c846c3867d1110fd139bfe2906b8`。続く報告コミットと合わせて `tmp/pool-fix2-20261219.bundle` に収録。
- 受け渡し用の参照は `refs/heads/codex/pool-fix2-20261219`。元の `.git` は書き込み制限があるため、`tmp/` 配下の別の Git 管理領域でコミットした。元の master とインデックスは変更せず、作業ツリーに修正を残した。指示書、無関係な差分、ローカルデータは収録していない。push なし。

<a id="art-prompts"></a>

## 採用イラストの生成指示

01〜07は画像生成後に `tools/art-pipeline/pixelize.mjs` で106×80・64色に調整し、`node tools/art-pipeline/build-assets.mjs cards/art` で配布用に出力した。原画と同名の JSON に出典と選択表の番号を記録した。

| 番号 | 名称 | 内部ID | ファイル |
|---|---|---|---|
| 01 | 隼の急襲 | `striker_common_falcon_dive` | [原画](../../art/source/cards/art/striker_common_falcon_dive.png)・[配布版](../../src/Client/public/assets/cards/art/striker_common_falcon_dive.png) |
| 02 | 朝露の活力 | `striker_common_morning_dew` | [原画](../../art/source/cards/art/striker_common_morning_dew.png)・[配布版](../../src/Client/public/assets/cards/art/striker_common_morning_dew.png) |
| 03 | 双瀑 | `striker_rare_twin_falls` | [原画](../../art/source/cards/art/striker_rare_twin_falls.png)・[配布版](../../src/Client/public/assets/cards/art/striker_rare_twin_falls.png) |
| 04 | 返り風 | `striker_rare_returning_wind` | [原画](../../art/source/cards/art/striker_rare_returning_wind.png)・[配布版](../../src/Client/public/assets/cards/art/striker_rare_returning_wind.png) |
| 05 | 氷嵐 | `striker_epic_hailstorm` | [原画](../../art/source/cards/art/striker_epic_hailstorm.png)・[配布版](../../src/Client/public/assets/cards/art/striker_epic_hailstorm.png) |
| 06 | 進軍の角笛 | `striker_epic_war_horn` | [原画](../../art/source/cards/art/striker_epic_war_horn.png)・[配布版](../../src/Client/public/assets/cards/art/striker_epic_war_horn.png) |
| 07 | 攻めの呼吸 | `striker_common_offensive_breath` | [原画](../../art/source/cards/art/striker_common_offensive_breath.png)・[配布版](../../src/Client/public/assets/cards/art/striker_common_offensive_breath.png) |
| 08 | 水切り | `striker_rare_silk_step` | [原画](../../art/source/cards/art/striker_rare_silk_step.png)・[配布版](../../src/Client/public/assets/cards/art/striker_rare_silk_step.png) |
| 09 | 陣太鼓 | `striker_epic_pulse` | [原画](../../art/source/cards/art/striker_epic_pulse.png)・[配布版](../../src/Client/public/assets/cards/art/striker_epic_pulse.png) |

<details>
<summary>01〜06 汎用の共通指示と個別の場面</summary>

共通指示の `{scene}` を各番号の英文で置き換えた。参照画像なし。

```text
Use case: stylized-concept. An original ability illustration. No people, human shapes, hands, body parts, weapons, clothing, armor or character-specific gear of any kind. Landscape 4:3 full-bleed illustration. Authentic 16-bit Japanese fantasy RPG pixel art with bold stair-step silhouettes, large crisp pixel clusters at a logical size of 106 by 80 pixels, limited palette, strong darks and luminous highlights. Single clear focal shape inside the middle half of the picture. Extend the environment to all edges. Opaque background. No cards or cardlike shapes, paper, rectangles of light, text, UI, border, frames, logos or watermarks. Pixel art! Retro SNES still, thick dark outlines, strong cel shading, no gradients, no fine textures, no realism. {scene}
```

**01 隼の急襲**

```text
A single peregrine falcon stooping at great speed diagonally toward the lower right, swept wings, golden eye centered, ivory chest and midnight blue feathers. Strong white wind streaks above distant amber canyon spires under an apricot sky.
```

**02 朝露の活力**

```text
One large bead of morning dew sparkling with concentrated golden sunlight on the tip of a curling young leaf in the center. Rich emerald leaves, droplets fling upward as the shoot unfurls, deep green forest floor, golden dawn beams.
```

**03 双瀑**

```text
Two towering parallel waterfalls crash down in a double impact into a cobalt pool, two distinct curling plumes of luminous turquoise spray explode towards each other like horns, violet basalt cliffs, low dramatic perspective.
```

**04 返り風**

```text
A tight curling gust lifts a trail of ochre maple leaves from the floor of a windswept autumn gorge back up into the sky. One vivid orange leaf large and clear at the center of the spiral, twisting pale gusts, deep teal dusk.
```

**05 氷嵐**

```text
A devastating storm of jagged icy spears of hail plunging diagonally down from a turquoise polar sky onto purple mountain crags. A huge central cluster of three glowing blue ice spikes with sharp white facets detonating on the ridge in a burst of flying shards. Wide destruction, dramatic perspective.
```

**06 進軍の角笛**

```text
A single ornate curved golden hunting horn with a wide flared bell facing up and to the right, resting high on a sunlit rocky outcrop. Two expanding circular pulses of bright yellow sound radiate from its opening across a vast sea of clouds at sunrise, deep magenta and indigo shadows.
```

</details>

<details>
<summary>07 攻めの呼吸</summary>

[セラの参照原画](../../art/source/portraits_hd/default.png)を使用した。

```text
Use case: identity-preserve. Reference is Sera, our original swordswoman. Create a new pixel art scene preserving her 3.5-head SD anime proportions, face, silver high ponytail, big crimson hair bow, red-orange eyes, navy tunic, short red cape and black gloves. Her quiet breath before the strike. Center her determined face and shoulders, three-quarter close-up facing right. Mouth CLOSED, relaxed and small. Her gloved hand grips the hilt below her chest and a slim silver sword angles toward the right, well below her face. Two thin parallel pink-red trails of light trace the blade ONLY, low across the bottom. Wind moves her ponytail to the left. Dark blue moonlit bamboo forest in the distance, cool blue rim light. Absolutely no flames, fiery colors near her face, steam, smoke, breath effects, orange mist or lines coming out of her mouth. Landscape 4:3 full-bleed illustration. Authentic 16-bit Japanese fantasy RPG pixel art with bold stair-step silhouettes, large crisp pixel clusters at a logical size of 106 by 80 pixels, limited palette, strong darks and luminous highlights. Single clear focal shape inside the middle half of the picture. Extend the environment to all edges. Opaque background. No cards or cardlike shapes, paper, rectangles of light, text, UI, border, frames, logos or watermarks.
```

</details>
