# Claude指示書 v1（2027-01-01、虚飾の廃都・休憩所背景の出し分け配線＋ビジュアルプロンプト）

送信状態: 未送信（コーディネーターが記入）
作業ツリー: `tmp/rest-claude-20270101`（ブランチ `rest-claude-20270101`、起点 master `b700c6be`）
予算上限: $40（利用量換算・追加請求なし）
本体 `tmp/cti` は直接汚さない。本線統合・push・4173更新・公開版（友達用share）更新はコーディネーターが行う。公開版は更新しない。

並行してチャッピー（Codex）が別作業ツリーで休憩所の新背景絵 `camp_kyoshoku.png` を生成中。**画像素材（PNG）には一切触れないこと**（あなたの作業ツリーに新絵が無くてよい。統合時にコーディネーターが合わせる）。エンジン（Core/Server）にも触れない。担当は下記の画面配線とビジュアルプロンプト文書のみ。

## マスター指示（原文、2027-01-01 01:41）

「休憩所の背景も土や森が描かれたものしかないので、第二層の雰囲気にあったものにしてください（ただし焚き木をしていることと焚き木の配置は変えないほうがいい）無人の都市の道でキャンプしてるイメージかな。基本デザインは他の背景デザインを元に作らせて。」

## 前提（現行実装。まず確認すること）

- 休憩所は現行 `scenePlace.ts` で常に `camp`（`places.ts` の `camp`、`art: own('places','night_camp')`、480×320、focus [0.5,0.75]、vanish [0.5,0.35]、air 'ember'、light 0.78、mist BLUE_MIST top90/bottom180 power0.28、glare power0.5/reach0.72）。
- 焚き火と席配置は `company.ts` の座標（絵のドット。FIRE [178.6,222.1]、FLAME [146,168]、RING [212,231] 等）と `spotOn('camp', stage, dot)` で決まる。**新絵でも焚き火の位置・配置は同じ**前提なので、`company.ts` の座標は変えないこと。`spotOn` は place の focus で切り取りを決めるため、新 place の focus は `camp` と同一にすること（席がずれるため）。
- 層ごとの出し分けは `actScenery.ts` の `concepts`（虚飾の廃都: act2 + pattern 'kyoshoku' に relic/merchant/chest/treasure/clerk）と `scenePlace.ts`（relic/merchant は concept 経由、rest は固定 'camp'）が既存方式。これに倣うこと。
- 第2層は常に虚飾の廃都だが、旧セーブの仮置き第2層（pattern なし）も再開できる。虚飾でない第2層・第1層・第3層の休憩所は従来の `camp` のままにすること。
- 固有名詞に「ネオン」は使わない。看板文字は現実の言語でない光紋のみ（絵はチャッピー担当だが、プロンプトにも明記）。

## やること

### 1. 出し分け配線（必須）
- `actScenery.ts`: 虚飾の廃都 concept に `rest: 'camp_kyoshoku'` を追加。
- `scenePlace.ts`: rest を `'rest' in concept ? concept.rest : 'camp'` 相当に変更（relic/merchant と同じ書き方に揃える）。
- `places.ts`: `camp_kyoshoku` を追加。art は `own('places','camp_kyoshoku')`（480×320、チャッピー生成分）。focus/vanish は `camp` と同一。air は 'ember'（焚き火の火の粉）。light/mist/glare は虚飾の他背景（shop_kyoshoku/treasure_kyoshoku/relic_kyoshoku の light 0.87〜0.88、glare power0.4〜0.48/reach0.6〜0.65）と camp の値を見て、焚き火の光が地面を白く飛ばさない範囲で決め、判断理由を報告書に書く。city（街の灯りの明滅）を付けるかは、cityLights の既存組がこの絵に合うか確認して判断（合わなければ付けない。理由を報告）。
- テスト追加/更新: 虚飾（act2+pattern kyoshoku）の rest が camp_kyoshoku、act1/act3/patternなしact2 の rest が camp であること（runLogic.test.ts / scenePlace 関連の既存テスト方式に倣う）。新絵ファイルが無い状態で落ちるテスト（全 place の絵の実在確認等）があれば、報告書に「統合時に絵が入れば通る」旨と該当テスト名を明記すること（絵を自作して誤魔化さない）。

### 2. ビジュアルプロンプト文書（必須）
- `docs/agent-log/2027-01-01-rest-kyoshoku-visual-prompt.md` に、チャッピー生成用のプロンプトと構図指定を書く。内容: 無人の都市の道でキャンプ、焚き火は現行 night_camp と同じ位置（480×320 の (179,222) 付近、火の輪・薪の配置維持）、右側は窓を置く暗がり、土・森・草木なし、アスファルト/敷石の路面、濡れた反射、光紋の看板、機械都市の建物、既存の虚飾背景（shop_kyoshoku_junk / treasure_kyoshoku / relic_kyoshoku / 戦闘背景）と画風・色調を揃える、読める文字なし、人物なし。
- 既存背景絵を実際に見て、色調・ドットの粗さ・光の強さの指定を具体化すること。

## 進め方（時間の使い方）

- 長い計測・シミュレーション・E2E・CIは裏で流し、完了を待たずに次の作業を並行で進めること。待ち時間に手が止まる進め方はしないこと。
- シミュレーション等の重い計測は、原則として段階の終わりに1回だけ行うこと。途中で繰り返し測らないこと（測り直しが必要な理由がある場合は、報告に理由を書くこと）。
- テストは変更に関係する範囲を絞って流し、全テストは段階の終わりに1回流すこと。
- 頼まれていない確認・仕組み・比較は実装せず、最終報告で提案すること。ただし、作業中に見つけた不具合はその場で直してよい（直した内容と理由は報告に書くこと）。
- 上限値や重みなどのチューニング比較は、指示に含まれる場合だけ行うこと。含まれていない場合は「比べると何が分かるか」を報告で提案するにとどめること。
- 判断に迷う点は暫定推奨で進め、最後に暫定判断一覧として報告。止まらない。確認待ちで止まらない。
- 論理的なまとまりごとにコミットすること。`.artifacts/` の入力素材はコミットしない。
- 引き渡し: bundle と patch を `.artifacts/rest-claude-20270101.bundle` / `.artifacts/rest-claude-20270101.patch`（起点 `b700c6be` からの差分）に作り、作業ツリーは未コミット変更なし（clean）の状態で終えること。bundle作成が権限で拒否される場合は、その旨を報告書に明記し patch を確実に作ること。
- 報告書は `docs/agent-log/2027-01-01-claude-rest-kyoshoku-result.md`。含める物: 変更点、コミット一覧、light/mist/glare/city の判断理由、暫定判断一覧、マスター実画面確認項目、テスト結果（実行した物/できなかった物と理由）、Core/Server変更の有無（原則ゼロ）。
