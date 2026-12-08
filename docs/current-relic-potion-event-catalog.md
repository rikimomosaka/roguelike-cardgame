# レリック・ポーション・ランダムイベント追加仕様

この文書は、2026-08-17 時点で追加・補完したコンテンツの初期バランスを記録する。
数値はデータ管理画面から調整可能で、ID と画像ファイル名は一致させる。

## 既存レリックの効果補完

| ID | 発動条件 | 効果 |
|---|---|---|
| `bell_earring` | ターン開始時 | 味方1体にブロック4 |
| `big_bag` | 常時 | ターン開始時の手札枚数+1 |
| `bone_earring` | 戦闘開始時 | 味方1体にバリア1 |
| `burning_blood` | 戦闘開始時 | 味方1体に再生2 |
| `gauntlet` | 戦闘開始時 | 味方1体に攻勢2 |
| `magic_pouch` | 常時 | カード報酬のリロール回数+1 |
| `mana_tarot` | 常時 | ターン開始時のエナジー回復量+1。 |
| `nice_acorn` | 取得時 | 最大HP+4 |
| `nyango_bell` | アタック命中時 | 20%の確率で手薄1 |
| `ritual_chalice` | 敵撃破時 | HP3回復 |
| `skull_fish` | 戦闘開始時 | 味方1体に元気1 |
| `skull_mushroom` | 戦闘開始時 | 敵全体に毒2 |

`honeycomb_stone` は説明と実効果を一致させ、戦闘開始時のバリアを2に修正した。

## 新規レリック

| ID | レア度 | 効果 |
|---|---|---|
| `iron_feather` | Common | 戦闘開始時に守勢1 |
| `ember_hourglass` | Rare | ターン開始時に元気1 |
| `moonlit_mirror` | Rare | 戦闘開始時に反射2・バリア1 |
| `scholar_lens` | Common | カード報酬の選択肢+1 |
| `merchant_scale` | Common | ショップ価格-15% |
| `bloodstone_ring` | Rare | 敵撃破時にHP3回復 |
| `storm_drum` | Epic | 戦闘開始時に追撃2 |
| `golden_sprout` | Common | カードをデッキへ加えた時に5ゴールド獲得 |

## 新規ポーション

ポーションはすべて対象を取る（2026-12-04〜）。味方向けは使う味方（自分を含む）を、敵向けは使う敵を選ぶ。
エナジー・ドローなど手札とエナジーに効くもの（エナジーポーション・スウィフトポーション）も、選んだ味方の手札・エナジーに効く
（手札・エナジーを持たない味方は作らない方針）。

使い方（2026-12-05〜）: 戦闘中、使えるポーションはホルダーの枠から直接ドラッグできる（「使う」を押してからクリックで選ぶ方法も残る）。
対象を取るものは相手の上で離すと使い、相手のいない所で離すとやめる。対象を取らないものは上の帯の外で離すと使う。
ドラッグ中・狙っている間は、ポーションの絵の隣にホルダーでカーソルを合わせた時と同じ説明のウインドウを出す。

### 強化形態（2026-12-05〜）

ポーションもカードと同じく強化形態を持つ。持ち物では ID の末尾に `+` を付けて表し（例: `energy_potion+`）、名前の末尾にも `+` が付く。
アイコンは元のポーションと同じで、ホルダーでは縁が金色に光り右下に `+` が付く。図鑑は強化前の ID で記録する。

- 強化後の効果は定義の `upgradedEffects`（任意）で決める。
- 決めていなければ、強化前の効果をもう一度繰り返す（エナジー+2 なら、エナジー+2 を 2 回で結果的に +4）。
- 強化する手段は今のところイベント効果 `upgradePotion`（[current-events.md](current-events.md)）だけ。今後の強化イベント・配合などの下地。

