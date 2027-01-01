# セラの標準方針と計測レポート（最小版）の結果

2027-01-01。[指示書](2027-01-01-claude-sera-slice-instruction.md)の作業1〜3。作業木は `tmp/balance-sera-claude-20270101`（起点 `ecbde4eb`、プッシュなし）。

## 1. 今の状態

**コードとテストは書き終えたが、ビルドもテストも1回も動かしていない。** このセッションでは `dotnet` と `node` によるスクリプトの実行が、権限で全部断られた（承認できる人がいない起動だった）。
代わりに、定義との読み合わせと、別のエージェントによる読むだけの点検を1回した。点検で見つかった4件（§5）は直したが、直した後の再点検はしていない。

| 完了条件 | 状態 |
|---|---|
| 1. 標準方針が `IRunPolicy` を実装し、合法手を1つ選んで全候補の見込みを返す | 実装とテストを書いた。未実行 |
| 2. データの指紋が古い査定 JSON を使えない | 実装とテストを書いた。未実行 |
| 3. 記録だけから表を作れる | 実装とテストを書いた。未実行。見本は作り物の生成器 |
| 4. 関連テストが通る | **未達**（実行できていない） |
| 5. この報告書 | あり |
| 作業1の「サンプルランの読み取りで、明らかな悪手が無いことを示す」 | **未達**（歩き手も動かせない）。小さい場面のテストで代えた |

統合の前に、§6 の手順 1〜3 を必ず流す。

## 2. 作った物

| 場所 | 中身 |
|---|---|
| `src/Core/Run/Cpu/StandardRunPolicy.cs` | 方針の本体。手を「選んだ後の状態」に直し、全部を同じ式で比べる |
| `RunProjection.cs` | 選んだ後の状態と、イベントの効果の当てはめ |
| `DeckWorkEstimator.cs` | デッキ全体の働き。手札を96組作り、エナジー内で一番よい使い方の点を平均する（コンボ・乗勢・終撃・残光の保存を数える） |
| `RunPathModel.cs` | ボスまでの道を後ろから計算する。HP は21段階 |
| `RunValueTable.cs` | 査定 JSON の読み込みと、指紋・コストの照合 |
| `tools/card-value-audit.mjs --json <出力先>` | 査定 JSON を書く（中身は `tools/balance-report/card-values.mjs`）。付けない時の出力は今までどおり |
| `tools/balance-report/report.mjs` | 記録4ファイルだけを読む集計。`make-sample.mjs` は作り物の記録を書く生成器 |
| `tests/Core.Tests/Run/Cpu/StandardRunPolicyTests.cs`・`tools/balance-report/report.test.mjs` | テスト |
| `docs/current-cpu-card-play-policy.md` §11 | ランCPU がある事を4行だけ追記 |

カード・敵・レリックの数値、契約ファイル、`tools/BalanceRunner/`、Server、Client は変えていない。

### 選び方

「この層のボスに勝つ見込み × 次の層のボスに勝つ見込み」に、途中で得る物の価値を掛けた値が一番高い手を選ぶ。第3層には次が無いので、次の層の見込みは1と記録する。
選んだ理由は `card-reward:take-card:next-act` の形で残す。最後の部分は、2番目の候補との差がどちらの層から来たか（`this-act`・`next-act`）、同点（`tie`）、候補が1つだけ（`only-option`）のどれか。

### 第1層の終わりが第2層にどう効くか

- **選ぶ時**: 強さ・最大HP・金・持ち物を次の層の見込みにも入れる。HP は全回復で入るので、次の層には効かせない。
- **記録から見る時**: 集計の「第1層の終わりの状態と、第2層の結果」に、デッキ枚数・所持金・レリック数・最大HP を、第2層を突破した・できなかったで並べる。因果は示さない、と表に書いてある。

## 3. 統合時の載せ方

方針の名前（記録に残る `IRunPolicy.Id`）は **`sera-standard/1`**。係数を変えたら版を上げる。`default` 以外のキャラは例外で断る。
状態を持たないので、1つを全ジョブで共有する（作るたびに JSON の読み込みと基準の計算が走るため）。

```csharp
StandardRunPolicy? sera = null;
registry.Register("Sera", data => sera ??= StandardRunPolicy.Create(File.ReadAllText(cardValuesPath), data));
```

基盤の下書きで、統合時に要る変更（どちらも担当範囲の外なので触っていない）:

- `Batch.Prepare` が `new Baseline(name, data)` を直接作っている。`PolicyRegistry` から作るように変える。
- `Program.cs` に、査定 JSON の場所を渡す引数（例 `--card-values`）が要る。

古い JSON なら `Create` が `StaleRunValuesException` を出すので、計測は始まらない。
ただし **C# が見分けるのはデータの違いだけ**。`cardValue.ts` の計算だけを変えた時は気付けないので、JSON は計測の直前に毎回作り直す。計算の指紋は `rulesFingerprint` として JSON に入れてあるが、契約に渡す場所が無く、記録には残らない。

## 4. 暫定の判断

### 契約に足りない物（契約は変えていない）

