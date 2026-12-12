# Third-party audio

Every asset listed here is released under
[Creative Commons Zero 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
(CC0). Attribution is therefore not legally required, but the authors and
source pages are retained here for provenance and thanks.

The music and most sound effects were replaced on 2026-12-06 (the earlier set
mixed seven composers and leaned on 8-bit tracks and synthetic UI beeps). The
music is now by one composer, and the sound effects are recorded, non-synthetic
sounds by one author. Only the playing-card sounds remain from the first set
(acquired 2026-08-25).

The files are rebuilt from the downloaded originals by
`node tools/audio/import-audio.mjs --src <originals> --ffmpeg <ffmpeg>`
(the mapping below is that script's table).

## Background music and stingers

All tracks are by **RandomMind** on OpenGameArt ("Medieval" series). They were
converted to 48 kHz Ogg Vorbis (`libvorbis`, quality 5) with FFmpeg and
normalized with `loudnorm=I=-18:TP=-1.5:LRA=11` (stingers: `I=-16`).
`bgm/map.ogg` alone is encoded at quality 3 (about 105 kbps, 3.1 MB instead of 4.3 MB;
re-encoded from the original on 2026-12-12): it is the longest track, and the smaller file
loads faster for players on a distant connection.

| Output | Title | Source | Original file | Processing | Original SHA-256 |
|---|---|---|---|---|---|
| `bgm/menu.ogg` | Medieval: The Bard's Tale | [OpenGameArt](https://opengameart.org/content/medieval-the-bards-tale) | `Loop_The_Bards_Tale.wav` | ループ版 | `6D0852A758DC41A763CD33B0693FA878E36D7F1D0149F7674BC82241A7A90DE1` |
| `bgm/map.ogg` | Medieval: Exploration | [OpenGameArt](https://opengameart.org/content/medieval-exploration) | `Exploration.wav` | 前後の無音を切った。品質 3（ほかは 5） | `99D939B476EBF84A989C1F13F5268D4E0EE0EA9558D9685B459D46C695547A5F` |
| `bgm/shop.ogg` | Medieval: The Old Tower Inn | [OpenGameArt](https://opengameart.org/content/medieval-the-old-tower-inn) | `Loop_The_Old_Tower_Inn.wav` | ループ版 | `E18B497FB0EDDE74A745C4B5A0B90B3FC346C44555F33E3A1485411BBCC171BC` |
| `bgm/battle-normal.ogg` | Medieval: Battle | [OpenGameArt](https://opengameart.org/content/medieval-battle) | `battle_1.wav` | 終わりの無音を切った。強敵・ボスも同じ曲 | `FD92173A70EF2412DB138CB43829D91ED631EA433725E659B09548D39D165169` |
| `bgm/victory.ogg` | Medieval: Victory Theme | [OpenGameArt](https://opengameart.org/content/medieval-victory-theme) | `victory.wav` | 頭の 1 フレーズ（約 6 秒）だけ使い、フェードアウト | `91F35879D31091CDEB38721FB4D985A0E7363C0CAA97D738EC879BF96E8538F4` |
| `bgm/game-over.ogg` | Medieval: Defeat Theme | [OpenGameArt](https://opengameart.org/content/medieval-defeat-theme) | `defeat.wav` | 頭の約 13 秒だけ使い、フェードアウト | `832A9062921000CDE7044F18838D11682C578067DB0C60A124D95473BB122FC8` |

- Elite and boss battles play `bgm/battle-normal.ogg` too: the composer has a single battle track.
- The author writes on the track pages: "Credits are appreciated but not required".

## Sound effects

### rubberduck (OpenGameArt)

Leading silence was trimmed and the peak was normalized to -1 dBFS, then
re-encoded as Ogg Vorbis (quality 5). Nothing else was changed.

| Pack | Source | Download archive | Archive SHA-256 |
|---|---|---|---|
| 80 CC0 RPG SFX | [OpenGameArt](https://opengameart.org/content/80-cc0-rpg-sfx) | `80-CC0-RPG-SFX_0.zip` | `1C2F06FF4E8563B5B8B745B23CF213C1474142A69BB82BD8F5E10D9B3F7A7BBD` |
| 100 CC0 SFX | [OpenGameArt](https://opengameart.org/content/100-cc0-sfx) | `100-CC0-SFX_0.zip` | `A5C135878C132F1C59CCA54E60061C296CD0AC27AD031CA2C41B8CD5CAB3C706` |
| 100 CC0 SFX #2 | [OpenGameArt](https://opengameart.org/content/100-cc0-sfx-2) | `sfx_100_v2.zip` | `0FC61B4494E2E893C0C015CED4877B3F689C7D84A48CB61DAECD7DDB52DB797B` |
| 100 CC0 metal and wood SFX | [OpenGameArt](https://opengameart.org/content/100-cc0-metal-and-wood-sfx) | `100-CC0-wood-metal-SFX.zip` | `BE6EBA63B03409AC0C77787A956B1503A7C186403D04AEF9725C52644A4B7878` |
| 75 CC0 breaking / falling / hit sfx | [OpenGameArt](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | `sfx_breaking_and_falling.zip` | `E6EE04D91C5F4D30CFDA1260D2C9D1FAF96FDA36319287215FBD07BCB1A80451` |

| Output | Pack | Original file |
|---|---|---|
| `se/ui-click.ogg` | 80 CC0 RPG SFX | `wood_02.ogg` |
| `se/ui-confirm.ogg` | 80 CC0 RPG SFX | `item_gem_01.ogg` |
| `se/ui-error.ogg` | 80 CC0 RPG SFX | `lock_02.ogg` |
| `se/purchase.ogg` | 80 CC0 RPG SFX | `item_coins_02.ogg` |
| `se/reward.ogg` | 80 CC0 RPG SFX | `item_gem_04.ogg` |
| `se/battle-start.ogg` | 100 CC0 SFX | `gong_01.ogg` |
| `se/turn-start.ogg` | 100 CC0 SFX | `bell_02.ogg` |
| `se/turn-end.ogg` | 80 CC0 RPG SFX | `wood_03.ogg` |
| `se/attack-1.ogg` | 80 CC0 RPG SFX | `blade_01.ogg` |
| `se/attack-2.ogg` | 80 CC0 RPG SFX | `blade_02.ogg` |
| `se/attack-3.ogg` | 80 CC0 RPG SFX | `blade_03.ogg` |
| `se/hurt-1.ogg` | 100 CC0 SFX #2 | `sfx100v2_hit_01.ogg` |
| `se/hurt-2.ogg` | 100 CC0 SFX #2 | `sfx100v2_wood_hit_02.ogg` |
| `se/hurt-3.ogg` | 100 CC0 metal and wood SFX | `wood_hit_09.ogg` |
| `se/block-1.ogg` | 100 CC0 metal and wood SFX | `metal_hit_01.ogg` |
| `se/block-2.ogg` | 100 CC0 metal and wood SFX | `metal_hit_04.ogg` |
| `se/block-3.ogg` | 75 CC0 breaking / falling / hit sfx | `bfh1_metal_hit_06.ogg` |
| `se/gain-block.ogg` | 75 CC0 breaking / falling / hit sfx | `bfh1_metal_hit_04.ogg` |
| `se/buff.ogg` | 80 CC0 RPG SFX | `spell_02.ogg` |
| `se/debuff.ogg` | 80 CC0 RPG SFX | `misc_02.ogg` |
| `se/heal.ogg` | 80 CC0 RPG SFX | `spell_01.ogg` |
| `se/poison.ogg` | 80 CC0 RPG SFX | `creature_slime_03.ogg` |
| `se/energy.ogg` | 80 CC0 RPG SFX | `item_gem_03.ogg` |
| `se/death.ogg` | 80 CC0 RPG SFX | `creature_die_01.ogg` |
| `se/summon.ogg` | 100 CC0 SFX #2 | `sfx100v2_air_03.ogg` |
| `se/potion.ogg` | 100 CC0 SFX | `glass_02.ogg` |
| `se/tactical.ogg` | 80 CC0 RPG SFX | `metal_02.ogg` |
| `se/ultimate.ogg` | 100 CC0 SFX | `gong_02.ogg` |
| `se/contingency-arm.ogg` | 80 CC0 RPG SFX | `lock_01.ogg` |
| `se/contingency-trigger.ogg` | 80 CC0 RPG SFX | `chain_02.ogg` |
| `se/finisher.ogg` | 100 CC0 SFX | `slam_03.ogg` |
| `se/trait.ogg` | 80 CC0 RPG SFX | `item_gem_02.ogg` |
| `se/ready.ogg` | 100 CC0 SFX | `switch_01.ogg` |
| `se/resolution.ogg` | 100 CC0 SFX | `bell_01.ogg` |
| `se/card-upgrade.ogg` | 80 CC0 RPG SFX | `metal_03.ogg` |

### Kenney — Casino Audio 1.1 (playing-card sounds)

[Kenney](https://kenney.nl/assets/casino-audio), by Kenney Vleugels. Download
archive SHA-256 `F36250766AC5BC378C13708DDF12A23A8E54A3251F8D482C7536E51B5DBAFA18`.
The original Ogg bytes were copied without transcoding; only the filenames changed.

| Output | Original file |
|---|---|
| `se/card-play.ogg` | `card-place-2.ogg` |
| `se/card-draw-1.ogg` | `card-slide-1.ogg` |
| `se/card-draw-2.ogg` | `card-slide-2.ogg` |
| `se/card-draw-3.ogg` | `card-slide-3.ogg` |
| `se/card-discard.ogg` | `card-shove-2.ogg` |
| `se/card-exhaust.ogg` | `card-shove-4.ogg` |
| `se/card-add.ogg` | `card-place-3.ogg` |
| `se/card-recover.ogg` | `card-fan-1.ogg` |
| `se/card-shuffle.ogg` | `card-shuffle.ogg` |
| `se/reenact.ogg` | `card-fan-2.ogg` |
