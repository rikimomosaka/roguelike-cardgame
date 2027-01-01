# 再較正（/3）とカード/キャラ評価テストの実行計画

対象: [指示書](2027-01-02-claude-recalibration-eval-instruction.md)。設計の正本は[敵/代理 CPU の報告](2027-01-02-claude-enemy-proxy-eval-result.md) §4・§5。
ブランチ `recalibration-eval-claude-20270102`（起点 `c58f90b4`）。push・計測はしていない。

## 0. 先に読む所

1. **コードは書いたが、ビルドもテストも 1 度も動かしていない**（`node --test`・`node --check`・`dotnet` が、この作業環境で拒否された）。§1 の確認が通るまで、計測を始めないこと。
2. **`/2` の道具のままでは再較正できなかった。** セラを飛ばす・置き換えても名前が `/2` のまま・12 人の基準と 1 人の計測を比べられない・差し替えを作る道具が無い、の 4 つ。全部足した（§5）。
3. 既にある `/2` の評価記録を読むと、**第 3 層ボス「終焉の王」での敗北 342 件のうち 224 件が 10 ターン目以降**（10 ターン目に全体 999 × 9）。シルヴィ・リラ・バルドはほぼ時間切れ = 火力不足、ユノ・セレスは両方が混ざる。層 3 の一番大きなつまみは終焉の王の HP。
4. 較正は組込データへ取り込むたびに 12 人分が失効する。**採用する変更は差し替えのまま積み、最後に 1 回で取り込んで、再較正も 1 回で済ませる。**
5. 計測の合計は、再較正と新基準で約 2 時間 10 分、評価（順 4〜8）が約 8〜9 時間、取り込み後の再較正と新基準で約 2 時間 10 分。

## 1. 始める前の確認（担当: 統合。計測なし）

全部このツリーで行う。統合ツリーの `.artifacts/build` は B・C の計測が使っているので、**計測中に向こうでビルドしない**。テストはマシンに負荷が掛かるため、B・C が終わってからが安全（所要の比較を条件に使うため）。

```powershell
Set-Location C:\Users\Metaverse\projects\roguelike-cardgame\tmp\recalibration-eval-claude-20270102
git status --short          # 変更が残っていないこと（manifest の commit と中身をそろえる）
dotnet test tests/Core.Tests -c Release --artifacts-path .artifacts/build -m:1 --filter "FullyQualifiedName~Run.Cpu|FullyQualifiedName~EnemyJudgement"
dotnet test tests/BalanceRunner.Tests -c Release --artifacts-path .artifacts/build -m:1
node --test tools/balance-report/roster-calibration.test.mjs tools/balance-report/compare.test.mjs tools/balance-report/make-overrides.test.mjs tools/balance-report/report.test.mjs
```

コンパイルエラーやテストの失敗があれば、先に直してコミットする。

## 2. 再較正（roster-standard/3）

### 2.1 B・C の採否による分岐（担当: 判断）

| 結果 | 採取の前にする事 |
|---|---|
| **C を採用**（敵の重みあり） | 何もしない。このまま §2.2 へ |
| **B を採用**（復活の直しだけ） | `src/Core/Battle/Engine/Cpu/CpuStateEvaluator.cs` の 4 値を戻す: `EnemyOwnHp` 1.0→2.5、`EnemyOwnHpLowBoost` 0.5→1.5、`EnemyOpponentHp` 2.0→1.0、`EnemyDownPenalty` 40→400。下の注意も見る |
| **どちらも不採用**（エラー・膠着・所要の超過） | 採取しない。CPU を直し、B・C をやり直す |

- B 採用の時は、`EnemyJudgementTests` の 3 件（`Attacks_into_reflection_when_it_deals_more_than_it_takes`・`The_intent_is_the_attack_that_lands`・`Only_the_enemy_side_uses_the_enemy_weights`）が落ちる見込み。期待値と `docs/current-cpu-card-play-policy.md` §5.5 を一緒に直し、**コミットしてからビルドする**。
- B 採用でも、採取に `--enemy-weights hero` を使って済ませない。ゲーム本体の既定と、較正した CPU が食い違ったまま残るため。
- 案 D は既定 OFF のまま。ON にするなら CPU が変わるので、採取の前に決める。
- 並行中の「代理の見直しの一巡」は、指示書で「ソロの決定列は変えない」とされている。**そのテストが通っていれば、取り込みの前後どちらで採取してもよい。** 通らない・ソロにも効くなら、取り込んでから採取する。
- 採取してから新基準が終わるまで、カード・敵・キャラ・`cardValue.ts`・戦術（`RunTactics`）・CPU の重みを変えない。

