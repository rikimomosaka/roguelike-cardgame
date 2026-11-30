// 2026-11-30 追加カード（ユニバーサル 12 枚・ストライカー共有 6 枚）の一枚絵を PixelLab で生成する。人物は描かない。
// 1 枚につき 4 案。結果は art-work/cardart/c_<カードID>/ に置く。
//   node tools/art-pipeline/gen-card-art-2026-11-30.mjs [カードID ...]
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

const BASE = 'pixel art card illustration for a fantasy card game, full scene with background, dramatic lighting, no text, no border, no people, no characters, no faces'
const jobs = {
  universal_common_jab: 'a quick small strike, a short spark of impact on a wooden training dummy, motion lines',
  universal_common_brace: 'a sturdy round wooden shield leaning against a stone wall in torchlight, ready for an attack',
  universal_common_full_force: 'a giant war hammer smashing down into the ground with an enormous shockwave and flying rocks',
  universal_common_hold_ground: 'heavy iron boots planted firmly on cracked ground, dust swirling around, holding the line',
  universal_rare_sweeping_cut: 'a wide horizontal blade arc sweeping across a grassy field, grass blades flying',
  universal_rare_iron_wall: 'a massive iron tower shield wall glowing at its edges, arrows bouncing off it',
  universal_rare_triple_thrust: 'three bright spear thrust trails piercing forward in a row, impact sparks',
  universal_rare_readiness: 'a neatly arranged set of a buckler, a dagger and a small scroll on a table by candlelight, preparation',
  universal_epic_all_in: 'an enormous radiant greatsword plunging down from the sky into the earth, blinding light, epic',
  universal_epic_fortress_stance: 'a glowing stone fortress gate surrounded by a translucent golden barrier dome, unbreakable',
  universal_epic_whirlwind: 'a roaring whirlwind of steel blades spinning over a battlefield, debris flying, epic',
  universal_epic_second_wind: 'a single glowing feather drifting upward on a gust of warm wind at sunrise, renewed energy',
  striker_common_ukemi: 'a soft landing on a dojo tatami mat with dust puffs, a rolling motion trail, martial arts',
  striker_common_guard_form: 'a pair of wrapped fighting gauntlets crossed in a guard position, glowing defensive aura, dojo',
  striker_rare_meet_head_on: 'two blades clashing head on with a burst of sparks, one blade deflecting the other',
  striker_rare_spinning_slash: 'a circular spinning slash trail forming a full ring of light around an empty center',
  striker_epic_immovable: 'a huge unmoving boulder standing firm in a raging river, water splitting around it, stoic',
  striker_epic_hundred_blows: 'countless rapid punch impact bursts filling the scene like a storm of fists made of light',
}

const only = process.argv.slice(2)
for (const [id, desc] of Object.entries(jobs)) {
  if (only.length && !only.includes(id)) continue
  const dir = `art-work/cardart/c_${id}`
  if (fs.existsSync(dir) && fs.readdirSync(dir).length >= 4) { console.log('skip', id); continue }
  fs.mkdirSync(dir, { recursive: true })
  try {
    const out = execFileSync('node', ['tools/art-pipeline/pixellab.mjs', 'gen2', '--desc', `${BASE}, ${desc}`,
      '--w', '106', '--h', '80', '--colors', '64', '--bg', '--out', `${dir}/${id}.png`], { encoding: 'utf8' })
    console.log(id, out.trim().split('\n').pop().slice(0, 60))
  } catch (error) {
    console.log('FAILED', id, String(error.message).slice(0, 200))
  }
}
console.log('done')
