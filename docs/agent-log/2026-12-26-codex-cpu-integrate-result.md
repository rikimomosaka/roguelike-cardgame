# CPU 3バッチとAUTO調合の本体統合結果（2026-12-26）

[統合指示 v1](2026-12-26-codex-cpu-integrate.md) に従い、`tmp/cti` の作業ツリーに統合した。**持込品の温存点は中間ボスも最終ボスも0、探索上限は1人1ターン2,400**。関連テストは全件合格。同じ64戦で統合版は39勝だった。

**未反映なのは稼働中の5114。** 自動承認が再起動コマンドを実行前に拒否した。既存の5114、5173、4173は稼働を維持し、4173で管理APIが閉じていることを確認した。統合後の実画面確認は5114の更新後に行う。

## 基点と二重統合の確認

- 本体は `master` の `2f84400d`。作業前に直近の履歴、当日のClaude側作業記録、インデックス、対象ファイルの作業差分を照合した。既に入っていたのは12月24日の第1段階の合成探索（`994964eb` 相当）。その分は再適用しなかった。12月25日の3バッチ追加分と12月26日のAUTO修正は未統合で、同じ統合を進めている記録・差分も見つからなかった。プロセスの詳細照会は自動承認を通らず、並行作業の判定には履歴と実ファイルを使った。
- 読み取り元は `../cpu` の12月25日付報告と作業差分（HEAD `ba3311c0`、対象のステージ相当 `994964eb`）、`../auto-alchemy-20261226` の12月26日付報告と `tmp/auto-alchemy-20261226.patch`。両ツリーとも変更していない。パッチのSHA-256は `b432f4b2aa9462ddcde777f8a37bbaca2efa8b809030a178bf36adc3d087667d`。
- 変更前の対象14ファイルを本体の `tmp/cpu-integration/before/` に控えた。AUTO側10ファイルは改行をLFにそろえてベースと一致することを確認し、`git apply --no-index --check` の後に作業ツリーだけに適用。10ファイルの適用結果を照合してから3バッチの追加分を合わせた。
- 管理画面、ジャストガード表示、ミレイユ案1、収納の既存変更を維持した。特に `CpuStateFingerprint.cs` のブロック保持関連の差分には触れず、バックパック仕様の収納手順も残した。カード・キャラ・素材・ローカルデータ・Client実装の変更なし。計測に使う正式上書きはこのツリーに無く、比較3版の `overrides` はすべて空。インデックスの差分は前後ともなし。コミット・pushなし。

## 統合した内容と競合解消

| 範囲 | 採用した動作 |
|---|---|
| 計測と上限 | `BattleCpuPlanningCoordinator`、`CpuSearchStatistics`、`CpuSearchLimits` に計画とターンの任意記録を取り込んだ。1〜2体時の4,800は比較用。本番の2,400、1計画600、通常最大8候補×4標本、1呼び出し1,000msと人数補正を維持。 |
| P2・P3・P4 | 標本内だけで、同じ参加者・同じ生成手・同じ順番の未変換の火花と霜花を、同じ生存中の味方に直接使う手を対応付ける。合成・複製・抽選入力や実行時は個体照合を維持。カード・スキルを先に読み、先送りした使用・合成に約半分を残す。敵1体でも再度広げる。温存条件で絞った後、袋を触らない案は主人公・召喚の通常の重みで代表を選ぶ。 |
| P5・P6とAUTOの重複 | `CpuAlchemy`、`CpuStateEvaluator`、`CpuTurnSearch` と `CpuTurnSearch.Selection` で使用条件・実配置の縦2マス・再計画予算を一本化。調合可能でゲージか調合品があり残量192以上なら、本体を残量の1/3（下限128、計画上限以内）に絞る。読み直しも標本の組単位でターン残量内。残行動数でも深さを制限。 |
| ボスの優先判断 | 12月25日のマスター判断と指示書に合わせ、遭遇の階級が `Boss` なら全層で持込消失の減点なし。中間ボス12.5点、層判定用の `BattleState.CurrentAct` と `BattleEngine` への転記は採用しなかった。通常・強敵・階級不明は戦闘不能数またはHP減少が改善する場合だけ検討し、個体ごとに既定25点を引く。素材消失も一度だけ数え、原本を残す複製に課さない。無益な回復・ブロックや使わない収納札の取り出しは避ける。 |
| テスト・手順 | `CpuAlchemyTests`、`AlchemyApiTests`、`RoomWatchdogTests` を統合。各層のボスと通常・強敵・不明で持込1本の評価差そのものを検査。暁光2本の直接使用でも防げる予告6×2を同合計の4×3にし、交代CPUの複製検査は通常戦に固定。生成、実物の合成、使用と履歴の連続性も検査。 |

統合時、単純に両方の評価を重ねると、既知の素材を使う手、宵星、満杯からの補充や防御の一部が固定局面で崩れた。次の調整を入れて元の目標を満たした。

