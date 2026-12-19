// ストライカーのカードプール（基本・セラ拡張・シオン拡張・セラ固有・シオン固有）の一枚絵を PixelLab で生成する。
// 1 枚につき 4 案。結果は art-work/cardart/c_<カードID>/ に置く（選んだものを art/source/cards/art/<ID>.png に native で置く）。
//   node tools/art-pipeline/gen-striker-pool-art.mjs [カードID ...]
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

const BASE = 'pixel art card illustration for a fantasy card game, full scene with background, dramatic lighting, no text, no border'
const NO_PEOPLE = 'no people, no characters, no faces'
const GENERIC = `${NO_PEOPLE}, no body parts, weapons, costumes, cards, paper or rectangular lights`
const SERA_REF = 'src/Client/public/assets/portraits/default.png::the swordswoman character design (silver hair, red ribbon ponytail, red and black coat, katana)'
const SHION_REF = 'src/Client/public/assets/portraits/striker_shion.png::the martial artist character design (black hair with red and blue streaks, white and blue outfit, wrapped fists)'

const CAIN_REF = 'src/Client/public/assets/portraits/striker_cain.png::the executioner character design (black hood, bone-white mask with red eyes, tattered black cloak with crimson lining, guillotine-blade great scythe, broken shackles)'
const CAIN = 'a hooded executioner in a tattered black cloak with crimson lining and a bone-white mask with glowing red eyes, wielding a huge guillotine-blade scythe, broken shackles with chains on both wrists'

