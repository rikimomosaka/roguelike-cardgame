// 2026-11-30 既存のユニバーサルカード（イラスト未設定の 12 枚）の一枚絵を PixelLab で生成する。人物は描かない。
// 1 枚につき 4 案。結果は art-work/cardart/c_<カードID>/ に置く。
//   node tools/art-pipeline/gen-card-art-2026-11-30b.mjs [カードID ...]
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

const BASE = 'pixel art card illustration for a fantasy card game, full scene with background, dramatic lighting, no text, no border, no people, no characters, no faces'
const jobs = {
  universal_common_precise_strike: 'a single precise arrow-like sword thrust hitting the exact center of a target bullseye, sharp sparks',
  universal_common_rebrace: 'a kite shield being lifted back up from the dusty ground in a sunlit courtyard, resetting a defensive stance',
  universal_common_immediate_response: 'a small buckler snapping up in a flash of light to catch a flying arrow, instant reaction, motion blur',
  universal_common_heavy_strike: 'a heavy iron mace crashing down onto a cracked stone floor, debris and dust bursting outward',
  universal_rare_deterrence: 'a spear tip pointed menacingly forward with a cold blue warning glow, enemies shadow retreating in the distance',
  universal_rare_sweep: 'a long blade sweeping horizontally through tall reeds at dusk, a wide clean cutting arc clearing the path',
  universal_rare_equipment_check: 'a workbench with a whetstone, oil flask and a sword being sharpened, tools neatly laid out, lantern light',
  universal_rare_preparatory_motion: 'a training ground at dawn with a wooden practice sword resting on a rack, warm-up motion trails in the air',
  universal_epic_free_link: 'glowing golden chain links breaking free and floating in the air, radiant magical energy, freedom',
  universal_epic_breakthrough: 'a massive fortified wooden gate shattered open by a single brilliant spear of light, splinters flying, epic',
  universal_epic_total_defense: 'a circle of tower shields locked together forming a glowing dome under a storm of arrows, unbreakable',
  universal_epic_reconstruction: 'scattered torn playing cards reassembling themselves in midair with glowing magical threads, restoration',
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
