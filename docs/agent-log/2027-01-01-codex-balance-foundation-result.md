# バランス計測基盤 最小版の実装結果（2027-01-01）

## 結果

指示書 `2027-01-01-codex-balance-foundation-instruction.md`の共通起点 `ecbde4eb363f224540e843e28a8d569a75130e9a` から作業。通常12人 × Skip・Random・Highest × 共通1種の36出発が全て決着した。単独との対照はセラの3方針で一致。層移動54件の連結検査も通った。**個別ラン平均22.23秒で暫定目標12.24秒は未達**。8並列の実効処理量から1,000出発は約65.3分。今回の1種では難易度や方針の優劣を判定できない。

**受け渡し上の注意**　この worktree の Git インデックスは書き込み範囲外の `tmp/cti/.git/worktrees/balance-foundation-codex-20270101/` にある。`git add` の index.lock 作成が Permission denied、権限申請も自動承認処理で `Rejected("approval request failed")`。通常のブランチは起点のまま、実ファイルはこの worktree にある。履歴は同じ作業ディレクトリを使う専用 Git 管理領域 `.artifacts/history.git` の同名ブランチに作った。報告書までの差分を `.artifacts/balance-foundation.bundle` に同梱。統合側からはこの bundle の `refs/heads/balance-foundation-codex-20270101` を取得できる。共通起点が必要。未追跡の指示書・監査資料・親の出力ファイルを含めていない。

- `0471cf93` 画面なし実行、出発表、既存3方針、ソリューションと基盤テスト
- `d3211af7` 戦闘・判断・成長記録と層移動の検査
- `a714b56f` 方針登録、商人・報酬・収納と追加テスト。計測した実装
- `895e0457` 無進行・収支検査と[開発の手引き](../current-dev-guide.md)の実行例
- 最終コミットは本報告書。統合、push、公開版・4173更新なし。Core、共通契約、Server、Client、ゲーム数値、ローカルデータに変更なし。

## 実行条件と手順

`tools/BalanceRunner` は .NET 10 コンソール。Web ホスト・HTTP・アカウント・実保存は使わない。`RunBaselineTests.Walk` に合わせ、開始と移動を `RunStartService.StartAsync` と `RunMover.Advance`、層移動を `RunStartService.AdvanceAct` に任せる。戦闘は Core の Start → AutoPlayTurn → Finalize、報酬は PartyNodeFlow / BossRewardFlow / RewardApplier。開始サービスには空保存先、固定の開始時刻と指定種から順に増やす関数を注入した。地図生成器、キャッシュ、方針、状態、乱数、計時器、記録は出発ごとに持つ。組込カタログを読み込み後に共有する。上書きは使わず、このツリーに data-local/dev-overrides はなかった。

```powershell
dotnet restore RoguelikeCardGame.slnx --artifacts-path .artifacts/build -p:NuGetAudit=false -m:1
dotnet build tools/BalanceRunner -c Release --artifacts-path .artifacts/build --no-restore -m:1
$cli = ".artifacts/build/bin/BalanceRunner/release/BalanceRunner.dll"
dotnet $cli --out .artifacts/parallel --workers 8 --runs 1
dotnet $cli --out .artifacts/solo --workers 1 --characters default --runs 1
```

上記は通常の checkout での手順。今回のみ専用履歴を参照するためビルド時に `-p:SourceRevisionId=a714b56f027d83c454a80b763bae4a449a56ff86` を指定した。CLI の commit はビルド時のアセンブリ情報。再実行時は空の別名の出力先を指定する。既存ファイルは上書きしない。

- `--characters` はカンマ区切りの内部 ID、省略時はつかさを除く12人の ID 昇順。`--policies` の既定は `Skip,Random,Highest`。`--seed` は初項（既定7919）、`--runs` は各組の共通種の数。初項 + 104729 × i。開始処理が種を引き直した場合も試行数に含め、同一キャラ・方針内の実種重複を拒否。全件を開始準備して manifest を閉じてから並列に歩く。
- 森の祠から開始。アルルは全薬発見済み扱い。イベント乱数は基準と同じ層・ノード・用途ごとの列で、操作番号や本文を混ぜる API 版とは異なる。方針用は実種から作る別の SequentialRng。時刻・GUID・並列順で抽選しない。
- 探索は `CpuSearchLimits.Use` で既定の幅4、深さ12、600ノード/計画、2,400/ターン、4標本、対象24通り。時間上限0、探索エラーは再送出。グローバル設定も環境変数も変更しない。Server GC 有効、SDK 10.0.405、ランタイム10.0.16。

## 方針の登録と公開情報

契約は [RunPolicyContract.cs](../../src/Core/Run/Cpu/RunPolicyContract.cs) のまま。`Program.cs` の registry 作成直後、Prepare の前に、統合した方針のコンストラクタに合わせて次の形で登録する。例のクラス名・引数は仮。方針オブジェクトは出発ごとに新しく作り、版付きの `IRunPolicy.Id` を返す。既定の3方針はそのまま残る。

