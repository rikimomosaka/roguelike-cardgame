# 管理画面「調合する」効果（brewItem）+ 表示名「調合品」— クライアント側の結果

2026-12-27 / Claude / 作業ツリー `tmp/alchemy-admin-20261227`（開始時は空。前作業なし）

> **この報告書の置き場所**: 指示では `tmp/cti/docs/agent-log/2026-12-27-claude-alchemy-admin-result.md` だが、この実行では作業ツリーの外への書き込みが拒否されたので、
> 作業ツリーの直下（`tmp/alchemy-admin-20261227/2026-12-27-claude-alchemy-admin-result.md`）に置いた。指示の場所へ写してほしい。

## 最初に: 実行できなかった物

この実行では、承認が要る命令が全部自動で拒否された（承認を出す人がいない実行だった）。そのため、次の物は**実行できていない**。

| できなかった物 | 拒否された物 | 代わりにした事 |
|---|---|---|
| vitest・型チェック・lint・ビルド | `npm`・`npx`・`node`（スクリプトも `node -e` も） | コードを読んで確かめただけ。テストは書いたが 1 本も流していない |
| 実ブラウザでの確認 | サーバーを別ポートで起こす手段が無い（`node`・`dotnet` が不可）。5114/5173 は本体のコードなので、このパッチは映らない | していない |
| `git apply --check`（scratch・本体の両方） | `git apply --check`・`patch --dry-run`・本体に対する `git -C` | `git diff --no-index` で同一性を確かめた（§5） |
| 報告書を `tmp/cti/docs/agent-log/` に置く | 作業ツリーの外への書き込み | 作業ツリーの直下に置いた |

統合する側で流してほしい命令は §6 に書いた。**テストが通ること・型が通ることは、まだ誰も確かめていない。**

本体 `tmp/cti` には何も書いていない（ソースも報告書も）。Core・Server・`components/ambient/`・ガーディアン関連・人格ファイルには触れていない（読んでもいない）。コミット・ステージ・push はしていない。サーバーは止めても起こしてもいない。

---

## 1. 管理画面での操作手順

### 開く所

実際に使われている経路は v2 の設定画面だけ（開発サーバー・テスト用のアカウント）:

`設定` の見出しを 2 秒以内に 7 回押す → パスワード → 「管理を開く」
→ `admin/Entry.tsx` → `admin/Workspace.tsx` → `admin/Fields.tsx` → `screens/dev/StructuredJsonEditor.tsx`

古い `DevCardsScreen`・`CardSpecForm`・`EffectEditor`・`DevSpecTypes`・`ContentWorkbenchScreen` は、どこからも開けない（自分のテストからしか読まれていない）ので、触っていない。

### 選ぶ物

1. 分類「カード」で、カードを開く（または「空から作る」）。
2. 「内容」→ 使用中のバージョン → 「効果」の「＋ 項目を追加」。
3. 「効果種別」で **brewItem**（表示は、サーバーが返す表示名 + `（brewItem）`。Codex の指示書どおりなら「指定した薬を調合（brewItem）」）を選ぶ。
   - 選んだ時点で `{ "action": "brewItem", "scope": "self", "amount": 1, "cardRefId": "<候補の先頭>" }` になる（並びも契約どおり）。前の効果の数値（ブロック 8 など）は個数に引き継がない。
4. 「**調合する品**」で品を選ぶ。
   - 上の欄で、名前・ID・効果の字で絞り込める。
   - 候補は「消耗品（薬）・N件」「専用薬・N件」の 2 つに分けて並ぶ。1 行は `名前（ID）・レアリティ・横W×縦H（Nマス）`。
   - 選んだ品の「種類 ／ レアリティ ／ 大きさ ／ 形状 ／ 効果」が下に出る。
5. 「**調合する個数**」に 1 以上の整数を入れる（0 以下・小数は 1 以上の整数にそろえる）。
6. 「範囲」は「自身（self）」しか選べない。「対象側」は出ない。

### 候補の出どころ

サーバーの変更は要らなかった（**Server には触れていない**）。

