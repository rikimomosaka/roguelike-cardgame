# 戦闘AUTO高速化（2027-01-02）

## 起点と計測条件

- [指示書](2027-01-02-codex-auto-speedup-instruction.md)の起点 `377a39fa`。Windows、SDK 10.0.405、.NET 10.0.16、Release、Server GC、20論理CPU。組込データ・セラ標準方針 `sera-standard/2`、8並列。評価用の初項20270102、104729刻みで24出発。8枠の3巡分で初回起動と末尾待ちを含め、1/4/8/12のいずれでも割り切れる。同一出発の速度・決定列比較用。勝率の推定には使わない。
- `node tools/card-value-audit.mjs --json .artifacts/values.json` の査定を使い、BalanceRunner に `--characters default --policies Sera --runs 24 --seed 20270102 --workers 8 --card-values .artifacts/values.json` を指定。幅4、深さ12、600/2,400、標本4。通常の計測基盤どおり時間上限のみ無効、探索例外は失敗。
- 作業ツリー内の計測専用 `.artifacts/probe.mjs` が3ファイルのコピーに計時・確定行動記録と戦闘単体の再実行を追加。MSBuild の CustomAfterMicrosoftCommonTargets に `.artifacts/Probe.targets` を指定した専用ビルドのみ。ログ・再集計 `.artifacts/check.mjs` ともにローカル限り。
- 通しの壁時計は出発準備後の並列ループからJSON出力完了まで。個別は Walk と行動記録書き出し、戦闘は Start 直前〜Finalize 直後、思考は味方 PlanAlly 内の search.Run の累計÷全ターン（再計画込み、探索器構築・確定操作・敵計画は外）。AUTO全体は AutoPlayTurn 呼出時間。割り当ては GC.GetTotalAllocatedBytes(true) の差（10進GB、常駐量ではない）、GC停止は GetTotalPauseDuration の差÷壁時計。各版1回、通しは暖機なし。
- 単体は通しの各ラン冒頭4戦の開戦前状態を固定し、通しの直後に独立に8並列で再戦。報酬以降を除く。序盤の暖機済み戦闘なので全層や[案A](2027-01-01-auto-plan-a-integration-result.md)の別編成・単一スレッドとは直接比較しない。

## 起点実測と事前目標

24ラン（21勝）590戦1,231ターン。壁48.23秒、平均14.38秒/ラン、519.96 ms/戦、思考246.11 ms/ターン、AUTO全体247.72 ms/ターン。192.76 GB、GC停止11.84秒（24.54%）。単体96戦246ターンは壁3.83秒、265.64 ms/戦、思考102.39 ms/ターン、AUTO全体103.41 ms/ターン。18.04 GB、GC停止1.09秒（28.42%）。

[前回監査](2027-01-01-codex-balance-audit-result.md)の解決53.8%＋試行26.3%を仮に各25%削れれば全体で約20%。今回の平均14.38秒から **11.5秒以下** を狙う。実効同時数7.16維持なら1,000本33.5→26.8分、12人×400本160.8→128.6分。[前回400本の12.38秒](2027-01-02-sera-calibration-branch-integration-result.md)とは件数・初回負荷・記録が違うので今回の起点に対して判定する。