### 2.2 共通の準備

以後のコマンドは、同じ PowerShell の中で続けて実行する。窓を開き直したら、ここから貼り直す。

```powershell
Set-Location C:\Users\Metaverse\projects\roguelike-cardgame\tmp\recalibration-eval-claude-20270102
$env:DOTNET_gcServer = "1"
Remove-Item Env:RCG_CPU_PLAN_D -ErrorAction SilentlyContinue   # 案 D は OFF
$B = ".artifacts/balance"

# 出力先・キャラ（空なら 12 人）・方針・種・ラン数・査定 JSON・差し替え（空なら無し）
function Invoke-Runs([string]$Name, [string]$Chars, [string]$Policy, [int]$Seed, [int]$Runs, [string]$Values, [string]$Over = "") {
  $a = @("--out", "$B/$Name", "--workers", "8", "--policies", $Policy, "--seed", "$Seed", "--runs", "$Runs", "--card-values", $Values)
  if ($Chars) { $a += @("--characters", $Chars) }
  if ($Over)  { $a += @("--overrides", $Over) }
  dotnet .artifacts/build/bin/BalanceRunner/release/BalanceRunner.dll @a
  if ($LASTEXITCODE -ne 0) { throw "計測が失敗しました: $Name" }
}
function New-Overrides([string]$Name, [string[]]$Changes) {
  node tools/balance-report/make-overrides.mjs --out "$B/ov/$Name" @Changes
  if ($LASTEXITCODE -ne 0) { throw "差し替えを作れません: $Name" }
}
function Compare-Runs([string]$Base, [string]$Changed, [string]$Chars = "") {
  $a = @("$B/$Base", "$B/$Changed", "--out", "$B/$Changed-vs-$Base.md")
  if ($Chars) { $a += @("--characters", $Chars) }
  node tools/balance-report/compare.mjs @a
  if ($LASTEXITCODE -ne 0) { throw "比較できません: $Changed" }
}
```

```powershell
dotnet build tools/BalanceRunner -c Release --artifacts-path .artifacts/build -m:1
node tools/card-value-audit.mjs --json "$B/values-before.json"      # 採取に使う。置き換えが済むまで消さない
```

### 2.3 採取 → 置き換え → 評価（担当: 計測）

**① 採取**: 種 7919、12 人 × 200 = 2,400 ラン。約 62 分。方針は `Roster`（/1）。この中でセラだけは `sera-standard/2` で歩くので、セラの分も同時に採れる。

```powershell
Invoke-Runs "cal3" "" "Roster" 7919 200 "$B/values-before.json"
```

最後の行が `jobs=2400 errors=0` であること。

**② 係数の置き換え**: 1 分ほどの見込み。

```powershell
node tools/balance-report/roster-calibration.mjs --in "$B/cal3" --values "$B/values-before.json"
git diff --stat -- tools/balance-report/roster-calibration.json
node tools/card-value-audit.mjs --json "$B/values-v3.json"
```

12 人分の行（`default` = セラを含む）が出ること。「仮の値のまま」は戦闘が 20 に満たない区分で、層 3 の一部なら許容する。層 1・2 に出たら、ラン数不足ではなく異常を疑う。

**③ 起動の確認**: 24 ラン、1 分ほど。全員が `/3` で始まるかを見る。

```powershell
Invoke-Runs "smoke3" "" "Roster3" 20270201 2 "$B/values-v3.json"
git add tools/balance-report/roster-calibration.json
git commit -m "Commit roster-standard/3 calibration data"
```

**④ 評価 = 新しい基準**: 種 20270201、12 人 × 200。約 69 分。

```powershell
Invoke-Runs "base3" "" "Roster3" 20270201 200 "$B/values-v3.json"
node tools/balance-report/report.mjs "$B/base3" --out "$B/base3.md"
```

