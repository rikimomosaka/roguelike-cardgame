# セラ分岐実験の実装と小規模試行（2027-01-02）

[指示書](2027-01-02-codex-sera-branch-instruction.md)の計測側を実施。起点は `8a27102cbd7ed773f523c17f832f9fd76c1e2257`。カード報酬と休憩を各5場面、共通の未来を各4回、追加比較を含む計96継続で確認した。採取・分岐とも失敗0件。**両種類とも物差しがまだ無い。** 今回は作動確認であり、較正やゲーム数値変更の根拠には使わない。

## 受け渡し

共有の `tmp/cti/.git/worktrees/sera-branch-codex-20270102/index.lock` を作成できず、`git add` が Permission denied。通常の作業ブランチは起点のまま。作業ファイルを同じツリーに保ち、`.artifacts/branch.git` の独立した履歴を [差分 bundle](../../.artifacts/sera-branch-codex-20270102.bundle) にまとめた。取り込みには共通起点が必要。

| 段階 | コミット |
|---|---|
| 採取・再開・分岐・CLI | `9a2d51a7ce57bff9088fa779744a3ed93ef82e76` |
| Q値集計と集計テスト | `88a29e696bfe055be572996ddd7fc7f9ccba00af` |
| 固定テストと再開時の照合強化、実装の最終コミット | `0476db04ce52891d4da43c1af3cb371c7eb12c88` |
| 報告書を含む最終コミット | bundle の `refs/heads/sera-branch-codex-20270102`、件名 `Document Sera branch experiment, trial and integration handoff`。完全な ID は [final-commit.txt](../../.artifacts/final-commit.txt) と下記コマンドで確認できる |

```powershell
git bundle verify .artifacts/sera-branch-codex-20270102.bundle
git bundle list-heads .artifacts/sera-branch-codex-20270102.bundle
```

変更は `tools/BalanceRunner/`、`tools/balance-report/`、`tests/BalanceRunner.Tests/` と本報告だけ。未追跡だった指示書・セラ400ラン表とローカルデータは含めていない。Core（`src/Core/Run/Cpu/` を含む）・Server・Client・ゲーム数値は無変更。統合、push、4173・公開版の更新、開発サーバーの操作なし。

## 統合時の手順

この起点の `StandardRunPolicy.Create` は `sera-standard/1` なので試行も /1。較正側の統合後は `Create` が /2 となり、`Program.cs` の `Register("Sera", StandardRunPolicy.Create);` の直後に `Register("Sera1", StandardRunPolicy.CreateV1);` の1行を追加する。`Sera1` は現時点では未登録。実際の方針 ID は manifest の `branch.policyId` と全出発で照合する。

以下は統合後の本計測用。ここでは実行していない。空の出力先を指定し、査定 JSON は毎回作り直す。

```powershell
dotnet build tools/BalanceRunner -c Release --artifacts-path .artifacts/build -m:1
node tools/card-value-audit.mjs --json .artifacts/card-values.json
dotnet .artifacts/build/bin/BalanceRunner/release/BalanceRunner.dll --out .artifacts/branch-main --card-values .artifacts/card-values.json --workers 8 --characters default --policies Sera --seed 777001 --runs 50 --branches card-reward,rest --sampling mixed --scenes 50 --candidates 2 --futures 16
node tools/balance-report/branches.mjs .artifacts/branch-main --out .artifacts/branch-main.md
```

- 分岐は `--branches` 指定時のみ。上の値は分岐時の既定値（種類は明示）。カード報酬と休憩のほか `merchant` を指定可。強化は休憩の各候補、削除は店の各候補として扱う。`--scenes` は種類ごとの数、`--candidates` は上位何手までか（最低2、合法手数まで）。`--runs` は採取の出発数。分岐時はセラ1人・1方針だけを受け付ける。
- **見送りと取得を必ず対にしたい場合は `--include-skip true` を追加する。** 既定は上位2手で、見送りと収納が並ぶと取得との比較がない。追加時は見送り・最上位の取得のうち不足する手も試す。1位と2位の差の計算は変えない。追加分も順位的中率の分母となる候補に含める。
- 較正は既存の7919、評価は20270102。採取は777001固定で `777001 + 104729 × i`。地図生成再試行は従来どおり。試行20件の実際の種は両基準からの各400件と重複なし。未来種は `(777001 × 2^32) + 採取順の場面番号 × 未来数 + 未来番号`（番号は0始まり）。通常ランの int 種から分離し、候補番号を入れない。

## 実験の設計

