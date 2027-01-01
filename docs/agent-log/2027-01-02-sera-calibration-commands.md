# セラ係数較正の集計コマンド（実際に流した物）

2027-01-02。[報告書](2027-01-02-claude-sera-calibration-result.md)の数字の出どころ。
`awk`・`node`・`dotnet` が使えない起動だったので、`grep`・`cut`・`paste`・`sort`・`uniq`・`sed` だけで作った。Git Bash で、作業木の直下から流す。

```bash
REC=../balance-integrate-20270101/.artifacts/balance/sera-400-plan-a   # 実際は下の全部に書き下した（変数は使っていない）
OUT=.artifacts/calib; mkdir -p $OUT
```

## 1. 表を作る

```bash
# 戦闘: job act node enc tier turns result before after damage healing other items usedPotions
grep -oP '"jobId":"job-\K[0-9]+|"act":\K[0-9](?=,"nodeId")|"nodeId":\K[0-9]+|"encounterId":"\K[^"]*|"tier":"\K[^"]*|"turns":\K[0-9]+|"result":"\K[^"]*|"hpBefore":\K[0-9]+|"hpAfter":\K[0-9]+|"damage":\K[0-9]+|"healing":\K[0-9]+|"other":\K-?[0-9]+|"items":\K\[[^\]]*\]|"usedPotions":\K\[[^\]]*\]' $REC/battles.jsonl \
  | paste -d' ' - - - - - - - - - - - - - - > $OUT/battles.txt

# 道の判断: job act 行き先 DeckWork hp maxHp 今の行
grep -F '"kind":"route","sequence"' $REC/decisions.jsonl | grep -F '"policyId":"sera-standard/1"' \
  | grep -oP '"jobId":"job-\K[0-9]+|"kind":"route","sequence":[0-9]+,"act":\K[0-9]|"moveId":"\K[0-9]+(?=","reasonCode")|"forecasts":\[\{"moveId":"[0-9]+","deckWork":\K[0-9.]+|"before":\{"act":[0-9],"nodeId":[0-9]+,"hp":\K[0-9]+|"maxHp":\K[0-9]+(?=,"gold")|"row":\K[0-9]+(?=,"mapSummary")' \
  | paste -d' ' - - - - - - - > $OUT/routes.txt

# 道の判断の、選んだ手の ClearThisAct と ClearNextAct
grep -F '"kind":"route","sequence"' $REC/decisions.jsonl | grep -F '"policyId":"sera-standard/1"' \
  | grep -oP '"moveId":"([0-9]+)","reasonCode".*?\{"moveId":"\1","deckWork":[0-9.]+,"hpChange":[0-9.E-]+,"goldChange":[0-9-]+,"clearThisAct":\K[0-9.E-]+,"clearNextAct":[0-9.E-]+' \
  | sed 's/,"clearNextAct":/ /' > $OUT/ct.txt

# 道の判断の、行き先のマスの種類
grep -F '"kind":"route","sequence"' $REC/decisions.jsonl | grep -F '"policyId":"sera-standard/1"' \
  | grep -oP '"jobId":"job-\K[0-9]+|"sequence":[0-9]+,"act":\K[0-9](?=,"nodeId")|\{"id":"([0-9]+)","kind":"route","label":"\K[A-Za-z]+(?=".*"moveId":"\1","reasonCode")|"moveId":"\K[0-9]+(?=","reasonCode")' \
  | paste -d' ' - - - - > $OUT/rk.txt

# 道の判断の時に持っていた品の数（@ の数）
grep -F '"kind":"route","sequence"' $REC/decisions.jsonl | grep -F '"policyId":"sera-standard/1"' \
  | grep -oP '"bonuses":\{"attack":[0-9-]+,"defense":[0-9-]+,"energy":[0-9-]+,"draw":[0-9-]+|"backpack":\{"width":[0-9],"height":[0-9],"nextId":[0-9]+,"items":\[.*?\](?=\},"bonuses")' \
  | paste -d'~' - - > $OUT/bp.txt
cut -d'~' -f1 $OUT/bp.txt | sed 's/"definitionId"/@/g' | tr -dc '@\n' | sed 's/^/h/' > $OUT/held.txt

# セラ（偶数の job）の戦闘に、直前の道の判断を付ける（10,532 戦。全行で key が一致することを確かめた）
grep -E '^[0-9]{5}[02468] ' $OUT/battles.txt | cut -d' ' -f1-12 > $OUT/sb.txt
sort $OUT/routes.txt $OUT/sb.txt | grep -B1 'enc_' | grep -v -e '^--' | paste -d' ' - - > $OUT/j.txt
# act work max row enc tier turns result before damage healing
cut -d' ' -f2,4,6,7,11,12,13,14,15,17,18 $OUT/j.txt | sed -E 's/\.[0-9]+//' > $OUT/c.txt
```

## 2. 合計と中央値

足し算は、数字を 1 の並びに直して文字数を数えた（`9` → `111111111`。十の位は 10 倍）。例: 第 1 層ボスの失った HP の合計。

```bash
grep '^1 .* Boss ' $OUT/c.txt | cut -d' ' -f10 | sed -E 's/^(.)$/0\1/' | cut -c2 \
  | sed 's/9/54/' | sed 's/8/44/' | sed 's/7/43/' | sed 's/6/33/' | sed 's/5/32/' \
  | sed 's/4/1111/g' | sed 's/3/111/g' | sed 's/2/11/g' | tr -dc 1 | wc -c      # 一の位の合計
# 中央値: 第 1 層の行 8 の DeckWork（400 ランなので 200 番目）
cut -d' ' -f2,4,7 $OUT/routes.txt | grep -E '^1 .* 8$' | cut -d' ' -f2 | sort -n | head -n 200 | tail -n 1
```

検算: 第 1 層の戦闘で失った合計は 22,898 ÷ 400 = 57.2 で、`2027-01-01-sera-400-plan-a-report.md` の表と一致した。

## 3. `awk` が使える時の書き方（未実行）

同じ表から、区分ごとの平均（回復を差し引いた値）を一度に出せる。

```bash
awk '{k=$1" "$6" "($6=="Early"||$6=="Late" ? ($4<=2?"row<=3":"row>3") : ""); n[k]++; s[k]+=$10-$11; d[k]+=($8=="defeat")}
     END {for (k in n) print k, n[k], s[k]/n[k], d[k]}' .artifacts/calib/c.txt | sort
```
