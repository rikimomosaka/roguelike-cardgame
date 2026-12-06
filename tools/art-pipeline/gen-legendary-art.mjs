// レジェンダリーカードの縦長の一枚絵（カード全面、112×157）を PixelLab で生成する。
// 1 枚につき 4 案。結果は art-work/cardart/full_<カードID>/ に置く
// （選んだものを art/source/cards/art-full/<ID>.png に native で置き、build-assets.mjs cards/art-full）。
//   node tools/art-pipeline/gen-legendary-art.mjs [カードID ...]
// 汎用のカードなので、プレイアブルキャラは描かない（docs/current-art-asset-spec.md）。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

const BASE = 'pixel art full-bleed illustration for a legendary fantasy trading card, tall vertical portrait composition, epic scale, the main subject in the upper middle, rich detailed background filling the whole image, dramatic lighting, no text, no border, no frame'
const NO_PEOPLE = 'no people, no characters, no faces'

// 専用カードは本人を描く（顔絵を参照に渡す）。
const SERA_REF = 'src/Client/public/assets/portraits/default.png::the swordswoman character design (silver hair, red ribbon ponytail, red and black coat, katana)'
const SHION_REF = 'src/Client/public/assets/portraits/striker_shion.png::the martial artist character design (black hair with red and blue streaks, white and blue outfit, wrapped fists)'
const CAIN_REF = 'src/Client/public/assets/portraits/striker_cain.png::the executioner character design (black hood, bone-white mask with red eyes, tattered black cloak with crimson lining, guillotine-blade great scythe, broken shackles)'

const jobs = {
  striker_sera_legend_crimson_heaven: { ref: SERA_REF, desc: 'a heroic silver-haired girl swordswoman with a red ribbon ponytail and a red and black coat, full body dynamic pose seen from a low angle, finishing a huge katana slash that splits the night sky with a giant crimson crescent of light, many crimson afterimages of herself trailing behind her, a huge red moon, storm of red petals, coat and ribbon flying in the wind, epic legendary key art, highly detailed' },
  striker_shion_legend_two_heavens: { ref: SHION_REF, desc: 'a heroic boy martial artist with black hair with red and blue streaks in a white and blue outfit with wrapped fists, full body dynamic pose seen from a low angle, leaping and striking with both fists, a giant blazing red fire dragon coiling on his right and a giant calm blue water dragon coiling on his left spiraling around him into the sky, shattered temple floor, epic legendary key art, highly detailed' },
  striker_cain_legend_final_guillotine: { ref: CAIN_REF, desc: 'a menacing hooded executioner in a bone-white mask with glowing red eyes and a tattered black cloak with crimson lining, broken shackles with dangling chains on both wrists, full body dynamic pose seen from a low angle, raising a huge guillotine-blade great scythe high overhead about to bring it down, a colossal spectral guillotine frame towering behind him under a blood-red eclipse, black chains breaking apart in the air, crimson light on the blade edge, many torn cards burning away into red embers, execution ground at night, epic legendary key art, highly detailed' },
  striker_legend_peerless: `a colossal crimson sword slash cleaving a mountain peak and the clouds in two, blazing red and orange aura, flying rock shards and embers, dusk sky, ${NO_PEOPLE}`,
  guardian_legend_bastion: `a towering impregnable stone fortress tower crowned with a huge glowing cyan shield crest, a translucent teal barrier dome around it, stormy dark sky, waves crashing at its base, ${NO_PEOPLE}`,
  tactician_legend_stratagem: `a floating ancient strategy board with glowing green game pieces high above a night battlefield, green constellation lines connecting stars like a plan, scrolls and a compass drifting, ${NO_PEOPLE}`,
  enhancer_legend_hymn: `a giant violet crystal bell floating inside a cathedral of light, radiant purple and white light beams pouring down from the sky, rings of sound waves, drifting sparkles, ${NO_PEOPLE}`,
  universal_legend_golden_dawn: `a golden sun rising behind an ancient sword planted on a hilltop, golden rays bursting through clouds over a vast landscape, warm gold and amber palette, ${NO_PEOPLE}`,
}

const only = process.argv.slice(2)
for (const [id, job] of Object.entries(jobs)) {
  const desc = typeof job === 'string' ? job : job.desc
  if (only.length && !only.includes(id)) continue
  const dir = `art-work/cardart/full_${id}`
  if (fs.existsSync(dir) && fs.readdirSync(dir).length >= 4) { console.log('skip', id); continue }
  fs.mkdirSync(dir, { recursive: true })
  const args = ['tools/art-pipeline/pixellab.mjs', 'gen2', '--desc', `${BASE}, ${desc}`,
    '--w', '112', '--h', '157', '--colors', '64', '--bg', '--out', `${dir}/${id}.png`]
  if (typeof job !== 'string' && job.ref) args.push('--ref', job.ref)
  try {
    const out = execFileSync('node', args, { encoding: 'utf8' })
    console.log(id, out.trim().split('\n').pop().slice(0, 80))
  } catch (error) {
    console.error(id, 'FAILED', String(error.stderr ?? error.message).slice(0, 300))
  }
}
