// BGM と効果音を、落としてきた元ファイルからゲーム用のファイル（src/Client/public/audio/）に作り直す（2026-12-06）。
//   node tools/audio/import-audio.mjs --src <元ファイルの置き場> --ffmpeg <ffmpeg の実行ファイル> [--only <出力名>]
// --only map のように書くと、その 1 つだけ作り直す（BGM は bgm/ の名前、効果音は se/ の名前）。
// 元ファイルの置き場（git には入れない）:
//   <src>/bgm/<曲のファイル>           … OpenGameArt の RandomMind の曲（CC0）
//   <src>/se/x_<zip の名前>/…          … OpenGameArt の rubberduck の効果音パックを zip ごとに展開した物（CC0）
// 出どころ・割り当ての一覧は src/Client/public/audio/THIRD_PARTY_AUDIO.md（このスクリプトが書き出す表を貼ってある）。
// カードの紙の音（card-*.ogg・reenact.ogg）は Kenney の Casino Audio のままで、ここでは触らない。
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const args = {}
const argv = process.argv.slice(2)
for (let i = 0; i < argv.length; i += 2) args[argv[i].replace(/^--/, '')] = argv[i + 1]
if (!args.src || !args.ffmpeg) {
  console.error('usage: node tools/audio/import-audio.mjs --src <dir> --ffmpeg <ffmpeg> [--only <name>]')
  process.exit(1)
}
const wanted = name => !args.only || args.only === name
const OUT = 'src/Client/public/audio'
const ff = list => execFileSync(args.ffmpeg, ['-v', 'error', '-y', ...list], { maxBuffer: 1 << 30 })

// ---- BGM ----
// loudness: ループする曲は -18 LUFS、ジングルは -16 LUFS（前の音源と同じ基準）。
// filters: 前後の無音を切る・ジングルは曲の頭だけを使ってフェードアウトする、など。
// quality: Vorbis の品質（省略時 5 = 約 150 kbps）。マップの曲だけ 3（約 105 kbps）にしてある（2026-12-12）:
//   4 分近くある一番長い曲で、品質 5 だと 4.3 MB。回線の遠い人には重いので 3.1 MB に落とした。
//   元の音と比べて、18 kHz までの各帯域の音量は変わらない（変わるのは、元から −60 dB しか無い 18 kHz より上だけ）。
const BGM = [
  { out: 'menu', file: 'Loop_The_Bards_Tale.wav', title: "Medieval: The Bard's Tale", page: 'medieval-the-bards-tale', note: 'ループ版' },
  { out: 'map', file: 'Exploration.wav', title: 'Medieval: Exploration', page: 'medieval-exploration', filters: 'atrim=start=1.0:end=232.4,asetpts=PTS-STARTPTS', quality: 3, note: '前後の無音を切った。品質 3（ほかは 5）' },
  { out: 'shop', file: 'Loop_The_Old_Tower_Inn.wav', title: 'Medieval: The Old Tower Inn', page: 'medieval-the-old-tower-inn', note: 'ループ版' },
  { out: 'battle-normal', file: 'battle_1.wav', title: 'Medieval: Battle', page: 'medieval-battle', filters: 'atrim=end=70.9,asetpts=PTS-STARTPTS', note: '終わりの無音を切った。強敵・ボスも同じ曲' },
  { out: 'victory', file: 'victory.wav', title: 'Medieval: Victory Theme', page: 'medieval-victory-theme', filters: 'atrim=end=7.2,afade=t=out:st=5.9:d=1.3', lufs: -16, note: '頭の 1 フレーズ（約 6 秒）だけ使い、フェードアウト' },
  { out: 'game-over', file: 'defeat.wav', title: 'Medieval: Defeat Theme', page: 'medieval-defeat-theme', filters: 'atrim=end=14.2,afade=t=out:st=12.6:d=1.6', lufs: -16, note: '頭の約 13 秒だけ使い、フェードアウト' },
]

