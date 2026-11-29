// ストライカーのカードプール（基本・セラ拡張・シオン拡張・セラ固有・シオン固有）の一枚絵を PixelLab で生成する。
// 1 枚につき 4 案。結果は art-work/cardart/c_<カードID>/ に置く（選んだものを art/source/cards/art/<ID>.png に native で置く）。
//   node tools/art-pipeline/gen-striker-pool-art.mjs [カードID ...]
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

const BASE = 'pixel art card illustration for a fantasy card game, full scene with background, dramatic lighting, no text, no border'
const NO_PEOPLE = 'no people, no characters, no faces'
const SERA_REF = 'src/Client/public/assets/portraits/default.png::the swordswoman character design (silver hair, red ribbon ponytail, red and black coat, katana)'
const SHION_REF = 'src/Client/public/assets/portraits/striker_shion.png::the martial artist character design (black hair with red and blue streaks, white and blue outfit, wrapped fists)'

const jobs = {
  // ---- 基本プール（キャラに依存しない） ----
  striker_common_chain_fang: `two curved fang-shaped slash marks biting in quick succession, red and white claw slash trails over a ruined arena at night, ${NO_PEOPLE}`,
  striker_common_rising_break: `an upward rising slash breaking the stone ground, rock shards flying up, a vertical pillar of light, ${NO_PEOPLE}`,
  striker_common_offensive_breath: `a swirl of glowing orange fighting spirit breath rising from a training ground at dawn, drifting embers, ${NO_PEOPLE}`,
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
  striker_sera_crimson_draw: { desc: 'a silver-haired girl swordswoman with a red ribbon ponytail and a red and black coat, drawing her katana in a flash of crimson flames', ref: SERA_REF },
  striker_sera_hazy_afterglow: { desc: 'a silver-haired girl swordswoman with a red ribbon ponytail surrounded by faint crimson afterimages of herself on a misty moonlit night', ref: SERA_REF },
  striker_sera_afterglow_bloom: { desc: 'a silver-haired girl swordswoman with a red ribbon ponytail at the center of a storm of crimson blade trails and falling petals, finale', ref: SERA_REF },
  // ---- シオン固有（シオンを描く） ----
  striker_shion_twin_qi_palm: { desc: 'a boy martial artist with black hair with red and blue streaks in a white and blue outfit thrusting both palms forward, red energy from one palm and blue from the other', ref: SHION_REF },
  striker_shion_still_motion: { desc: 'a boy martial artist with black hair with red and blue streaks meditating, half of him in a calm blue aura and half in a fiery red aura', ref: SHION_REF },
  striker_shion_heaven_earth: { desc: 'a boy martial artist with black hair with red and blue streaks smashing the ground so the earth flips upward with a massive red and blue shockwave', ref: SHION_REF },
}

const only = process.argv.slice(2)
for (const [id, job] of Object.entries(jobs)) {
  if (only.length && !only.includes(id)) continue
  const dir = `art-work/cardart/c_${id}`
  if (fs.existsSync(dir) && fs.readdirSync(dir).length >= 4) { console.log('skip', id); continue }
  fs.mkdirSync(dir, { recursive: true })
  const desc = typeof job === 'string' ? job : job.desc
  const args = ['tools/art-pipeline/pixellab.mjs', 'gen2', '--desc', `${BASE}, ${desc}`,
    '--w', '106', '--h', '80', '--colors', '64', '--bg', '--out', `${dir}/${id}.png`]
  if (typeof job !== 'string' && job.ref) args.push('--ref', job.ref)
  try {
    const out = execFileSync('node', args, { encoding: 'utf8' })
    console.log(id, out.trim().split('\n').pop().slice(0, 80))
  } catch (error) {
    console.log('FAILED', id, String(error.message).slice(0, 200))
  }
}
console.log('done')
