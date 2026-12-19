# 2026-12-19 ストライカーのカード原本

基点 `90ecac7b` の定義と絵を保管した。各フォルダの `cards/art/` に原画 PNG と出典 JSON、`public/cards/art/` に当時の配布 PNG がある。`definitions/` は旧名・旧効果を確認するための記録で、現行カタログの読み込み対象外。

## 歌言つかさ

プレイアブル化の際は、次の名前と原画を流用できる。**効果は新しく設計し、別の内部 ID を付ける**。旧 ID は [RetiredCards](../../../../../src/Core/Cards/RetiredCards.cs) が保存済みランを読み込む際に新しい汎用カードへ移す。再利用すると、そのランのカードも移行対象になる。

| 旧名と原画 | 旧IDと定義 | 旧ランでの移行先 |
|---|---|---|
| [一拍目](tsukasa/cards/art/striker_tsukasa_downbeat.png) | [`striker_tsukasa_downbeat`](tsukasa/definitions/striker_tsukasa_downbeat.json) | 隼の急襲 |
| [カウントイン](tsukasa/cards/art/striker_tsukasa_count_in.png) | [`striker_tsukasa_count_in`](tsukasa/definitions/striker_tsukasa_count_in.json) | 朝露の活力 |
| [裏拍旋回](tsukasa/cards/art/striker_tsukasa_syncope.png) | [`striker_tsukasa_syncope`](tsukasa/definitions/striker_tsukasa_syncope.json) | 双瀑 |
| [リフレイン](tsukasa/cards/art/striker_tsukasa_refrain.png) | [`striker_tsukasa_refrain`](tsukasa/definitions/striker_tsukasa_refrain.json) | 返り風 |
| [流星ライブ](tsukasa/cards/art/striker_tsukasa_starfall.png) | [`striker_tsukasa_starfall`](tsukasa/definitions/striker_tsukasa_starfall.json) | 氷嵐 |
| [喝采の虹](tsukasa/cards/art/striker_tsukasa_ovation.png) | [`striker_tsukasa_ovation`](tsukasa/definitions/striker_tsukasa_ovation.json) | 進軍の角笛 |

## 今回入れ替えたストライカー汎用

| 旧名と原画 | 旧IDと定義 | 旧ランでの移行先 |
|---|---|---|
| [受け身](striker/cards/art/striker_common_ukemi.png) | [`striker_common_ukemi`](striker/definitions/striker_common_ukemi.json) | 隼の急襲 |
| [備えの型](striker/cards/art/striker_common_guard_form.png) | [`striker_common_guard_form`](striker/definitions/striker_common_guard_form.json) | 朝露の活力 |
| [逆巻き](striker/cards/art/striker_rare_riptide.png) | [`striker_rare_riptide`](striker/definitions/striker_rare_riptide.json) | 双瀑 |
| [焼き締め](striker/cards/art/striker_rare_tempering.png) | [`striker_rare_tempering`](striker/definitions/striker_rare_tempering.json) | 返り風 |
| [落峰](striker/cards/art/striker_epic_falling_peak.png) | [`striker_epic_falling_peak`](striker/definitions/striker_epic_falling_peak.json) | 氷嵐 |
| [鉄の契り](striker/cards/art/striker_epic_iron_vow.png) | [`striker_epic_iron_vow`](striker/definitions/striker_epic_iron_vow.json) | 進軍の角笛 |

## セラ

[攻めの呼吸の旧原画](sera/cards/art/striker_common_offensive_breath.png)と出典、配布版を保管した。内部 ID は現在も `striker_common_offensive_breath`。

[変更の詳細と選択表](../../../../../docs/agent-log/2026-12-19-codex-pool-fix2-report.md)