終わったら `docs/current-cpu-card-play-policy.md` §11 の「係数はまだ無い」を、採取の条件と評価の数字に書き換えてコミットする。

所要は旧 CPU の実績（採取 3,733 秒、評価 1.73 秒/ラン）からの見込み。C を採用すると戦闘の長さが変わるので、①の秒数で以後の見込みを直す。

### 2.4 指紋の照合で注意する所

| 事柄 | 自動で止まるか | する事 |
|---|---|---|
| カード・ポーション・レリック・敵・`cardValue.ts` の変更 | 止まる（12 人とも失効） | 採り直す |
| キャラ定義の変更 | 止まる（12 人の方針 `Roster3` が始まらない） | 採り直す |
| 別の版の較正（/2 の JSON で `Roster3`、/3 の JSON で `Roster2`） | 止まる（今回足した） | `/2` に戻すなら `git show c58f90b4:tools/balance-report/roster-calibration.json` の JSON を使う |
| **戦闘 CPU の版・敵の重み・案 D** | **止まらない** | `manifest.json` の `commit`・`cpu.enemyUsesHeroWeights`（false）・`cpu.nextTurnLookahead`（false）を、`cal3` と `base3` で目で比べる。B 採用の時は重みが `false` でも中身は旧い値なので、`commit` で見分ける |
| 戦術 `RunTactics` の数値 | 版の名前を変えた時だけ止まる | 数値を変えたら名前の版も上げる |
| 差し替え（`--overrides`） | 組込データの指紋には出ない | 較正の道具は差し替えつきの記録を断る。評価では、採り直さずに測れる |
| ほかの種の記録を較正へ使う | 止まる | 7919 の系列だけを使う |

較正データは実行ファイルに入っていない（査定 JSON 経由）。②の後の再ビルドは要らない。

## 3. 評価テスト（順 4〜8）

### 3.1 基準と順番

採否の数字は設計 §5.4 のまま使う。

| | 条件 |
|---|---|
| ふるい分け（種 20270201） | 狙ったキャラ・層が狙った向きに 5pt 以上動き、p < 0.05 |
| 確認（種 20270301、同じラン数以上） | 差の 95% 区間が 0 をまたがず、帯に入るか、帯までの距離が半分以下 |
| 巻き添え | 共有カードを変えた時、同じクラスのほかのキャラの累積が 10pt 以上動いたら不採用 |
| 判定に使わない | 打ち切りが 1% を超えたキャラ。先に CPU を見る |

| 帯 | 層 1 | 層 2 累積 | 層 3 累積 |
|---|---:|---:|---:|
| 12 人平均 | 65〜75% | 35〜45% | 8〜14% |
| 1 人ずつ | 55〜85% | 25〜55% | 4〜20% |

200 ランで見逃しにくいのは、おおむね 14pt 以上の差だけ。5pt・p > 0.05 は「効果なし」ではなく「分からない」と書く。

```
基準 base3 ─ 0:読む ─┬─ 1:シルヴィ ──┐
                     ├─ 2:層3の壁 → 3:カード案 ─┤
                     ├─ 4:突出2人 ──┼─ 6:個別の確認 ─ 7:敵の倍率 ─ 8:全体の確認 ─ 9:取り込み・再較正
                     └─ 5:バルド ───┘
```

バッチ 1・2・4・5 は互いに独立で、順番を入れ替えてもよい。ただし **8 並列を 2 本同時に流さない**。個別（〜6）が全体（7〜）より先なのは、先に敵を強めると弱い 3 人が 0〜1% に張り付き、差を測れなくなるため。