```csharp
registry.Register("Sera", data => new SeraPolicy(data));
```

```powershell
dotnet $cli --out .artifacts/sera --characters default --policies Highest,Sera --runs 1 --workers 8
```

`Choose(view, point, options, policyRandom)` で提示内の Id 1つと理由、候補別の MoveForecast を返す。基準3種は点を予測しないので空配列。範囲外の手や非有限の予測値は失敗。手の ID は提示内で一意。イベントの複数枚は選んだ番号を除いて再提示し、最後にまとめて適用する。

| DecisionPoint.Kind | LegalMove.Kind と選択規則 |
|---|---|
| route | route。Id は行き先のノード番号の十進文字列、Label は TileKind。基準はボスまでの強敵最少、同数なら次の番号最小 |
| act-start-relic | take-relic。ItemId にレリック ID。基準は先頭 |
| card-reward | take-card、store-card、skip、可能なら reroll。CardId に候補。基準は見送り、独立乱数で1枚、最高レア同率先頭のいずれか |
| reward-item | take-gold、take-relic、take-potion、take-summon と各 skip。基準は金・レリック・入る消耗品を受領し、サモンを見送る |
| rest | heal（Label に実回復量）、upgrade。基準はHP60%未満か強化候補なしで回復、ほかは末尾の候補を強化 |
| merchant | buy-card、buy-relic、buy-potion、remove-card、leave。保存価格を Price に入れ、売切・残金・所持・削除制限を確認。MerchantActions で適用し毎回再提示。基準3種も判断を呼び出し、過去との比較のため leave を選ぶ |
| event / event-cards / event-relic | event-choice（Label は提示文、直接の支払いは Price）、event-remove / event-upgrade / event-transform / event-duplicate / event-engrave、take-relic / lose-relic。基準は条件を満たす末尾、追加選択は先頭 |
| storage | auto-store、close、place、discard-item。自動整理は SettleCpu、配置は FindSpace と Move、外の品の確定は Close。基準は自動整理。店で満杯の購入を選ぶと確認済みとして支払い、その後の廃棄は返金なし |

**MapSummary** は ID 昇順の JSON 配列。例は `[{"id":0,"row":0,"kind":"Start","next":[1]},{"id":1,"row":1,"kind":"Unknown","next":[2]},{"id":2,"row":2,"kind":"Boss","next":[]}]`。id・row・next の要素は整数。kind は Core の TileKind 名。元の地図だけを使い、「？」は公開効果後も保守的に Unknown のまま。現在地は point.NodeId。種・遭遇列・秘密の解決結果・店や報酬の未提示内容は渡さない。VisibleRun の ItemIds は定義 ID、Deck の InstanceKey はラン内の取得番号。刻印、配置、能力補正、次戦の効果は記録側で保持し、現契約では方針に渡らない。

## 記録形式と検査

UTF-8、camelCase、schema 1。キーはバッチ内の jobId とラン内の order。行順は完了順。書き込みはジョブ単位の排他で、戦闘と判断の行を書いてからラン行を残す。再開機能はない。

- **manifest.json** に版、埋込資源名順のデータ指紋、CPU 条件、実行環境、workers、jobs。各出発に characterId、policyId、requestedSeed、actualSeed、attempts と準備エラー。今回の SHA-256 は `AF5E1BC7329ED53B09BC778D1EA5E4A0B856DADA84B3CD3CC88966FB25F978D5`。36件すべて指定種＝実種7919、1試行。
- **runs.jsonl** は1出発1行。result は victory / defeat / capped（40回の AUTO 後も未決）/ stalled（無進行）/ error（例外）。後二者は error に理由を残して終了コード1、集計採用を保留。打ち切りは未決の最終観測値を残し、Finalize や報酬処理をしない。reachedAct は到達層、clearedActs は突破済み層数。final、checkpoints、steps、rewardLog、elapsedMs を含む。
- **decisions.jsonl** は jobId、policyId、choice。choice に point（sequence は1始まり）、row、経路時の mapSummary、source、options、moveId、reasonCode、forecasts、before、delta、order を記録。
- **battles.jsonl** は jobId、battle。battle に層、ノード、遭遇・敵 ID、区分、結果、ターン数、前後HP、被害・回復、ダウン、使用札・技、品の使用や合成元と生成品、AUTO と戦闘全体の時間を残す。
- **steps[].delta** は処理理由、HP、最大HP差、金の支出・収入、カードの追加・削除・更新、レリックと品の出入り。デッキは初期から c1、c2…と採番。強化・変化・刻印は同じキー、複製は新規。品は Core の個体番号と中身で追い、合成では同じ番号で中身が変わり得る。戦闘限定の調合品と永続在庫を区別する。
- HP の式は `healing - damage + maxHpAdjustment + other`。戦闘は主人公宛の実HP損失と実回復を別に加算した。781戦中243戦で両方が発生、延べ被害9,594、回復5,234、全戦 other は0。休憩は PreviewHeal、イベントの直接回復は EventResolver で上限超過を別記した。今回の戦闘外の超過は184。**戦闘内の超過は未取得（overheal=null）**。Core は満タン時の回復イベントを省略し、他も実回復しか返さない。戦闘規則の複製を避けた。今後 Core で適用前の回復量と満タン時の試行を観測可能にする必要がある。
- **checkpoints** の boss-before → boss-after → act-exit（報酬処理完了）→ act-entry → act-ready → first-before → first-after を連結。最終層はボス報酬なし。両境界で全快、最大HP、個体付きデッキ、レリック、金、残品・位置、補正、削除回数、次戦効果の一致と未決済なしを検査。層間の回復は計1,136。

