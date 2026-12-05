// 呪いカードの一枚絵を PixelLab で生成する（2026-12-05）。1 枚につき 4 案。
// 結果は art-work/cardart/c_<カードID>/ に置く（選んだものを art/source/cards/art/<ID>.png に置いて build-assets.mjs cards/art）。
//   node tools/art-pipeline/gen-curse-art.mjs [カードID ...]
// 呪いは誰のカードでもないので、プレイアブルキャラも人物も描かない。暗い紫と黒が基調で、不吉な物・現象を中央に置く
// （呪いの窓は左右がぎざぎざ。必ず見せたい物は中央の 50×45 に収める）。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

const BASE = 'pixel art card illustration for a dark fantasy card game, ominous cursed mood, dark purple and black palette, '
  + 'subject centered, full scene with background, dramatic lighting, no text, no border, no people, no characters, no faces'

const jobs = {
  // 烙印: 使えない・デッキから消えない。焼き付いて消えない印。
  curse_brand: 'a red-hot glowing arcane sigil seared into a slab of black obsidian, smoke rising from the burn, embers',
  // 後悔: 使えない。手札をふさぐだけ。
  curse_regret: 'a withered black rose lying on a cracked hand mirror on a rain-soaked windowsill, cold blue and violet light, falling rain',
  // 重荷: 2 エナジーで捨てる。
  curse_burden: 'a huge rusted iron ball with a heavy chain half-sunk in dark mud, the chain glowing faintly purple, gloomy swamp',
  // 鈍痛: 1 エナジーとダメージで捨てる。
  curse_ache: 'a cracked grey stone heart pierced by rusty iron thorns, a dull red throbbing glow inside the cracks, dark crypt',
  // 眩暈: 脱力。
  curse_vertigo: 'a dizzying spiral staircase twisting and warping into a purple vortex, tilted horizon, distorted swirling tiles',
  // 恐怖: 脆弱。
  curse_dread: 'many glowing violet eyes staring out of the pitch darkness between dead twisted trees, creeping purple mist',
  // 忘却: 手札をランダムに 1 枚捨てる。
  curse_oblivion: 'an open old book whose pages crumble into grey ash and drift away into a violet void, fading ink',
  // 強欲: 次のカードのコストが増える。
  curse_avarice: 'a pile of tarnished gold coins wrapped in a purple glowing cursed chain with a skull-shaped padlock, dark vault',
}

const only = process.argv.slice(2)
for (const [id, desc] of Object.entries(jobs)) {
  if (only.length && !only.includes(id)) continue
  const dir = `art-work/cardart/c_${id}`
  if (fs.existsSync(dir) && fs.readdirSync(dir).length >= 4) { console.log('skip', id); continue }
  fs.mkdirSync(dir, { recursive: true })
  const args = ['tools/art-pipeline/pixellab.mjs', 'gen2', '--desc', `${BASE}, ${desc}`,
    '--w', '106', '--h', '80', '--colors', '64', '--bg', '--out', `${dir}/${id}.png`]
  try {
    const out = execFileSync('node', args, { encoding: 'utf8' })
    console.log(id, out.trim().split('\n').pop().slice(0, 80))
  } catch (error) {
    console.log('FAILED', id, String(error.message).slice(0, 200))
  }
}
console.log('done')