| バッチ | 設計の順 | 担当 | ラン数 | 所要 | 次へ進む条件 |
|---|---|---|---:|---:|---|
| 0 基準を読む | 3 | 判断 | 0 | — | 打ち切り 1% 以下。帯に戻っているキャラは以後から外す |
| 1 シルヴィ | 4 | 計測 → 判断 | 600 | 20 分 | 原因を 1 つに決める |
| 2 層 3 の壁 | 5 | 計測 → 判断 | 3,195 | 68 分 | 火力か耐久かを決める |
| 3 壁のカード案 | 5 | 実装（案）→ 計測 → 判断 | 1 案 355 + 巻き添え 400 | 1 案 6〜10 分 + 12 分 | 1 人 1 案を選ぶ |
| 4 突出 2 人 | 6 | 計測 → 判断 | 1,600 | 86 分 | 1 人 1 か所を選ぶ |
| 5 バルド初期デッキ | 7 | 計測 → 判断 | 2,400 | 15 分 | 1 種を選ぶ |
| 6 個別の確認 | — | 計測 → 判断 | 4,130 | 107 分 | 通った物だけ残す |
| 7 敵の倍率 | 8 | 計測 → 判断 | 1 本 1,200 | 基準 35 分 + 1 案 35 分 | 1 層ずつ決める |
| 8 全体の確認 | — | 計測 → 判断 | 2,400 | 70 分 | 平均が帯に入る |
| 9 取り込み・/4 | — | 実装 → 計測 | 4,800 | 131 分 | 新しい基準 |

所要は 8 並列での実時間。1 ランあたりアルル 4.7 秒、シルヴィ 1.97 秒、ユノ 1.06 秒、セレス 1.04 秒（旧 CPU の実績）、ほかは平均の 1.73 秒、初期デッキのみは 0.37 秒で計算した。

### 3.2 バッチ 0: 基準を読む（計測なし）

`base3.md` の先頭の一覧と、キャラごとの「負けた・止まった戦闘」を見る。

- 打ち切りが 1% を超え、「手札を残した敵のターン」が多い → CPU の問題。直して §2 からやり直す。少ない → 火力不足として順 5 と同じに扱う。
- **新しい CPU では、前回の「弱い」「強い」が入れ替わることがある。** 下のバッチは前回（/2）の結果で対象を選んである。層 3 累積が 4〜20% に入ったキャラは外し、新しく外れたキャラは同じ型のバッチに入れる。

### 3.3 バッチ 1: シルヴィの層 3

前回の 42% → 12% が、キャラの是正・方針・敵の強化のどれによるかを分ける。基準は `base3` を使い回すので、足すのは 3 本。

```powershell
$S = "guardian_sylvie"; $V = "$B/values-v3.json"
New-Overrides "sylvie-old" @("--git", "3b38e1ef", "characters/$S", "--card", "guardian_basic_needle_point", "v1", "--card", "guardian_basic_light_step", "v1", "--card", "guardian_basic_blade_bind", "v1")
Invoke-Runs "sylvie-old-r3" $S "Roster3" 20270201 200 $V "$B/ov/sylvie-old"
Invoke-Runs "sylvie-new-r1" $S "Roster"  20270201 200 $V
Invoke-Runs "sylvie-old-r1" $S "Roster"  20270201 200 $V "$B/ov/sylvie-old"
Compare-Runs "base3" "sylvie-old-r3" $S
Compare-Runs "base3" "sylvie-new-r1" $S
Compare-Runs "sylvie-old-r1" "sylvie-old-r3" $S
```

| 層 3 の結果 | 判断 |
|---|---|
| 是正前の姿だけ、どちらの方針でも高い | キャラの是正が原因。ゲージまわりを個別に直す |
| /1 だけ、どちらの姿でも高い | 方針の係数の問題。カードは触らず、方針を直す |
| 4 本とも低い | 敵の強化が原因。個別には直さず、バッチ 7 で敵の HP を下げる候補にする（既存の記録ではこれが有力: 終焉の王での敗北 60 件中 57 件が 10 ターン目以降） |
| 片方の組だけで動く | 掛け合わせ。200 ランでは断定せず、是正前の姿と /1 の差が大きい側だけ扱う |

### 3.4 バッチ 2: リラ・セレス・ユノの層 3

**設計の「最大 HP +15%」「攻撃力 +1」は使わない（暫定判断）。** 攻撃力 2 の 2 人には +50% になり、2 本の大きさが釣り合わない。HP を増やすと方針の判断まで変わる。代わりに第 3 層の敵だけを弱める。敵の HP −15% が「火力が足りた時」、敵の攻撃力 −15% が「耐久が足りた時」にあたる。