- 通常の在庫は幅8・深さ3、追加試薬の二項分布と必要ゲージを含めて最良の1用途を最大8点で評価。生成直後は各標本の実物を評価し、さらに次の生成を重ねて見込まない。既に飲んだ後の追加戦技は通常の在庫点までとし、奥義補充後は実物の価値を使う。
- 初手で合成を先送りした調合可能な局面では、狭い幅で使用までを追ってから広げる。防御・連続合成・奥義前の準備・補充後の続きも候補に残し、直前の生成数と直近の奥義補充数を区別する。同等なら既知の素材を活用する。最初の抽選が奥義の試薬2本だけなら既存の4標本を火火・火霜・霜火・霜霜に割り当てた。本番の乱数や非公開の山札順は読まない。

`CpuBatchPositions.cs` と `CpuBatchSimulation.cs`、`tools/cpu-batch-summary.mjs` を追加し、`StrikerBattleSimulationTests` を分割可能にした。仕様と再現手順は [CPU](../current-cpu-card-play-policy.md)、[バックパック](../current-backpack-spec.md)、[参加者・リプレイ](../current-participant-cpu-replay-spec.md) に反映した。

## 実行した確認

| 対象 | 最終結果 |
|---|---|
| Core.Tests（Release） | 352件合格、失敗・スキップ0。固定12局面、小局面6件の手動コマンド列挙、調合、召喚、対象、消耗品、層移行、CPUコンテンツのスモークを含む。 |
| Server.Tests（Release） | 98件合格、失敗・スキップ0。AUTO、参加者、交代、再送、履歴、召喚、管理権限を含む。 |
| Client型・ESLint | `src/Client` で `npx.cmd tsc -b` と `npm.cmd run lint` が成功。 |
| 関連Vitest | 13ファイル217件合格。バックパック、単独・協力戦、リプレイ、薬の対象指定、調合演出、棚、ガード、previewCache。 |
| 整合性 | `node --check tools/cpu-batch-summary.mjs`、対象の `git diff --check`、新規ファイルを含むLF・末尾空白・競合記号の確認が成功。 |

.NET SDK 10.0.405、Node 26.15.0。両テストは `-c Release -m:1 -nodeReuse:false -p:BuildInParallel=false -p:NuGetAudit=false`、`--artifacts-path tmp/cpu-integration/Core` または `Server` で分離。各語を `FullyQualifiedName~` のORで指定した。

- Core は `Battle.Engine.Cpu BattleCpu BattlePartyCpu Backpack Alchemy AutoReplayTargeting AutoTargetingParity BattleEngineUsePotion BattleEngineFinalizeConsumedPotion ActTransitionTests GuardianTrialTests EnemyCardPlannerTests`。
- Server は `PartyBattleApiTests AlchemyApiTests RoomWatchdogTests BattleReplayDtoMapperTests BattleControllerParticipantTests SummonBattleApiTests BattleActionJournalComposerTests CpuSearchLoggingTests BattleControllerCommandContractTests GuardianTrialApiTests AdminAccessTests`。
- Vitest は `npx.cmd vitest run src/components/Backpack.test.tsx src/screens/BattleScreen.skill.test.tsx src/screens/BattleScreen.party.test.tsx src/screens/battleScreen/BattleReplayControls.test.tsx src/screens/battleScreen/roomBattle.test.ts src/screens/battleScreen/PotionAimOverlay.test.tsx src/v2/battle/brew.test.ts src/v2/battle/director.brew.test.ts src/v2/battle/director.party.test.ts src/v2/battle/PackShelf.test.tsx src/v2/battle/packRow.test.ts src/v2/battle/guard.test.ts previewCache.test.ts --configLoader native --pool threads --maxWorkers 3`。

## 同条件64戦の計測

関連テストの後、重い計測は統合版の `CpuBatch_battle_rows` だけを1回実施し合格。Release、`DOTNET_gcServer=1`、`RCG_SIM_RUNS=8`、`RCG_BATCH_FOLLOWUP=1`、`RCG_BATCH_OUT=$PWD/tmp/cpu-integration/integrated`。比較元は読み取り専用の既存記録。次のコマンドは再集計のみ行う。

```powershell
node tools/cpu-batch-summary.mjs ../cpu/tmp/batches/base.jsonl ../cpu/tmp/batches/verified.jsonl tmp/cpu-integration/integrated.jsonl
```

8条件×8種の遭遇・構成・乱数種・初期HP・デッキ・袋・抽選候補・上書きの一致を照合。下表は上限2,400。残HP率は勝利時の主人公合計HPを最大HP合計で割り、敗北を0とした平均。

| 版 | 勝利 | 残HP率 | 平均ターン | 持込消失 |
|---|---:|---:|---:|---:|
| 第1段階の保存記録 | 23/64 | 15.73% | 6.25 | 48 |
| 3バッチの保存記録 | 35/64 | 23.00% | 5.97 | 96 |
| 本体統合版 | 39/64 | 27.50% | 5.97 | 96 |