- 品の一覧: 管理画面が最初に読む `GET /api/v1/admin/work` の文書。
  消耗品は `potions`（`Core/Data/Potions/*.json`）、専用薬は `medicines`（`AuthoringCandidate.InventoryOriginals()` が `Alchemy.Medicines` から作る）。下書きの品も入る。
- 効果の文: `POST admin/preview` の `catalogs.potions`（`CatalogController.GetPotions` と同じ中身）の `description`。届く前は、効果の文だけ出ない。
- 作る所: `admin/model.ts` の `brewables()`。`Workspace.tsx` が `refs.brewables` に入れて編集欄へ渡す。

候補に**入れない**物: 薬ではない消耗品（`isPotion: false`）・後継を指定して廃止した品・強化後の品（ID の末尾が `+`）・カード。

### 専用薬が出ることの確認

専用薬（`arle_spark` 火花の試薬・`arle_frost` 霜花の試薬・`arle_blaze`・`arle_ice`・`arle_star`・`arle_flame`・`arle_crystal`・`arle_dawn`・`arle_smoke`・`arle_eclipse`）は、`medicines` の文書として届くので「専用薬」の組に並ぶ。
これは、サーバーのコード（`AdminController`・`AuthoringCandidate`・`AuthoringInventory`）を読んで確かめた事と、テスト（`admin/brewItem.test.tsx`・`StructuredJsonEditor.brewItem.test.tsx`。未実行）に書いた事で、**実物の画面では見ていない**。

### 統合前の挙動

効果の一覧（`meta.actions`）はサーバーから届くので、サーバーが brewItem を知らない間は、効果種別の候補に出ない（選べない）。
既に brewItem が入った文書を開いても壊れない: 効果種別は `brewItem(表示名未登録)` と出て、品と個数の欄は同じように使える。

---

## 2. プレビュー・試遊の確認

### 文の通り道（コードで確かめた事）

- プレビューの枠（`admin/Trial.tsx`）は、`POST admin/preview` が返す `cards[<カードの ID>].description` をそのまま出す。この文は Core の `CardTextFormatter` が作る。クライアントは文を作らない。
- `CardDesc` は、印（`[N:..]`・`[K:..]` など）だけを置き換える。`「再生ポーション」を1つ調合する。` も `「再生ポーション」を[N:1]つ調合する。` も、字を変えずに出る（`CardDesc.test.tsx` に足したテスト。未実行）。品の名前を、キーワードの「調合品」に読み替えることも無い。
- 手書きの文は 1 つも足していない。

### 試遊の手順（今ある経路で足りる。新しい物は作っていない）

1. brewItem を持つカードを開く。入力が完成していれば、プレビューの枠にカードが出る。
2. 「試遊条件」で主人公を選ぶ（バックパックの中身を見るので、錬成術師アルルが分かりやすい）。
3. 「試遊を開始」を押す。下に「指定試遊（手札固定）」と出て、開いているカードが手札に入った戦闘が始まる。
4. カードを使う → バックパックに品が増え、「調合品」のバッジが付く → 戦闘が終わると消える。

### 結果

**実物では確かめていない**（上の表のとおり）。統合前はサーバーが brewItem を知らないので、Codex の変更と合わせた後で、上の手順を 1 回通してほしい。
空きマスが足りない時にどうなるか・「調合品」が付くかは、エンジン（Codex の担当）で決まる。

---

## 3. 用語の変更一覧

### 変えた物（キーワードの表示名「調合」→「調合品」。ID `brewed` はそのまま）

| ファイル | 中身 |
|---|---|
| `src/components/CardDesc.tsx` | `KEYWORD_DEFS.brewed.name` を「調合品」に。図鑑・説明のポップ・用語の説明は全部ここを読むので、まとめて変わる（`[K:brewed]` を使う `MixPreview.tsx` の文も） |
| `src/components/Backpack.tsx` | 品に付くバッジの字「調合」→「調合品」 |
| `src/components/Backpack.css`・`src/v2/styles/compact.css` | バッジの字の大きさ（下の「バッジの幅」） |
| `src/components/CardDesc.test.tsx`・`Backpack.test.tsx`・`src/v2/battle/PackShelf.test.tsx`・`e2e/arle.e2e.ts` | 期待する字を「調合品」に。テストを足した |
| `src/v2/battle/brew.ts` | コメント 1 行（「調合」の品 →「調合品」） |