```powershell
$W = "enhancer_lyra,enhancer_ceres,tactician_yuno"
New-Overrides "act3-hp85"  @("--set", "enemies/act:3", "hp*0.85")
New-Overrides "act3-atk85" @("--set", "enemies/act:3", "attack*0.85")
Invoke-Runs "wall-base"  $W "Roster3" 20270201 355 $V
Invoke-Runs "wall-hp85"  $W "Roster3" 20270201 355 $V "$B/ov/act3-hp85"
Invoke-Runs "wall-atk85" $W "Roster3" 20270201 355 $V "$B/ov/act3-atk85"
Compare-Runs "wall-base" "wall-hp85"
Compare-Runs "wall-base" "wall-atk85"
```

検算: 層 1・2 は触っていないので、**差がちょうど 0 になるはず**。0 でなければ、差し替えか再現性に問題があるので止める。

| 層 3 の動き | 判断 |
|---|---|
| HP 側だけ基準を満たす | 火力不足。アタック・攻勢の札を上げる |
| 攻撃力側だけ | 耐久不足。ブロック・回復の札を上げる |
| 両方 | 動きの大きい側から 1 つ |
| どちらも満たさない | 壁は数値ではない（デッキの組み方・層 3 に着いた時の状態）。カードは変えず、判断へ戻す |

終焉の王の 999 × 9 は固定値で、攻撃力の差し替えでは下がらない。時間切れは HP 側だけに出る。四捨五入で値が変わらない敵の数は、作る時に画面に出る。

### 3.5 バッチ 3: 壁のカード案

担当は実装（案を作る）→ 計測 → 判断。**1 人につき 1〜2 案、1 案は 1 枚の数値だけ**。候補は `base3.md` のカードの表で「取得が多い」札から、バッチ 2 で足りないと出た側を選ぶ。本人の専用カードを先にする。共有カードは巻き添えの計測が増えるため。

下はユノの専用カード「跳弾」で書いた例。どの札を何点上げるかは、バッチ 2 の後に決める。強化後の値（`upgradedEffects`）は別の項目なので、両方を書く。

```powershell
New-Overrides "yuno-a" @("--set", "cards/tactician_yuno_ricochet", "effects.0.amount+2", "--set", "cards/tactician_yuno_ricochet", "upgradedEffects.0.amount+2")
Invoke-Runs "yuno-a" "tactician_yuno" "Roster3" 20270201 355 $V "$B/ov/yuno-a"
Compare-Runs "wall-base" "yuno-a" "tactician_yuno"
```

共有カードを変えた案は、同じクラスのほかの 2〜3 人も測り、`base3` と比べる（エンハンサーの例）。

```powershell
Invoke-Runs "lyra-a-side" "enhancer_lilith,enhancer_ceres" "Roster3" 20270201 200 $V "$B/ov/lyra-a"
Compare-Runs "base3" "lyra-a-side" "enhancer_lilith,enhancer_ceres"
```

方針は差し替え前の査定の点で札を選ぶ。強くした札を多く取るようにはならないので、**効果は控えめに出る**。

### 3.6 バッチ 4: アルル・ミレイユの突出

4 本ずつ、強さの元を 1 つずつ弱める。基準は `base3`。

```powershell
New-Overrides "arle-trait"  @("--set", "characters/tactician_arle", "trait.clauses=[]")
New-Overrides "arle-skill"  @("--set", "characters/tactician_arle", "skills.0.comboGaugeCost+1")
New-Overrides "arle-ult"    @("--set", "characters/tactician_arle", "skills.1.comboGaugeCost=10")
New-Overrides "arle-deck"   @("--deck", "tactician_arle", "tactician_basic_kindle", "universal_basic_attack")
New-Overrides "mire-trait"  @("--set", "characters/guardian_mireille", "trait.trigger=OnBattleStart")
New-Overrides "mire-skill"  @("--set", "characters/guardian_mireille", "skills.0.effects.0.amount=4")
New-Overrides "mire-ult"    @("--set", "characters/guardian_mireille", "skills.1.comboGaugeCost=9")
New-Overrides "mire-deck"   @("--deck", "guardian_mireille", "guardian_basic_return_cut", "universal_basic_attack")
foreach ($n in "arle-trait","arle-skill","arle-ult","arle-deck") {
  Invoke-Runs $n "tactician_arle" "Roster3" 20270201 200 $V "$B/ov/$n"; Compare-Runs "base3" $n "tactician_arle"
}
foreach ($n in "mire-trait","mire-skill","mire-ult","mire-deck") {
  Invoke-Runs $n "guardian_mireille" "Roster3" 20270201 200 $V "$B/ov/$n"; Compare-Runs "base3" $n "guardian_mireille"
}
```