1. 2手以上ある判断直前の不変な RunState、地図、デッキ個体キーと採番位置、判断乱数の位置、判断番号をメモリーに保持。再開は同じ実行内で行う。方針に渡すのは従来の VisibleRun・判断点・合法手・判断用乱数のみ。非公開の山順や本番乱数を参照して評価しない。初手では合法手、地図要約、選んだ手、全予測が再現したことを検査してから指定手だけに差し替え、以後は元と同じ方針。カード報酬は金や品を決めた後から再開する。退店までの再提示、収納整理、以後の戦闘・報酬は通常の歩き手と共通。
2. 方針の内部点には経路上の価値も入り、公開された確率の積と一致しない。対象3種類では他の候補が各手の得点を変えないため、判断用乱数を毎回同じ位置に戻して選んだ手を順に除き、全順位を取った。近さだけは上位2手の `ClearThisAct × ClearNextAct` の絶対差で代用。丸めや未評価の収納により差0も生じる。/2 で候補間の依存を導入する場合はこの前提の再確認が必要。
3. 種類ごとにジョブ・判断番号順を固定してから種つきでシャッフル。`random` は一様無作為、`close` は差の小さい順（同差はシャッフル順）。`mixed` は半数切り捨てを先に一様抽出し、残りから僅差を重複なく採る。場面数不足も未完。混合全体と抽出方法別を併記し、混合を自然な出現頻度とは解釈しない。
4. 元の `RngSeed`、当層と後続層の地図、廃都の場、解決済みの「？」、提示済みの報酬と在庫を維持。未公開の「？」は入場時に元の種類抽選を使う。店の抽選も元の種。分岐時だけ `RunActions.SelectNextNode`、`UnknownTileRolls`、`NodeEffectResolver` に分けて入場し、イベントと宝箱の内容を未来種にする。戦闘、戦闘報酬、引き直し、層開始報酬、イベント内の抽選も未来種から層・ノード・用途別に派生。遭遇は既出分を列の後ろに残して未登場の集合を混ぜ、次層も地図生成後に遭遇列だけを混ぜる。後続の経路や合法手が選択によって変わることは許す。
5. `manifest.json` にコミット、データ SHA-256、査定規則指紋、CPU 条件、分岐形式版1、抽出条件、方針 ID と出発表。`runs/battles/decisions.jsonl` は採取元。`scenes.jsonl` に判断直前の写し、地図、提示、全合法手・予測・順位・選択と比較対象。`branches.jsonl` に場面・候補・未来番号と種、初手差分、結果、到達・突破層、各層末の働きと時間。保存ログだけから集計できる。シーンファイル単独をゲームのセーブとして読み戻す機能はない。
6. 到達した各層の終了時（中間ボスは報酬後、敗北・40ターン打ち切り時はその時点）に `DeckWorkEstimator.Work` を固定種0、256標本で計算。永続補正とレリックの能力補正を含める。HP・金・一時効果や発動レリックの将来価値は含めない。その層までに分岐した継続のうち累積は全件、条件つきと働きは層到達者を分母にする。打ち切りは未突破。

## 集計と必要数

主指標は最終層累積の突破を1、ほかを0とした「1位 − 2位」。共通未来ごとの差を場面内平均し、場面を等重みで平均。採取ランを独立単位とし、同じランの場面はまとめて扱う。場面数 N、採取元の異なるラン数 G、ラン別の場面差の平均からの残差和を S として、標準誤差は `sqrt(G/(G−1) × Σ S²) / N`。自由度 G−1 の t 値を用いた近似95%区間を ±100 pt に切る。1ランしかないか分散を推定できないときは全幅を表示。平均と区間下限が正なら合格。20ラン未満または半幅5 pt超は「幅が広い」とし、強弱判定に使わない。小標本・選抜標本での被覆率は保証しない。

- 順位的中は各場面で実測首位が k 手なら該当する予想1位に 1/k 点。偶然は比較候補数の逆数の場面平均。見送りは `見送り − 取得` を元の選択別に示す。カード別Q値差は `取得 − 見送り`。見送りがない場合は別の札の予想最上位と比較して別掲。収納・引き直しは取得に数えない。いずれもこの方針で続けた場合の差。
- 対の不一致率を q とすると、独立な n 対での半幅の目安は `1.96 × sqrt(q/n)` 以下。報酬の試行では1位だけ勝ち1、2位だけ勝ち3で q = 4/20。仮に q = 0.2 で半幅5 ptを狙うなら約308対、最悪の q = 1 なら1,537対。50場面 × 16未来 = 種類ごと800対で約±3.1 pt、最悪±6.9 pt。場面内・同一ラン内の相関で広がり得るので実測の区間を優先する。休憩の不一致0件から必要数ゼロとは判断できない。
- 採取は試行で1ラン平均25.25報酬・9.5休憩。件数だけなら6ラン程度でも50場面に届く計算だが、少数の地図に集中する。既定の50ランは無作為50場面を均等な出現頻度で採ったとき約32種の出発（`50 × (1 − 0.98^50)`）を見込む設計。僅差群で偏れば実際の独立ラン数を確認する。

## 小規模試行の実測

計測版 `9a2d51a7`、.NET 10 Release、8並列、通常の探索量で時間上限だけ解除。共有 Git の HEAD が起点に残るためビルド時に `-p:SourceRevisionId=9a2d51a7ce57bff9088fa779744a3ed93ef82e76` を明示した。試行後に再開時の地図要約・予測一致の検査を追加し、固定テストで確認。重い試行は繰り返していない。