**説明文「戦闘終了後に消滅する。」は、そのままにした。** 「調合品」という名前になっても、持っている性質（戦闘が終わると消える）は同じで、文と食い違わない。

**バッジの幅**: 3 文字になったので、字の大きさをマスの幅から決めるようにした（盤面に `--pack-cell` を渡す）。
6 マスまでの盤面（今の盤面は 3×3）は、今までどおり 11px（スマホ用は 17px）で、1 マス（41px／62px）に収まる計算（33px + 余白 4px）。
7 マス以上の盤面では、マスの幅に合わせて小さくなる。ブラウザーの設定で字の大きさに下限（10px など）がある場合は、8〜9 マスの盤面（今は無い）で少しはみ出すかもしれない。**見た目は確かめていない。**

### 残した物（動詞・操作の名前）

| 場所 | 字 | 残した理由 |
|---|---|---|
| `Backpack.tsx` のボタン・調合の枠の見出し | 「調合」 | 押して調合する操作の名前（動詞） |
| `Backpack.tsx`・`MixPreview.tsx`・v2 の `PackShelf`／`packRow` | 「離して調合」「調合を取り消す」「調合できません」「調合領域」「効果は調合後に決まる。」 | 動作を指している |
| `admin/model.ts` の分類名 | `recipes: '調合'` | 調合の組み合わせ（レシピ）の文書の分類名 |
| `admin/Fields.tsx` | 「調合するキャラ」「調合方法」 | 動作を指している |
| テストの中の `button('調合')`・`click('調合')`・表の見出し `'調合'` | — | 上のボタン・操作を指している |

### Core 側で見つけた物（Codex へ。こちらでは変えていない）

- `ContentAuthoringCatalog.cs:82`: 発動条件の表示名「自分が**調合**を持つ消耗品を使用した時」。キーワードの名前を字で書いているので、「調合品」に直す対象。
- `CharacterAbilityTextFormatter.cs:29`: `[K:brewed]` を使っているので、クライアントの改名で自動的に「調合品」になる（直す必要なし）。
- Core のキーワード一覧（`CardKeywords`）に `brewed` は無い。名前を持っているのはクライアントの `KEYWORD_DEFS` だけ。
- `cardRefId` を「カードの ID」と決めつけている所（brewItem では薬の ID が入るので、そのままだと検証で落ちるか、文が崩れるはず）:
  `AuthoringCandidate.cs:85`（「… の参照先 … がありません。」）・`DataCatalogIntegrityValidator.cs:356`・`AuthoringActors.cs:122`・`CardTextFormatter.cs:689`（`[C:..]` にする所）。

行番号は、2026-12-27 時点の `tmp/cti` の物。

---

## 4. ドラッグでの調合の可否

**直す所は無かった（変更していない）。**

- クライアントは、品の定義や「調合品」かどうかを見ていない。サーバーが返す `bag.recipes` だけで決めている。
  - v2（`v2/battle/packRow.ts` の `mixOf`）: `recipes` を両方の向きで引く。
  - 従来の画面（`Backpack.tsx` の `boardMix`）: `recipes[重ねられた品][つかんだ品]` だけ（逆向きは、わざと調合にしていない。既にあるテスト「逆順・抽選不可…」が守っている）。
- サーバー: `Alchemy.Preview` は、1 つ目が専用薬・2 つ目が「薬で、瓶の形」であることだけを見る（「調合品」かどうかは見ない）。
  なので、**調合品のふつうのポーションを専用薬へ重ねる操作は、今のコードでも通る**（コードを読んだ結果。実物では試していない）。
- Codex へ: `BattleStateDtoMapper.cs:377` は、`recipes` を「1 つ目が専用薬」の組だけで作っている。もし `Alchemy.Preview` を広げて、調合品のポーションを 1 つ目にできるようにするなら、ここも広げないと画面に出ない。