| 差し替え | 中身 |
|---|---|
| `arle-trait` | 調合品を使った時のエナジー +1 を無くす |
| `arle-skill`／`arle-ult` | 戦技のゲージ 2 → 3／奥義 8 → 10 |
| `mire-trait` | 毎ターンの特性を、戦闘開始時の 1 回だけにする（効果を空にするデータは作れない） |
| `mire-skill`／`mire-ult` | 戦技の 1 つ目の効果 8 → 4／奥義のゲージ 6 → 9 |
| `*-deck` | 固有の札を「攻撃の基本」へ替える |

層 3 が一番大きく下がり、基準も満たした 1 か所を選ぶ。**この 8 本は原因を探すための大きな変更で、そのまま採用する値ではない。** 採用する値はその半分ほどにして、もう 1 本（200 ラン。アルル 16 分、ミレイユ 6 分）測ってから決める。4 本とも満たさなければ、2 人の強さは 1 か所に無い。個別には触らず判断へ戻す。

### 3.7 バッチ 5: バルドの初期デッキ

方針 `Initial`（初期デッキのまま進む）。固有の 5 種を 1 種ずつ基本カードへ替える。

```powershell
$K = "guardian_baldo"
New-Overrides "baldo-ram"    @("--deck", $K, "guardian_basic_shoulder_ram", "universal_basic_attack")    # 2 枚
New-Overrides "baldo-cry"    @("--deck", $K, "guardian_basic_war_cry",      "universal_basic_attack")
New-Overrides "baldo-set"    @("--deck", $K, "guardian_basic_set_fist",     "universal_basic_attack")
New-Overrides "baldo-hammer" @("--deck", $K, "guardian_basic_hammer_fist",  "universal_basic_attack")
New-Overrides "baldo-brave"  @("--deck", $K, "guardian_basic_brave_face",   "universal_basic_defense")
Invoke-Runs "baldo-base" $K "Initial" 20270201 400 $V
foreach ($n in "baldo-ram","baldo-cry","baldo-set","baldo-hammer","baldo-brave") {
  Invoke-Runs $n $K "Initial" 20270201 400 $V "$B/ov/$n"; Compare-Runs "baldo-base" $n
}
```

層 1 が一番大きく下がった 1 種を選び、**強化前の値だけ**を下げる案を作る。「肩当て」だけは 2 枚替わるので、差を 2 で割って比べる。
暫定の目標は、初期デッキの層 1 が 20% 以下で、`Roster3` の結果が帯から出ないこと（ほかの 11 人は 0〜10%）。後の条件はバッチ 6 で見る。

### 3.8 バッチ 6: 個別の変更の確認

選んだ変更を 1 つの差し替えに重ね、新しい種で対象だけを測る。変更は互いに別のキャラのものなので、1 本にまとめてよい。共有カードを変えた時だけ、同じクラスの全員を対象に足す。

```powershell
# ↓ 採用した変更をここへ並べる（これは書き方の例。この値を採用したという意味ではない）
$Adopted = @("--set", "characters/guardian_mireille", "skills.1.comboGaugeCost=7",
             "--set", "cards/tactician_yuno_ricochet", "effects.0.amount+2",
             "--set", "cards/tactician_yuno_ricochet", "upgradedEffects.0.amount+2")
New-Overrides "indiv" $Adopted
$G1 = "guardian_sylvie,tactician_arle,guardian_mireille"; $G2 = "enhancer_lyra,enhancer_ceres,tactician_yuno"
Invoke-Runs "conf-a0" $G1 "Roster3" 20270301 200 $V
Invoke-Runs "conf-a1" $G1 "Roster3" 20270301 200 $V "$B/ov/indiv"
Invoke-Runs "conf-b0" $G2 "Roster3" 20270301 355 $V
Invoke-Runs "conf-b1" $G2 "Roster3" 20270301 355 $V "$B/ov/indiv"
Invoke-Runs "conf-c0" "guardian_baldo" "Initial" 20270301 400 $V
Invoke-Runs "conf-c1" "guardian_baldo" "Initial" 20270301 400 $V "$B/ov/indiv"
Compare-Runs "conf-a0" "conf-a1"; Compare-Runs "conf-b0" "conf-b1"; Compare-Runs "conf-c0" "conf-c1"
```