## 速度、再現性、突破率

Release、8並列の重い計測は1回。36出発、781戦、3,743ターン、4,106判断。勝利5、敗北31、打ち切り・無進行・例外はいずれも0。並列ループ開始から出力 flush までの壁時計は141.043秒。ビルド・カタログ読み込み・出発準備と manifest 出力は外、初回 JIT と GC は内。ラン単体の時間は出力処理を除く。

| 計時対象 | 秒 | 補足 |
|---|---:|---|
| 36ランの延べ時間 | 800.435 | 1ラン平均22.234秒。暫定目標の約1.82倍 |
| うち戦闘 | 797.634 | 通常序盤125.782、通常後半516.968、強敵29.091、ボス125.794 |
| 戦闘のうち AutoPlayTurn | 795.602 | 延べラン時間の99.40%。平均212.56 ms/ターン |
| 8並列の壁時計 ÷ 36 | 3.918 | 実効処理量から1,000出発で約3,918秒（65.3分）。並列効率の変化は含めない |

同じビルドでセラの3方針だけを1並列で実行（20.397秒）。再現性確認用で、速度の再計測には含めなかった。jobId で対応させて elapsedMs と autoMs を除くと **358判断・68戦・3ランの全内容が一致**。他11人との単独照合は未実施。

| 層 | 到達 | 突破 | 累積（全出発分母） | 条件付き（到達分母） |
|---|---:|---:|---:|---:|
| 1 | 36 | 27 | 75.0% | 75.0% |
| 2 | 27 | 27 | 75.0% | 100.0% |
| 3 | 27 | 5 | 13.9% | 18.5% |

`runs.jsonl` の全行数を N、層 a について `reachedAct >= a` の件数を R、`clearedActs >= a` の件数を C とし、C/N と C/R（R=0 は算出せず）で再集計した。層ごとの突破数は Skip 7/7/3、Random 11/11/1、Highest 9/9/1。経路や戦闘を共有する1種のみの結果。各層70/40/10%の達否を示す試験ではない。

## テストと残り

- 関係テストを段階ごとに確認後、全件は次の1回。出力は `.artifacts/all-tests.log`。基盤13件、Core 3,760件、Server 861件が合格し、失敗0、終了コード0。Server の NonBattleMoveTests の Event と Treasure の2件は既存の Fact(Skip) 指定。VSTest の一時ディレクトリに関する通知が出た。
  `dotnet test RoguelikeCardGame.slnx -c Release --artifacts-path .artifacts/build --no-restore -m:1 -p:SourceRevisionId=a714b56f027d83c454a80b763bae4a449a56ff86`
- 自動テストで非公開情報を入れ替えた VisibleRun の一致、経路、出発の重複、同名札の複製・強化・削除、HP・金の収支、層境界2種、商人の保存価格・削除枠・所持金・固着カード、満杯で購入後の廃棄、収納カード、複数枚選択、無効 ID、空の経路を確認。実測では商人96回すべて退店で、購入・削除や追加選択の確認は主にテスト用方針による。
- ローカル記録は `.artifacts/parallel/` と `.artifacts/solo/`。再集計・照合用の `node .artifacts/check.mjs` で出発表、判断連番と候補、全36出発の初期値＋差分から最終HP・最大HP・金・個体付きデッキ・レリック・残品番号の一致、各境界27件ずつと単独実行との差を確認。全戦の被害・回復収支の残差0。生成物はコミット外。
- 未確認は40ターン打ち切りの実例、全イベント分岐、他環境・他版での再現、セラ外部方針との結合、1,000出発の実測、協力、画面、CI。今回は統合や Client 変更をしておらず Vitest・E2E は実行していない。バックパック内の自由な並べ替え、任意局面再開、選択の分岐比較は含めない。
- 次は同じ出発表、同じノード予算で AUTO 内のターン解決・候補適用・割り当てを分けて測る。前回監査ではターン解決と候補適用が大きかった。今回の内訳は AUTO 呼び出しまで。内部のノード数・再計画・貪欲切替は Core 内部型のため取得していない。公開観測口を追加できる段階で回復の試行量と合わせて記録する。性能改善後に方針間の共通種を増やし、確認用の未使用種で比較する。