const jobs = {
  // ---- 基本プール（キャラに依存しない） ----
  striker_common_chain_fang: `two curved fang-shaped slash marks biting in quick succession, red and white claw slash trails over a ruined arena at night, ${NO_PEOPLE}`,
  striker_common_rising_break: `an upward rising slash breaking the stone ground, rock shards flying up, a vertical pillar of light, ${NO_PEOPLE}`,
  striker_common_falcon_dive: `A single peregrine falcon stooping at great speed diagonally toward the lower right, swept wings, golden eye centered, ivory chest and midnight blue feathers. Strong white wind streaks above distant amber canyon spires under an apricot sky. ${GENERIC}`,
  striker_common_morning_dew: `One large bead of morning dew sparkling with concentrated golden sunlight on the tip of a curling young leaf in the center. Rich emerald leaves, droplets fling upward as the shoot unfurls, deep green forest floor, golden dawn beams. ${GENERIC}`,
  striker_rare_twin_falls: `Two towering parallel waterfalls crash down in a double impact into a cobalt pool, two distinct curling plumes of luminous turquoise spray explode towards each other like horns, violet basalt cliffs, low dramatic perspective. ${GENERIC}`,
  striker_rare_returning_wind: `A tight curling gust lifts a trail of ochre maple leaves from the floor of a windswept autumn gorge back up into the sky. One vivid orange leaf large and clear at the center of the spiral, twisting pale gusts, deep teal dusk. ${GENERIC}`,
  striker_epic_hailstorm: `A devastating storm of jagged icy spears of hail plunging diagonally down from a turquoise polar sky onto purple mountain crags. A huge central cluster of three glowing blue ice spikes with sharp white facets detonating on the ridge in a burst of flying shards. Wide destruction, dramatic perspective. ${GENERIC}`,
  striker_epic_war_horn: `A single ornate curved golden hunting horn with a wide flared bell facing up and to the right, resting high on a sunlit rocky outcrop. Two expanding circular pulses of bright yellow sound radiate from its opening across a vast sea of clouds at sunrise, deep magenta and indigo shadows. ${GENERIC}`,
  striker_rare_rising_flurry: `many small rapid cuts rising upward like a staircase of light streaks, sparks scattering, dark cave, ${NO_PEOPLE}`,
  striker_rare_sunder: `a massive overhead strike splitting a huge boulder in two with a crack of light, debris and dust, ${NO_PEOPLE}`,
  striker_rare_converging_slash: `multiple glowing slash lines converging into one bright point of light, energy gathering, night sky, ${NO_PEOPLE}`,
  striker_rare_composure: `a sheathed sword resting on a wooden stand in a quiet moonlit dojo, a faint afterglow around it, calm, ${NO_PEOPLE}`,
  striker_epic_flash_finale: `a single horizontal flash of light across a sunset battlefield, falling petals, dramatic finale, ${NO_PEOPLE}`,
  striker_epic_dance_finale: `a whirlwind storm of countless crossing blade trails filling a stormy sky, epic finale, ${NO_PEOPLE}`,
  striker_epic_battle_breath: `a circular vortex of fiery fighting aura rotating with glowing runes, overflowing power, ${NO_PEOPLE}`,
  striker_epic_form_copy: `two overlapping ghostly sword silhouettes drawn in glowing lines like a mirror reflection of a sword form, mystical shrine, ${NO_PEOPLE}`,
  // ---- シオン拡張（位相カード。赤と青・静と動・拳法。顔は出さない） ----
  striker_phase_calm_form: `a still blue water surface with a single ripple inside a martial arts dojo at dawn, calm blue aura, serene, ${NO_PEOPLE}`,
  striker_phase_motion_form: `a raging red torrent of energy rushing forward like rapids, dynamic red aura, ${NO_PEOPLE}`,
  striker_phase_calm_blade: `a calm blue blade arc cutting cleanly through falling rain, stillness, ${NO_PEOPLE}`,
  striker_phase_blazing_step: `a fiery red footprint crater on a stone floor with flames bursting forward, ${NO_PEOPLE}`,
  striker_phase_flowing_stance: `a swirling circle of red and blue energy flowing into each other like a turning wheel, mountain temple, ${NO_PEOPLE}`,
  striker_phase_return_edge: `a blade arc that turns back on itself, a red trail reversing into a blue trail, ${NO_PEOPLE}`,
  striker_phase_honing: `close-up of a cloth-wrapped fist only, glowing with a sharp red and blue edge of energy, sparks, ${NO_PEOPLE}`,
  striker_phase_quelling_shout: `a powerful ring-shaped shockwave of sound calming a storm, a blue shockwave spreading over red flames, ${NO_PEOPLE}`,
  // ---- セラ拡張（刀・紅い残光・リボン。顔は出さない） ----
  striker_sera_ext_afterglow_flash: `a katana slash leaving a lingering crimson afterglow trail, a red ribbon fluttering in the night wind, ${NO_PEOPLE}`,
  striker_sera_ext_scabbard_ring: `close-up of a katana half-drawn from a black scabbard with a red tassel, ringing sound waves, ${NO_PEOPLE}`,
  striker_sera_ext_swallow_return: `a katana slash curving back like a swallow in flight, a white swallow silhouette under the moon, ${NO_PEOPLE}`,
  striker_sera_ext_blade_gale: `a gale of wind blades sweeping across a field of red spider lilies, ${NO_PEOPLE}`,
  striker_sera_ext_radiant_flash: `a single blinding beam of light cutting the night sky in two, crimson afterglow, ${NO_PEOPLE}`,
  striker_sera_ext_afterglow_dance: `dancing ribbons of crimson afterimage light circling in the dark, scattered red petals, ${NO_PEOPLE}`,
  // ---- セラ固有（セラを描く） ----
  striker_common_offensive_breath: { fresh: 'v2', desc: 'Sera in a moonlit bamboo grove, close-up, silver high ponytail with red bow, focused amber eyes, mouth closed, red cape, two thin trails of red light only on the low sword blade, no flames, no smoke, no breath effects, no cards', ref: SERA_REF },
  striker_sera_crimson_draw: { desc: 'a silver-haired girl swordswoman with a red ribbon ponytail and a red and black coat, drawing her katana in a flash of crimson flames', ref: SERA_REF },
  striker_sera_hazy_afterglow: { desc: 'a silver-haired girl swordswoman with a red ribbon ponytail surrounded by faint crimson afterimages of herself on a misty moonlit night', ref: SERA_REF },
  striker_sera_afterglow_bloom: { desc: 'a silver-haired girl swordswoman with a red ribbon ponytail at the center of a storm of crimson blade trails and falling petals, finale', ref: SERA_REF },
  // ---- シオン固有（シオンを描く） ----
  striker_shion_twin_qi_palm: { desc: 'a boy martial artist with black hair with red and blue streaks in a white and blue outfit thrusting both palms forward, red energy from one palm and blue from the other', ref: SHION_REF },
  striker_shion_still_motion: { desc: 'a boy martial artist with black hair with red and blue streaks meditating, half of him in a calm blue aura and half in a fiery red aura', ref: SHION_REF },
  striker_shion_heaven_earth: { desc: 'a boy martial artist with black hair with red and blue streaks smashing the ground so the earth flips upward with a massive red and blue shockwave', ref: SHION_REF },
  // ---- 2026-12-05: 枠の定数の不足分 8 枚と、効果を変えて名前・絵の題材が変わった 2 枚 ----
  // 汎用（キャラに依存しない）
  striker_rare_fighting_spirit: `a clenched steel gauntlet raised on a training ground, a burning red fighting aura flaring up around it, rising embers, ${NO_PEOPLE}`,
  striker_rare_sunder: { fresh: 'v2', desc: `a roaring pillar of orange spirit flame bursting upward from a battlefield at dusk, heat haze and sparks, ${NO_PEOPLE}` },
  universal_common_precise_strike: { fresh: 'v2', desc: `a plain iron gauntlet punch bursting with a yellow shockwave of fighting spirit, speed lines, simple training yard, ${NO_PEOPLE}` },
  // セラ共有（刀・紅い残光・リボン。顔は出さない）
  striker_sera_ext_sheathing: `a katana sliding back into a black scabbard with a red tassel, a thin crimson afterglow line fading in the air, a red ribbon drifting, quiet dusk, ${NO_PEOPLE}`,
  // シオン共有（赤と青・静と動・拳法。顔は出さない）
  striker_phase_surge: `a huge surging tidal wave of red and blue energy crashing forward over a stone courtyard, raging torrent, ${NO_PEOPLE}`,
  striker_phase_principle: `a round emblem floating above a temple floor, one half still blue water and the other half blazing red flame, balance of stillness and motion, ${NO_PEOPLE}`,
  striker_phase_yin_yang: `two streams, one of red fire and one of blue water, chasing each other in a circle like two koi in a starry night sky, ${NO_PEOPLE}`,
  // シオン固有（シオンを描く）
  striker_shion_breath_shift: { desc: 'a boy martial artist with black hair with red and blue streaks in a white and blue outfit exhaling slowly in a breathing stance, his aura shifting from red to blue', ref: SHION_REF },
  striker_shion_whirlwind_kick: { desc: 'a boy martial artist with black hair with red and blue streaks in a white and blue outfit performing a spinning whirlwind kick, a ring of red wind around him', ref: SHION_REF },
  striker_shion_clear_mirror: { desc: 'a boy martial artist with black hair with red and blue streaks in a white and blue outfit standing calm on a mirror-like still water surface, blue aura, clear reflection', ref: SHION_REF },
  // ---- 2026-12-06: 断絶鎌魔カイン ----
  // カイン共有（大鎌の刃・鎖・枷・墓・深紅と黒。本人は出さない）
  striker_cain_ext_blood_edge: `close-up of a huge guillotine-shaped scythe blade dripping with crimson, a red crescent slash trail in the dark, black feathers drifting, ${NO_PEOPLE}`,
  striker_cain_ext_karma_guard: `a wall of heavy black iron chains crossing in front of a dark stone gate, a broken shackle hanging in the center glowing faint red, ${NO_PEOPLE}`,
  striker_cain_ext_offering_slash: `a stone altar in a dark crypt split in two by a crimson slash of light, offering candles blown out, scattered cards burning to ash, ${NO_PEOPLE}`,
  striker_cain_ext_gravestone: `a single weathered gravestone on a hill under a huge pale moon, a great scythe leaning against it, rows of small grave markers fading into the mist, withered flowers, ${NO_PEOPLE}`,
  striker_cain_ext_funeral_march: `a funeral procession of pale ghost lanterns floating along a graveyard road at night, a wide crimson scythe sweep cutting across the whole sky, falling black petals, ${NO_PEOPLE}`,
  striker_cain_ext_sinners_prayer: `two shackled chains rising from the ground toward a shaft of pale light inside a ruined chapel, a cracked bone-white mask lying on the altar, dust in the light, ${NO_PEOPLE}`,
  // カイン専用（カインを描く）
  striker_cain_headhunt: { desc: `${CAIN}, leaping forward and swinging the scythe horizontally at neck height, a red crescent slash, night forest`, ref: CAIN_REF },
  striker_cain_curse_ward: { desc: `${CAIN}, standing still while dark purple cursed chains swirl around him like a protective barrier, glowing runes on the ground`, ref: CAIN_REF },
  striker_cain_joint_guilt: { desc: `${CAIN}, cutting two crossing crimson slashes at once, two shadowy chained figures linked by one chain behind the slashes`, ref: CAIN_REF },
  striker_cain_grudge_chains: { desc: `${CAIN}, raising one hand as many black chains with red glowing links burst out of the ground around him, graveyard at night`, ref: CAIN_REF },
  // 断罪: 1 回目（処刑台で大鎌を掲げる）は立ち絵とほぼ同じ構えで地味だったので、構図と動きを変えて描き直した（v2・v3）。
  striker_cain_condemnation: { fresh: 'v2', desc: `dynamic action shot, extreme low angle from below, ${CAIN}, leaping high in the air in front of a gigantic blood red moon, body twisted, bringing the huge scythe down in a massive overhead execution slash, cloak and chains whipping in the wind, a giant crimson crescent slash trail tearing through the sky, shattered stone flying, epic finishing blow`, ref: CAIN_REF },
  striker_cain_condemnation_v3: { id: 'striker_cain_condemnation', fresh: 'v3', desc: `dramatic diagonal composition, dutch angle, ${CAIN}, lunging forward toward the viewer in a deep low stance with the huge scythe swung in a wide arc, the blade in the foreground huge and glowing crimson, red eyes trailing light, a ring of spectral guillotine blades falling from a blood red sky behind him, ground cracking with red light, epic finishing blow`, ref: CAIN_REF },
  striker_cain_netherworld: { desc: `${CAIN}, standing before a huge opening gate to the underworld with green ghost fire, burning cards being pulled into the gate`, ref: CAIN_REF },
  // ---- 2026-12-12: 残光をスキルで得るセラ共有 3 枚（刀・紅い残光・リボン。顔は出さない） ----
  striker_sera_ext_afterimage_form: `a katana held upright in a guard stance on a wooden dojo floor, three fading crimson afterimage copies of the blade fanning out behind it, a red ribbon tied to the hilt, ${NO_PEOPLE}`,
  striker_sera_ext_moonshadow_breath: `a huge pale full moon over still water, a thin breath of white mist curling upward, a faint crimson afterimage of a sheathed katana reflected on the water, a red ribbon drifting, quiet night, ${NO_PEOPLE}`,
  striker_sera_ext_afterglow_link: `two crimson afterglow sword trails crossing and linking together like a chain of light in front of a dark shrine gate, sparks where they meet, red ribbons swirling, ${NO_PEOPLE}`,
  // カース「断絶」（人物なし）
  curse_severance: `a heavy iron chain being cut in two by a thin red line of light, the broken links flying apart, deep crimson darkness, ${NO_PEOPLE}`,
}

const only = process.argv.slice(2)
for (const [id, job] of Object.entries(jobs)) {
  if (only.length && !only.includes(id)) continue
  // fresh: 題材を変えて描き直す時の印（前の候補のフォルダと分ける）。
  const cardId = typeof job !== 'string' && job.id ? job.id : id
  const dir = `art-work/cardart/c_${cardId}${typeof job !== 'string' && job.fresh ? `_${job.fresh}` : ''}`
  if (fs.existsSync(dir) && fs.readdirSync(dir).length >= 4) { console.log('skip', id); continue }
  fs.mkdirSync(dir, { recursive: true })
  const desc = typeof job === 'string' ? job : job.desc
  const args = ['tools/art-pipeline/pixellab.mjs', 'gen2', '--desc', `${BASE}, ${desc}`,
    '--w', '106', '--h', '80', '--colors', '64', '--bg', '--out', `${dir}/${cardId}.png`]
  if (typeof job !== 'string' && job.ref) args.push('--ref', job.ref)
  try {
    const out = execFileSync('node', args, { encoding: 'utf8' })
    console.log(id, out.trim().split('\n').pop().slice(0, 80))
  } catch (error) {
    console.log('FAILED', id, String(error.message).slice(0, 200))
  }
}
console.log('done')