変更を採用しなかったキャラは外す。バルドを変えた時は、`$G1` に `guardian_baldo` を足す（+ 約 12 分）。確認に落ちた変更は `$Adopted` から消す。**落ちた案を、同じ種 20270301 で直しながら測り直さない**（確認の意味が無くなる）。作り直すならふるい分けへ戻し、次の確認は 20270401 を使う。

### 3.9 バッチ 7: 敵の全体の倍率

まず個別込みの基準を 12 人 × 100 で採り、層ごとに判定する。**12 人中 8 人以上が同じ向きに外れた層だけ**を、層 1 → 2 → 3 の順に 1 層ずつ直す（前の層は後の層の累積を動かすため）。HP だけを使う。攻撃力は小さい整数が多く、+5% では四捨五入で変わらない敵が出る。

```powershell
# 変えてもいない層まで +5・10・15% を全部測らない。+10% を測り、行き過ぎなら 1.05、足りなければ 1.15 を 1 本だけ足す
Invoke-Runs "foe-base" "" "Roster3" 20270201 100 $V "$B/ov/indiv"
node tools/balance-report/report.mjs "$B/foe-base" --out "$B/foe-base.md"
New-Overrides "foe-act2-110" ($Adopted + @("--set", "enemies/act:2", "hp*1.10"))     # 層 2 が当てはまった時の例
Invoke-Runs "foe-act2-110" "" "Roster3" 20270201 100 $V "$B/ov/foe-act2-110"
Compare-Runs "foe-base" "foe-act2-110"
```

- 採用: 平均が帯に入るか距離が半分以下になり、層 3 が 4% を下回るキャラが増えない。見るのは「全体」の行（1,200 組）。1 人ずつの 100 ランは幅が広く、判定に使わない。
- 平均が帯より低い時は、同じ形で `hp*0.95`・`hp*0.90` とする。
- 層 3 だけが低く、敗北が終焉の王の 10 ターン目に集まる時は、層全体ではなく `--set enemies/act3_boss "hp*0.9"` を先に測る。
- 全部変えない時は `$Adopted` が空になる。`indiv` を作らず、`base3` をそのまま基準に使う（ラン数を 200 にそろえる）。

### 3.10 バッチ 8: 全体の確認

```powershell
$Final = $Adopted + @("--set", "enemies/act:2", "hp*1.10")      # 採用した倍率に書き換える
New-Overrides "final" $Final
Invoke-Runs "final0" "" "Roster3" 20270301 100 $V "$B/ov/indiv"
Invoke-Runs "final1" "" "Roster3" 20270301 100 $V "$B/ov/final"
Compare-Runs "final0" "final1"
```

### 3.11 バッチ 9: 取り込みと再較正（/4）

1. 実装: `$Final` の中身を組込データへ書く（カードは新しい版を足す）。`node tools/card-codes.mjs`（カードの増減・分類の変更があれば）、`node tools/card-value-audit.mjs > docs/card-value-audit.md`、関係するテスト、現行仕様書を直す。
2. 実装: `roster-calibration.mjs` の `VERSION` を 4、`RosterRunPolicy.CreateV4`、BalanceRunner の `Roster4`（登録・査定 JSON が要る方針の一覧・使い方の文）を足す。
3. 計測: コミットして再ビルドし、§2.2〜2.3 を `/4` で行う。評価の種は、今までの決定に使っていない 20270401。

個別の変更ごとに取り込むと、そのたびに 2 時間の再較正が要る。途中で取り込まない理由はこれ。

## 4. 差し替え（`--overrides`）で測れる物・測れない物

| 測れる | 測れない | 測れない物の測り方 |
|---|---|---|
| 敵の HP・攻撃力・守備力、出てくる組 | カードのコスト | 組込データを直し、両側を方針 `Roster`（/1。較正を使わない）で測る。前の姿は別のツリーで採る |
| キャラの最大 HP・能力値・特性・戦技と奥義・初期デッキ | 新しいカード | 同上 |
| 今あるカードの効果の量、別の版への切り替え | マップ・報酬の確率・召喚の設定 | BalanceRunner が未対応。枝を分けて測る |
| レリック・ポーションの数値 | カードを「必ず取る・取らない」 | 道具が無い（初期デッキに足して代える） |
| | 2〜4 人の協力プレイ | 計測が 1 人前提 |