// ---- 効果音 ----
// pack は <src>/se/x_<pack> のフォルダ名。頭の無音を切り、ピークを -1 dBFS にそろえる。
const RPG = '80-CC0-RPG-SFX_0', HIT = 'sfx_breaking_and_falling', V2 = 'sfx_100_v2', S100 = '100-CC0-SFX_0', WM = '100-CC0-wood-metal-SFX'
const SE = [
  ['ui-click', RPG, 'wood_02'], ['ui-confirm', RPG, 'item_gem_01'], ['ui-error', RPG, 'lock_02'],
  ['purchase', RPG, 'item_coins_02'], ['reward', RPG, 'item_gem_04'],
  ['battle-start', S100, 'gong_01'], ['turn-start', S100, 'bell_02'], ['turn-end', RPG, 'wood_03'],
  ['attack-1', RPG, 'blade_01'], ['attack-2', RPG, 'blade_02'], ['attack-3', RPG, 'blade_03'],
  ['hurt-1', V2, 'sfx100v2_hit_01'], ['hurt-2', V2, 'sfx100v2_wood_hit_02'], ['hurt-3', WM, 'wood_hit_09'],
  ['block-1', WM, 'metal_hit_01'], ['block-2', WM, 'metal_hit_04'], ['block-3', HIT, 'bfh1_metal_hit_06'],
  ['gain-block', HIT, 'bfh1_metal_hit_04'],
  ['buff', RPG, 'spell_02'], ['debuff', RPG, 'misc_02'], ['heal', RPG, 'spell_01'], ['poison', RPG, 'creature_slime_03'],
  ['energy', RPG, 'item_gem_03'], ['death', RPG, 'creature_die_01'], ['summon', V2, 'sfx100v2_air_03'],
  ['potion', S100, 'glass_02'], ['tactical', RPG, 'metal_02'], ['ultimate', S100, 'gong_02'],
  ['contingency-arm', RPG, 'lock_01'], ['contingency-trigger', RPG, 'chain_02'],
  ['finisher', S100, 'slam_03'], ['trait', RPG, 'item_gem_02'], ['ready', S100, 'switch_01'],
  ['resolution', S100, 'bell_01'], ['card-upgrade', RPG, 'metal_03'],
]

const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase()
const rows = { bgm: [], se: [] }

for (const track of BGM) {
  if (!wanted(track.out)) continue
  const src = path.join(args.src, 'bgm', track.file)
  const chain = [track.filters, `loudnorm=I=${track.lufs ?? -18}:TP=-1.5:LRA=11`].filter(Boolean).join(',')
  ff(['-i', src, '-af', chain, '-ar', '48000', '-c:a', 'libvorbis', '-q:a', String(track.quality ?? 5), `${OUT}/bgm/${track.out}.ogg`])
  rows.bgm.push(`| \`bgm/${track.out}.ogg\` | ${track.title} | [OpenGameArt](https://opengameart.org/content/${track.page}) | \`${track.file}\` | ${track.note} | \`${sha(src)}\` |`)
  console.log('bgm', track.out)
}

function findFile(pack, name) {
  const hits = []
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name === `${name}.ogg`) hits.push(full)
    }
  }
  walk(path.join(args.src, 'se', `x_${pack}`))
  if (hits.length !== 1) throw new Error(`${pack}/${name}: found ${hits.length} files`)
  return hits[0]
}

const TRIM = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.005'
for (const [out, pack, name] of SE) {
  if (!wanted(out)) continue
  const src = findFile(pack, name)
  const pcm = ff(['-i', src, '-af', TRIM, '-f', 'f32le', '-'])
  const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength >> 2)
  let peak = 0
  for (const v of samples) if (Math.abs(v) > peak) peak = Math.abs(v)
  const gainDb = -1 - 20 * Math.log10(Math.max(peak, 1e-6))
  ff(['-i', src, '-af', `${TRIM},volume=${gainDb.toFixed(2)}dB`, '-c:a', 'libvorbis', '-q:a', '5', `${OUT}/se/${out}.ogg`])
  rows.se.push(`| \`se/${out}.ogg\` | ${pack} | \`${name}.ogg\` |`)
  console.log('se', out, `${gainDb.toFixed(1)}dB`)
}

console.log('\n--- BGM\n' + rows.bgm.join('\n') + '\n\n--- SE\n' + rows.se.join('\n'))