```powershell
dotnet .artifacts/build/bin/BalanceRunner/release/BalanceRunner.dll --out .artifacts/branch-trial --card-values .artifacts/card-values.json --workers 8 --characters default --policies Sera --seed 777001 --runs 20 --branches card-reward,rest --sampling mixed --scenes 5 --candidates 2 --include-skip true --futures 4
node tools/balance-report/branches.mjs .artifacts/branch-trial --out .artifacts/branch-trial.md
node tools/balance-report/report.mjs .artifacts/branch-trial --out .artifacts/branch-source.md
```

採取20ランで第1〜3層累積は19、19、14件。報酬505・休憩190場面から各無作為2＋僅差3を採用。上位2手の80継続に加え、見送り1位・収納2位の4場面で取得も試した16継続。合計96継続の内訳は勝利72、敗北24、打ち切り0、エラー0。異なる未来種40組。採取ランの合計突破率と分岐標本の合計は母集団が違う。

| 種類 | 採取ラン／場面／対 | 1位／2位の最終突破 | 平均差と95%区間（pt） | 的中／偶然 | 判定 |
|---|---|---|---|---|---|
| カード報酬 | 4／5／20 | 13/20／15/20 | −10.00［−32.66, +12.66］ | 26.7%／36.7% | 物差しがまだ無い |
| 休憩 | 5／5／20 | 18/20／18/20 | 0.00［−100, +100］ | 50.0%／50.0% | 物差しがまだ無い |

見送り − 取得は、元が見送りの4場面16対で +12.50 pt［−10.47, +35.47］、元が取得の1場面4対で 0 pt［−100, +100］。報酬の主指標と符号が違うのは、多くの場面で次点が収納だったため。休憩は5場面とも強化と強化の比較で、回復との優劣はこの試行では分からない。**カード別は5種とも1場面4対、区間は全幅で「幅が広い」。強弱の判定に使わない。** 層別の累積・条件つき・働き、抽出別の差、全カードの表は [試行の集計](../../.artifacts/branch-trial.md) にある。原記録は `.artifacts/branch-trial/`。

| 工程 | 実測 |
|---|---:|
| 20ラン採取（ジョブ準備後） | 49.235秒 |
| 場面選定・順位付け・分岐・記録 | 108.459秒 |
| 上記合計 | 157.694秒 |
| 1継続の処理時間の平均 | 5.992秒 |
| 場面選定等を含む分岐の壁時計 ÷ 96 | 1.130秒 |

本計測の既定は採取50ランに約123秒、100場面 × 2候補 × 16未来 = 3,200継続。8並列を使い切る単純換算（5.992秒 ÷ 8）で採取込み約42分、選定等も含めた試行の壁時計を比例換算すると約62分。**予定枠は約1時間**が目安。`--include-skip true` で試行同様に報酬の8割で1手追加なら3,840継続、同じ換算で約50〜74分。較正後の到達層・同時負荷・順位付けの時間によって変わる。信頼区間ではない。

## 確認と未確認

- 分岐テスト8件。採取時の判断乱数位置、同一未来・同一手の戦闘と判断と終了状態、取得・見送り・違法手の拒否、公開済みの「？」・次層地図と場、途中の遭遇列、イベント・宝箱と商人の抽選分離、回復と強化、店の削除と購入、並列完了順に依存しない抽出、共通の未来種、種の分離を検査。合成査定で8件合格。実査定は全件テストで確認。
- `node --test --test-isolation=none tools/balance-report/branches.test.mjs tools/balance-report/report.test.mjs` で新規4＋既存9件合格。通常の子プロセス起動が `spawn EPERM`、権限申請が `approval request failed` のため同一プロセスで実施。失敗・欠落・重複・未来種不一致、同率首位、差の向き、少数標本とラン単位の区間を確認。実測のコピーから1行を抜いた CLI も「未完。採用しない」と場面・未来番号を出して終了コード1。元の実測は変更なし。
- 実測の全10場面を `decisions.jsonl` と照合。直前の状態・候補・選択・見込みが一致し、元の選択を試した40継続で初手差分も一致。採取元の従来レポートも生成できた。
- 実査定 JSON の絶対パスを `RCG_CARD_VALUES` に設定し、`dotnet test RoguelikeCardGame.slnx -c Release --artifacts-path .artifacts/build --no-restore -m:1` を最後に1回実行。Core 3,815、Server 861、BalanceRunner 21、合計4,697件合格、失敗0。Server の既存 NonBattleMoveTests 2件スキップ。ログは `.artifacts/branch-dotnet.log`。
- 未確認は較正後の /2、統合後の Sera1 登録、本計測、商人の大規模実測、環境をまたぐ再現性。商人は固定テストのみ。Client 変更と統合は担当外のためフロントテストと統合時の E2E は実施していない。