測れる物でも、方針は組込データの査定と係数のまま動く。大きな変更ほど、取り込んで較正した後の数字とずれる。バッチ 9 の新しい基準を最終の数字とする。

## 5. 実装した道具（全部未実行）

| 物 | 中身 |
|---|---|
| `Roster3`（Core・BalanceRunner） | セラを含む 12 人が実測の係数で動く。較正 JSON が版の番号を持ち、違う版では始まらない。セラは `/2` の値の上に実測を置く |
| `roster-calibration.mjs` | セラも作る。版 3 と、採取の commit・CPU 設定を残す。差し替えつきの記録を断る |
| `make-overrides.mjs`（新規） | 差し替えのフォルダーを 1 行で作る。効いていない変更・コストの変更・既にある出力先は止める |
| `compare.mjs` | `--characters` で、12 人の基準から一部だけを取り出して比べる。両側の方針と案 D の有無も出す |
| `report.mjs` | 先頭に全員の突破率。キャラごとに負けた・止まった戦闘（10 ターン以上の数、被ダメージ、手札を残した敵のターン） |

テスト: `RosterRunPolicyTests` に 4 件、`make-overrides.test.mjs` 8 件（新規）、ほかの道具のテストに追加。現行文書は `current-dev-guide.md` と `current-cpu-card-play-policy.md` §11 を更新した。

## 6. 既存の記録から分かった事（新しい計測なし）

`/2` の評価記録（種 20270102、100 ランずつ）の、終焉の王での敗北。

| キャラ | 10 ターン目以降 | それより前 |
|---|---:|---:|
| シルヴィ | 57 | 3 |
| リラ | 37 | 4 |
| バルド | 37 | 2 |
| アルル + ミレイユ | 35 | 11 |
| ユノ | 9 | 11 |
| セレス | 17〜20 | 12〜15 |

セレスに幅があるのは、検索で数えた時に隣のキャラの行が最大 3 件混ざるため。旧 CPU・旧係数での数なので、`base3.md` で取り直してから使う。

## 7. 暫定判断（任されて決めた事）

1. 係数を同じ名前 `/2` のまま上書きせず、`/3` を足した。古い記録と取り違えないため。置き換えの後、`/2` は始まらない。
2. バッチ 2 は、主人公を強めるのではなく、第 3 層の敵だけを弱める形に変えた（§3.4）。
3. 採用する変更は差し替えのまま積み、取り込みと再較正は最後に 1 回とした。
4. 敵の倍率は HP だけ、外れた層だけ、+10% から始める。設計の「層ごとに 3 案」を全部測るより少ない。
5. バルドの初期デッキの目標は層 1 で 20% 以下（設計に数字が無いため置いた）。
6. 確認のラン数は、シルヴィ・アルル・ミレイユ 200、壁の 3 人 355、バルド（初期デッキ）400。
7. バッチ 9 の評価の種に 20270401 を新しく割り当てた。

## 8. 未完了と、拒否された操作

- ビルド・dotnet のテスト・node のテスト・構文の確認は**どれも未実行**。拒否されたのは `dotnet --version`、`node --test`、`node --check`、一部の読み取り用シェルコマンド。別の方法での実行は試していない。
- §2・§3 のコマンドも、書いた通りに動くことを確かめていない。差し替えの中身がゲームのデータ検査を通るかも未確認（通らなければ、ランが始まる前に止まる）。
- B・C の結果は受け取っていない。採否は決めていない。

## 9. 提案（実装していない）

| 提案 | 何が良くなるか |
|---|---|
| 較正の指紋に戦闘 CPU の版を入れる | CPU を変えた後に、古い係数のまま始まる事故を自動で止められる（今は目で照合） |
| 層 3 の入口の状態を保存し、そこから走らせる | 壁のバッチで層 1・2 を歩き直さずに済む。弱いキャラほど得が大きい |
| 差し替えに合わせた査定 JSON を作る | コストの変更と新しいカードも差し替えで測れる |
