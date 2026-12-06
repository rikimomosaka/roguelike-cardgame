// カードイラストの生成指示（PixelLab pixflux）。ID はカード ID。
// kind: 'scene' = そのまま 1 枚絵 / 'backdrop' = 背景だけ生成し、compose-card-art.mjs でキャラを合成する。
// クラス固有カードは同じクラスに別キャラが増える前提なので、プレイアブルキャラを描かない
//（道具・エフェクトが主役か、カードに合った無名の人物）。
export const CARD_ART_SIZE = { w: 106, h: 80 }

const STYLE = 'pixel art, fantasy card game illustration, dramatic lighting, rich detail, no text, no letters, no border'
const BACKDROP = 'empty scenery background only, no people, no characters, open ground in the lower middle'

export const CARD_ART = {
  // ---- 初期デッキの基本カード（背景 + 各クラスのキャラ） ----
  universal_basic_attack__default: { kind: 'backdrop', desc: `moonlit ruined stone courtyard at night, crimson afterglow on the horizon, drifting embers, ${BACKDROP}` },
  universal_basic_defense__default: { kind: 'backdrop', desc: `dark gothic cathedral hall, tall red stained glass window glowing, stone pillars, ${BACKDROP}` },
  universal_basic_attack__guardian_mireille: { kind: 'backdrop', desc: `castle rampart walkway under bright blue sky, blue banners waving, ${BACKDROP}` },
  universal_basic_defense__guardian_mireille: { kind: 'backdrop', desc: `inside a castle gate at dusk, iron portcullis, warm torches on stone walls, ${BACKDROP}` },
  universal_basic_attack__tactician_yuno: { kind: 'backdrop', desc: `misty forest clearing at dawn, tall pine trees, soft light rays, ${BACKDROP}` },
  universal_basic_defense__tactician_yuno: { kind: 'backdrop', desc: `hidden forest camp with wooden palisade and tent, evening, lantern light, ${BACKDROP}` },
  universal_basic_attack__enhancer_lyra: { kind: 'backdrop', desc: `arcane library hall with tall bookshelves, floating purple glowing runes, ${BACKDROP}` },
  universal_basic_defense__enhancer_lyra: { kind: 'backdrop', desc: `starry night shrine terrace, large violet magic circle glowing on the floor, ${BACKDROP}` },
  // キャラごとの絵違い（<カード ID>__<キャラ ID>）。全クラス共通の基本カード（攻撃の基本・防御の基本）を、そのキャラで遊ぶ時の絵にする。
  universal_basic_attack__striker_shion: { kind: 'backdrop', desc: `misty mountain stone stairway at dawn, old torii-like wooden gate, pale golden light, ${BACKDROP}` },
  universal_basic_defense__striker_shion: { kind: 'backdrop', desc: `inside a wooden martial arts dojo hall, paper lanterns, wooden floor, warm dim light, ${BACKDROP}` },
  // チュートリアル役の歌言つかさ（明るいアイドル風の舞台）。
  universal_basic_attack__tutorial_tsukasa: { kind: 'backdrop', desc: `small outdoor festival stage at sunset, pink ribbons and string lights, wooden stage floor, cheerful warm pink and orange light, ${BACKDROP}` },
  universal_basic_defense__tutorial_tsukasa: { kind: 'backdrop', desc: `sunny flower garden with a white arch covered in pink roses, light blue sky, soft pastel light, ${BACKDROP}` },
  // 転相拳士シオンの初期カード（静の型 = 静かな青、動の型 = 激しい赤）。
  striker_basic_calm_form: { kind: 'backdrop', desc: `tranquil mountain dojo veranda at dawn, perfectly still pond reflecting a pale blue sky, soft mist, calm blue light, ${BACKDROP}` },
  striker_basic_motion_form: { kind: 'backdrop', desc: `stone training ground at sunset, red maple leaves swirling in a strong wind, blazing orange and crimson sky, ${BACKDROP}` },
  striker_basic_inch_strike: { kind: 'backdrop', desc: `quiet bamboo grove at night, cold moonlight between tall stalks, a single falling leaf, ${BACKDROP}` },
  striker_basic_crushing_fist: { kind: 'backdrop', desc: `rocky cliffside training ground with a huge cracked boulder, stormy grey sky, ${BACKDROP}` },
  striker_basic_twin_palm: { kind: 'backdrop', desc: `ancient temple courtyard at twilight, two stone lanterns, the left one glowing blue and the right one glowing red, ${BACKDROP}` },

  // ---- ストライカーのクラス固有カード（キャラに依存しない絵） ----
  // セラの初期カードは全てセラが描かれた絵にする（2026-11-29。剣・足だけの絵から差し替え）。
  striker_basic_quickdraw: { kind: 'backdrop', desc: `quiet moonlit shrine courtyard at night, stone lanterns, crimson spider lilies, ${BACKDROP}` },
  striker_basic_step: { kind: 'backdrop', desc: `windswept rooftop at night under a full moon, distant town lights far below, ${BACKDROP}` },
  striker_basic_finishing_slash: { kind: 'backdrop', desc: `burning battlefield at night, crimson sky with drifting embers, ruined stone walls, ${BACKDROP}` },
  striker_basic_parry: { kind: 'backdrop', desc: `misty wooden bridge over a dark river at night, red paper lanterns, ${BACKDROP}` },
  striker_basic_kesa_slash: { kind: 'backdrop', desc: `snowy mountain pass at night, falling snow, large crimson moon, ${BACKDROP}` },
  striker_common_step_in: { kind: 'scene', desc: `silhouette of an unknown swordsman dashing forward across a grass field at dawn, long speed lines, ${STYLE}` },
  striker_common_chain_fang: { kind: 'scene', desc: `two curved fang-shaped sword slash marks striking in a row, white and red energy, dark background, ${STYLE}` },
  striker_common_rising_break: { kind: 'scene', desc: `upward rising sword slash shockwave bursting from cracked ground, rocks flying up, ${STYLE}` },
  striker_common_offensive_breath: { kind: 'scene', desc: `close-up of a gloved hand gripping a sword hilt tightly, glowing red breath mist swirling around it, ${STYLE}` },
  striker_rare_rising_flurry: { kind: 'scene', desc: `a katana blade leaving a zigzag trail of many quick red cuts climbing upward into the air, sparks, dark background, ${STYLE}` },
  striker_rare_sunder: { kind: 'scene', desc: `a sword slash splitting a heavy iron tower shield cleanly in two halves, sparks flying, dark background, ${STYLE}` },
  striker_rare_converging_slash: { kind: 'scene', desc: `several sword trails converging into one blinding point of red light, radial lines, dark background, ${STYLE}` },
  striker_rare_composure: { kind: 'scene', desc: `a katana held still after a cut, blade gleaming, falling red petals, calm night, ${STYLE}` },
  striker_epic_flash_finale: { kind: 'scene', desc: `one gigantic horizontal blinding slash splitting the night sky, crescent moon, red theater curtains at the edges, ${STYLE}` },
  striker_epic_dance_finale: { kind: 'scene', desc: `a ring of many floating swords spinning in a whirlwind of red flames, ${STYLE}` },
  // ---- 断絶鎌魔カイン（2026-12-06） ----
  universal_basic_attack__striker_cain: { kind: 'backdrop', desc: `execution ground on a barren hill at night, huge blood red moon, a wooden gallows silhouette far away, crows, ${BACKDROP}` },
  universal_basic_defense__striker_cain: { kind: 'backdrop', desc: `inside a dark stone dungeon corridor, iron bars and hanging chains, one dim red lantern, cold mist on the floor, ${BACKDROP}` },
  striker_basic_blade_of_guilt: { kind: 'backdrop', desc: `old graveyard at dusk, crooked tombstones and dead trees, crimson fog, purple sky, ${BACKDROP}` },
  striker_basic_beheading: { kind: 'backdrop', desc: `stone execution platform in a ruined town square at dawn, wooden chopping block, pale grey sky with a red sunrise line, ${BACKDROP}` },
  striker_basic_reaping_sweep: { kind: 'backdrop', desc: `wide field of withered wheat under a stormy dark sky, wind blowing ash and red embers sideways, ${BACKDROP}` },
  striker_basic_deathly_stance: { kind: 'backdrop', desc: `misty riverbank of the underworld at night, pale blue ghost lights floating over black water, a small wooden ferry pier, ${BACKDROP}` },
  striker_basic_grudge_veil: { kind: 'backdrop', desc: `ruined chapel interior, torn black curtains hanging from the ceiling, purple cursed mist, broken stained glass with faint red light, ${BACKDROP}` },
  striker_epic_battle_breath: { kind: 'scene', desc: `a swirling circle of red fighting spirit aura cycling around a clenched fist, ${STYLE}` },
  striker_epic_form_copy: { kind: 'scene', desc: `an unknown masked swordsman in a stance with a translucent glowing afterimage copy mirroring the same pose behind him, ${STYLE}` },
}