- 3バッチ版との差は5勝増・1勝減。2層強敵ソロは3→5勝、低HP版は0→1勝、2層ボスは5→6勝（2勝増、種426835の1勝減）。他の5条件は勝敗変化なし。3層ボスは両版とも0/8。抽選8種の限定比較で、変更ごとの寄与やラン全体の勝率は判定できない。
- 統合版は40ターン打ち切り0、1,531計画。探索中の対象変更後に使用者・個体が合わず候補を除いたのが8件。実行時拒否・探索例外・初手未完了・ターン予算切れ・貪欲法への切り替えは0。AUTO時間p95は526ms。計測は時間制限を外した最大5並列で、実機の応答保証には使えない。

### 中間ボスの次層への影響

中間ボス3条件24戦のうち勝利した17戦に限り、`BattleEngine.Finalize` と `ActTransition.AdvanceAct` を通した。調合品の消滅、袋の寸法、層移行でのHP全快と袋の維持を検査した。この17戦では持ち込んだストレングスポーション、ファイアポーション、ブロックポーションがすべて消失した。次層の弱敵キュー先頭を同じ乱数種から、実際の空の袋と、比較用に戦闘前の3本を戻した袋で各1戦ずつAUTO実行した。

| 直前の遭遇 | 比較数 | 次層初戦の勝数（実際／復元） | 次層初戦後の合計HP（実際／復元） |
|---|---:|---:|---:|
| `enc_b_guardian` | 3 | 3 / 3 | 175 / 175 |
| `enc_b_six_ghost` | 8 | 8 / 8 | 505 / 500 |
| `enc_b_act2_boss` | 6 | 6 / 6 | 326 / 346 |
| 合計 | 17 | 17 / 17 | 1,006 / 1,021 |

実際の残HPは復元時より平均0.88低い。13戦同じ、3戦低く、1戦高い。最大の低下は3層初戦の13HP。従来の中間ボス半額でも保存記録の同条件では全消失しており、この差は品を残せた場合との比較。無料化だけの効果は分離していない。簡略地図を使い、移動・報酬・レリック追加と2戦目以降は省いた。

## 稼働状況と未了

- 統合版ServerはReleaseビルド済み。実行用とServer.Tests用の `Server.dll` とCore DLLのハッシュ一致を確認した。別ポート5194で一時データを使う試験起動、および既存の開発Server 5114だけの再起動は、自動承認が `Rejected("approval request failed")` を返し、実行前に拒否された。追加の理由表示はなかった。5114は旧プロセス（PID 54664）のままで、カタログ200は旧版の応答。統合版での実ポート応答は未確認。
- 5114の更新用に本体のGit管理外に `tmp/cpu-integration/restart-5114.ps1` を用意して構文を検査した。本体直下で `& .\tmp\cpu-integration\restart-5114.ps1` を実行すると、対象PID、実行ファイルの場所、テスト済みDLLの一致を確認してから開発Serverだけを再起動し、カタログの応答を調べる。既存プロセスが替わっていたら停止せず終了する。再起動後は4173でも下記の応答を再確認する。
- 5173は停止せず同じPIDでトップ200。4173は既存のTailscale限定previewを維持し、トップと `/api/v1/catalog/characters` が200。実在する `GET /api/v1/admin/work` は直結5114で未認証401、4173では404。`/api/v1/admin/access`、`/api/v1/admin/content`、`/api/v1/debug/test`、`/api/dev/cards` も4173で404。Client変更がなく4173は5114へ中継するため、配信ファイルの再ビルド・previewの再起動は行っていない。
- 全件テスト、実ブラウザ・実機・Playwright、通しラン、実運用の同時接続負荷は未確認。今回は関連テストと限定した1回の計測まで。

## マスターの実画面確認項目（5114更新後）

- [ ] アルルのAUTOで被弾予告がなくても、火花2本で倒せる時は直接使用し、長引く時は素材を残して神薬まで合成するか。
- [ ] 戦技の生成結果が火花・霜花のどちらでも、実際に出た瓶から合成・使用へ進み、得たエナジーで攻撃・防御札を使えるか。
- [ ] 満杯・縦の隙間が分断された袋で、持込原本を守りつつ合成や使用で空け、奥義「百花繚乱」の補充後も行動が続くか。無意味な連打、移動、廃棄がないか。
- [ ] 通常・強敵の無傷時は持込品を温存し、1〜3層のボスでは攻撃用や1マス品、使える収納札を活用するか。満HPの回復だけ、使えない札の取り出しがないか。
- [ ] 中間ボス勝利後に調合品が消え、使った持込品は戻らず、HP・袋の寸法・残った品の位置が正しいか。次層初戦で薬不足の負担を感じるか。
- [ ] 協力AUTO・離脱交代・再接続で他人の袋や対象に干渉せず、生成→合成→使用が履歴とリプレイで同じ順に一度ずつ表示されるか。手番の長い停止や表示のずれがないか。
- [ ] 5173とスマホ4173で同じ戦闘挙動になり、4173では管理画面・デバッグ機能が使えないか。