- `VisibleRun` に、イベントで得た能力値の補正・次の戦闘への効果・刻印が無い。得る時は数えるが、次の判断では見えなくなる。
- 袋の空きが無い。持ち物は点の高い3つまでを数え、それ以上は得と見ない。
- イベントの ID が無い。選択肢の文から、数字を除いて定義を探す。見つからない時は「何も変わらない」とみなし、不確かさを1にする。
- `MoveForecast` に最悪の場合を書く欄が無い。監査 §2.7 は残すよう求めている。今は、倒れる結果を見込み0として平均に入れるだけ。

### 記録と地図の形

基盤の下書き（`tmp/balance-foundation-codex-20270101`、まだ書きかけ）を読んで合わせた。確定版と違えば直しが要る。

- `MapSummary` は `[{"id":0,"row":0,"kind":"Start","next":[1,2]}]`。読めない時は平均的な1本道とみなし、不確かさを上げる。
- 手の種類は下書きの名前。イベントのカード操作は `event-remove` と `Remove` のどちらでも読む。
- 集計が要る節目は `act-entry`・`boss-before`・`boss-after`・`act-exit`。HP の出入りは `steps[].delta.hp` を使う。

### 仮の係数

- 1戦で失う HP の目安で実測があるのは、第1層のボス以外だけ（初期デッキのセラで平均7.7%。`current-cpu-card-play-policy.md` §12）。ボスと第2層以降は仮の値。
- 層が求める強さ、レリックの発動回数、ランダムな報酬・金・持ち物の価値も、全部仮の値。**最初の計測の突破率を難度の判断に使う前に、手の選び方が自然かを読む必要がある。**
- リロール・収納・サモンカードは対象外なので、見送りより先に選ばない。ねだる／おごるも扱わない。

### 集計

- 割合には必ず件数と95%区間（Wilson）を付け、片側が5ポイントを超えたら「幅が広い」と書く。400ランでちょうど約5ポイント。
- 取ったランの突破率は出さない。強いランほど良い札を取れるため。
- 打ち切り（40ターン）は分母に残す。エラーか記録なしのランが1つでもあれば「未完。採用しない」と書く。

## 5. 点検で見つけて直した物

1. イベントのカード操作の名前が下書きと違い、いつも先頭の札を選んでいた。
2. 収納を見送りより高く評価し、しかも次の整理でその札を捨てていた。
3. 袋がいっぱいでもポーションを買い続けていた。
4. 「？」の中身を変えるイベントを、地図に反映していなかった。

## 6. 統合後の手順

作業木の直下で、上から順に流す。

```bash
# 1. ビルドと、関係するテスト
dotnet test tests/Core.Tests --artifacts-path .artifacts/sera-test --filter "FullyQualifiedName~Run.Cpu"
node --test tools/balance-report/report.test.mjs

# 2. 査定 JSON（計測の直前に毎回）と、本物の JSON を使うテスト
node tools/card-value-audit.mjs --json .artifacts/balance/card-values.json
RCG_CARD_VALUES="$(pwd -W)/.artifacts/balance/card-values.json" dotnet test tests/Core.Tests --artifacts-path .artifacts/sera-test --filter "FullyQualifiedName~Run.Cpu"

# 3. Core のテスト全件
dotnet test tests/Core.Tests --artifacts-path .artifacts/sera-test

# 4. 集計の見た目（作り物の記録）
node tools/balance-report/make-sample.mjs .artifacts/balance/sample 40
node tools/balance-report/report.mjs .artifacts/balance/sample --out .artifacts/balance/sample.md

# 5. 試し 10 ラン → 本計測 400 ラン（--card-values と Sera は §3 の変更をした後）
dotnet run -c Release --project tools/BalanceRunner -- --out .artifacts/balance/try --characters default --policies Sera --runs 10 --card-values .artifacts/balance/card-values.json
dotnet run -c Release --project tools/BalanceRunner -- --out .artifacts/balance/sera-400 --characters default --policies Sera,Highest --runs 400 --card-values .artifacts/balance/card-values.json
node tools/balance-report/report.mjs .artifacts/balance/sera-400 --out .artifacts/balance/sera-400.md
```

- **10ランで見る物**: `decisions.jsonl` を2〜3ラン分読む。HP が少ない休憩で強化していないか、重い札や軸から外れた札を取り続けていないか、`tie` と不確かさ1が多すぎないか、1ランの時間。ここがおかしければ400ランへ進まない。
- **400ランで見る表**: 突破率（2つの分母）→ HP の推移 → 戦闘ごとの HP の減り → 第1層の終わりと第2層の結果 → カードの選択。
- 「戦闘ごとの HP の減り」の中央値が出たら、`RunPathModel.TypicalLoss` の仮の値を1回だけ実測へ置き換え、版を `sera-standard/2` にする。

## 7. 未確認

- コンパイルが通るか、テストが通るか、査定 JSON が本物のデータで作れるか。
- 1回の判断と1ランにかかる時間。
- 仮の係数で、取る・見送る・買うの割合が自然になるか。
- 基盤の確定版の記録の形と合うか。

## 8. 次の一手

§6 の 1〜3 を `dotnet` と `node` を動かせる環境で流す。落ちたらその出力を渡してもらえれば直す。

提案だけ（作っていない）:

- 分岐の実験の自動化。同じ状態・同じ乱数で、選んだ手と次点を最後まで歩かせて比べ、見込みの答え合わせをする（監査 §2.8）。
- 係数の比較。答え合わせの結果が出てからでよい。
- 契約の追加: 能力値の補正、袋の空き、イベント ID、最悪の場合、査定の計算の指紋。