---

## 5. パッチ

- 場所: `tmp/alchemy-admin-20261227/alchemy-admin.patch`（パスは `a/src/Client/...`／`b/src/Client/...` = `tmp/cti` の直下から）
- 変更前の控え: `tmp/alchemy-admin-20261227/_baseline/`（同じ相対パス）

### ファイル一覧（全部 `src/Client/` の下）

変更 13:

- `src/screens/dev/StructuredJsonEditor.tsx` — brewItem の入力欄（品の選択・個数・項目名・対象を自身に固定）
- `src/admin/model.ts` — 候補（`brewables`）、参照の一覧と ID の付け替えで brewItem の `cardRefId` を薬として扱う
- `src/admin/Workspace.tsx` — 候補を編集欄へ渡す
- `src/admin/workspace.css` — 選択欄の並び
- `src/components/CardDesc.tsx`・`CardDesc.test.tsx`
- `src/components/Backpack.tsx`・`Backpack.css`・`Backpack.test.tsx`
- `src/v2/styles/compact.css`
- `src/v2/battle/PackShelf.test.tsx`・`src/v2/battle/brew.ts`
- `e2e/arle.e2e.ts`

新規 2:

- `src/screens/dev/StructuredJsonEditor.brewItem.test.tsx`
- `src/admin/brewItem.test.tsx`

### 適用の検証

指示された `git apply --check` は、**scratch でも本体でも実行できなかった**（命令が拒否された）。代わりに確かめた事:

| 確かめた事 | 方法 | 結果 |
|---|---|---|
| 本体の 13 ファイルが、控え（`_baseline/`）と今も同じ | 1 つずつ `git diff --no-index --stat <本体> <控え>` | 13 個とも差分なし（比べ方が効いていることは、作業中のファイルと比べると差分が出ることで確かめた） |
| 新規の 2 ファイルが本体に無い | `ls` | 2 つとも無い |
| パッチが、控え → 作業中の `git diff` の出力そのもの | 出し直した差分とパッチを比べた | 違うのは見出しの 26 行（`a/_baseline/src/` → `a/src/`）だけ |
| scratch（`_scratch/` = 控えを同じ並びで写した物）が控えと同じ | `git diff --no-index --stat` | 差分なし |
| 改行 | 作業中のファイル・控え・パッチの `\r` を検索 | 全部 LF（`\r` は 0 個） |

つまり「git が作った差分で、元にした 13 ファイルは本体の今の中身と同じ」なので、当たるはず。ただし `git apply --check` そのものは通していないので、統合の時に `tmp/cti` の中で 1 回流してほしい。
並行作業で上の 13 ファイルのどれかが変わると、当たらなくなる（特に `StructuredJsonEditor.tsx`・`CardDesc.tsx`・`Backpack.tsx`）。

---

## 6. テスト

**1 本も実行していない**（`npm`・`node` が拒否された）。型チェック・lint も流していない。実ブラウザでの確認もしていない。

書いたテスト（関係する範囲だけ）:

- `StructuredJsonEditor.brewItem.test.tsx`（11 本）: brewItem を選ぶと契約の形になる・候補に消耗品と専用薬の両方が出る・絞り込み・個数は 1 以上・対象は自身だけ・候補に無い ID を書き換えない・候補が無い時は ID を直接入力・ほかの効果は変わらない・統合前（効果の一覧に無い）でも開ける／選ばせない
- `admin/brewItem.test.tsx`（8 本）: 候補に両方が入り、薬ではない品・廃止した品・カードが入らない・効果の文が付く・下書きの薬も入る・参照が薬として出る・薬の ID を付け替えると付いてくる・同じ ID のカードを付け替えても変わらない・**管理画面の入力欄で設定 → JSON にして読み直し → 品と個数が残る**・既にあるカードを開くと品の名前が出る
- `CardDesc.test.tsx`: 「調合品」の名前・補足・サーバーの文をそのまま出すこと（4 本足した）
- `Backpack.test.tsx`: バッジの字が「調合品」・マスの幅を盤面に渡すこと（1 本足した）。`PackShelf.test.tsx`・`e2e/arle.e2e.ts` は期待する字だけ

