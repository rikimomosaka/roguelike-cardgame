// レジェンダリーカードの縦長の一枚絵（カード全面、112×157）を PixelLab で生成する。
// 1 枚につき 4 案。結果は art-work/cardart/full_<カードID>/ に置く
// （選んだものを art/source/cards/art-full/<ID>.png に native で置き、build-assets.mjs cards/art-full）。
//   node tools/art-pipeline/gen-legendary-art.mjs [カードID ...]
// 汎用のカードなので、プレイアブルキャラは描かない（docs/current-art-asset-spec.md）。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

const BASE = 'pixel art full-bleed illustration for a legendary fantasy trading card, tall vertical portrait composition, epic scale, the main subject in the upper middle, rich detailed background filling the whole image, dramatic lighting, no text, no border, no frame'
const NO_PEOPLE = 'no people, no characters, no faces'

const jobs = {
  striker_legend_peerless: `a colossal crimson sword slash cleaving a mountain peak and the clouds in two, blazing red and orange aura, flying rock shards and embers, dusk sky, ${NO_PEOPLE}`,
  guardian_legend_bastion: `a towering impregnable stone fortress tower crowned with a huge glowing cyan shield crest, a translucent teal barrier dome around it, stormy dark sky, waves crashing at its base, ${NO_PEOPLE}`,
  tactician_legend_stratagem: `a floating ancient strategy board with glowing green game pieces high above a night battlefield, green constellation lines connecting stars like a plan, scrolls and a compass drifting, ${NO_PEOPLE}`,
  enhancer_legend_hymn: `a giant violet crystal bell floating inside a cathedral of light, radiant purple and white light beams pouring down from the sky, rings of sound waves, drifting sparkles, ${NO_PEOPLE}`,
  universal_legend_golden_dawn: `a golden sun rising behind an ancient sword planted on a hilltop, golden rays bursting through clouds over a vast landscape, warm gold and amber palette, ${NO_PEOPLE}`,
}

const only = process.argv.slice(2)
for (const [id, desc] of Object.entries(jobs)) {
  if (only.length && !only.includes(id)) continue
  const dir = `art-work/cardart/full_${id}`
  if (fs.existsSync(dir) && fs.readdirSync(dir).length >= 4) { console.log('skip', id); continue }
  fs.mkdirSync(dir, { recursive: true })
  const args = ['tools/art-pipeline/pixellab.mjs', 'gen2', '--desc', `${BASE}, ${desc}`,
    '--w', '112', '--h', '157', '--colors', '64', '--bg', '--out', `${dir}/${id}.png`]
  try {
    const out = execFileSync('node', args, { encoding: 'utf8' })
    console.log(id, out.trim().split('\n').pop().slice(0, 80))
  } catch (error) {
    console.error(id, 'FAILED', String(error.stderr ?? error.message).slice(0, 300))
  }
}