// 基本カードに合成するキャラ（actors/heroes の表示用シート、コマ番号は 0 始まり）。
export const CARD_ART_ACTORS = {
  universal_basic_attack__default: { hero: 'default', sheet: 'attack', frame: 2 },
  universal_basic_defense__default: { hero: 'default', sheet: 'guard', frame: 3 },
  striker_basic_quickdraw: { hero: 'default', sheet: 'attack', frame: 5 },
  striker_basic_step: { hero: 'default', sheet: 'attack', frame: 3 },
  striker_basic_finishing_slash: { hero: 'default', sheet: 'skill', frame: 5 },
  striker_basic_parry: { hero: 'default', sheet: 'guard', frame: 2 },
  striker_basic_kesa_slash: { hero: 'default', sheet: 'attack_alt', frame: 1 },
  universal_basic_attack__guardian_mireille: { hero: 'guardian_mireille', sheet: 'attack', frame: 2 },
  universal_basic_defense__guardian_mireille: { hero: 'guardian_mireille', sheet: 'guard', frame: 3 },
  universal_basic_attack__tactician_yuno: { hero: 'tactician_yuno', sheet: 'attack', frame: 2 },
  universal_basic_defense__tactician_yuno: { hero: 'tactician_yuno', sheet: 'guard', frame: 3 },
  universal_basic_attack__enhancer_lyra: { hero: 'enhancer_lyra', sheet: 'attack', frame: 2 },
  universal_basic_defense__enhancer_lyra: { hero: 'enhancer_lyra', sheet: 'guard', frame: 3 },
  universal_basic_attack__striker_shion: { hero: 'striker_shion', sheet: 'attack', frame: 2 },
  universal_basic_defense__striker_shion: { hero: 'striker_shion', sheet: 'guard', frame: 3 },
  universal_basic_attack__tutorial_tsukasa: { hero: 'tutorial_tsukasa', sheet: 'attack', frame: 2 },
  universal_basic_defense__tutorial_tsukasa: { hero: 'tutorial_tsukasa', sheet: 'guard', frame: 3 },
  striker_basic_calm_form: { hero: 'striker_shion', sheet: 'cast', frame: 3 },
  striker_basic_motion_form: { hero: 'striker_shion', sheet: 'attack', frame: 3 },
  striker_basic_inch_strike: { hero: 'striker_shion', sheet: 'attack', frame: 2 },
  striker_basic_crushing_fist: { hero: 'striker_shion', sheet: 'attack', frame: 4 },
  striker_basic_twin_palm: { hero: 'striker_shion', sheet: 'skill', frame: 3 },
  // カイン（体が大きめで、構えの絵が似ているので、カードごとにコマと位置を変える）
  universal_basic_attack__striker_cain: { hero: 'striker_cain', sheet: 'attack', frame: 2 },
  universal_basic_defense__striker_cain: { hero: 'striker_cain', sheet: 'guard', frame: 3, dx: 8 },
  striker_basic_blade_of_guilt: { hero: 'striker_cain', sheet: 'attack', frame: 1, dx: 6 },
  striker_basic_beheading: { hero: 'striker_cain', sheet: 'attack', frame: 3, dx: -4, dy: -6 },
  striker_basic_reaping_sweep: { hero: 'striker_cain', sheet: 'attack', frame: 4, dx: -6, dy: -4 },
  striker_basic_deathly_stance: { hero: 'striker_cain', sheet: 'attack', frame: 0, dx: 4 },
  striker_basic_grudge_veil: { hero: 'striker_cain', sheet: 'cast', frame: 3, dx: -8 },
}
