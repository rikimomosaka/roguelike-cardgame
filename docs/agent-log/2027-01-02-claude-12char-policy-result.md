# 12 キャラのラン方針 報告書（2027-01-02、Claude）

指示書: `2027-01-02-claude-12char-policy-instruction.md`。作業ツリー `tmp/12char-policy-claude-20270102`、起点 master `377a39fa`。

## 0. 最初に読む所: ビルドもテストも流していない

**この作業ツリーでは `dotnet` と `node` のスクリプトの実行が権限で断られ、次のどれも 1 回も実行できていない。**

| 確認 | 状態 |
|---|---|
| C# のビルド | 未実行。読み合わせだけ |
| `tests/Core.Tests` の単体テスト（今回足した物・前からある物） | 未実行 |
| 査定 JSON の生成と、`tools/balance-report` の node テスト | 未実行 |
| 較正用記録の新規採取・層 1 の計測・全テスト | 未実行 |

合格した確認は 0 件、落ちた確認も 0 件。コンパイルエラーやテストの期待値の誤りが残っている可能性がある。統合の前に §7 の手順を上から流してほしい。
最初に `dotnet test` を断られた後、終盤に同じ操作をもう 1 回打って、また断られた（再試行しないと決めていたのに打った私のミス。何も実行されていない）。

書き終えた範囲は 11 人全員 + セラの 12 人分（方針・査定 JSON・テスト）。

## 1. 変えた物

| 場所 | 中身 |
|---|---|
| `src/Core/Run/Cpu/RunTactics.cs`（新規） | 11 人の戦術の表。ゲージ 1 の点、タグごとの重み、軸、意味のない状態、失う HP のセラとの比 |
| `src/Core/Run/Cpu/RunCardTags.cs`（新規） | カードの効果を「タグ → 量」に直す。カードの ID は見ない |
| `src/Core/Run/Cpu/RosterRunPolicy.cs`（新規） | 12 人の方針を 1 つにまとめる（`IRunPolicy`） |
| `DeckWorkEstimator.cs` | 戦術を渡した時だけ、軸・位相・コンボ 0 の軽減・参照値（自身のブロック、除外の枚数など）を数える |
| `RunCoefficients.cs` | `For(戦術, 初期デッキの働き)`: セラの /2 からキャラの係数を作る |
| `StandardRunPolicy.cs` | `CreateFor(json, catalog, characterId)` を追加。`Create`・`CreateV1` の入口はそのまま |
| `RunValueTable.cs`、`card-values.mjs`、`card-value-audit.mjs` | 査定 JSON に 3 項目を追加（§4） |

戦闘 AUTO（`src/Core/Battle/`）、`tools/BalanceRunner/`、カード・敵・キャラの数値は触っていない。

### セラが変わらないことの守り方

- 戦術を渡さない時（セラ）は、今までと同じ式を同じ順番で通る。新しい JSON の項目も読まない。
- `SeraWorkInvarianceTests` が、起点の `DeckWorkEstimator` の写し（`SeraWorkBaseline.cs`）と今の物を、乱数で作ったデッキ 300 個で完全一致で比べる。/2 の係数も値で固定した（/1 は前からある）。
- このテストは「デッキの働き」と係数までを固定する。決定列そのものの一致は、§7 の手順 5 で実物の記録と比べて確かめてほしい。

## 2. 登録に必要な公開 API

```csharp
public static RosterRunPolicy RosterRunPolicy.Create(string cardValuesJson, DataCatalog catalog);  // Id = "roster-standard/1"
public ImmutableDictionary<string, string> RosterRunPolicy.PolicyIds { get; }                       // キャラ ID → 版
public static StandardRunPolicy StandardRunPolicy.CreateFor(string cardValuesJson, DataCatalog catalog, string characterId);
```

`Program.cs` の登録の補助関数は型が `StandardRunPolicy` に決まっているので、`IRunPolicy` に広げる必要がある。

```csharp
void Register(string name, Func<string, DataCatalog, IRunPolicy> factory)
{
    IRunPolicy? shared = null;
    registry.Register(name, catalog => shared ??= factory(json, catalog));
}
Register("Sera", StandardRunPolicy.Create);
Register("Sera1", StandardRunPolicy.CreateV1);
Register("Roster", RosterRunPolicy.Create);
```

- `--card-values` が無い時のエラー判定（`"Sera" or "Sera1"`）にも `"Roster"` を足す。
- 記録に残る方針の名前は全員 `roster-standard/1` になる。キャラごとの版（`shion-standard/1` など）は `PolicyIds` から manifest へ書くと後で追える。
- 分岐の計測（`--branches`）はセラ専用のまま。

## 3. キャラ別の戦術