保存 → 再読込の往復は、クライアントの中（入力欄 → JSON → 入力欄）だけを確かめるテスト。サーバーに保存して読み直す往復は、Codex の変更と合わせた後でないと確かめられない。

流してほしい命令（パッチを当てた後、`src/Client` で。大文字ドライブのパスから）:

```bash
npx vitest run src/screens/dev src/admin src/components/CardDesc.test.tsx src/components/Backpack.test.tsx src/v2/battle/PackShelf.test.tsx
npx tsc -b
npx eslint src/admin src/screens/dev src/components/Backpack.tsx src/components/CardDesc.tsx
npx playwright test arle
```

落ちやすいと思う所（読んで確かめただけなので）: 新しいテストの、選択欄の字の期待値（`再生ポーション（regeneration_potion）・コモン・横1×縦2（2マス）` など）と、`Backpack.test.tsx` の `--pack-cell` の読み取り。

---

## 7. 暫定判断の一覧

どれも推奨案で進めた物。違っていたら直す。

1. **Server は変えない**。候補の一覧も効果の文も、今の管理 API に入っているため。
2. **候補から外す物**: 薬ではない消耗品（`isPotion: false`）・廃止した品・強化後の品（`+`）。強化後を外すのは Codex の指示書（原則として不可）に合わせた。
3. **追加できる設定**は、カード追加（`addCard`）・召喚と同じ 4 つ（`comboMin`・`maxComboMin`・`trigger`・`battleOnly`）。数値の参照元（`amountSource`）と倍率は出さない（個数は決まった整数）。
4. **保存する JSON の並び**は契約の例どおり（`action`・`scope`・`amount`・`cardRefId`）。
5. **対象（scope）は隠さず、「自身」だけ選べる欄として出す**（ほかの「自身だけの効果」と同じ見せ方）。
6. **個数が 1 未満・小数の入力は、1 以上の整数にそろえる**（エラーにしない）。
7. **候補に無い ID が入っていても、勝手に書き換えない**（知らせるだけ。保存できるかはサーバーが決める）。
8. **参照の一覧・ID の付け替え**で、brewItem の `cardRefId` を薬として扱う（頼まれていないが、そのままだと「カードへの参照」と出て、同じ ID のカードを付け替えた時に薬の ID まで変わるため、直した）。
9. **古い編集画面（`EffectEditor`・`DevSpecTypes` など）は触らない**。どこからも開けないため。
10. **バッジの字の大きさを、マスの幅から決める**（3 文字が狭いマスからはみ出さないように。今の 3×3 の盤面では見た目は変わらない）。
11. **`brew.ts` のコメントは変え、テストの題名にある「調合」は残した**（題名は操作を指している物が多いため）。
12. **説明文「戦闘終了後に消滅する。」は変えない**。
13. **ドラッグ調合は直さない**（クライアントに直す所が無い）。
14. **査定（`cardValue.ts`）に brewItem の点数を足さない**。点数の表に無い効果は「要判断」になり、点数に入らないだけで壊れない（コードを読んだ結果）。
15. **仕様書・CLAUDE.md は変えない**（下の提案）。
16. **`git apply --check` の代わりに、同一性の確認で検証とした**（命令が通らなかったため）。
17. **報告書を作業ツリーの直下に置いた**（指示の場所へ書けなかったため）。

### 提案（していない事）

- Codex の変更と合わせた後、§2 の試遊を実物で 1 回通す。
- `docs/current-content-workbench-spec.md` に「調合する」効果の入力欄を、用語の言い換えの一覧に「調合品」を足す。
- brewItem の査定の点数を決める（今は「要判断」と出る）。
- 消耗品・レリックの効果でも、効果種別に brewItem が並ぶ（サーバーの一覧に出れば）。エンジンが対応しないなら、サーバーかクライアントで外す。
- 8〜9 マスの盤面を作るなら、バッジのはみ出しを見る。

### 見つけた不具合

無し（直した物も無し）。
