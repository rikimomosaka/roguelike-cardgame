# 歌言つかさ（チュートリアル専用、`tutorial_tsukasa`）

> 戦闘スプライトとアイコンの作り方の記録（2026-12-01）。能力は [current-characters-and-class-cards.md](../../current-characters-and-class-cards.md)。
> 規格と作り方はシオン（[striker_shion.md](striker_shion.md)）と同じ。作業ファイルは `art-work/tsukasa/`（git 管理外）。
> 会話の立ち絵（`art/source/standing/tsukasa*.png`）は別物（片足立ちピースの原画 `concept_X.png` から作った。表情差分は仮置き）。

## 原画（ユーザーが用意）

- `art-work/tsukasa/concept_2.png`（1024×1536、緑背景）。戦闘用に片足立ちピースをやめた棒立ち版。
- 左脚の後ろに浮いた靴の描き込みがあったので、背景抜きの後に消した（`art-work/tsukasa/work/clean.mjs`。スカートの裾より下・太ももの輪郭より左）。

## 手順

1. **背景抜き・縮小・減色**: `key.mjs`（緑）→ 靴を消す → `fit.mjs --w 80 --h 80 --margin 2` → `quantize.mjs --colors 24`（中身 38×76）。
2. **構えを自然にする**: 棒立ちのままだと寂しいので、PixelLab animate-with-text-v3 で「棒立ちから自然な構えへ移る」動きを 2 案作り、
   1 案目の 3 コマ目（足を少し開いて体を前へ向け、前の手を軽く握って出した形）を基本画像にした。24 色に減色し、
   `art-work/heroes2/prep.mjs` で 80×80（中身 47×74）と 128×96 のモーション用キャンバスにした。
3. **目閉じ**: 19 行の瞳を肌色に、20 行に濃い閉じ線（`art-work/tsukasa/work/blink.mjs`）。
4. **待機**: `idle.mjs --cut 44 --sway 14,36,32,56`（腰の大きなリボンを揺らす）。原寸の 640×80 シートに並べた。
5. **モーション**: `art-work/tsukasa/animate.mjs`（素手で戦う）→ `art-work/tsukasa/finalize.mjs`（採用は `art-work/tsukasa/picks.json`）。
6. **アイコン（120×160、48 色）**: 靴を消した原画から頭〜太ももを切り出し（`crop.mjs` 190,120 690×920）→ `fit.mjs` → `quantize.mjs --colors 48`。
   TopBar の顔の切り出しは x0=42・y0=14。

## モーションの内容と採用

| モーション | 内容 | 採用 | 備考 |
|---|---|---|---|
| attack | 踏み込んで前の拳でまっすぐ突く | attack_a_s2 | 1 案目は白い閃光が付いた |
| attack_alt | 前の脚で右（敵の方）へ蹴り出す | kick_r5 | 1 回目（attack_b_s2）は脚が後ろへ伸びて敵の方を蹴っていないように見えたので、右へ蹴ると明記して作り直した（2026-12-02） |
| skill（奥義アンコール） | 回って拳を掲げ、桃色の光を両掌から放つ | skill | 光のエフェクトは残す |
| guard | 両腕を顔の前で交差させて身構える | guard | |
| cast（戦技エール） | 拳を高く突き上げて応援する | cast | 拳先の小さなきらめきは応援らしいので残した |
| hurt | のけぞる | hurt_s2 | 1 コマ目は基本画像の赤フラッシュ（ほかのキャラと同じ） |
| down | 膝をついて倒れる | down | |

「攻撃の基本」「防御の基本」の絵違い（2026-12-02）: 攻撃の基本 = 夕焼けの野外ステージ（背景 2 案目）＋ attack の 3 コマ目、
防御の基本 = バラのアーチの庭（1 案目）＋ guard の 4 コマ目（`card-art-prompts.mjs` に登録し、`gen-card-art.mjs` → `compose-card-art.mjs`）。

PixelLab の使用: 構え 2 回＋モーション 10 案（17 生成分）。