カードプールと特性の定義から読んだ。「反映」は `RunTactics` に入れた物。★ は奥義の温存が直った 7 人。

| キャラ | 勝ち筋・固有の仕組み | シナジーの軸 | 戦技・奥義 | 避けるピック | 反映 |
|---|---|---|---|---|---|
| セラ★ `default` | 終撃で、コンボ中の全アタックを残光で再実行する | コンボ 1→2→3、残光、終撃 | 瞬歩（3）で手を伸ばし、残光乱舞（6）をコンボの後に | コンボがつながらない重い札、残光の無い遅い守り | 変更なし（/2 のまま） |
| シオン `striker_shion` | 動で終えてアタック 1.5 倍、守るターンは静。動に入るたびゲージ +1 | 位相の変更・反転・双究 | 転身（1）で反転を挟み、両極拳（7）を回す | 位相を崩すだけで得の無い札、アタックの薄い守り | 手札を使う順番の中で位相を追う。ゲージ 1 = 5 |
| カイン★ `striker_cain` | 代償と「断絶」で除外をため、その枚数で殴る。コンボ 0 なら 1 枚目が軽い | 除外、終撃、コストの重い 1 枚目 | 業招き（2）で断絶を補い、処刑執行（6）は除外がたまってから | 長いコンボ前提の札、除外とつながらない小技 | コンボ 0 の −1 は特性のデータから読む。代償・断絶の減点を戻す。除外の見込みはデッキから出す |
| ミレイユ `guardian_mireille` | 堅持で残したブロックをブロック参照のアタックで返す | ブロック量、自身のブロック参照 | 守護配置（3）で積み、鉄壁反攻（6）で返す | 堅持・護衛の重ね過ぎ、守りだけの札 | アタック 1.25 倍とアタック枚数の下限（1 層ボスで 14〜18 ターン掛けて 3 敗したため）。堅持は減点 |
| シルヴィ★ `guardian_sylvie` | 小刻みなブロックでジャストガードし、攻勢とゲージを得て多段で返す | ブロックの枚数、多段、攻勢 | 半歩の間合い（1）で 1 ずつ合わせ、月輪（7）で不足を補う | 大きな 1 枚だけのブロック、堅持 | ブロック枚数 × 撃数、攻勢 × 撃数 |
| バルド★ `guardian_baldo` | 被弾で攻勢を得て、ブロックは再生に変える | 攻勢、多段、失った HP の参照 | 捨て身の構え（1）で再生、不屈の連撃（9）は攻勢がたまってから | 堅持・堅牢（ターン終了でブロックが 0 になり働かない） | 堅持・堅牢の点を 0 に。攻勢を加点。ブロック 1.1 倍 |
| ユノ★ `tactician_yuno` | 伏策を毎ターン発動して加速を得る | 伏策、標的・手薄 × 撃数 | 策を巡らす（2）で伏策を引き、二重の備え（7）で写す | 伏策でもアタックでもない小さな守り | 伏策 1 枚ごとの加点と、ターン最初の 1 枚の点 |
| テオ `tactician_theo` | ワイルドで連環とドローを得てコンボを伸ばす | ワイルド、連環、ゲージ | 空中継ぎ（3）でつなぎ、大車輪（8）はコンボが伸びてから | ワイルドもゲージも無い重い札 | ターン最初のワイルドの点、連環の加点、ゲージ 1 = 2.8 |
| アルル★ `tactician_arle` | 試薬を作り、使ってエナジーを得る | 調合、毒 | 追い焚き（1）を 2 回まで、百花繚乱（6）は袋を空けてから | 調合も毒も無い割高な札 | 調合を 1 つ 6 点（査定は 0 点）。完成品は 2 つ分 |
| リラ `enhancer_lyra` | 共鳴で自己強化を 2 回分にする | 共鳴 × 攻勢・守勢・元気、元気 × 余韻 | 治癒の音色（2）で共鳴を補い、生命交響曲（8）に共鳴を合わせる | 写す強化の無い共鳴だけ、回復だけ | 2 つの軸。アタック 1.1 倍 |
| セレス `enhancer_ceres` | 回復でランを通して HP を保つ | 回復・再生、攻勢・元気 × 撃数 | 救いの灯（3）、白百合（7） | 火力を削ってまでの回復（1 層ボスで 18〜35 ターン掛けて 2 敗） | アタック 1.3 倍、アタック枚数の下限 4 割 |
| リリス★ `enhancer_lilith` | 減らした HP の半分を回復する | 手薄 × 撃数、全体アタック、攻勢 | 惑いの吐息（3）の手薄に多段を合わせ、魂の簒奪（7）は敵のバフがある時 | アタックの無い守り・回復 | アタック 1.35 倍、手薄 × 撃数、全体を加点 |