| ID | レア度 | 効果 |
|---|---|---|
| `barrier_potion` | Rare | 味方1体にバリア1 |
| `regeneration_potion` | Common | 味方1体に再生5 |
| `resistance_potion` | Common | 味方1体に耐性2 |
| `reflection_potion` | Rare | 味方1体に反射4 |
| `frenzy_potion` | Rare | 味方1体に攻勢2・元気1 |
| `insight_potion` | Common | 味方1体に洞察2 |
| `mastery_potion` | Rare | 味方1体に熟練2 |
| `revival_potion` | Epic | 味方1体に復活25 |

## 新規ランダムイベント

| ID | 出現階層 | 概要 |
|---|---|---|
| `forgotten_forge` | Act 1–2 | 最大HPを4失ってカード報酬を得る、80ゴールドを回収する、立ち去る |
| `moonlit_garden` | Act 1–3 | HP20回復、HP8を失って最大HP+6、立ち去る |
| `sealed_vault` | Act 2–3 | HP15を失うか120ゴールドを払い、Rareレリックを得る、立ち去る |
| `lost_caravan` | Act 1–2 | 45ゴールド、HP6を失ってカード報酬、75ゴールドでCommonレリック、立ち去る |

選択肢の実行可否は既存の `minHp` / `minGold` 条件で判定する。イベント画像は
`src/Client/public/backgrounds/events/<event-id>.png` に配置する。

## 画像アトラス

新規レリック8種とポーション8種は、1枚の4×4透過PNG
`src/Client/public/icons/atlases/relic_potion_atlas_01.png` として生成した。
各セルを行優先で機械分割し、180×180 RGBAの個別PNGとして各アイコンフォルダーへ配置する。

| 行 | 左から右 |
|---|---|
| 1 | iron feather / ember hourglass / moonlit mirror / scholar lens |
| 2 | merchant scale / bloodstone ring / storm drum / golden sprout |
| 3 | barrier / regeneration / resistance / reflection potion |
| 4 | frenzy / insight / mastery / revival potion |

## 第1層の開始レリック（2026-11-29〜、2026-12-02 改訂）

第1層の開始時に選ぶレリックは、すべてレア・攻撃力／守備力／最大HP を少し変えるもの（`src/Core/Data/RelicsActStart/act1.json`）。
攻撃力・守備力の補正はパッシブ効果 `attackPowerBonus` / `defensePowerBonus`（戦闘開始時に主人公へ加算、下限0）。
エナジー・ドローを増減するものは極端で序盤が遊びづらかったので、第2層の開始レリックへ移した（下の表）。

| ID | 名前 | 効果 |
|---|---|---|
| `act1_start_08` | 樫の守り札 | 取得時に最大HP+10 |
| `act1_start_09` | 鋸刃の籠手 | 攻撃力+2、守備力-1（v2。v1 は守備力-2） |
| `act1_start_10` | 分厚い盾革 | 守備力+2、攻撃力-1（v2。v1 は攻撃力-2） |
| `act1_start_11` | 研ぎ澄ました短剣 | 攻撃力+1（2026-12-02 追加） |
| `act1_start_12` | 鋲打ちの小盾 | 守備力+1（2026-12-02 追加） |

第2層の開始レリック（`act2.json`）は、`act2_start_01`〜`05` に、第1層から移した次の 4 種を足した 9 種
（ID は古いセーブとの互換のため `act1_start_*` のまま）。

| ID | 名前 | 効果 |
|---|---|---|
| `act1_start_03` | ストーンフロッグ | 守備力-2、ドロー+1 |
| `act1_start_04` | ショートショートソード | 攻撃力-2、エナジー+1 |
| `act1_start_06` | 焦燥の砂時計 | ドロー-1、エナジー+1 |
| `act1_start_07` | 思索の栞 | エナジー-1、ドロー+1 |

旧開始レリックのアンカー（`act1_start_01`）・古びたコイン（`act1_start_02`）・コンパス（`act1_start_05`）は
開始の候補から外れ、通常の入手プール（コモン）に入る。