全員共通（セラ以外）:

- 1 人のランなので、味方全体へのバフ・回復に査定が付ける人数分の上乗せと、護衛の点を引く。
- 査定が 0 点にしている効果（調合・堅陣・加速・復活・執行など）を補う。

ゲージ 1 の点は、戦闘 CPU が奥義に付けている値打ち ÷ 必要なゲージから決めた。ゲージ +N の札、コンボの長さ、終撃の点に効くので、奥義が安くて強いキャラほどゲージを得る札を取る。

## 4. 査定 JSON

```bash
node tools/card-value-audit.mjs --json .artifacts/balance/card-values.json                            # 12 人分
node tools/card-value-audit.mjs --json .artifacts/balance/cain.json --character striker_cain          # 1 人分
```

| 項目 | 使い道 |
|---|---|
| `characters.<ID>.fingerprint` | キャラ定義（数値・特性・初期デッキ）の指紋 |
| `cards.*.partyExtra` | 味方の人数を見込んだ上乗せ分 |
| `statusPoints` | 状態 1 つの点。意味のない状態の点を引くのに使う（C# に点数表を写さないため） |

- カードの素点は全員で同じ。`--character` で絞られるのは `characters` の項目。
- セラ以外は、キャラの項目が無い・指紋が違う時に `StaleRunValuesException`。セラは今までどおり、古い形の JSON でも動く。

## 5. 係数の出どころ

**実測で決めたのはセラの /2 だけ。ほかの 11 人の数は全部仮。**

- 実測を参考にした物: 失う HP の比。既存の較正側の記録（種 7919、版は案 A の前、方針は Skip・Random・Highest を各 1 ラン）から手で数えた。1 人 3 ラン・同じ種なので幅は非常に広い。
  そこで「実測の比」と「最大 HP からの目安（70 ÷ 最大 HP）」の間（相乗平均）を基本にして丸めた。丸めと、負けて打ち切られた戦いの扱いは私の判断。
- 計算で出す物: 求める強さ。初期デッキからの伸びの絶対量がセラと同じとみなし、セラの初期デッキの働き 39.2 ÷ そのキャラの働き（0.6〜1.6 倍に制限）で直す。
- 判断だけの物: タグの重み、軸の点、アタック・ブロックの倍率、枚数の下限。

1 戦で失った HP の平均（最大 HP 比。負は回復）と、入れた比（セラ = 1）:

| キャラ | 1 層通常 | 1 層ボス | 2 層通常 | 2 層ボス | 通常の比 | ボスの比（1・2 層） | 3 層ボスの比 |
|---|---|---|---|---|---|---|---|
| セラ | 3.8% | 48% | 6.3% | 33% | 1 | 1 | 1 |
| シオン | 7.9% | 53% 以上（3 戦 2 敗） | 7.1%（1 ラン） | 9%（1 ラン） | 1.15 | 1.0 | 1.05 |
| カイン | 4.4% | 46% | 5.5% | 35% | 1.05 | 1.05 | 1.05 |
| ミレイユ | 4.1% | 64% 以上（3 敗） | — | — | 0.9 | 1.2 | 1.3 |
| シルヴィ | 2.9% | 0% | 約 0 | 0% | 0.6 | 0.6 | 1.0 |
| バルド | 回復 | 3% | 約 0 | 0% | 0.5 | 0.5 | 0.75 |
| ユノ | 6.5% | 26% 以上（1 敗） | 4.7%（2 ラン） | 16% | 1.15 | 0.85 | 1.15 |
| テオ | 6.6% | 23% | 5.7% | 15% | 1.15 | 0.75 | 1.1 |
| アルル | 4.5% | 回復 | 3% | 約 0 | 0.95 | 0.65 | 1.0 |
| リラ | 回復 | 21% | 約 0 | 0% | 0.75 | 0.8 | 1.5 |
| セレス | 回復 | 71% 以上（2 敗） | 0% | 0% | 0.75 | 1.4 | 1.5 |
| リリス | 回復 | 67% 以上（1 敗） | 約 0 | 0% | 0.75 | 1.3 | 1.5 |

強敵の記録は 1 戦も無いので、通常戦とボスの比の平均を使う。評価用 20270102 と分岐用 777001 の記録は、係数を決めるのに使っていない。

## 6. 暫定で決めたこと

1. 11 人を 1 人ずつ区切らず、共通の仕組み + 表で全員分を出した。
2. 戦術はコードの表（`RunTactics.All`）に置いた。セラの係数と同じ置き方で、版をファイルの差分で追える。方針の本体にキャラ ID の分岐は無い（セラかどうかの 1 か所だけ）。
3. 12 人分を `RosterRunPolicy` の 1 つにまとめた。計測ツールが「キャラ × 方針名」で 1 つの方針を作るため。
4. セラには新しい補い（護衛や人数分の上乗せを引くなど）を入れていない。挙動を変えない約束を優先した。
5. 位相は「ターンの始めは位相なし」とみなす。実際は持ち越すので、反転の札は少し低めに出る。その分として反転に 2 点を足した。
6. カインの「断絶」でコンボが 0 に戻り、次の札がまた軽くなる所は、順番の中では追わず点で補った。
7. 乗勢・条件つきの効果は、タグの量を半分と数える。
8. 現行仕様書 `docs/current-cpu-card-play-policy.md` §11 の「今はセラの標準方針」は古くなる。担当範囲の外なので直していない。統合の時に「12 人の標準方針 `roster-standard/1`。セラは `sera-standard/2`、ほかの 11 人の係数は仮」へ直してほしい。

作業中に直した不具合は、自分の書きかけの 1 件だけ（位相の反転を、解除した後の位相から計算していた。仕様は使う前の位相から。テストも足した）。既存コードの不具合は見つけていない。

## 7. 親が流す手順

作業ツリーの直下で、上から順に。

```bash
# 1. ビルドと関係するテスト
dotnet test tests/Core.Tests --artifacts-path .artifacts/build --filter "FullyQualifiedName~Run.Cpu"
# 2. 査定のツール
node --test tools/balance-report/report.test.mjs
node tools/card-value-audit.mjs --json .artifacts/balance/card-values.json
# 3. 本物の素点でもう一度（環境変数がある時だけ動くテストが 3 つある）
RCG_CARD_VALUES=<card-values.json の絶対パス> dotnet test tests/Core.Tests --artifacts-path .artifacts/build --filter "FullyQualifiedName~Run.Cpu"
# 4. §2 の登録を入れてから、全テストを 1 回
dotnet test --artifacts-path .artifacts/build
```

5. セラの決定列: 今の版と起点の版で、セラを同じ種・同じラン数で歩かせ、`decisions.jsonl` が一致するか比べる（数ランで足りる）。戦闘 AUTO の高速化を先に統合すると、戦闘の結果が変わって決定列もずれるので、先に比べる。
6. 較正用の記録（登録の後に 1 回、裏で）:

```bash
dotnet .artifacts/build/bin/BalanceRunner/release/BalanceRunner.dll --out .artifacts/balance/roster-calibration --workers 8 \
  --characters striker_shion,striker_cain,guardian_mireille,guardian_sylvie,guardian_baldo,tactician_yuno,tactician_theo,tactician_arle,enhancer_lyra,enhancer_ceres,enhancer_lilith \
  --policies Roster --runs 100 --seed 7919 --card-values .artifacts/balance/card-values.json
```

（BalanceRunner の Release ビルドは `docs/current-dev-guide.md` の手順。）種の基準は 7919（既存の較正側）で、評価用・分岐用とは別。記録からの係数の求め方は `2027-01-02-claude-sera-calibration-result.md` と同じ。

落ちた時の見当:

- 「同じコストの 2 枚なら…」が落ちたら、`RunTactics` の重みか、引用したカードのデータが変わっている。
- 「カースから消す」の平均の比較は、作り物の素点の差が小さいので、落ちるなら種の数（20）を増やす。

## 8. 未完と理由

| 未完 | 理由 |
|---|---|
| ビルド・テスト・JSON の実物・計測 | 権限で実行できない（§0） |
| 11 人の係数の実測置換 | 記録を採れないため。§7 の 6 の後にできる |
| bundle | `git bundle create` が権限で断られた。作っていないので、親がブランチ `12char-policy-claude-20270102`（`377a39fa..HEAD`）から作るか、直接統合してほしい |

## 9. 次の一手（提案。実装していない）

1. §7 の 1〜3 を通し、コンパイルと期待値の誤りを直す。
2. 較正用の記録を 1 回採り、まず「失う HP の比」と「求める強さ」を実測に置き換えて、各キャラ /2 にする。カードやキャラの評価は、その後の方が信用できる。
3. タグの重みは、分岐の計測（`--branches`）を 12 人に広げると確かめられる。比べると、「取った札がその後の勝率をどれだけ変えたか」と今の点の順位がずれているキャラが分かる。
4. アタックの倍率（ミレイユ 1.25・セレス 1.3・リリス 1.35）を変えて比べると、ボスで負ける原因が火力不足なのか、戦闘 CPU の使い方なのかを切り分けられる。
5. ルームや複数人のランでは、護衛と味方全体の効果の点を戻す必要がある。今の 11 人の方針は 1 人のラン専用。
